// Gives a vendor to listings that have none but do name who posted them ("Listed by: …" from the
// Rentler crawler, usually a private landlord). Matches existing vendors by name (lib/vendors.js),
// otherwise creates one, and fills in the vendor's phone from the listing if it has none.
// New crawls don't need this: the enrich step does the same fallback.
//
// Run:
//   npm run vendors:attach -- --dry-run     # show what would change
//   npm run vendors:attach
import { createClient } from "@supabase/supabase-js";
import { vendorMatcher, listedBy } from "../lib/vendors.js";

const dryRun = process.argv.includes("--dry-run");
if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
  console.error("Missing Supabase env vars. Run through npm so .env.local is loaded.");
  process.exit(1);
}
const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

const { data: listings, error } = await supabase
  .from("listings")
  .select("id, title, raw_text")
  .is("vendor_id", null)
  .like("raw_text", "%Listed by: %")
  .range(0, 9999);
if (error) throw new Error(error.message);

const { data: before } = await supabase.from("vendors").select("id, phone");
const knownIds = new Set(before.map((v) => v.id));
const phoneOf = new Map(before.map((v) => [v.id, v.phone]));
const findOrCreate = vendorMatcher(supabase);

console.log(`${listings.length} listings without a vendor name a "Listed by" contact${dryRun ? " (dry run)" : ""}`);
const counts = { linked: 0, newVendors: new Set(), phones: 0 };
for (const l of listings) {
  const { name, phone } = listedBy(l.raw_text);
  if (!name) continue;
  if (dryRun) {
    console.log(`  ${name}${phone ? ` (${phone})` : ""} ← ${l.title}`);
    counts.linked++;
    continue;
  }
  const vendorId = await findOrCreate(name);
  if (!vendorId) continue;
  if (!knownIds.has(vendorId)) counts.newVendors.add(vendorId);
  const { error: e1 } = await supabase.from("listings").update({ vendor_id: vendorId }).eq("id", l.id);
  if (e1) throw new Error(e1.message);
  counts.linked++;
  if (phone && !phoneOf.get(vendorId)) {
    const { error: e2 } = await supabase.from("vendors").update({ phone }).eq("id", vendorId);
    if (e2) throw new Error(e2.message);
    phoneOf.set(vendorId, phone);
    counts.phones++;
  }
}
console.log(
  dryRun
    ? `\nWould link ${counts.linked} listings.`
    : `\nLinked ${counts.linked} listings · ${counts.newVendors.size} new vendors · ${counts.phones} phone numbers added`
);
