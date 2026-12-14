import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, requireUser, uuidString } from "@/lib/api";

const SettlementSchema = z
  .object({
    roomId: uuidString(),
    fromUserId: uuidString(),
    toUserId: uuidString(),
    amountCents: z.number().int().positive(),
    note: z.string().trim().max(200).optional(),
  })
  .refine((v) => v.fromUserId !== v.toUserId, {
    message: "Payer and recipient must be different members",
  });

export async function POST(request: Request) {
  const { supabase, user, unauthorized } = await requireUser();
  if (unauthorized || !user) return unauthorized!;

  const body = await request.json().catch(() => null);
  const parsed = SettlementSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message ?? "Invalid settlement", 400);
  }

  const { roomId, fromUserId, toUserId, amountCents, note } = parsed.data;
  const { data, error } = await supabase
    .from("settlements")
    .insert({
      room_id: roomId,
      from_user_id: fromUserId,
      to_user_id: toUserId,
      amount_cents: amountCents,
      note: note ?? null,
      created_by: user.id,
    })
    .select("id, settled_at")
    .single();

  if (error) return jsonError(error.message, 400);
  return NextResponse.json({ settlement: data }, { status: 201 });
}
