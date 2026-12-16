import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { listInvitedMembers, removeInvitedMember } from "@/db/repository";
import { apiErrorResponse, requireAdminSession } from "@/lib/api/http";
import { MAX_INVITED_MEMBERS } from "@/lib/config";
import { NotFoundError, ValidationError } from "@/lib/errors";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ memberId: string }> };

export async function DELETE(request: Request, context: RouteContext) {
  try {
    await requireAdminSession(request, { checkCsrf: true });
    const { memberId } = await context.params;
    const cleanId = memberId?.trim();
    if (!cleanId) {
      throw new ValidationError("Missing member ID.");
    }

    const db = await getDb();
    const removed = await removeInvitedMember(db, cleanId);
    if (!removed) {
      throw new NotFoundError("Invited member not found.");
    }

    const members = await listInvitedMembers(db);
    return NextResponse.json(
      {
        ok: true,
        members,
        maxInvited: MAX_INVITED_MEMBERS,
      },
      { status: 200 }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
