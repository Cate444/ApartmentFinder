import "server-only";
import { db } from "@/lib/supabase";
import { DEFAULT_USER_ID } from "@/lib/constants";

// A saved search and its commute points, or null if it doesn't exist (or isn't yours)
export async function loadSearch(id) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data: search, error } = await db()
    .from("searches")
    .select("*, destinations(id, label, address, lat, lng, city, created_at)")
    .eq("id", id)
    .eq("user_id", DEFAULT_USER_ID)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!search) return null;
  const points = [...search.destinations].sort((a, b) => a.created_at.localeCompare(b.created_at));
  return { search, points };
}
