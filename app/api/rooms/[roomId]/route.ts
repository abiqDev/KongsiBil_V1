import { NextResponse } from "next/server";
import { jsonError, requireUser } from "@/lib/api";

export async function GET(
  _request: Request,
  context: { params: Promise<{ roomId: string }> }
) {
  const { supabase, unauthorized } = await requireUser();
  if (unauthorized) return unauthorized;

  const { roomId } = await context.params;

  const [roomRes, balancesRes, billsRes, settlementsRes] = await Promise.all([
    supabase.from("rooms").select("id, code, name, created_at").eq("id", roomId).single(),
    supabase.rpc("get_room_balances", { target_room_id: roomId }),
    supabase
      .from("bills")
      .select(
        "id, title, category, total_cents, paid_by, receipt_path, bill_date, created_at, bill_splits(user_id, share_cents)"
      )
      .eq("room_id", roomId)
      .order("bill_date", { ascending: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("settlements")
      .select("id, from_user_id, to_user_id, amount_cents, note, settled_at")
      .eq("room_id", roomId)
      .order("settled_at", { ascending: false }),
  ]);

  if (roomRes.error) return jsonError("Room not found", 404);
  if (balancesRes.error) return jsonError(balancesRes.error.message, 500);
  if (billsRes.error) return jsonError(billsRes.error.message, 500);
  if (settlementsRes.error) return jsonError(settlementsRes.error.message, 500);

  return NextResponse.json({
    room: roomRes.data,
    members: balancesRes.data ?? [],
    bills: billsRes.data ?? [],
    settlements: settlementsRes.data ?? [],
  });
}
