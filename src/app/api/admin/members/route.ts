import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { addInvitedMember, listInvitedMembers } from "@/db/repository";
import { apiErrorResponse, requireAdminSession } from "@/lib/api/http";
import { isSuperAdminEmail } from "@/lib/auth/access";
import { getConfig, MAX_INVITED_MEMBERS } from "@/lib/config";
import { ValidationError } from "@/lib/errors";

export const dynamic = "force-dynamic";

const inviteSchema = z.object({
  email: z.string().trim().email("Please enter a valid Google email.").max(200),
  label: z.string().trim().max(60).optional(),
});

export async function GET(request: Request) {
  try {
    const session = await requireAdminSession(request);
    const db = await getDb();
    const members = await listInvitedMembers(db);
    return NextResponse.json(
      {
        superAdminEmail: session.email,
        maxInvited: MAX_INVITED_MEMBERS,
        maxTotalSeats: MAX_INVITED_MEMBERS + 1,
        members,
      },
      { status: 200, headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireAdminSession(request, { checkCsrf: true });
    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      throw new ValidationError("Invalid JSON request body.");
    }

    const parsed = inviteSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new ValidationError(
        parsed.error.issues[0]?.message || "Invalid email input."
      );
    }

    const normalizedEmail = parsed.data.email.trim().toLowerCase();
    if (isSuperAdminEmail(normalizedEmail, getConfig())) {
      throw new ValidationError("You are already the Super Admin.");
    }

    const db = await getDb();
    const member = await addInvitedMember(db, {
      email: normalizedEmail,
      label: parsed.data.label ?? "",
      invitedBy: session.email,
      maxInvited: MAX_INVITED_MEMBERS,
    });
    const members = await listInvitedMembers(db);

    return NextResponse.json(
      {
        member,
        members,
        maxInvited: MAX_INVITED_MEMBERS,
      },
      { status: 201 }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
