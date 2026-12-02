// The listings feed, shared by search results and the shortlist.
//   loadFeedData()   everything the feed needs from the database
//   loadCommutes()   drive times from each listing to the commute points (fills in missing ones)
//   buildFeed()      filter + cost + sort, following a search's criteria
//   <FeedList>       the ranked cards
import { db } from "@/lib/supabase";
import { stayCost } from "@/lib/cost";
import { fillMissingCommutes } from "@/lib/commute";
import { DEFAULT_USER_ID } from "@/lib/constants";
import { amenityLabel } from "@/lib/search";
import ListingActions from "./listing-actions";
import AiOverview from "@/app/shortlist/ai-overview";

export const PAGE_SIZE = 50;
export const money = (n) => (n == null ? "?" : `$${Math.round(Number(n)).toLocaleString()}`);

export const isCoupleFriendly = (l) =>
  l.is_housing !== false &&
  l.rental_type !== "private_room" &&
  l.rental_type !== "shared_room" &&
  l.occupancy !== "singles_only";

// True when no limits are set, or the value is known and within them
const inRange = (value, min, max) =>
  (min == null && max == null) ||
  (value != null && (min == null || Number(value) >= min) && (max == null || Number(value) <= max));

const LISTING_COLUMNS =
  "id, url, title, city, lat, lng, base_rent, beds, baths, level, furnished, pets_allowed, amenities, available_date, rental_type, occupancy, is_housing, utilities_type, utilities_monthly, lease_terms, fees, vendor_id, source:sources(name)";

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------
export async function loadFeedData() {
  const [listingsRes, vendorsRes, mineRes, quotesRes] = await Promise.all([
    db().from("listings").select(LISTING_COLUMNS).eq("is_active", true).range(0, 9999),
    db()
      .from("vendors")
      .select("id, name, phone, notes, short_term_policy, short_term_monthly_premium, short_term_flat_fee, min_lease_months"),
    db().from("user_listings").select("listing_id, status, notes").eq("user_id", DEFAULT_USER_ID),
    db().from("short_term_quotes").select("*").eq("user_id", DEFAULT_USER_ID),
  ]);
  const error = listingsRes.error ?? vendorsRes.error ?? mineRes.error ?? quotesRes.error;
  if (error) throw new Error(error.message);
  return {
    listings: listingsRes.data,
    vendors: vendorsRes.data,
    mine: new Map(mineRes.data.map((u) => [u.listing_id, u])),
    quotes: new Map(quotesRes.data.map((q) => [q.listing_id, q])),
  };
}

// AI overviews made for a search: Map(listing id → ai_summaries row). Their move-in fee estimates
// go into the totals, and the shortlist shows them on the cards.
export async function loadOverviews(searchId) {
  if (!searchId) return new Map();
  const { data, error } = await db().from("ai_summaries").select("*").eq("search_id", searchId);
  if (error) throw new Error(error.message);
  return new Map(data.map((r) => [r.listing_id, r]));
}

// Drive times: Map(listing id → Map(point id → minutes)). Listings without a saved time for a point
// get one looked up now (this is the slow part the loading screen covers).
export async function loadCommutes(listings, points) {
  const byListing = new Map();
  if (!points.length) return { byListing, note: null };
  const add = (c) => {
    if (!byListing.has(c.listing_id)) byListing.set(c.listing_id, new Map());
    byListing.get(c.listing_id).set(c.destination_id, c.minutes);
  };
  try {
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db()
        .from("commutes")
        .select("listing_id, destination_id, minutes")
        .in("destination_id", points.map((p) => p.id))
        .order("listing_id")
        .order("destination_id") // a stable order so pages don't overlap
        .range(from, from + 999);
      if (error) throw new Error(error.message);
      data.forEach(add);
      if (data.length < 1000) break;
    }
    const known = new Set();
    for (const [lid, m] of byListing) for (const pid of m.keys()) known.add(`${lid}|${pid}`);
    // Use the new times directly: re-reading the table here would get Next's memoized (stale) response
    (await fillMissingCommutes(listings.filter(isCoupleFriendly), points, known)).forEach(add);
    return { byListing, note: null };
  } catch (e) {
    return { byListing, note: `Some drive times are missing: ${e.message}` };
  }
}

