import { NextResponse } from "next/server";
import { jsonError, requireUser, uuidString } from "@/lib/api";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ roomId: string; userId: string }> }
) {
  const { supabase, user, unauthorized } = await requireUser();
  if (unauthorized) return unauthorized;
  if (!user) return jsonError("Unauthorized", 401);

  const { roomId, userId } = await context.params;
  if (!uuidString().safeParse(roomId).success || !uuidString().safeParse(userId).success) {
    return jsonError("Invalid room or member ID", 400);
  }

  const { data, error } = await supabase.rpc("remove_room_member", {
    target_room_id: roomId,
    target_user_id: userId,
  });
  if (error) {
    console.error("remove_room_member failed", error.code, error.message);
    const status = error.code === "42501" ? 403 : ["23514", "55000"].includes(error.code) ? 409 : 500;
    return jsonError(error.message, status);
  }
  if (!data) return jsonError("Member could not be removed", 409);

  return NextResponse.json({ removed: true });
}
