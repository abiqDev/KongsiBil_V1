import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, requireUser } from "@/lib/api";

const UpdateProfileSchema = z.object({
  displayName: z.string().trim().min(1).max(60).optional(),
  bankAccountHint: z.string().trim().max(40).nullable().optional(),
  duitnowQrPath: z.string().trim().max(255).nullable().optional(),
});

export async function GET() {
  const { supabase, user, unauthorized } = await requireUser();
  if (unauthorized || !user) return unauthorized!;

  const { data, error } = await supabase
    .from("profiles")
    .select("id, display_name, bank_account_hint, duitnow_qr_path, created_at")
    .eq("id", user.id)
    .single();

  if (error) return jsonError(error.message, 500);
  return NextResponse.json({ profile: data });
}

export async function PATCH(request: Request) {
  const { supabase, user, unauthorized } = await requireUser();
  if (unauthorized || !user) return unauthorized!;

  const body = await request.json().catch(() => null);
  const parsed = UpdateProfileSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message ?? "Invalid profile update", 400);
  }

  const updates: Record<string, string | null> = {};
  if (parsed.data.displayName !== undefined) updates.display_name = parsed.data.displayName;
  if (parsed.data.bankAccountHint !== undefined) updates.bank_account_hint = parsed.data.bankAccountHint;
  if (parsed.data.duitnowQrPath !== undefined) updates.duitnow_qr_path = parsed.data.duitnowQrPath;

  const { data, error } = await supabase
    .from("profiles")
    .update(updates)
    .eq("id", user.id)
    .select("id, display_name, bank_account_hint, duitnow_qr_path")
    .single();

  if (error) return jsonError(error.message, 400);
  return NextResponse.json({ profile: data });
}
