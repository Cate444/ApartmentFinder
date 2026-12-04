// AI overview of one listing for one search: pros, cons, and estimates for the costs the post
// doesn't state. Cached in ai_summaries (one row per listing + search), so each costs one API call.
//
//   getOverview(listingId, searchId, { redo, userId })  → the ai_summaries row (made now if missing or redo)
import "server-only";
import OpenAI from "openai";
import { db } from "@/lib/supabase";
import { stayCost } from "@/lib/cost";
import { criteriaFrom, describeCriteria, amenityLabel } from "@/lib/search";

export const OVERVIEW_MODEL = "gpt-5.4-mini";
const MAX_DESCRIPTION_CHARS = 6000;

// ---------------------------------------------------------------------------
// What we ask the model for (Structured Outputs guarantees this exact shape)
// ---------------------------------------------------------------------------
const estimate = {
  type: "object",
  additionalProperties: false,
  properties: {
    low: { type: "number" },
    high: { type: "number" },
    stated: { type: "boolean" }, // true = the listing says it; false = our estimate
    reason: { type: "string" },
  },
  required: ["low", "high", "stated", "reason"],
};

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    pros: { type: "array", items: { type: "string" } },
    cons: { type: "array", items: { type: "string" } },
    estimated_costs: {
      type: "object",
      additionalProperties: false,
      properties: {
        utilities_monthly: estimate,
        parking_monthly: estimate,
        move_in_fees: estimate, // application + admin + non-refundable deposits, one time
        refundable_deposit: estimate,
      },
      required: ["utilities_monthly", "parking_monthly", "move_in_fees", "refundable_deposit"],
    },
  },
  required: ["pros", "cons", "estimated_costs"],
};

const INSTRUCTIONS = `You help a newly married couple find a place to rent for a SHORT stay (a few months)
in Utah County, Utah. You get one rental listing and the couple's search criteria. Write a short,
honest overview for them.

pros / cons: 2-4 each, most important first. Each under 15 words, plain language, specific to THIS
  listing and THESE criteria (budget, commute times, stay length, nice-to-haves, pets, furnished).
  Short-lease friendliness matters a lot: a 12-month-only lease is a major con; month-to-month or
  flexible terms are a major pro. Point out red flags (vague details, students-only, scam signs,
  a price far below similar places). Don't invent facts the listing doesn't support.
estimated_costs: monthly or one-time dollar ranges for costs beyond rent.
  - If the listing states an amount, use it (low = high) and set stated = true.
  - Otherwise estimate for Utah County in 2026 and set stated = false. Typical: utilities
    $100-250/mo depending on size and season (0 if included); parking often $0 for houses and
    $0-75/mo in complexes; move-in fees for BOTH adults (application ~$35-60 per adult, so double any
    per-adult fee; admin $0-250, non-refundable
    cleaning/pet fees) are one-time; refundable deposit is often about one month's rent.
  - reason: under 12 words.`;

// ---------------------------------------------------------------------------
// Gather everything the model should know
// ---------------------------------------------------------------------------
async function loadContext(listingId, searchId, userId) {
  const [listingRes, searchRes, quoteRes, commuteRes] = await Promise.all([
    db()
      .from("listings")
      .select(
        "id, title, base_rent, beds, baths, city, address, level, furnished, pets_allowed, amenities, available_date, rental_type, occupancy, utilities_type, utilities_monthly, utilities_included, lease_terms, fees, description, raw_text, vendor:vendors(name, short_term_policy, short_term_monthly_premium, short_term_flat_fee, min_lease_months)"
      )
      .eq("id", listingId)
      .single(),
    db().from("searches").select("*, destinations(id, label)").eq("id", searchId).single(),
    db().from("short_term_quotes").select("*").eq("listing_id", listingId).eq("user_id", userId).maybeSingle(),
    db().from("commutes").select("destination_id, minutes").eq("listing_id", listingId),
  ]);
  const error = listingRes.error ?? searchRes.error ?? quoteRes.error ?? commuteRes.error;
  if (error) throw new Error(error.message);
  return { listing: listingRes.data, search: searchRes.data, quote: quoteRes.data, commutes: commuteRes.data };
}

