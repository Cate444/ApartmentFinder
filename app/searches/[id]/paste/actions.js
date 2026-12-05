"use server";

import { redirect } from "next/navigation";
import { db } from "@/lib/supabase";
import { currentUserId } from "@/lib/auth";
import { geocode } from "@/lib/commute";
import { cityFromAddress } from "@/lib/address";
import { CITY_OPTIONS } from "@/lib/search";
import { vendorMatcher } from "@/lib/vendors";
import { readPastedPost, sourceNameFor, MAX_PASTE_CHARS } from "@/lib/paste";

const MIN_PASTE_CHARS = 40;

// "Paste a listing": read the post with the AI, save it as a listing only you can see, put it on
// your Saved page, and open its page (in this search, so the total and drive times follow it).
export async function pasteListing(prevState, formData) {
  const userId = await currentUserId();
  const searchId = String(formData.get("search_id") ?? "");
  const text = String(formData.get("text") ?? "").trim();
  const rawUrl = String(formData.get("url") ?? "").trim();
  const back = { text, url: rawUrl };

  // Check the form
  const errors = {};
  if (text.length < MIN_PASTE_CHARS) errors.text = "Paste the whole post: the title, price, and description.";
  else if (text.length > MAX_PASTE_CHARS) errors.text = `That's too long (${text.length.toLocaleString()} characters). Paste just the one post.`;
  let url = null;
  if (rawUrl) {
    try {
      const u = new URL(/^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`);
      if (!u.hostname.includes(".")) throw new Error();
      url = u.toString();
    } catch {
      errors.url = "That doesn't look like a web link. Leave it blank if you don't have one.";
    }
  }
  if (Object.keys(errors).length) return { ok: false, errors, ...back };

  const { data: search } = await db().from("searches").select("id").eq("id", searchId).eq("user_id", userId).maybeSingle();
  if (!search) return { ok: false, message: "Search not found.", ...back };

  // Already have it? (crawled, or you pasted it before) Open that one instead of adding a copy
  if (url) {
    const { data: existing } = await db()
      .from("listings")
      .select("id, created_by")
      .eq("url", url)
      .maybeSingle();
    if (existing && (existing.created_by == null || existing.created_by === userId)) {
      await saveForUser(userId, existing.id);
      redirect(`/searches/${searchId}/listing/${existing.id}?added=already`);
    }
    if (existing) url = null; // someone else pasted the same link; theirs stays private, so keep yours without it
  }

  // Read the post
  let facts, model;
  try {
    ({ facts, model } = await readPastedPost(text, url));
  } catch (e) {
    return { ok: false, message: `Couldn't read the post: ${e.message}. Try again in a moment.`, ...back };
  }
  if (!facts.is_housing) {
    return { ok: false, message: "That doesn't look like a place for rent. Check that you copied the rental post.", ...back };
  }

  // Put it on the map so drive times work: the street address if there is one, else the city's center
  const knownCity = (name) => CITY_OPTIONS.find((c) => c.toLowerCase() === String(name ?? "").trim().toLowerCase()) ?? null;
  let city = knownCity(cityFromAddress(facts.address)) ?? knownCity(facts.city) ?? facts.city ?? null;
  let place = null;
  const where = facts.address && /\d/.test(facts.address) ? `${facts.address}${/\b(UT|Utah)\b/i.test(facts.address) ? "" : ", UT"}` : city ? `${city}, UT` : null;
  if (where) {
    try {
      place = await geocode(where);
    } catch {
      // No map point: the listing still saves, just without drive times
    }
  }
  city ??= knownCity(place?.city) ?? place?.city ?? null;

  // The site the link is from, else "Manual paste"
  const { data: sources } = await db().from("sources").select("id, name").in("name", [sourceNameFor(url), "Manual paste"]);
  const sourceId = ((sources ?? []).find((s) => s.name !== "Manual paste") ?? sources?.[0])?.id;
  if (!sourceId) return { ok: false, message: "No \"Manual paste\" row in the sources table.", ...back };

  let vendorId = null;
  try {
    vendorId = await vendorMatcher(db())(facts.vendor_name);
  } catch {
    // Not worth failing the paste over; short-term terms can still be recorded on the listing
  }

  const { data: listing, error } = await db()
    .from("listings")
    .insert({
      source_id: sourceId,
      created_by: userId,
      url,
      title: facts.title?.trim() || "Pasted listing",
      description: text,
      raw_text: text,
      property_name: facts.property_name,
      address: facts.address,
      city,
      lat: place?.lat ?? null,
      lng: place?.lng ?? null,
      base_rent: facts.base_rent,
      beds: facts.beds,
      baths: facts.baths,
      sqft: facts.sqft,
      furnished: facts.furnished,
      pets_allowed: facts.pets_allowed,
      available_date: facts.available_date,
      amenities: facts.amenities,
      utilities_included: facts.utilities_included,
      lease_terms: {
        min_months: facts.min_lease_months,
        lengths_offered: facts.lease_months_offered,
        short_term_notes: facts.short_term_notes,
      },
      fees: facts.fees,
      is_housing: true,
      rental_type: facts.rental_type,
      occupancy: facts.occupancy,
      level: facts.level,
      utilities_type: facts.utilities_type,
      utilities_monthly: facts.utilities_monthly,
      vendor_id: vendorId,
      ai_extracted_at: new Date().toISOString(),
      ai_model: model,
    })
    .select("id")
    .single();
  if (error) return { ok: false, message: `Couldn't save the listing: ${error.message}`, ...back };
  if (facts.base_rent) await db().from("price_snapshots").insert({ listing_id: listing.id, rent: facts.base_rent });

  await saveForUser(userId, listing.id);
  redirect(`/searches/${searchId}/listing/${listing.id}?added=new`);
}

// Pasting something means you're interested: it goes on your Saved page (keeps any notes you had)
async function saveForUser(userId, listingId) {
  await db().from("user_listings").upsert({ user_id: userId, listing_id: listingId, status: "saved" }, { onConflict: "user_id,listing_id" });
}
