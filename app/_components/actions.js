"use server";

import { refresh } from "next/cache";
import { db } from "@/lib/supabase";
import { DEFAULT_USER_ID } from "@/lib/constants";
import { geocode } from "@/lib/commute";
import { policyByValue } from "@/app/vendors/policies";
import { vendorMatcher } from "@/lib/vendors";

// NOTE: there are no logins yet (phase 1, run locally), so anyone who can reach the app can call
// these actions. Add an auth check here before the app is ever deployed publicly.

// ---------------------------------------------------------------------------
// Commute points of a search (on the results page)
// Drive times are filled in when the results page loads, behind the loading screen.
// ---------------------------------------------------------------------------
export async function addCommutePoint(prevState, formData) {
  const searchId = String(formData.get("search_id") ?? "");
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

  const { error } = await db().from("destinations").insert({
    user_id: DEFAULT_USER_ID,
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
  const id = String(formData.get("id") ?? "");
  // Its saved drive times go too (commutes rows cascade on delete)
  await db().from("destinations").delete().eq("id", id).eq("user_id", DEFAULT_USER_ID);
  refresh();
}

// ---------------------------------------------------------------------------
// Shortlist: your status and notes for each listing (user_listings table)
// ---------------------------------------------------------------------------
const STATUSES = ["new", "saved", "contacted", "rejected"];

// Upsert only touches the columns given, so changing the status keeps the notes and vice versa
async function saveUserListing(listingId, fields) {
  return db()
    .from("user_listings")
    .upsert({ user_id: DEFAULT_USER_ID, listing_id: listingId, ...fields }, { onConflict: "user_id,listing_id" });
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
        { ...terms, listing_id: listingId, user_id: DEFAULT_USER_ID, quoted_at: new Date().toISOString() },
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
    await db().from("short_term_quotes").delete().eq("listing_id", listingId).eq("user_id", DEFAULT_USER_ID);
  } catch (e) {
    return { ok: false, errors: {}, message: `Couldn't save: ${e.message}` };
  }

  const { data: v } = await db().from("vendors").select("name").eq("id", vendorId).single();
  refresh();
  return { ok: true, errors: {}, message: `Saved for ${v?.name ?? vendorName} ✓ Totals updated for all of their listings.` };
}
