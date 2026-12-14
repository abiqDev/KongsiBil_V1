import { NextResponse } from "next/server";
import { jsonError, requireUser } from "@/lib/api";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ billId: string }> }
) {
  const { supabase, unauthorized } = await requireUser();
  if (unauthorized) return unauthorized;

  const { billId } = await context.params;
  const { data, error } = await supabase
    .from("bills")
    .delete()
    .eq("id", billId)
    .select("id")
    .maybeSingle();
  if (error) return jsonError(error.message, 500);
  if (!data) return jsonError("Bill not found or you do not have permission to delete it", 404);

  return NextResponse.json({ deleted: true });
}