function prompt({ listing: l, search, quote, commutes }) {
  const c = criteriaFrom(search);
  const vendor = l.vendor;
  const terms = quote ?? (vendor && vendor.short_term_policy !== "unknown" ? vendor : null);
  const cost = stayCost(l, terms, c.months);
  const minutes = new Map(commutes.map((x) => [x.destination_id, x.minutes]));
  const drives = (search.destinations ?? [])
    .map((p) => `${p.label}: ${minutes.has(p.id) ? `${minutes.get(p.id)} min` : "unknown"}`)
    .join(", ");
  const lt = l.lease_terms ?? {};

  return [
    "## Search criteria",
    ...describeCriteria(search, search.destinations ?? []).map(([k, v]) => `- ${k}: ${v}`),
    "",
    "## Listing",
    `Title: ${l.title ?? ""}`,
    `Rent: ${l.base_rent != null ? `$${l.base_rent}/mo` : "unknown"} · ${l.beds ?? "?"} bd / ${l.baths ?? "?"} ba · ${l.city ?? "?"}`,
    `Address: ${l.address ?? "not given"}`,
    `Level: ${l.level ?? "not stated"} · Furnished: ${l.furnished ?? "not stated"} · Pets allowed: ${l.pets_allowed ?? "not stated"}`,
    `Available: ${l.available_date ?? "not stated"} · Type: ${l.rental_type ?? "?"} · Who can rent: ${l.occupancy ?? "?"}`,
    `Amenities mentioned: ${(l.amenities ?? []).map((a) => amenityLabel[a] ?? a).join(", ") || "none"}`,
    `Utilities: ${l.utilities_type ?? "not stated"}${l.utilities_monthly != null ? ` ($${l.utilities_monthly}/mo)` : ""}${l.utilities_included?.length ? `; covers ${l.utilities_included.join(", ")}` : ""}`,
    `Lease lengths offered: ${lt.lengths_offered?.length ? lt.lengths_offered.join(", ") + " months" : "not stated"}${lt.short_term_notes ? `; ${lt.short_term_notes}` : ""}`,
    `Fees posted: ${Object.keys(l.fees ?? {}).length ? JSON.stringify(l.fees) : "none in the structured data (check the description)"}`,
    `Landlord / manager: ${vendor?.name ?? "private, not named"}`,
    `What the landlord told us about short leases: ${
      terms
        ? `${terms.short_term_policy}${terms.short_term_monthly_premium != null ? `, +$${terms.short_term_monthly_premium}/mo` : ""}${terms.short_term_flat_fee != null ? `, $${terms.short_term_flat_fee} flat fee` : ""}`
        : "not asked yet"
    }`,
    `Drive times: ${drives || "no commute points"}`,
    `Our total for the stay: ${cost.total != null ? `$${Math.round(cost.total)} for ${c.months} months` : cost.status === "refuses" ? "no short lease offered" : "unknown"}`,
    "",
    "Description:",
    (l.raw_text ?? l.description ?? "").slice(0, MAX_DESCRIPTION_CHARS),
  ].join("\n");
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
// userId: whose short-term quotes to use (the search's owner)
export async function getOverview(listingId, searchId, { redo = false, userId } = {}) {
  if (!redo) {
    const { data } = await db()
      .from("ai_summaries")
      .select("*")
      .eq("listing_id", listingId)
      .eq("search_id", searchId)
      .maybeSingle();
    if (data) return data;
  }

  const ctx = await loadContext(listingId, searchId, userId);
  const res = await new OpenAI().chat.completions.create({
    model: OVERVIEW_MODEL,
    reasoning_effort: "low",
    messages: [
      { role: "system", content: INSTRUCTIONS },
      { role: "user", content: prompt(ctx) },
    ],
    response_format: { type: "json_schema", json_schema: { name: "listing_overview", strict: true, schema: SCHEMA } },
  });
  const msg = res.choices[0].message;
  if (msg.refusal) throw new Error(`The AI declined: ${msg.refusal}`);
  const o = JSON.parse(msg.content);

  const { data, error } = await db()
    .from("ai_summaries")
    .upsert(
      {
        listing_id: listingId,
        search_id: searchId,
        pros: o.pros.slice(0, 4),
        cons: o.cons.slice(0, 4),
        estimated_costs: o.estimated_costs,
        model: OVERVIEW_MODEL,
        created_at: new Date().toISOString(),
      },
      { onConflict: "listing_id,search_id" }
    )
    .select()
    .single();
  if (error) throw new Error(error.message);
  return data;
}
