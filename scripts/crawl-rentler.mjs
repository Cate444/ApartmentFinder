// Crawls Rentler (rentler.com) city pages for Utah County and saves listings to Supabase.
//
// Run:
//   npm run crawl:rentler                                  # save up to 20 NEW listings
//   npm run crawl:rentler -- --limit 200                   # save up to 200 new listings
//   npm run crawl:rentler -- --cities vineyard,lehi        # only these cities (Rentler's URL names)
//   npm run crawl:rentler -- --dry-run --limit 3           # print what would be saved; no database
//
// How it works
//   1. For each city, page through /places-for-rent/ut/<city>?page=N (24 listings per page).
//      The cards give the URL and price. A listing near a city line can show up under two cities;
//      it is only counted once.
//   2. Listings we already have: refresh last_seen_at and price from the cards (no extra requests).
//   3. New listings: open each one (waiting ~3s between requests). Rentler embeds clean structured
//      data (price, beds, baths, sqft, address, coordinates) plus a "Policies & fees" block with
//      lease length, deposit, pets, and which utilities the renter pays.
//
// robots.txt: Rentler disallows search URLs with filters like ?location= or ?minprice=. This only uses
// the plain city pages and ?page=, which are allowed.
//
// The full description plus the policy/utility/contact details go in raw_text, so `npm run enrich`
// can pick out the vendor, utilities type, and lease terms the same way it does for Craigslist.
import * as cheerio from "cheerio";
import { createClient } from "@supabase/supabase-js";
import { cityFromAddress } from "../lib/address.js";
import { hideDuplicateListings } from "../lib/dedupe.js";

const BASE_URL = "https://www.rentler.com";
const SOURCE_NAME = "Rentler";
const USER_AGENT = "ApartmentFinder/0.1 (student class project; low-rate crawler)";
const DELAY_MS = 3000;
const MAX_PAGES_PER_CITY = 20;

// Utah County cities, as Rentler writes them in URLs
const DEFAULT_CITIES = [
  "provo", "orem", "vineyard", "lehi", "american-fork", "pleasant-grove", "lindon", "cedar-hills",
  "highland", "alpine", "saratoga-springs", "eagle-mountain", "springville", "mapleton",
  "spanish-fork", "salem", "payson",
];

// ---------------------------------------------------------------------------
// Command-line options
// ---------------------------------------------------------------------------
const args = process.argv.slice(2);
const opt = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const dryRun = args.includes("--dry-run");
const limit = opt("--limit") ? Number(opt("--limit")) : 20;
const cities = opt("--cities") ? opt("--cities").split(",").map((c) => c.trim().toLowerCase()) : DEFAULT_CITIES;
if (!Number.isInteger(limit) || limit < 1) {
  console.error("--limit must be a positive whole number");
  process.exit(1);
}

// ---------------------------------------------------------------------------
// Fetching
// ---------------------------------------------------------------------------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pause = () => sleep(DELAY_MS + Math.random() * 1000);

async function fetchHtml(url) {
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.text();
}

// ---------------------------------------------------------------------------
// Parsing
// ---------------------------------------------------------------------------
const toNumber = (text) => {
  const n = Number(String(text ?? "").replace(/[^0-9.-]/g, ""));
  return text != null && String(text).match(/\d/) && Number.isFinite(n) ? n : null;
};
const clean = (text) => (text ?? "").replace(/\s+/g, " ").trim();
// The number at the end of a listing URL is Rentler's listing id
const listingId = (url) => url.match(/\/(\d+)\/?$/)?.[1] ?? null;

function parseSearchPage(html) {
  const $ = cheerio.load(html);
  const results = [];
  $('[data-testid="listings-card"]').each((_, card) => {
    const href = $(card).find("a[href]").first().attr("href");
    if (!href || !listingId(href)) return;
    results.push({
      url: new URL(href, BASE_URL).href,
      id: listingId(href),
      price: toNumber($(card).find("a p").first().text()),
    });
  });
  const total = toNumber(html.match(/([\d,]+) results/)?.[1]);
  return { results, total };
}

