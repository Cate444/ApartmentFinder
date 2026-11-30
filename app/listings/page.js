import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { db } from "@/lib/supabase";
import { stayCost, sampleTerms } from "@/lib/cost";
import { fillMissingCommutes } from "@/lib/commute";
import { DEFAULT_USER_ID } from "@/lib/constants";
import CityChart from "./city-chart";
import CommutePoints from "./commute-points";

export const metadata = { title: "Listings · ApartmentFinder" };

const PAGE_SIZE = 50;
const money = (n) => (n == null ? "?" : `$${Math.round(Number(n)).toLocaleString()}`);
const isCoupleFriendly = (l) =>
  l.is_housing !== false &&
  l.rental_type !== "private_room" &&
  l.rental_type !== "shared_room" &&
  l.occupancy !== "singles_only";

// True when no limits are set, or the value is known and within them
const inRange = (value, min, max) =>
  (min == null && max == null) ||
  (value != null && (min == null || Number(value) >= min) && (max == null || Number(value) <= max));

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};

// ---------------------------------------------------------------------------
// Overview: real numbers about the data (never affected by sample rates)
// ---------------------------------------------------------------------------
function StatTile({ label, value, note }) {
  return (
    <div className="rounded-lg border border-black/10 p-3 dark:border-white/15">
      <div className="text-2xl font-semibold tabular-nums">{value}</div>
      <div className="text-sm">{label}</div>
      {note && <div className="mt-0.5 text-xs opacity-60">{note}</div>}
    </div>
  );
}

function Overview({ listings, vendors }) {
  const couple = listings.filter(isCoupleFriendly);
  const withVendor = couple.filter((l) => l.vendor_id);
  const vendorIds = new Set(withVendor.map((l) => l.vendor_id));
  const asked = vendors.filter((v) => vendorIds.has(v.id) && v.short_term_policy !== "unknown").length;
  const flexible = couple.filter(
    (l) => l.lease_terms?.short_term_notes || (l.lease_terms?.lengths_offered ?? []).includes(1)
  ).length;

  // Units per city (top 8, the rest folded into "Other")
  const byCity = new Map();
  for (const l of couple) {
    const rent = Number(l.base_rent);
    if (!rent) continue;
    const city = l.city ?? "Unknown";
    byCity.set(city, [...(byCity.get(city) ?? []), rent]);
  }
  const sorted = [...byCity.entries()].sort((a, b) => b[1].length - a[1].length);
  const groups = sorted.slice(0, 8);
  const other = sorted.slice(8).flatMap(([, rents]) => rents);
  if (other.length) groups.push([`Other (${sorted.length - 8} cities)`, other]);
  const rows = groups.map(([city, rents]) => ({
    city,
    count: rents.length,
    median: median(rents),
    min: Math.min(...rents),
    max: Math.max(...rents),
  }));

  return (
    <section className="mt-6 grid gap-6 lg:grid-cols-[1fr_1.2fr]">
      <div className="grid grid-cols-2 gap-3 self-start">
        <StatTile label="Listings crawled" value={listings.length} note="Craigslist, Utah County" />
        <StatTile label="Couple-friendly" value={couple.length} note="whole units, not singles-only" />
        <StatTile label="Mention flexible leases" value={flexible} note="short-term or month-to-month" />
        <StatTile
          label="Vendors asked"
          value={`${asked} / ${vendorIds.size}`}
          note={`${withVendor.length} units have a named vendor`}
        />
      </div>
      <CityChart rows={rows} />
    </section>
  );
}

// ---------------------------------------------------------------------------
// Feed
// ---------------------------------------------------------------------------
function TermsBadge({ terms, cost }) {
  const tag = terms?.sample ? " · SAMPLE" : "";
  const base = "rounded-full px-2 py-0.5 text-xs font-medium";
  if (cost.status === "refuses")
    return <span className={`${base} bg-red-100 text-red-900 dark:bg-red-900/40 dark:text-red-200`}>✕ 12-month only{tag}</span>;
  if (cost.status === "unknown")
    return <span className={`${base} bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200`}>? Short-term price unknown — ask</span>;
  const parts = [
    terms.short_term_monthly_premium != null && `+${money(terms.short_term_monthly_premium)}/mo`,
    terms.short_term_flat_fee != null && `${money(terms.short_term_flat_fee)} fee`,
  ].filter(Boolean);
  return (
    <span className={`${base} bg-green-100 text-green-900 dark:bg-green-900/40 dark:text-green-200`}>
      ✓ {parts.length ? parts.join(" + ") : "No short-term charge"}
      {tag}
    </span>
  );
}

