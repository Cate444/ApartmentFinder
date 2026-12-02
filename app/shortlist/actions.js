"use server";

import { refresh } from "next/cache";
import { db } from "@/lib/supabase";
import { DEFAULT_USER_ID } from "@/lib/constants";
import { getOverview } from "@/lib/overview";

// Make (or redo) the AI overview of a saved listing for a search. One OpenAI call, then cached.
// NOTE: no logins yet; add an auth check before deploying publicly (this spends API money).
export async function makeOverview(listingId, searchId, redo = false) {
  if (!listingId || !searchId) return { error: "Missing listing or search." };
  // Only for your own search, and only for listings you saved (keeps API spend in check)
  const [{ data: search }, { data: saved }] = await Promise.all([
    db().from("searches").select("id").eq("id", searchId).eq("user_id", DEFAULT_USER_ID).maybeSingle(),
    db().from("user_listings").select("status").eq("listing_id", listingId).eq("user_id", DEFAULT_USER_ID).maybeSingle(),
  ]);
  if (!search) return { error: "Search not found." };
  if (saved?.status !== "saved") return { error: "Save the listing first." };

  try {
    await getOverview(listingId, searchId, { redo });
  } catch (e) {
    return { error: `Couldn't get an overview: ${e.message}` };
  }
  refresh();
  return { error: null };
}