// Rentler amenity names ("Washer & dryer: In unit", "Parking: Garage", "Dishwasher") → our keys
const AMENITIES = [
  [/washer & dryer: in unit/i, "in_unit_laundry"],
  [/washer & dryer: hookups/i, "wd_hookups"],
  [/washer & dryer: (shared|on site|in building|coin)/i, "laundry_on_site"],
  [/parking: .*garage/i, "garage"],
  [/^parking: (?!none|street)/i, "parking"],
  [/^air conditioning: (?!none)/i, "air_conditioning"],
  [/dishwasher/i, "dishwasher"],
  [/\bpool\b/i, "pool"],
  [/\b(gym|fitness)\b/i, "gym"],
  [/hot ?tub|jacuzzi|\bspa\b/i, "hot_tub"],
  [/\b(balcony|patio|deck)\b/i, "balcony_patio"],
  [/ev charg/i, "ev_charging"],
  [/wheelchair/i, "wheelchair_accessible"],
];
// Same keyword checks as the Craigslist crawler, for amenities only mentioned in the description
const TEXT_AMENITIES = [
  [/\b(gym|fitness (center|room))\b/i, "gym"],
  [/\bpool\b/i, "pool"],
  [/\bhot ?tub|jacuzzi/i, "hot_tub"],
  [/\bdishwasher\b/i, "dishwasher"],
  [/\bbalcony|\bpatio\b/i, "balcony_patio"],
];
// Rentler utility names → our utilities_included keys
const UTILITIES = { water: "water", sewer: "sewer", garbage: "trash", gas: "gas", electric: "electric", internet: "internet" };

// "6 - 14 Months" → {min: 6, max: 14}; "12 Months" → {min: 12, max: 12}; "Contact for details" → null
function parseLeaseLength(text) {
  const m = String(text ?? "").match(/(\d+)\s*(?:-\s*(\d+))?\s*month/i);
  if (!m) return /month[- ]to[- ]month/i.test(text ?? "") ? { min: 1, max: null } : null;
  return { min: Number(m[1]), max: Number(m[2] ?? m[1]) };
}

// Rentler's category ("Apartment", "House", "In-law/Basement", "Room"...) → our rental_type and level
function fromCategory(category) {
  const c = String(category ?? "").toLowerCase();
  if (/room/.test(c)) return { rental_type: "private_room", level: null };
  if (/basement|in-law/.test(c)) return { rental_type: "whole_unit", level: "basement" };
  if (/sublease/.test(c) || !c) return { rental_type: null, level: null }; // could be a room or a whole unit
  return { rental_type: "whole_unit", level: null };
}

