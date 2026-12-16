import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterEach, describe, expect, it } from "vitest";
import { createDatabaseHandle } from "@/db";
import {
  addInvitedMember,
  createBookWithChapters,
  listInvitedMembers,
  removeInvitedMember,
} from "@/db/repository";
import { checkEmailAccess, isSuperAdminEmail } from "@/lib/auth/access";
import {
  BoundedUserInfoCache,
  createMcpTokenVerifier,
} from "@/lib/auth/mcp-verifier";
import { loadConfig, MAX_INVITED_MEMBERS } from "@/lib/config";
import { BookService } from "@/lib/services/books";
import { LocalBlobStore } from "@/lib/storage/blobs";

const ADMIN_EMAIL = "superadmin@example.com";
const FRIEND_ONE = "friend1@example.com";
const FRIEND_TWO = "friend2@example.com";
const FRIEND_THREE = "friend3@example.com";
const NEON_AUTH_BASE = "https://auth.example.test/neondb/auth";
const PUBLIC_BASE = "https://saroak.example.test";

const cleanups: Array<() => Promise<void>> = [];

afterEach(async () => {
  while (cleanups.length > 0) {
    const fn = cleanups.pop();
    if (fn) await fn();
  }
});

async function setupInviteHarness() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "saroak-invite-"));
  const handle = await createDatabaseHandle("memory://");

  const cfg = loadConfig({
    NODE_ENV: "test",
    PUBLIC_BASE_URL: PUBLIC_BASE,
    DEV_AUTH_BYPASS: "false",
    NEON_AUTH_BASE_URL: NEON_AUTH_BASE,
    ALLOWED_EMAILS: ADMIN_EMAIL,
    LOCAL_BLOB_DIR: dir,
    LOCAL_UPLOAD_SECRET: "test-secret-invites-harness",
  });

  const blobs = new LocalBlobStore(dir, cfg.localUploadSecret);
  const service = new BookService({ db: handle.db, blobs, cfg });

  const { publicKey, privateKey } = await generateKeyPair("EdDSA", {
    crv: "Ed25519",
  });
  const publicJwk = await exportJWK(publicKey);
  publicJwk.kid = "invite-test-kid";
  publicJwk.alg = "EdDSA";

  const jwks = createLocalJWKSet({ keys: [publicJwk] });

  cleanups.push(async () => {
    await handle.close();
    await fs.rm(dir, { recursive: true, force: true });
  });

  async function verifyBearerFor(email: string, sub: string) {
    const token = await new SignJWT({
      scope: "openid email",
      email,
      email_verified: true,
      client_id: "gemini-web",
    })
      .setProtectedHeader({ alg: "EdDSA", kid: "invite-test-kid" })
      .setIssuer(NEON_AUTH_BASE)
      .setAudience(cfg.mcpResourceUrl)
      .setSubject(sub)
      .setExpirationTime("1h")
      .sign(privateKey);

    const fetchMock: typeof fetch = async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.endsWith("/oauth2/userinfo")) {
        return new Response(
          JSON.stringify({
            sub,
            email,
            email_verified: true,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response("Not Found", { status: 404 });
    };

    const verifier = createMcpTokenVerifier(cfg, {
      jwks: jwks as unknown as Parameters<typeof createMcpTokenVerifier>[1] extends infer D
        ? D extends { jwks?: infer J }
          ? J
          : never
        : never,
      fetchImpl: fetchMock,
      cache: new BoundedUserInfoCache(),
      isEmailAllowed: async (candidate) =>
        (await checkEmailAccess(candidate, cfg, handle.db)).allowed,
    });

    return verifier(new Request(`${PUBLIC_BASE}/mcp`), token);
  }

  return { db: handle.db, cfg, service, verifyBearerFor };
}

describe("1+2 Super Admin Invite System & MCP Isolation", () => {
  it("recognizes Super Admin without consuming friend invite slots", async () => {
    const { db, cfg } = await setupInviteHarness();

    expect(MAX_INVITED_MEMBERS).toBe(2);
    expect(isSuperAdminEmail(`  ${ADMIN_EMAIL.toUpperCase()} `, cfg)).toBe(true);

    const adminAccess = await checkEmailAccess(ADMIN_EMAIL, cfg, db);
    expect(adminAccess).toEqual({ allowed: true, isAdmin: true });

    const strangerAccess = await checkEmailAccess(FRIEND_ONE, cfg, db);
    expect(strangerAccess).toEqual({ allowed: false, isAdmin: false });
  });

  it("enforces duplicate checks and max 2 friend invites (3 total users)", async () => {
    const { db, cfg } = await setupInviteHarness();

    const first = await addInvitedMember(db, {
      email: ` ${FRIEND_ONE.toUpperCase()} `,
      label: "Friend One",
      invitedBy: ADMIN_EMAIL,
      maxInvited: MAX_INVITED_MEMBERS,
    });
    expect(first.email).toBe(FRIEND_ONE);

    await expect(
      addInvitedMember(db, {
        email: FRIEND_ONE,
        label: "Duplicate",
        invitedBy: ADMIN_EMAIL,
        maxInvited: MAX_INVITED_MEMBERS,
      })
    ).rejects.toThrow(/already invited/i);

    await addInvitedMember(db, {
      email: FRIEND_TWO,
      label: "Friend Two",
      invitedBy: ADMIN_EMAIL,
      maxInvited: MAX_INVITED_MEMBERS,
    });

    await expect(
      addInvitedMember(db, {
        email: FRIEND_THREE,
        label: "Too Many",
        invitedBy: ADMIN_EMAIL,
        maxInvited: MAX_INVITED_MEMBERS,
      })
    ).rejects.toThrow(/full/i);

    const members = await listInvitedMembers(db);
    expect(members.map((m) => m.email)).toEqual([FRIEND_ONE, FRIEND_TWO]);

    const friendAccess = await checkEmailAccess(FRIEND_ONE, cfg, db);
    expect(friendAccess).toEqual({ allowed: true, isAdmin: false });
  });

  it("lets an invited friend authenticate to /mcp with an isolated shelf and revokes on delete", async () => {
    const { db, cfg, service, verifyBearerFor } = await setupInviteHarness();

    await createBookWithChapters(db, {
      id: "admin-book-1",
      ownerEmail: ADMIN_EMAIL,
      title: "Admin Private Book",
      author: "Author",
      description: "",
      format: "epub",
      coverBlobKey: null,
      coverPalette: "jade",
      sourceBlobKey: null,
      sourceSizeBytes: 0,
      register: "modern",
      status: "inbox",
      totalChapters: 1,
      totalWords: 100,
      chapters: [
        {
          id: "admin-ch-1",
          chapterIndex: 1,
          titleEn: "Chapter 1",
          locator: "ch1.xhtml",
          startPage: null,
          endPage: null,
          wordCountEn: 100,
        },
      ],
    });

    // Uninvited friend cannot authenticate via MCP
    expect(await verifyBearerFor(FRIEND_ONE, "sub-f1")).toBeUndefined();

    // Super Admin invites Friend 1
    const invited = await addInvitedMember(db, {
      email: FRIEND_ONE,
      label: "Reader",
      invitedBy: ADMIN_EMAIL,
      maxInvited: MAX_INVITED_MEMBERS,
    });

    const authInfo = await verifyBearerFor(FRIEND_ONE, "sub-f1");
    expect(authInfo).toBeDefined();
    expect(authInfo?.extra?.email).toBe(FRIEND_ONE);

    // Friend 1 sees only their own shelf (0 books), completely isolated from Admin
    const friendShelf = await service.shelfStatus(FRIEND_ONE, "all");
    expect(friendShelf.books).toHaveLength(0);

    const adminShelf = await service.shelfStatus(ADMIN_EMAIL, "all");
    expect(adminShelf.books).toHaveLength(1);

    // Revoking Friend 1 blocks access immediately
    expect(await removeInvitedMember(db, invited.id)).toBe(true);
    expect(await checkEmailAccess(FRIEND_ONE, cfg, db)).toEqual({
      allowed: false,
      isAdmin: false,
    });
    expect(await verifyBearerFor(FRIEND_ONE, "sub-f1")).toBeUndefined();
  });
});
