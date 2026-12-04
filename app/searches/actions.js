"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/supabase";
import { currentUserId } from "@/lib/auth";
import { geocode, geocodePause } from "@/lib/commute";
import { AMENITY_OPTIONS, CITY_OPTIONS } from "@/lib/search";

// Every action starts with currentUserId() (logged-out callers go to /login) and only touches
// that user's searches.

const AMENITY_KEYS = AMENITY_OPTIONS.map(([k]) => k);

// "" / null / "any" → null (don't care), "1,500" → 1500, junk → NaN (flagged below)
function toNumber(value) {
  const s = String(value ?? "").replace(/[$,\s]/g, "");
  return s === "" || s === "any" ? null : Number(s);
}

// Raw answers (from the survey or the results-page form) → a searches row + problems found.
// Anything left blank means "don't care" and is stored as null / 'any' / false / [].
function parseCriteria(raw) {
  const errors = {};
  const row = {
    stay_months: toNumber(raw.stay_months),
    start_date: raw.start_date || null,
    min_price: toNumber(raw.min_price),
    max_price: toNumber(raw.max_price),
    beds_min: toNumber(raw.beds_min),
    beds_max: toNumber(raw.beds_max),
    baths_min: toNumber(raw.baths_min),
    baths_max: toNumber(raw.baths_max),
    max_commute_minutes: toNumber(raw.max_commute_minutes),
    furnished: ["furnished", "unfurnished"].includes(raw.furnished) ? raw.furnished : "any",
    needs_pets: raw.needs_pets === true || raw.needs_pets === "on" || raw.needs_pets === "yes",
    cities: (raw.cities ?? []).filter((c) => CITY_OPTIONS.includes(c)),
    must_haves: (raw.must_haves ?? []).filter((a) => AMENITY_KEYS.includes(a)),
  };

  for (const key of ["min_price", "max_price", "beds_min", "beds_max", "baths_min", "baths_max"]) {
    const n = row[key];
    if (n !== null && (Number.isNaN(n) || n < 0)) errors[key] = "Enter a number 0 or higher.";
  }
  if (row.stay_months !== null && !(Number.isInteger(row.stay_months) && row.stay_months >= 1 && row.stay_months <= 24)) {
    errors.stay_months = "Stay length is 1 to 24 months.";
  }
  if (row.max_commute_minutes !== null && !(Number.isInteger(row.max_commute_minutes) && row.max_commute_minutes > 0)) {
    errors.max_commute_minutes = "Whole minutes, 1 or more.";
  }
  if (row.start_date && Number.isNaN(Date.parse(row.start_date))) errors.start_date = "Pick a real date.";
  const pairs = [
    ["min_price", "max_price", "Max rent must be at least the min."],
    ["beds_min", "beds_max", "Max beds must be at least the min."],
    ["baths_min", "baths_max", "Max baths must be at least the min."],
  ];
  for (const [lo, hi, msg] of pairs) {
    if (!errors[lo] && !errors[hi] && row[lo] !== null && row[hi] !== null && row[lo] > row[hi]) errors[hi] = msg;
  }
  return { row, errors };
}

// ---------------------------------------------------------------------------
// New search (end of the survey)
// ---------------------------------------------------------------------------
export async function createSearch(prevState, formData) {
  const userId = await currentUserId();
  let answers;
  try {
    answers = JSON.parse(String(formData.get("answers") ?? "{}"));
  } catch {
    return { ok: false, message: "Something went wrong reading your answers. Please try again." };
  }
  const { row, errors } = parseCriteria(answers);
  if (Object.keys(errors).length) {
    return { ok: false, message: Object.values(errors).join(" "), errors };
  }

  // Find each commute point on the map (points picked from earlier searches already have coordinates)
  const points = [];
  for (const p of answers.points ?? []) {
    const label = String(p.label ?? "").trim();
    const address = String(p.address ?? "").trim();
    if (!label || !address) continue;
    if (Number.isFinite(p.lat) && Number.isFinite(p.lng)) {
      points.push({ label, address, lat: p.lat, lng: p.lng, city: p.city ?? null });
      continue;
    }
    if (points.length) await geocodePause();
    let place;
    try {
      place = await geocode(address);
    } catch (e) {
      return { ok: false, message: e.message, step: "commute" };
    }
    if (!place) {
      return {
        ok: false,
        step: "commute",
        message: `Couldn't find "${address}" on the map. Try adding the city, e.g. "123 Main St, Lehi, UT".`,
      };
    }
    points.push({ label, address, lat: place.lat, lng: place.lng, city: place.city });
  }

  const today = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const { data: search, error } = await db()
    .from("searches")
    .insert({ ...row, user_id: userId, name: String(answers.name ?? "").trim() || `Search from ${today}` })
    .select("id")
    .single();
  if (error) return { ok: false, message: `Couldn't save the search: ${error.message}` };

  if (points.length) {
    const { error: e2 } = await db()
      .from("destinations")
      .insert(points.map((p) => ({ ...p, search_id: search.id, user_id: userId })));
    if (e2) return { ok: false, message: `Saved the search, but not its commute points: ${e2.message}` };
  }

  redirect(`/searches/${search.id}/results`);
}

// ---------------------------------------------------------------------------
// Adjusting a search from its results page
// ---------------------------------------------------------------------------
export async function updateSearch(prevState, formData) {
  const userId = await currentUserId();
  const id = String(formData.get("search_id") ?? "");
  const raw = Object.fromEntries(formData);
  raw.cities = formData.getAll("cities");
  raw.must_haves = formData.getAll("must_haves");
  const { row, errors } = parseCriteria(raw);
  if (Object.keys(errors).length) return { ok: false, errors, message: "Please fix the highlighted fields." };

  const name = String(formData.get("name") ?? "").trim();
  const { error } = await db()
    .from("searches")
    .update({ ...row, ...(name && { name }), last_run_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", userId);
  if (error) return { ok: false, errors: {}, message: `Couldn't save: ${error.message}` };

  refresh();
  return { ok: true, errors: {}, message: "Results updated ✓" };
}

// ---------------------------------------------------------------------------
// Previous searches
// ---------------------------------------------------------------------------
export async function searchAgain(formData) {
  const userId = await currentUserId();
  const id = String(formData.get("search_id") ?? "");
  await db().from("searches").update({ last_run_at: new Date().toISOString() }).eq("id", id).eq("user_id", userId);
  redirect(`/searches/${id}/results`);
}

export async function deleteSearch(formData) {
  const userId = await currentUserId();
  const id = String(formData.get("search_id") ?? "");
  // Its commute points and their drive times go too (on delete cascade)
  await db().from("searches").delete().eq("id", id).eq("user_id", userId);
  redirect("/searches");
}
