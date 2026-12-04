"use server";

import { refresh } from "next/cache";
import { db } from "@/lib/supabase";
import { currentUserId } from "@/lib/auth";
import { geocode } from "@/lib/commute";
import { policyByValue } from "@/app/vendors/policies";
import { vendorMatcher } from "@/lib/vendors";
import { getOverview } from "@/lib/overview";

// Every action starts with currentUserId(), which sends logged-out callers to /login, and only
// touches that user's rows. Vendors' short-term terms are shared by everyone on purpose.

// ---------------------------------------------------------------------------
// Commute points of a search (on the results page)
// Drive times are filled in when the results page loads, behind the loading screen.
// ---------------------------------------------------------------------------
export async function addCommutePoint(prevState, formData) {
  const userId = await currentUserId();
  const searchId = String(formData.get("search_id") ?? "");
  const label = String(formData.get("label") ?? "").trim();
  const address = String(formData.get("address") ?? "").trim();
  const errors = {};
  if (!label) errors.label = "Give it a short name.";
  if (!address) errors.address = "Enter an address or place.";
  if (Object.keys(errors).length) return { ok: false, errors, message: "", values: { label, address } };

  // The search must be yours
  if (searchId) {
    const { data: own } = await db().from("searches").select("id").eq("id", searchId).eq("user_id", userId).maybeSingle();
    if (!own) return { ok: false, errors: {}, message: "Search not found.", values: { label, address } };
  }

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

  const { error } = await db().from("destinations").insert({
    user_id: userId,
    search_id: searchId || null,
    label,
    address,
    lat: place.lat,
    lng: place.lng,
    city: place.city,
  });
  if (error) return { ok: false, errors: {}, message: `Couldn't save: ${error.message}`, values: { label, address } };

  refresh();
  return { ok: true, errors: {}, message: `Added ✓ Found: ${place.displayName}`, values: { label: "", address: "" } };
}

export async function deleteCommutePoint(formData) {
  const userId = await currentUserId();
  const id = String(formData.get("id") ?? "");
  // Its saved drive times go too (commutes rows cascade on delete)
  await db().from("destinations").delete().eq("id", id).eq("user_id", userId);
  refresh();
}

// ---------------------------------------------------------------------------
// Shortlist: your status and notes for each listing (user_listings table)
// ---------------------------------------------------------------------------
const STATUSES = ["new", "saved", "contacted", "rejected"];

// Upsert only touches the columns given, so changing the status keeps the notes and vice versa
async function saveUserListing(listingId, fields) {
  const userId = await currentUserId();
  return db()
    .from("user_listings")
    .upsert({ user_id: userId, listing_id: listingId, ...fields }, { onConflict: "user_id,listing_id" });
}

export async function setListingStatus(listingId, status) {
  if (!listingId || !STATUSES.includes(status)) return { error: "Unknown status." };
  const { error } = await saveUserListing(listingId, { status });
  if (error) return { error: `Couldn't save: ${error.message}` };
  refresh();
  return { error: null };
}

export async function saveListingNotes(prevState, formData) {
  const listingId = String(formData.get("listing_id") ?? "");
  const notes = String(formData.get("notes") ?? "").trim();
  if (!listingId) return { ok: false, message: "Missing listing." };
  const { error } = await saveUserListing(listingId, { notes: notes || null });
  if (error) return { ok: false, message: `Couldn't save: ${error.message}` };
  refresh();
  return { ok: true, message: "Saved ✓" };
}

// ---------------------------------------------------------------------------
// Short-term terms from a listing card ("📞 Record short-term terms")
// Where the answer is saved:
//   listing has a vendor        → on the vendor: updates every listing from them
//   a company/landlord is named → that vendor (found by name or created), and the listing is linked to it
//   no name (anonymous post)    → on this listing only (short_term_quotes)
// A listing's own quote wins over its vendor's terms. None of this touches the shortlist.
// ---------------------------------------------------------------------------
const numberOrNull = (value) => {
  const s = String(value ?? "").replace(/[$,\s]/g, "");
  return s === "" ? null : Number(s);
};

