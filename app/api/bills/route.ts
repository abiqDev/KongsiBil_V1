import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, requireUser, splitEqually, uuidString } from "@/lib/api";

const CreateBillSchema = z.object({
  roomId: uuidString(),
  title: z.string().trim().min(1).max(120),
  category: z.enum(["utility", "groceries", "other"]),
  totalCents: z.number().int().positive(),
  paidBy: uuidString(),
  billDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .or(z.literal(""))
    .nullish()
    .transform((v) => (v ? v : undefined)),
  receiptPath: z.string().trim().min(1).optional(),
  splitMemberIds: z.array(uuidString()).min(1).optional(),
  splits: z
    .array(
      z.object({
        user_id: uuidString(),
        share_cents: z.number().int().positive(),
      })
    )
    .min(1)
    .optional(),
});

export async function POST(request: Request) {
  const { supabase, unauthorized } = await requireUser();
  if (unauthorized) return unauthorized;

  const body = await request.json().catch(() => null);
  const parsed = CreateBillSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message ?? "Invalid bill payload", 400);
  }

  const input = parsed.data;
  const splits = input.splits
    ? input.splits
    : input.splitMemberIds
      ? splitEqually(input.totalCents, input.splitMemberIds)
      : null;

  if (!splits) {
    return jsonError("Provide either splitMemberIds or explicit splits", 400);
  }

  const { data, error } = await supabase.rpc("create_bill_with_splits", {
    p_room_id: input.roomId,
    p_title: input.title,
    p_category: input.category,
    p_total_cents: input.totalCents,
    p_paid_by: input.paidBy,
    p_bill_date: input.billDate ?? null,
    p_receipt_path: input.receiptPath ?? null,
    p_splits: splits,
  });

  if (error) return jsonError(error.message, 400);
  return NextResponse.json({ id: data }, { status: 201 });
}
