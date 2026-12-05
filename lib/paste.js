// Pasted listings: someone copies a post from a site we don't crawl (Facebook Marketplace, KSL, a
// complex's website...) and the AI turns its text into a listings row. Same facts the crawlers and
// the enrich step fill in, read in one pass. Pasted listings belong to the person who pasted them
// (listings.created_by), so nobody else sees them.
//
//   readPastedPost(text, url)  → { facts, model }   facts follow SCHEMA below
//   sourceNameFor(url)         → the sources.name for the site the link points to
import "server-only";
import OpenAI from "openai";
import { AMENITY_OPTIONS } from "@/lib/search";

export const PASTE_MODEL = "gpt-5.4-mini";
export const MAX_PASTE_CHARS = 15000;

const nullable = (schema) => ({ anyOf: [schema, { type: "null" }] });
const oneOf = (...values) => nullable({ type: "string", enum: values });
const num = nullable({ type: "number" });

const FIELDS = {
  is_housing: { type: "boolean" },
  title: { type: "string" },
  base_rent: num,
  beds: num,
  baths: num,
  sqft: nullable({ type: "integer" }),
  address: nullable({ type: "string" }),
  city: nullable({ type: "string" }),
  available_date: nullable({ type: "string" }),
  amenities: { type: "array", items: { type: "string", enum: AMENITY_OPTIONS.map(([key]) => key) } },
  rental_type: oneOf("whole_unit", "private_room", "shared_room"),
  occupancy: oneOf("singles_only", "married_only", "anyone"),
  level: oneOf("basement", "ground", "upper"),
  utilities_type: oneOf("included", "flat", "variable"),
  utilities_monthly: num,
  utilities_included: {
    type: "array",
    items: { type: "string", enum: ["water", "sewer", "trash", "gas", "electric", "internet"] },
  },
  vendor_name: nullable({ type: "string" }),
  property_name: nullable({ type: "string" }),
  min_lease_months: nullable({ type: "integer" }),
  lease_months_offered: { type: "array", items: { type: "integer" } },
  short_term_notes: nullable({ type: "string" }),
  pets_allowed: nullable({ type: "boolean" }),
  furnished: nullable({ type: "boolean" }),
  fees: {
    type: "object",
    additionalProperties: false,
    properties: {
      application: num,
      application_fee_details: nullable({ type: "string" }),
      deposit: num,
      deposit_refundable_amount: num,
      pet_deposit: num,
      pet_rent_monthly: num,
    },
    required: ["application", "application_fee_details", "deposit", "deposit_refundable_amount", "pet_deposit", "pet_rent_monthly"],
  },
};
const SCHEMA = { type: "object", additionalProperties: false, properties: FIELDS, required: Object.keys(FIELDS) };

const INSTRUCTIONS = `You read a rental post that someone copied from a website (often Facebook Marketplace,
KSL Classifieds, or an apartment complex's site) and pull out its facts. The renters are looking in
Utah County, Utah. The text may include page clutter (menus, "Message seller", other listings); ignore it.
Use only what the post says or clearly implies. When unsure, use null. Never guess numbers.

is_housing: false if this is not a place to live (office, storage, parking, a for-sale home, or the text
  isn't a rental post at all); otherwise true.
title: a short plain title, e.g. "2 bd basement apartment in Orem" (use the post's own title if it has one).
base_rent: monthly rent in dollars for the whole unit (or per person for a room).
beds / baths: numbers (a studio is 0 beds). sqft: square feet.
address: the street address as written, including city and state if given; else null.
city: the Utah city name (e.g. "Provo", "American Fork"); else null.
available_date: YYYY-MM-DD if a move-in date is stated (assume the next such date from late 2026); else null.
amenities: only ones the post mentions.
rental_type: whole_unit = the renter gets the entire place; private_room = one bedroom in a shared unit;
  shared_room = sharing a bedroom.
occupancy: singles_only (single students/adults, men's/women's housing, roommate wanted),
  married_only (couples/families only), anyone (whole unit, no restriction stated).
level: basement (includes walkout/garden level), ground (main floor), upper (upstairs). null for a whole house.
utilities_type: included = rent covers utilities; flat = fixed monthly utility fee; variable = renter pays usage.
utilities_monthly: the flat fee or stated monthly utility amount; else null.
utilities_included: which utilities rent (or the flat fee) covers, if listed.
vendor_name: the property management company, or the apartment community name. null for a private
  individual landlord.
property_name: the apartment community name, if any.
min_lease_months / lease_months_offered: lease lengths in months ("month-to-month" -> [1]); [] if not stated.
short_term_notes: one short plain sentence (no quotation marks) on any short-term or flexible lease terms; else null.
pets_allowed / furnished: true/false only if stated; else null.
fees: application = the application fee amount; application_fee_details = how it's charged as written
  (e.g. "$40 per adult"); deposit = security deposit; deposit_refundable_amount = the refundable part
  if stated; pet_deposit; pet_rent_monthly. null when not stated.`;

export async function readPastedPost(text, url) {
  const res = await new OpenAI().chat.completions.create({
    model: PASTE_MODEL,
    reasoning_effort: "low",
    messages: [
      { role: "system", content: INSTRUCTIONS },
      { role: "user", content: `${url ? `Link: ${url}\n` : ""}Post:\n${text.slice(0, MAX_PASTE_CHARS)}` },
    ],
    response_format: { type: "json_schema", json_schema: { name: "pasted_listing", strict: true, schema: SCHEMA } },
  });
  const msg = res.choices[0].message;
  if (msg.refusal) throw new Error(`the AI wouldn't read it (${msg.refusal})`);
  const facts = JSON.parse(msg.content);

  // Same after-the-fact rules as the enrich step
  if (facts.rental_type === "private_room" || facts.rental_type === "shared_room") facts.occupancy ??= "singles_only";
  facts.short_term_notes = facts.short_term_notes?.replace(/^["'“”]+|["'“”]+$/g, "").trim() || null;
  if (facts.available_date && !/^\d{4}-\d{2}-\d{2}$/.test(facts.available_date)) facts.available_date = null;
  for (const k of ["base_rent", "beds", "baths", "sqft", "utilities_monthly"]) {
    if (facts[k] != null && !(facts[k] >= 0)) facts[k] = null;
  }
  // Keep only the fees the post gave
  facts.fees = Object.fromEntries(Object.entries(facts.fees).filter(([, v]) => v != null && v !== ""));
  return { facts, model: PASTE_MODEL };
}

// Which site a pasted link is from (names match rows in the sources table)
export function sourceNameFor(url) {
  const host = (() => {
    try {
      return new URL(url).hostname.toLowerCase();
    } catch {
      return "";
    }
  })();
  if (/(^|\.)facebook\.com$|(^|\.)fb\.com$/.test(host)) return "Facebook Marketplace";
  if (/(^|\.)ksl\.com$/.test(host)) return "KSL Classifieds";
  if (/(^|\.)craigslist\.org$/.test(host)) return "Craigslist Provo/Orem";
  if (/(^|\.)rentler\.com$/.test(host)) return "Rentler";
  return "Manual paste";
}