function ListingCard({ l, months }) {
  const { cost, terms } = l;
  const facts = [
    `${l.beds ?? "?"}bd/${l.baths ?? "?"}ba`,
    l.city,
    l.level && `${l.level} level`,
    l.furnished && "furnished",
    l.pets_allowed && "pets OK",
    l.vendor_name,
  ].filter(Boolean);

  return (
    <li className="rounded-lg border border-black/10 p-4 dark:border-white/15">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <a href={l.url} target="_blank" rel="noreferrer" className="font-medium hover:underline">
            {l.title}
          </a>
          <p className="mt-0.5 text-sm opacity-70">{facts.join(" · ")}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {l.source?.name && (
              <span className="rounded-full border border-black/15 px-2 py-0.5 text-xs opacity-80 dark:border-white/20">
                Found on {l.source.name}
              </span>
            )}
            <TermsBadge terms={terms} cost={cost} />
            {l.lease_terms?.short_term_notes && (
              <span className="rounded-full bg-black/5 px-2 py-0.5 text-xs dark:bg-white/10">
                “{l.lease_terms.short_term_notes}”
              </span>
            )}
          </div>
        </div>
        <div className="text-right">
          {cost.total != null ? (
            <>
              <div className="text-xl font-semibold tabular-nums">
                {cost.hasEstimate && <span className="text-sm font-normal opacity-60">~</span>}
                {money(cost.total)}
              </div>
              <div className="text-xs opacity-60">
                for {months} months · {money(cost.total / months)}/mo
              </div>
            </>
          ) : (
            <div className="text-sm opacity-70">{money(l.base_rent)}/mo · no short lease</div>
          )}
          {l.longest && (
            <div className="mt-1 text-xs" title={l.allCommutes}>
              🚗 Longest: <span className="font-semibold tabular-nums">{l.longest.minutes} min</span> to{" "}
              {l.longest.label}
            </div>
          )}
          {l.commuteMissing && <div className="mt-1 text-xs opacity-60">🚗 Commute unknown (no map location)</div>}
        </div>
      </div>

      {cost.lines.length > 0 && (
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer text-xs opacity-60">Cost breakdown</summary>
          <table className="mt-1 w-full max-w-md text-xs">
            <tbody>
              {cost.lines.map((line) => (
                <tr key={line.label}>
                  <td className="py-0.5 pr-4">
                    {line.label}
                    {line.estimated && <span className="opacity-60"> (estimate)</span>}
                  </td>
                  <td className="text-right tabular-nums">{money(line.amount)}</td>
                </tr>
              ))}
              {cost.status === "unknown" && (
                <tr>
                  <td className="py-0.5 pr-4 text-amber-700 dark:text-amber-300">+ short-term premium/fee (unknown)</td>
                  <td className="text-right">?</td>
                </tr>
              )}
            </tbody>
          </table>
        </details>
      )}
    </li>
  );
}

// A "min – max" pair of number boxes, e.g. Beds 1 – 3
function RangeInputs({ label, minName, maxName, step, min, max, input }) {
  const box = `${input} w-16`;
  return (
    <fieldset className="text-xs font-medium">
      <legend>{label} (min – max)</legend>
      <div className="flex items-center gap-1">
        <input name={minName} aria-label={`${label} min`} type="number" min="0" step={step} defaultValue={min ?? ""} className={box} />
        <span className="mt-1 opacity-60">–</span>
        <input name={maxName} aria-label={`${label} max`} type="number" min="0" step={step} defaultValue={max ?? ""} className={box} />
      </div>
    </fieldset>
  );
}