export async function recordShortTermTerms(prevState, formData) {
  const userId = await currentUserId();
  const get = (key) => String(formData.get(key) ?? "").trim();
  const listingId = get("listing_id");
  let vendorId = get("vendor_id");
  const vendorName = get("vendor_name");
  const policy = policyByValue[get("short_term_policy")];
  const premium = numberOrNull(get("short_term_monthly_premium"));
  const fee = numberOrNull(get("short_term_flat_fee"));
  const minMonths = numberOrNull(get("min_lease_months"));
  const errors = {};

  if (!listingId) return { ok: false, errors, message: "Missing listing." };
  if (!policy || policy.value === "unknown") errors.short_term_policy = "Pick what they said.";
  if (premium !== null && (Number.isNaN(premium) || premium < 0)) errors.short_term_monthly_premium = "Enter $0 or more.";
  if (fee !== null && (Number.isNaN(fee) || fee < 0)) errors.short_term_flat_fee = "Enter $0 or more.";
  if (minMonths !== null && !(Number.isInteger(minMonths) && minMonths > 0)) errors.min_lease_months = "Whole months, 1 or more.";
  if (policy?.needsPremium && premium === null) errors.short_term_monthly_premium = "Required for this answer.";
  if (policy?.needsFee && fee === null) errors.short_term_flat_fee = "Required for this answer.";
  if (Object.keys(errors).length) return { ok: false, errors, message: "Please fix the highlighted fields." };

  // Only keep the amounts the chosen answer uses, so the data can't contradict itself
  const terms = {
    short_term_policy: policy.value,
    short_term_monthly_premium: policy.needsPremium ? premium : null,
    short_term_flat_fee: policy.needsFee ? fee : null,
    min_lease_months: minMonths,
    ...(get("phone") && { phone: get("phone") }),
    notes: get("notes") || null,
  };

  // Anonymous post, no name given: save for this listing only
  if (!vendorId && !vendorName) {
    const { error } = await db()
      .from("short_term_quotes")
      .upsert(
        { ...terms, listing_id: listingId, user_id: userId, quoted_at: new Date().toISOString() },
        { onConflict: "listing_id,user_id" }
      );
    if (error) return { ok: false, errors: {}, message: `Couldn't save: ${error.message}` };
    refresh();
    return { ok: true, errors: {}, message: "Saved for this listing ✓ Its total is updated." };
  }

  try {
    if (!vendorId) {
      vendorId = await vendorMatcher(db())(vendorName);
      if (!vendorId) return { ok: false, errors: { vendor_name: "That name doesn't look right." }, message: "" };
      const { error } = await db().from("listings").update({ vendor_id: vendorId }).eq("id", listingId);
      if (error) throw new Error(error.message);
    }
    const { error } = await db().from("vendors").update(terms).eq("id", vendorId);
    if (error) throw new Error(error.message);
    // The vendor's answer now covers this listing; drop any older listing-only answer so it can't override it
    await db().from("short_term_quotes").delete().eq("listing_id", listingId).eq("user_id", userId);
  } catch (e) {
    return { ok: false, errors: {}, message: `Couldn't save: ${e.message}` };
  }

  const { data: v } = await db().from("vendors").select("name").eq("id", vendorId).single();
  refresh();
  return { ok: true, errors: {}, message: `Saved for ${v?.name ?? vendorName} ✓ Totals updated for all of their listings.` };
}

// ---------------------------------------------------------------------------
// Your own numbers for a listing's cost breakdown (user_listings.*_override, migration 008).
// Blank = use what the listing says (or our estimate). "reset" clears them all.
// ---------------------------------------------------------------------------
const OVERRIDE_FIELDS = {
  rent_override: "Rent",
  utilities_monthly_override: "Utilities",
  move_in_fees_override: "Move-in fees",
  deposit_override: "Deposit",
};

export async function saveCostOverrides(prevState, formData) {
  const listingId = String(formData.get("listing_id") ?? "");
  if (!listingId) return { ok: false, errors: {}, message: "Missing listing." };
  const reset = formData.get("intent") === "reset";
  const fields = {};
  const errors = {};
  for (const key of Object.keys(OVERRIDE_FIELDS)) {
    const value = reset ? null : numberOrNull(formData.get(key));
    if (value !== null && (Number.isNaN(value) || value < 0)) errors[key] = "Enter $0 or more.";
    else if (key === "rent_override" && value === 0) errors[key] = "Rent must be more than $0.";
    fields[key] = value;
  }
  if (Object.keys(errors).length) return { ok: false, errors, message: "Please fix the highlighted fields." };

  const { error } = await saveUserListing(listingId, fields);
  if (error) {
    const hint = /override/.test(error.message) ? " (run migration 008 in Supabase first)" : "";
    return { ok: false, errors: {}, message: `Couldn't save: ${error.message}${hint}` };
  }
  refresh();
  return { ok: true, errors: {}, message: reset ? "Back to the listing's numbers ✓" : "Saved ✓ Total updated." };
}

// ---------------------------------------------------------------------------
// AI overview of a listing for a search: one OpenAI call, then cached in ai_summaries.
// Only runs when you click the button (it spends API money).
// ---------------------------------------------------------------------------
export async function makeOverview(listingId, searchId, redo = false) {
  const userId = await currentUserId();
  if (!listingId || !searchId) return { error: "Missing listing or search." };
  const { data: search } = await db()
    .from("searches")
    .select("id")
    .eq("id", searchId)
    .eq("user_id", userId)
    .maybeSingle();
  if (!search) return { error: "Search not found." };
  try {
    await getOverview(listingId, searchId, { redo, userId });
  } catch (e) {
    return { error: `Couldn't get an overview: ${e.message}` };
  }
  refresh();
  return { error: null };
}