// ---------------------------------------------------------------------------
// Filter, cost, sort
// ---------------------------------------------------------------------------
const addDays = (iso, days) => new Date(new Date(`${iso}T12:00:00`).getTime() + days * 86_400_000).toISOString().slice(0, 10);

/**
 * @param data      from loadFeedData()
 * @param criteria  from criteriaFrom(search); null fields mean "don't care"
 * @param view      "results" (filters on, hides not-interested) | "shortlist" | "rejected"
 * @param sort      "cost" | "commute"
 * @param overviews from loadOverviews(); optional
 */
export function buildFeed({ data, points, commutes, criteria: c, view = "results", sort = "cost", overviews = new Map() }) {
  const { listings, vendors, mine, quotes } = data;
  const vendorById = new Map(vendors.map((v) => [v.id, v]));
  const vendorListingCount = new Map();
  for (const l of listings) if (l.vendor_id) vendorListingCount.set(l.vendor_id, (vendorListingCount.get(l.vendor_id) ?? 0) + 1);
  const statusOf = (l) => mine.get(l.id)?.status ?? "new";
  const results = view === "results";
  const moveInBy = c.moveIn ? addDays(c.moveIn, 14) : null; // available within 2 weeks of move-in

  const feed = listings
    .filter((l) =>
      view === "shortlist"
        ? statusOf(l) === "saved"
        : view === "rejected"
          ? statusOf(l) === "rejected"
          : statusOf(l) !== "rejected"
    )
    // Search criteria apply to results only; the shortlist shows everything you saved
    .filter((l) => !results || isCoupleFriendly(l))
    .filter((l) => !results || Number(l.base_rent) > 0)
    .filter((l) => !results || inRange(l.base_rent, c.minPrice, c.maxPrice))
    .filter((l) => !results || inRange(l.beds, c.bedsMin, c.bedsMax))
    .filter((l) => !results || inRange(l.baths, c.bathsMin, c.bathsMax))
    .filter((l) => !results || !c.cities.length || c.cities.includes(l.city))
    // Pets: hide places that say no pets (most listings don't say either way)
    .filter((l) => !results || !c.needsPets || l.pets_allowed !== false)
    .filter((l) => !results || c.furnished === "any" || (c.furnished === "furnished" ? l.furnished === true : l.furnished !== true))
    // Nice-to-haves (stored as must_haves) don't hide anything: many posts never mention their
    // dishwasher or AC. They rank listings instead (sort "match") and show on the card.
    .filter((l) => !results || !moveInBy || !l.available_date || l.available_date <= moveInBy)
    .map((l) => {
      const vendor = vendorById.get(l.vendor_id);
      // This listing's own answer wins; otherwise its vendor's (if asked)
      const quote = quotes.get(l.id) ?? null;
      const terms = quote ?? (vendor && vendor.short_term_policy !== "unknown" ? vendor : null);
      // Longest drive among the commute points (the one that decides whether a place works)
      const drives = points
        .map((p) => ({ label: p.label, minutes: commutes.get(l.id)?.get(p.id) }))
        .filter((d) => d.minutes != null);
      const longest = drives.length ? drives.reduce((a, b) => (b.minutes > a.minutes ? b : a)) : null;
      return {
        ...l,
        vendor_name: vendor?.name,
        vendor: vendor ?? null,
        quote,
        vendorListingCount: vendorListingCount.get(l.vendor_id) ?? 0,
        terms,
        cost: stayCost(l, terms, c.months, { overview: overviews.get(l.id), needsPets: c.needsPets }),
        overview: overviews.get(l.id) ?? null,
        longest,
        allCommutes: drives.map((d) => `${d.label}: ${d.minutes} min`).join("\n"),
        commuteMissing: points.length > 0 && !longest,
        status: statusOf(l),
        notes: mine.get(l.id)?.notes ?? null,
        wanted: c.mustHaves,
        matched: c.mustHaves.filter((a) => (l.amenities ?? []).includes(a)),
      };
    })
    .filter((l) => !results || c.maxCommute == null || !points.length || (l.longest && l.longest.minutes <= c.maxCommute));

  // Cost: known totals first (cheapest first), then unknown (by base total), then "12-month only".
  // Commute: shortest longest-drive first; ties broken by cost.
  // Match: most nice-to-haves first; ties broken by cost.
  const rank = { known: 0, unknown: 1, refuses: 2, no_price: 3 };
  const byCost = (a, b) =>
    rank[a.cost.status] - rank[b.cost.status] || (a.cost.total ?? Number(a.base_rent)) - (b.cost.total ?? Number(b.base_rent));
  feed.sort(
    sort === "commute"
      ? (a, b) => (a.longest?.minutes ?? Infinity) - (b.longest?.minutes ?? Infinity) || byCost(a, b)
      : sort === "match"
        ? (a, b) => b.matched.length - a.matched.length || byCost(a, b)
        : byCost
  );
  return feed;
}

