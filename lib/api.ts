import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

// Postgres accepts any 8-4-4-4-12 hex UUID, whereas Zod v4 .uuid() rejects non-RFC4122 seed UUIDs.
export const uuidString = () =>
  z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, "Invalid UUID");

export function jsonError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function requireUser() {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return { supabase, user: null, unauthorized: jsonError("Unauthorized", 401) };
  }
  return { supabase, user, unauthorized: null };
}

/**
 * Splits an integer amount in sen/cents as evenly as possible across userIds.
 * Distributes any remainder 1 sen at a time from the first user onward.
 */
export function splitEqually(totalCents: number, userIds: string[]) {
  if (!Number.isInteger(totalCents) || totalCents <= 0) {
    throw new Error("totalCents must be a positive integer");
  }
  if (userIds.length === 0) {
    throw new Error("At least one member is required");
  }
  const base = Math.floor(totalCents / userIds.length);
  let remainder = totalCents - base * userIds.length;
  return userIds.map((user_id) => ({
    user_id,
    share_cents: base + (remainder-- > 0 ? 1 : 0),
  }));
}