function parseListingPage(html, url) {
  const $ = cheerio.load(html);

  // The RealEstateListing block Rentler embeds for search engines
  let ld = null;
  $('script[type="application/ld+json"]').each((_, s) => {
    try {
      const j = JSON.parse($(s).html());
      for (const g of j["@graph"] ?? [j]) if (g.offers?.itemOffered) ld = g;
    } catch {
      /* ignore malformed blocks */
    }
  });
  if (!ld) throw new Error("no listing data on page (layout changed?)");
  const offer = ld.offers;
  const unit = offer.itemOffered;
  const addr = unit.address ?? {};

  // "Policies & fees": label → value, plus the free-text notes under each item
  const policies = {};
  const policyNotes = [];
  $('[data-testid="listing-view-policies-fees"] p').each((_, p) => {
    const spans = $(p).children("span");
    const label = clean(spans.first().text()).replace(/:$/, "");
    if (spans.length >= 2 && label) policies[label.toLowerCase()] = clean(spans.eq(1).text());
    else if (clean($(p).text())) policyNotes.push(clean($(p).text()));
  });

  // "Utilities": groups like "Renter pays", "Included", "Contact for details"
  const utilityGroups = {};
  $('[data-testid="listing-view-utilities"] h3').each((_, h) => {
    utilityGroups[clean($(h).text())] = $(h).next("ul").find("li").map((_, li) => clean($(li).text())).get();
  });
  const included = Object.entries(utilityGroups)
    .filter(([group]) => /included|owner|landlord/i.test(group))
    .flatMap(([, items]) => items.map((i) => UTILITIES[i.toLowerCase()]).filter(Boolean));

  const amenityNames = [
    ...new Set(
      $('[data-testid^="listing-view-amenities"] li').map((_, li) => clean($(li).text())).get().filter(Boolean)
    ),
  ];
  const contact = $('[data-testid="listing-view-contact"]');
  // Complexes often list the contact as just "Leasing"; that isn't a company name, so drop it
  const rawContact = clean(contact.find("p").first().text());
  const contactName = /^(the )?(leasing|leasing office|office|manager|property manager|owner|landlord)$/i.test(rawContact)
    ? null
    : rawContact || null;
  const contactPhone = clean(contact.find('a[href^="tel:"]').first().text()) || null;

  const description = String(ld.description ?? "").replace(/\n{3,}/g, "\n\n").trim();
  const title = clean($("title").text()).replace(/\s*\|\s*Rentler\s*$/i, "") || ld.name || null;
  const allText = `${title ?? ""}\n${description}`;

  const amenities = new Set();
  for (const [re, key] of AMENITIES) if (amenityNames.some((a) => re.test(a))) amenities.add(key);
  for (const [re, key] of TEXT_AMENITIES) if (re.test(allText)) amenities.add(key);

  const lease = parseLeaseLength(policies["lease length"]);
  const monthToMonth = policyNotes.some((n) => /month[- ]to[- ]month/i.test(n));
  const lease_terms = {};
  if (lease) {
    lease_terms.min_months = lease.min;
    if (lease.max) lease_terms.max_months = lease.max;
  }
  if (monthToMonth) lease_terms.month_to_month_after_lease = true;

  const fees = {};
  const money = (label) => toNumber(policies[label]?.match(/\$[\d,.]+/)?.[0]);
  if (money("security deposit") != null) fees.deposit = money("security deposit");
  if (money("amount refundable") != null) fees.deposit_refundable_amount = money("amount refundable");
  if (money("application fee") != null) fees.application = money("application fee");
  if (money("monthly pet fee") != null) fees.pet_rent_monthly = money("monthly pet fee");
  if (money("pet deposit") != null) fees.pet_deposit = money("pet deposit");

  const pets = (policies.pets ?? "").toLowerCase();
  const furnished = amenityNames.some((a) => /^furnished/i.test(a)) || /\bfully furnished\b/i.test(allText);

  // "Available now" listings carry an old start date; treat anything in the past as today
  const today = new Date().toISOString().slice(0, 10);
  const availableDate = offer.availabilityStarts ? (offer.availabilityStarts < today ? today : offer.availabilityStarts) : null;

  // Everything the AI enrich step should read, in plain text
  const details = [
    `Category: ${unit.accommodationCategory ?? "?"}`,
    contactName && `Listed by: ${contactName}`,
    contactPhone && `Contact phone: ${contactPhone}`,
    ...Object.entries(policies).map(([k, v]) => `${k[0].toUpperCase()}${k.slice(1)}: ${v}`),
    ...policyNotes,
    ...Object.entries(utilityGroups).map(([group, items]) => `Utilities, ${group.toLowerCase()}: ${items.join(", ")}`),
    amenityNames.length && `Amenities: ${amenityNames.join(", ")}`,
  ].filter(Boolean);

  const street = addr.streetAddress ? [addr.streetAddress, addr.addressLocality].filter(Boolean).join(", ") : null;
  const { rental_type, level } = fromCategory(unit.accommodationCategory);

  return {
    row: {
      url,
      source_listing_id: listingId(url),
      title,
      description,
      raw_text: `${description}\n\nListing details (from Rentler):\n${details.join("\n")}`,
      address: street,
      // Rentler's city is the one typed in the address, so it is reliable
      city: addr.addressLocality || cityFromAddress(street),
      state: addr.addressRegion || "UT",
      lat: toNumber(unit.geo?.latitude),
      lng: toNumber(unit.geo?.longitude),
      base_rent: toNumber(offer.price),
      beds: toNumber(unit.numberOfBedrooms),
      baths: toNumber(unit.numberOfBathroomsTotal),
      sqft: toNumber(unit.floorSize?.value),
      furnished: furnished ? true : null,
      pets_allowed: /not allowed|no pets/.test(pets) ? false : /allowed/.test(pets) ? true : null,
      available_date: availableDate,
      amenities: [...amenities],
      utilities_included: included,
      lease_terms,
      fees,
      rental_type,
      level,
      // Per-room listings are singles housing; everything else is left for the AI step
      occupancy: rental_type === "private_room" ? "singles_only" : null,
      posted_at: ld.datePosted ?? null,
      last_seen_at: new Date().toISOString(),
      is_active: true,
    },
  };
}

// ---------------------------------------------------------------------------
// Database setup
// ---------------------------------------------------------------------------
let supabase = null;
let sourceId = null;
if (!dryRun) {
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error("Missing Supabase env vars. Run through npm so .env.local is loaded.");
    process.exit(1);
  }
  supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  // Add the Rentler row to sources the first time (same row as in seed.sql)
  const { data, error } = await supabase
    .from("sources")
    .upsert({ name: SOURCE_NAME, kind: "scraper", base_url: BASE_URL }, { onConflict: "name" })
    .select("id")
    .single();
  if (error) {
    console.error(`Can't find or create source "${SOURCE_NAME}": ${error.message}`);
    process.exit(1);
  }
  sourceId = data.id;
}

