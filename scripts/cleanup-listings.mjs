// Keeps saved listings accurate.
//
//   1. Fix cities: re-derive each listing's city from its typed street address (instant, no web requests).
//   2. Hide repeat posts of the same unit (see lib/dedupe.js).
//   3. Find removed posts: open every active listing; Craigslist answers deleted/expired posts with
//      HTTP 404/410, and those are marked is_active = false. Rows are kept (not deleted) so their price
//      history survives and a re-crawl can't re-add a stale post; every page already hides inactive ones.
//
// Run:
//   npm run listings:cleanup                 # both steps (step 2 takes ~2s per listing)
//   npm run listings:cleanup -- --cities-only
import { createClient } from "@supabase/supabase-js";
import { cityFromAddress } from "../lib/address.js";
import { hideDuplicateListings } from "../lib/dedupe.js";

const USER_AGENT = "ApartmentFinder/0.1 (student class project; low-rate crawler)";
const DELAY_MS = 1500;
const citiesOnly = process.argv.includes("--cities-only");

if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.error("Missing Supabase env vars. Run through npm so .env.local is loaded.");
  process.exit(1);
}
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const { data: listings, error } = await supabase
  .from("listings")
  .select("id, url, city, address, is_active")
  .order("first_seen_at");
if (error) throw new Error(error.message);

// ---------------------------------------------------------------------------
// 1. Cities
// ---------------------------------------------------------------------------
const changes = {};
for (const l of listings) {
  const city = cityFromAddress(l.address);
  if (!city || city === l.city) continue;
  const { error: e } = await supabase.from("listings").update({ city }).eq("id", l.id);
  if (e) throw new Error(e.message);
  const key = `${l.city ?? "?"} → ${city}`;
  changes[key] = (changes[key] ?? 0) + 1;
}
const fixed = Object.values(changes).reduce((a, b) => a + b, 0);
console.log(`Cities: fixed ${fixed} listing(s)`);
for (const [k, n] of Object.entries(changes).sort((a, b) => b[1] - a[1])) console.log(`  ${n}  ${k}`);
if (citiesOnly) process.exit(0);

// ---------------------------------------------------------------------------
// 2. Repeat posts
// ---------------------------------------------------------------------------
console.log(`\nHid ${await hideDuplicateListings(supabase)} repeat post(s) of the same unit`);

// ---------------------------------------------------------------------------
// 3. Removed posts
// ---------------------------------------------------------------------------
const { data: stillActive, error: e2 } = await supabase.from("listings").select("id, url").eq("is_active", true).is("created_by", null).range(0, 9999); // not pasted ones (Facebook etc. block bots)
if (e2) throw new Error(e2.message);
const active = stillActive.filter((l) => l.url);
console.log(`\nChecking ${active.length} active listings for removed posts…`);
const counts = { live: 0, removed: 0, unsure: 0 };
for (const [i, l] of active.entries()) {
  if (i > 0) await sleep(DELAY_MS + Math.random() * 500);
  let status;
  try {
    status = (await fetch(l.url, { headers: { "User-Agent": USER_AGENT } })).status;
  } catch {
    status = "network error";
  }
  if (status === 404 || status === 410) {
    const { error: e } = await supabase.from("listings").update({ is_active: false }).eq("id", l.id);
    if (e) throw new Error(e.message);
    counts.removed++;
  } else if (status === 200) {
    await supabase.from("listings").update({ last_seen_at: new Date().toISOString() }).eq("id", l.id);
    counts.live++;
  } else {
    counts.unsure++; // leave it alone; try again next run
    console.log(`  [${i + 1}] HTTP ${status}, left as is: ${l.url}`);
  }
  if ((i + 1) % 50 === 0) console.log(`  ${i + 1}/${active.length} checked (${counts.removed} removed so far)`);
}
console.log(`\nDone: ${counts.live} still live, ${counts.removed} marked removed, ${counts.unsure} unsure`);
