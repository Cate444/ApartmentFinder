"use server";

import { refresh } from "next/cache";
import { db } from "@/lib/supabase";
import { DEFAULT_USER_ID } from "@/lib/constants";
import { geocode, fillMissingCommutes } from "@/lib/commute";

// NOTE: there are no logins yet (phase 1, run locally), so anyone who can reach the app can call
// these actions. Add an auth check here before the app is ever deployed publicly.

export async function addCommutePoint(prevState, formData) {
  const label = String(formData.get("label") ?? "").trim();
  const address = String(formData.get("address") ?? "").trim();
  const errors = {};
  if (!label) errors.label = "Give it a short name.";
  if (!address) errors.address = "Enter an address or place.";
  if (Object.keys(errors).length) return { ok: false, errors, message: "", values: { label, address } };

  let place;
  try {
    place = await geocode(address);
  } catch (e) {
    return { ok: false, errors: {}, message: e.message, values: { label, address } };
  }
  if (!place) {
    return {
      ok: false,
      errors: { address: "Couldn't find that place. Try adding the city, e.g. \"123 Main St, Lehi, UT\"." },
      message: "",
      values: { label, address },
    };
  }

  const { data: point, error } = await db()
    .from("destinations")
    .insert({ user_id: DEFAULT_USER_ID, label, address, lat: place.lat, lng: place.lng })
    .select("id, lat, lng")
    .single();
  if (error) return { ok: false, errors: {}, message: `Couldn't save: ${error.message}`, values: { label, address } };

  // Drive times from every active listing to the new point (a few seconds; cached afterwards)
  let message = `Added ✓ Found: ${place.displayName}`;
  try {
    const { data: listings, error: e2 } = await db()
      .from("listings")
      .select("id, lat, lng")
      .eq("is_active", true)
      .not("lat", "is", null)
      .range(0, 9999);
    if (e2) throw new Error(e2.message);
    await fillMissingCommutes(listings, [point]);
  } catch (e) {
    message += `. Drive times will finish on the next page load (${e.message}).`;
  }

  refresh();
  return { ok: true, errors: {}, message, values: { label: "", address: "" } };
}

export async function deleteCommutePoint(formData) {
  const id = String(formData.get("id") ?? "");
  // Its saved drive times go too (commutes rows cascade on delete)
  await db().from("destinations").delete().eq("id", id).eq("user_id", DEFAULT_USER_ID);
  refresh();
}