// ---------------------------------------------------------------------------
// 1. Collect listing URLs from every city's search pages
// ---------------------------------------------------------------------------
console.log(`Reading search pages for ${cities.length} cities${dryRun ? " (dry run: nothing will be saved)" : ""}…`);
const byId = new Map(); // Rentler listing id → {url, id, price}
let firstRequest = true;
for (const city of cities) {
  let found = 0;
  let total = null;
  for (let page = 1; page <= MAX_PAGES_PER_CITY; page++) {
    if (!firstRequest) await pause();
    firstRequest = false;
    const url = `${BASE_URL}/places-for-rent/ut/${city}${page > 1 ? `?page=${page}` : ""}`;
    let parsed;
    try {
      parsed = parseSearchPage(await fetchHtml(url));
    } catch (err) {
      console.log(`  ${city}: ${err.message}`);
      break;
    }
    total ??= parsed.total;
    for (const r of parsed.results) {
      if (!byId.has(r.id)) byId.set(r.id, r);
      found++;
    }
    // Stop after the last page (a short page, or we've seen as many as Rentler says it has)
    if (parsed.results.length < 24 || (total != null && found >= total)) break;
  }
  console.log(`  ${city}: ${found} listing(s)${total != null ? ` of ${total}` : ""}`);
}
const results = [...byId.values()];
console.log(`  ${results.length} unique listings in all\n`);

// ---------------------------------------------------------------------------
// 2. Refresh listings we already have, using only the search cards
// ---------------------------------------------------------------------------
const known = new Map(); // Rentler id → {id, base_rent}
if (!dryRun) {
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("listings")
      .select("id, source_listing_id, base_rent")
      .eq("source_id", sourceId)
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    for (const l of data) if (byId.has(l.source_listing_id)) known.set(l.source_listing_id, l);
    if (data.length < 1000) break;
  }

  if (known.size) {
    const now = new Date().toISOString();
    const ids = [...known.values()].map((l) => l.id);
    for (let i = 0; i < ids.length; i += 100) {
      const { error } = await supabase
        .from("listings")
        .update({ last_seen_at: now, is_active: true })
        .in("id", ids.slice(i, i + 100));
      if (error) throw new Error(error.message);
    }
    let priceChanges = 0;
    for (const r of results) {
      const old = known.get(r.id);
      if (!old || r.price == null || Number(old.base_rent) === r.price) continue;
      await supabase.from("listings").update({ base_rent: r.price }).eq("id", old.id);
      await supabase.from("price_snapshots").insert({ listing_id: old.id, rent: r.price });
      priceChanges++;
    }
    console.log(`${known.size} already saved (refreshed), ${priceChanges} price changes`);
  }
}

// ---------------------------------------------------------------------------
// 3. Open and save new listings
// ---------------------------------------------------------------------------
const fresh = results.filter((r) => !known.has(r.id));
const toFetch = fresh.slice(0, limit);
console.log(`${fresh.length} new; opening ${toFetch.length} (limit ${limit})\n`);

const counts = { saved: 0, failed: 0 };
for (const [i, r] of toFetch.entries()) {
  await pause();
  const tag = `[${i + 1}/${toFetch.length}]`;
  try {
    const { row } = parseListingPage(await fetchHtml(r.url), r.url);
    row.base_rent ??= r.price;
    const leaseText = row.lease_terms.min_months ? ` · lease ${row.lease_terms.min_months}+ mo` : "";
    const summary = `$${row.base_rent ?? "?"} · ${row.beds ?? "?"}bd/${row.baths ?? "?"}ba · ${row.city ?? "?"}${
      row.rental_type && row.rental_type !== "whole_unit" ? ` · ${row.rental_type}` : ""
    }${leaseText} · ${row.title}`;

    if (dryRun) {
      console.log(`${tag} ${summary}`);
      const { description, raw_text, ...shown } = row;
      console.log({ ...shown, raw_text: `…${raw_text.slice(description.length, description.length + 700)}` }, "\n");
      counts.saved++;
      continue;
    }

    const { data, error } = await supabase
      .from("listings")
      .upsert({ ...row, source_id: sourceId }, { onConflict: "source_id,source_listing_id" })
      .select("id")
      .single();
    if (error) throw new Error(error.message);
    if (row.base_rent != null) {
      await supabase.from("price_snapshots").insert({ listing_id: data.id, rent: row.base_rent });
    }
    console.log(`${tag} saved ${summary}`);
    counts.saved++;
  } catch (err) {
    console.log(`${tag} FAILED ${r.url}: ${err.message}`);
    counts.failed++;
  }
}

if (!dryRun) {
  await supabase.from("sources").update({ last_run_at: new Date().toISOString() }).eq("id", sourceId);
  // Complexes often post the same floor plan many times
  console.log(`Hid ${await hideDuplicateListings(supabase)} repeat post(s) of the same unit`);
}
console.log(`\nDone: ${counts.saved} ${dryRun ? "parsed" : "saved"}, ${counts.failed} failed`);
