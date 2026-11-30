import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { db } from "@/lib/supabase";
import { stayCost, sampleTerms } from "@/lib/cost";
import CityChart from "./city-chart";

export const metadata = { title: "Listings · ApartmentFinder" };

const PAGE_SIZE = 50;
const money = (n) => (n == null ? "?" : `$${Math.round(Number(n)).toLocaleString()}`);
const isCoupleFriendly = (l) =>
  l.is_housing !== false &&
  l.rental_type !== "private_room" &&
  l.rental_type !== "shared_room" &&
  l.occupancy !== "singles_only";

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
      <label className="text-xs font-medium">
        Beds (min)
        <input name="beds" type="number" min="0" step="1" defaultValue={f.beds ?? ""} className={`${input} block w-20`} />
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

async function Feed({ searchParams }) {
  await connection();
  const p = await searchParams;
  const num = (v) => (v == null || v === "" || Number.isNaN(Number(v)) ? null : Number(v));
  const f = {
    months: Math.min(12, Math.max(1, num(p.months) ?? 4)),
    max: num(p.max),
    beds: num(p.beds),
    city: p.city || null,
    sample: p.sample === "1",
  };

  const [listingsRes, vendorsRes] = await Promise.all([
    db()
      .from("listings")
      .select(
        "id, url, title, city, base_rent, beds, baths, level, furnished, pets_allowed, rental_type, occupancy, is_housing, utilities_type, utilities_monthly, lease_terms, vendor_id"
      )
      .eq("is_active", true),
    db().from("vendors").select("id, name, short_term_policy, short_term_monthly_premium, short_term_flat_fee"),
  ]);
  const error = listingsRes.error ?? vendorsRes.error;
  if (error) return <p className="mt-6 text-red-600">Can&apos;t load listings: {error.message}</p>;

  const listings = listingsRes.data;
  const vendors = vendorsRes.data;
  const vendorById = new Map(vendors.map((v) => [v.id, v]));

  const feed = listings
    .filter(isCoupleFriendly)
    .filter((l) => Number(l.base_rent) > 0)
    .filter((l) => f.max == null || Number(l.base_rent) <= f.max)
    .filter((l) => f.beds == null || Number(l.beds) >= f.beds)
    .filter((l) => !f.city || l.city === f.city)
    .map((l) => {
      const vendor = vendorById.get(l.vendor_id);
      // Real recorded terms always win; sample terms only fill gaps, and only when asked for
      let terms = vendor && vendor.short_term_policy !== "unknown" ? vendor : null;
      if (!terms && f.sample) terms = sampleTerms(l.vendor_id ?? l.id);
      return { ...l, vendor_name: vendor?.name, terms, cost: stayCost(l, terms, f.months) };
    });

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