// ---------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------
function TermsBadge({ cost, terms }) {
  const base = "rounded-full px-2.5 py-0.5 text-xs font-medium";
  if (cost.status === "refuses") return <span className={`${base} bg-neutral-100 text-neutral-700`}>✕ 12-month only</span>;
  if (cost.status === "unknown") return <span className={`${base} bg-amber-50 text-amber-800 ring-1 ring-amber-200`}>? Short-term price unknown — ask</span>;
  if (cost.status !== "known") return null;
  const parts = [
    terms.short_term_monthly_premium != null && `+${money(terms.short_term_monthly_premium)}/mo`,
    terms.short_term_flat_fee != null && `${money(terms.short_term_flat_fee)} fee`,
  ].filter(Boolean);
  return (
    <span className={`${base} bg-green-50 text-green-800 ring-1 ring-green-200`}>
      ✓ {parts.length ? parts.join(" + ") : "No short-term charge"}
    </span>
  );
}

// "✓ 4 of 5 nice-to-haves"; hover lists what the post mentions and what it doesn't
function MatchBadge({ wanted, matched }) {
  const missing = wanted.filter((a) => !matched.includes(a));
  const all = missing.length === 0;
  const tip = [
    matched.length && `Mentions: ${matched.map((a) => amenityLabel[a]).join(", ")}`,
    missing.length && `Not mentioned: ${missing.map((a) => amenityLabel[a]).join(", ")}`,
  ]
    .filter(Boolean)
    .join("\n");
  return (
    <span
      title={tip}
      className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
        all ? "bg-green-50 text-green-800 ring-1 ring-green-200" : matched.length ? "bg-brand-50 text-brand-800" : "bg-neutral-100 text-neutral-600"
      }`}
    >
      {all ? "✓ All" : `✓ ${matched.length} of`} {wanted.length} nice-to-have{wanted.length === 1 ? "" : "s"}
    </span>
  );
}

function ListingCard({ l, months, rank, overviewSearchId }) {
  const { cost, terms } = l;
  const facts = [
    `${l.beds ?? "?"} bd · ${l.baths ?? "?"} ba`,
    l.city,
    l.level && `${l.level} level`,
    l.furnished && "furnished",
    l.pets_allowed && "pets OK",
    l.vendor_name,
  ].filter(Boolean);
  const shortlisted = l.status === "saved";

  return (
    <li
      className={`af-fade-up rounded-2xl border bg-white p-5 shadow-sm transition-shadow hover:shadow-md ${
        shortlisted ? "border-yellow-300 ring-2 ring-yellow-100" : "border-brand-100"
      }`}
      style={{ animationDelay: `${Math.min(rank, 10) * 30}ms` }}
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <a href={l.url} target="_blank" rel="noreferrer" className="font-semibold text-foreground hover:text-brand-700 hover:underline">
            {l.title}
          </a>
          <p className="mt-1 text-sm text-foreground/60">{facts.join(" · ")}</p>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {l.source?.name && (
              <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-medium text-brand-700">
                Found on {l.source.name}
              </span>
            )}
            <TermsBadge cost={cost} terms={terms} />
            {l.wanted?.length > 0 && <MatchBadge wanted={l.wanted} matched={l.matched} />}
            {l.lease_terms?.short_term_notes && (
              <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-xs text-neutral-700">
                “{l.lease_terms.short_term_notes}”
              </span>
            )}
          </div>
        </div>

        <div className="text-right">
          {cost.total != null ? (
            <>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-foreground/50">
                Grand total · {months}-month stay
              </div>
              <div className="mt-0.5 font-display text-3xl leading-none text-brand-700 tabular-nums">
                {cost.hasEstimate && <span className="text-base text-foreground/40">~</span>}
                {money(cost.total)}
              </div>
              <div className="mt-1 text-xs text-foreground/60">
                ≈ <span className="font-semibold text-foreground/80">{money(cost.total / months)}/mo</span> all-in
              </div>
              <div className="text-[11px] text-foreground/45">
                {money(l.base_rent)}/mo rent + utilities
                {cost.lines.some((x) => x.label.startsWith("Short-term")) ? " + short-term fees" : ""} + move-in fees
                {cost.hasEstimate ? " (some est.)" : ""}
                {cost.status === "unknown" ? " · short-term fee not known yet" : ""}
              </div>
            </>
          ) : (
            <div className="text-sm text-foreground/60">{money(l.base_rent)}/mo · no short lease</div>
          )}
          {l.longest && (
            <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-brand-50 px-2.5 py-0.5 text-xs" title={l.allCommutes}>
              🚗 Longest: <span className="font-semibold tabular-nums">{l.longest.minutes} min</span> to {l.longest.label}
            </div>
          )}
          {l.commuteMissing && <div className="mt-2 text-xs text-foreground/50">🚗 Commute unknown</div>}
        </div>
      </div>

      {cost.lines.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-xs text-foreground/55 hover:text-brand-700">Cost breakdown</summary>
          <table className="mt-1 w-full max-w-md text-xs">
            <tbody>
              {cost.lines.map((line) => (
                <tr key={line.label}>
                  <td className="py-0.5 pr-4">
                    {line.label}
                    {line.estimated && <span className="text-foreground/50"> (estimate)</span>}
                  </td>
                  <td className="text-right tabular-nums">{money(line.amount)}</td>
                </tr>
              ))}
              {cost.status === "unknown" && (
                <tr>
                  <td className="py-0.5 pr-4 text-amber-700">+ short-term premium/fee (unknown)</td>
                  <td className="text-right">?</td>
                </tr>
              )}
              <tr className="border-t border-brand-100 font-semibold">
                <td className="py-0.5 pr-4">Total</td>
                <td className="text-right tabular-nums">{money(cost.total)}</td>
              </tr>
              {cost.refundableDeposit && (
                <tr className="text-foreground/55">
                  <td className="pt-1.5 pr-4">Refundable deposit (due at move-in, not in total)</td>
                  <td className="pt-1.5 text-right tabular-nums">{money(cost.refundableDeposit)}</td>
                </tr>
              )}
            </tbody>
          </table>
        </details>
      )}

      <ListingActions
        key={`${l.id}-${l.status}`}
        listingId={l.id}
        status={l.status}
        notes={l.notes}
        vendor={l.vendor}
        quote={l.quote}
        vendorListingCount={l.vendorListingCount}
      />

      {overviewSearchId && shortlisted && <AiOverview listingId={l.id} searchId={overviewSearchId} summary={l.overview} />}
    </li>
  );
}

// overviewSearchId (shortlist only): show the AI overview panel, made for this search
export function FeedList({ feed, months, empty, overviewSearchId = null }) {
  if (!feed.length) {
    return (
      <div className="mt-6 rounded-2xl border-2 border-dashed border-brand-200 bg-white/70 p-10 text-center">
        <div className="text-3xl" aria-hidden="true">🏠</div>
        <p className="mt-2 text-sm text-foreground/70">{empty}</p>
      </div>
    );
  }
  return (
    <>
      {feed.length > PAGE_SIZE && <p className="mt-4 text-xs text-foreground/50">Showing the top {PAGE_SIZE} of {feed.length}.</p>}
      <ul className="mt-3 space-y-3">
        {feed.slice(0, PAGE_SIZE).map((l, i) => (
          <ListingCard key={l.id} l={l} months={months} rank={i} overviewSearchId={overviewSearchId} />
        ))}
      </ul>
    </>
  );
}
