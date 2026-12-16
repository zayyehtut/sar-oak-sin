import fs from "node:fs/promises";
import path from "node:path";
import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { loadConfig } from "@/lib/config";
import { buildSkillZipBuffer } from "@/lib/skill/archive";

describe("Gemini Skill ZIP archive & production env fallbacks", () => {
  it("packages clean verbatim SKILL.md and burmese-craft.md without human setup boilerplate or legacy notes", async () => {
    const cfg = loadConfig({
      NODE_ENV: "production",
      PUBLIC_BASE_URL: "https://sar-oak-sin.vercel.app",
      MCP_CONNECTOR_NAME: "SarOakSin",
    });

    const buf = await buildSkillZipBuffer(cfg);
    const zip = await JSZip.loadAsync(buf);

    const skillEntry = zip.file("sar-oak-sin/SKILL.md");
    const refEntry = zip.file("sar-oak-sin/references/burmese-craft.md");
    expect(skillEntry).not.toBeNull();
    expect(refEntry).not.toBeNull();

    const skillContent = await skillEntry!.async("string");
    const diskSkill = await fs.readFile(
      path.resolve(process.cwd(), "skill/SKILL.md"),
      "utf8"
    );
    expect(skillContent).toBe(diskSkill);
    expect(skillContent.startsWith("---\nname: sar-oak-sin")).toBe(true);
    expect(skillContent).not.toContain("Your Connected Sar Oak Sin Server");
    expect(skillContent).not.toContain("Settings / Custom Connectors");

    const refContent = await refEntry!.async("nodebuffer");
    const diskRef = await fs.readFile(
      path.resolve(process.cwd(), "skill/references/burmese-craft.md")
    );
    expect(refContent.equals(diskRef)).toBe(true);

    const refText = refContent.toString("utf8");
    expect(refText).not.toContain("v1 (Calqued)");
    expect(refText).not.toContain("Glossary & Characters");
  });

  it("supports UPLOADS_BUCKET, MEDIA_BUCKET, SESSION_SECRET, and NEON_BRANCH_ID fallback env vars", () => {
    const cfg = loadConfig({
      NODE_ENV: "production",
      PUBLIC_BASE_URL: "https://sar-oak-sin.vercel.app",
      DATABASE_URL: "postgres://user:pass@ep-1.neon.tech/neondb?sslmode=require",
      NEON_AUTH_BASE_URL: "https://ep-1.neonauth.neon.tech/neondb/auth",
      SESSION_SECRET: "session-secret-fallback-minimum-32-chars",
      UPLOADS_BUCKET: "custom-uploads",
      MEDIA_BUCKET: "custom-media",
      NEON_BRANCH_ID: "br-test-123",
      NEON_FUNCTION_HOST_SUFFIX: ".aws.neon.tech",
      ALLOWED_EMAILS: "user@example.com",
    });

    expect(cfg.uploadsBucket).toBe("custom-uploads");
    expect(cfg.mediaBucket).toBe("custom-media");
    expect(cfg.neonAuthCookieSecret).toBe("session-secret-fallback-minimum-32-chars");
    expect(cfg.opsCheckUrl).toBe("https://br-test-123-opscheck.aws.neon.tech/");
  });
});