function Filters({ f, cities }) {
  const input = "mt-1 rounded-md border border-black/15 bg-transparent px-2 py-1.5 text-sm dark:border-white/20";
  return (
    <form method="GET" className="mt-8 flex flex-wrap items-end gap-3 rounded-lg bg-black/5 p-3 dark:bg-white/5">
      <label className="text-xs font-medium">
        Stay length
        <select name="months" defaultValue={f.months} className={`${input} block`}>
          {[1, 2, 3, 4, 5, 6, 9, 12].map((m) => (
            <option key={m} value={m}>
              {m} month{m > 1 ? "s" : ""}
            </option>
          ))}
        </select>
      </label>
      <label className="text-xs font-medium">
        Max rent ($/mo)
        <input name="max" type="number" min="0" step="50" defaultValue={f.max ?? ""} className={`${input} block w-28`} />
      </label>
      <RangeInputs label="Beds" minName="beds" maxName="bedsMax" step="1" min={f.beds} max={f.bedsMax} input={input} />
      <RangeInputs label="Baths" minName="baths" maxName="bathsMax" step="0.5" min={f.baths} max={f.bathsMax} input={input} />
      <label className="text-xs font-medium" title="Hides listings whose longest drive to any commute point is over this">
        Max commute (min)
        <input
          name="commute"
          type="number"
          min="1"
          step="1"
          defaultValue={f.maxCommute ?? ""}
          className={`${input} block w-24`}
        />
      </label>
      <label className="text-xs font-medium">
        City
        <select name="city" defaultValue={f.city ?? ""} className={`${input} block`}>
          <option value="">Any</option>
          {cities.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-1.5 pb-2 text-xs font-medium">
        <input type="checkbox" name="sample" value="1" defaultChecked={f.sample} />
        Preview with sample short-term rates
      </label>
      <button className="rounded-md bg-foreground px-3 py-1.5 text-sm font-medium text-background">Apply</button>
    </form>
  );
}

// The user's commute points plus drive times from every listing to each (Map listing id → Map point id → minutes).
// Listings crawled since the last visit get their drive times looked up here, once.
async function loadCommutes(listings) {
  const empty = { points: [], commutesByListing: new Map(), commuteNote: null };
  const { data: points, error } = await db()
    .from("destinations")
    .select("id, label, address, lat, lng")
    .eq("user_id", DEFAULT_USER_ID)
    .order("created_at");
  if (error) return { ...empty, commuteNote: `Commute points unavailable (did you run migration 005?): ${error.message}` };
  if (!points.length) return empty;

  const loadSaved = async () => {
    const byListing = new Map();
    for (let from = 0; ; from += 1000) {
      const { data, error: e } = await db()
        .from("commutes")
        .select("listing_id, destination_id, minutes")
        .in("destination_id", points.map((p) => p.id))
        .order("listing_id")
        .order("destination_id") // a stable order so pages don't overlap
        .range(from, from + 999);
      if (e) throw new Error(e.message);
      for (const c of data) {
        if (!byListing.has(c.listing_id)) byListing.set(c.listing_id, new Map());
        byListing.get(c.listing_id).set(c.destination_id, c.minutes);
      }
      if (data.length < 1000) break;
    }
    return byListing;
  };

  let commutesByListing = new Map();
  try {
    commutesByListing = await loadSaved();
    const known = new Set();
    for (const [lid, m] of commutesByListing) for (const pid of m.keys()) known.add(`${lid}|${pid}`);
    // Add the new times directly: re-reading the table here would get Next's memoized (stale) response
    for (const c of await fillMissingCommutes(listings, points, known)) {
      if (!commutesByListing.has(c.listing_id)) commutesByListing.set(c.listing_id, new Map());
      commutesByListing.get(c.listing_id).set(c.destination_id, c.minutes);
    }
    return { points, commutesByListing, commuteNote: null };
  } catch (e) {
    // Keep whatever drive times were already saved
    return { points, commutesByListing, commuteNote: `Some drive times are missing: ${e.message}` };
  }
}

async function Feed({ searchParams }) {
  await connection();
  const p = await searchParams;
  const num = (v) => (v == null || v === "" || Number.isNaN(Number(v)) ? null : Number(v));
  const f = {
    months: Math.min(12, Math.max(1, num(p.months) ?? 4)),
    max: num(p.max),
    beds: num(p.beds),
    bedsMax: num(p.bedsMax),
    baths: num(p.baths),
    bathsMax: num(p.bathsMax),
    city: p.city || null,
    maxCommute: num(p.commute),
    sample: p.sample === "1",
  };

  const [listingsRes, vendorsRes] = await Promise.all([
    db()
      .from("listings")
      .select(
        "id, url, title, city, lat, lng, base_rent, beds, baths, level, furnished, pets_allowed, rental_type, occupancy, is_housing, utilities_type, utilities_monthly, lease_terms, vendor_id, source:sources(name)"
      )
      .eq("is_active", true),
    db().from("vendors").select("id, name, short_term_policy, short_term_monthly_premium, short_term_flat_fee"),
  ]);
  const error = listingsRes.error ?? vendorsRes.error;
  if (error) return <p className="mt-6 text-red-600">Can&apos;t load listings: {error.message}</p>;

  const listings = listingsRes.data;
  const vendors = vendorsRes.data;
  const vendorById = new Map(vendors.map((v) => [v.id, v]));
  const { points, commutesByListing, commuteNote } = await loadCommutes(listings);

  const feed = listings
    .filter(isCoupleFriendly)
    .filter((l) => Number(l.base_rent) > 0)
    .filter((l) => f.max == null || Number(l.base_rent) <= f.max)
    // Beds/baths ranges. A listing with an unknown count is hidden once that range is set.
    .filter((l) => inRange(l.beds, f.beds, f.bedsMax))
    .filter((l) => inRange(l.baths, f.baths, f.bathsMax))
    .filter((l) => !f.city || l.city === f.city)
    .map((l) => {
      const vendor = vendorById.get(l.vendor_id);
      // Real recorded terms always win; sample terms only fill gaps, and only when asked for
      let terms = vendor && vendor.short_term_policy !== "unknown" ? vendor : null;
      if (!terms && f.sample) terms = sampleTerms(l.vendor_id ?? l.id);
      // Longest drive among the commute points (the one that decides whether a place works)
      const drives = points
        .map((p) => ({ label: p.label, minutes: commutesByListing.get(l.id)?.get(p.id) }))
        .filter((d) => d.minutes != null);
      const longest = drives.length ? drives.reduce((a, b) => (b.minutes > a.minutes ? b : a)) : null;
      return {
        ...l,
        vendor_name: vendor?.name,
        terms,
        cost: stayCost(l, terms, f.months),
        longest,
        allCommutes: drives.map((d) => `${d.label}: ${d.minutes} min`).join("\n"),
        commuteMissing: points.length > 0 && !longest,
      };
    })
    // Max commute: hide anything whose longest drive is too long, or whose drive time is unknown
    .filter((l) => f.maxCommute == null || !points.length || (l.longest && l.longest.minutes <= f.maxCommute));

  // Known totals first (cheapest first), then unknown (by base total), then "12-month only"
  const rank = { known: 0, unknown: 1, refuses: 2 };
  feed.sort(
    (a, b) =>
      rank[a.cost.status] - rank[b.cost.status] ||
      (a.cost.total ?? Number(a.base_rent)) - (b.cost.total ?? Number(b.base_rent))
  );
  const counts = { known: 0, unknown: 0, refuses: 0 };
  for (const l of feed) counts[l.cost.status]++;
  const cities = [...new Set(listings.filter(isCoupleFriendly).map((l) => l.city).filter(Boolean))].sort();

  return (
    <>
      <Overview listings={listings} vendors={vendors} />
      <CommutePoints points={points} />
      {commuteNote && <p className="mt-2 text-sm text-amber-700 dark:text-amber-300">{commuteNote}</p>}
      {f.maxCommute != null && !points.length && (
        <p className="mt-2 text-sm text-amber-700 dark:text-amber-300">
          Max commute isn&apos;t doing anything yet: add a commute point first.
        </p>
      )}
      <Filters f={f} cities={cities} />

      {f.sample && (
        <p className="mt-4 rounded-md border border-amber-400 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200">
          <strong>Sample rates on.</strong> Short-term charges marked SAMPLE are made up to preview the feed. They are
          not real quotes. Real answers from the <Link href="/vendors" className="underline">call sheet</Link> always
          replace them.
        </p>
      )}

      <p className="mt-4 text-sm opacity-70">
        {feed.length} listings · {counts.known} with a short-term total · {counts.unknown} price unknown ·{" "}
        {counts.refuses} 12-month only{feed.length > PAGE_SIZE ? ` · showing first ${PAGE_SIZE}` : ""}
      </p>
      <ul className="mt-3 space-y-3">
        {feed.slice(0, PAGE_SIZE).map((l) => (
          <ListingCard key={l.id} l={l} months={f.months} />
        ))}
      </ul>
    </>
  );
}

export default function ListingsPage({ searchParams }) {
  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-12">
      <Link href="/" className="text-sm opacity-70 hover:underline">
        ← Home
      </Link>
      <h1 className="mt-2 text-3xl font-semibold">Listings</h1>
      <p className="mt-2 max-w-prose opacity-70">
        Couple-friendly rentals in Utah County, ranked by the total cost of your stay, not the advertised monthly
        rent.
      </p>
      <Suspense fallback={<p className="mt-6">Loading listings…</p>}>
        <Feed searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
