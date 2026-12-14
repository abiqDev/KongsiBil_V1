import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, requireUser } from "@/lib/api";

const RoomActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create"),
    name: z.string().trim().min(1).max(80),
    code: z.string().trim().min(2).max(24).optional(),
  }),
  z.object({
    action: z.literal("join"),
    code: z.string().trim().min(1).max(24),
  }),
]);

export async function GET() {
  const { supabase, unauthorized } = await requireUser();
  if (unauthorized) return unauthorized;

  const { data, error } = await supabase
    .from("rooms")
    .select("id, code, name, created_at, room_members(role)")
    .order("created_at", { ascending: false });

  if (error) return jsonError(error.message, 500);
  return NextResponse.json({ rooms: data ?? [] });
}

export async function POST(request: Request) {
  const { supabase, unauthorized } = await requireUser();
  if (unauthorized) return unauthorized;

  const body = await request.json().catch(() => null);
  const parsed = RoomActionSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message ?? "Invalid request", 400);
  }

  if (parsed.data.action === "create") {
    const { data, error } = await supabase.rpc("create_room", {
      room_name: parsed.data.name,
      room_code: parsed.data.code ?? null,
    });
    if (error) return jsonError(error.message, 400);
    return NextResponse.json({ room: data }, { status: 201 });
  }

  const { data, error } = await supabase.rpc("join_room_by_code", {
    room_code: parsed.data.code,
  });
  if (error) return jsonError(error.message, 404);
  return NextResponse.json({ room: data });
}
