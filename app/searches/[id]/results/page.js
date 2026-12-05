import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { criteriaFrom, searchArea } from "@/lib/search";
import { loadFeedData, loadCommutes, loadOverviews, buildFeed, FeedList } from "@/app/_components/feed";
import LoadingScreen from "@/app/_components/loading-screen";
import CommutePoints from "@/app/_components/commute-points";
import { loadSearch } from "../load-search";
import CriteriaForm from "./criteria-form";

export const metadata = { title: "Results · ApartmentFinder" };

async function Results({ params, searchParams }) {
  await connection();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const found = await loadSearch(id);
  if (!found) notFound();
  const { search, points } = found;
  const criteria = criteriaFrom(search);
  // Best match is the default once nice-to-haves are picked; otherwise cheapest total
  const hasWishes = criteria.mustHaves.length > 0;
  const defaultSort = hasWishes ? "match" : "cost";
  const sort = ["cost", "commute", ...(hasWishes ? ["match"] : [])].includes(sp.sort) ? sp.sort : defaultSort;

  const [data, overviews] = await Promise.all([loadFeedData(), loadOverviews(search.id)]);
  const { byListing, note } = await loadCommutes(data.listings, points);
  const feed = buildFeed({ data, points, commutes: byListing, criteria, sort, overviews });

  const counts = { known: 0, unknown: 0, refuses: 0 };
  for (const l of feed) if (l.cost.status in counts) counts[l.cost.status]++;
  // Cheapest by total, whatever the sort order
  const cheapest = feed.reduce((best, l) => (l.cost.total != null && (!best || l.cost.total < best.cost.total) ? l : best), null);
  const closest = feed.reduce((best, l) => (l.longest && (!best || l.longest.minutes < best.longest.minutes) ? l : best), null);

  const sortLink = (value, text) => (
    <Link
      href={value === defaultSort ? `/searches/${id}/results` : `/searches/${id}/results?sort=${value}`}
      className={`rounded-full px-3 py-1 text-sm font-medium transition ${
        sort === value ? "bg-brand-600 text-white shadow-sm" : "text-foreground/65 hover:bg-brand-50 hover:text-brand-700"
      }`}
    >
      {text}
    </Link>
  );

  return (
    <div className="af-fade-up">
      <Link href={`/searches/${id}`} className="text-sm text-foreground/60 hover:text-brand-700">
        ← Search summary
      </Link>

      {/* Headline */}
      <section className="mt-3 rounded-3xl bg-brand-700 p-6 text-white shadow-md sm:p-8">
        <p className="text-sm text-white/75">📍 {searchArea(search, points)}</p>
        <h1 className="mt-1 font-display text-4xl">{search.name}</h1>
        <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Stat value={feed.length} label="places match" />
          <Stat value={counts.known} label="with a full short-term total" />
          <Stat value={cheapest ? `$${Math.round(cheapest.cost.total / criteria.months).toLocaleString()}` : "–"} label="cheapest, per month all-in" />
          <Stat value={closest ? `${closest.longest.minutes} min` : "–"} label={points.length ? "shortest longest-drive" : "add a commute point"} />
        </div>
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-[18rem_1fr]">
        {/* Adjust */}
        {/* Sticky, with its own scroll so the whole panel is reachable without scrolling the feed to the end */}
        <aside className="space-y-4 self-start lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto lg:pr-1">
          <div className="rounded-2xl border border-brand-100 bg-white p-4 shadow-sm">
            <h2 className="font-display text-xl text-brand-800">Commute points</h2>
            <p className="mb-3 text-xs text-foreground/50">Drive times assume no traffic.</p>
            <CommutePoints points={points} searchId={search.id} />
          </div>
          <div className="rounded-2xl border border-brand-100 bg-white p-4 shadow-sm">
            <h2 className="font-display text-xl text-brand-800">Adjust search</h2>
            <p className="mb-3 text-xs text-foreground/50">Blank means don&apos;t care.</p>
            <CriteriaForm search={search} />
          </div>
        </aside>

        {/* Feed */}
        <section>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-foreground/60">
              {counts.known} with a total · {counts.unknown} short-term price unknown · {counts.refuses} 12-month only
            </p>
            <div className="flex items-center gap-1 rounded-full border border-brand-100 bg-white p-1">
              <span className="px-2 text-xs text-foreground/50">Sort</span>
              {hasWishes && sortLink("match", "Best match")}
              {sortLink("cost", "Cheapest total")}
              {sortLink("commute", "Shortest commute")}
            </div>
          </div>
          <Link
            href={`/searches/${search.id}/paste`}
            className="mt-3 flex items-center justify-between gap-3 rounded-2xl border-2 border-dashed border-brand-200 bg-white/70 px-4 py-3 text-sm hover:border-brand-400 hover:bg-white"
          >
            <span>
              <span className="font-semibold text-brand-700">＋ Paste a listing from another site</span>
              <span className="text-foreground/55"> · Facebook Marketplace, KSL, a complex&apos;s website…</span>
            </span>
            <span className="text-brand-700">→</span>
          </Link>
          {note && <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">{note}</p>}
          <FeedList
            feed={feed}
            months={criteria.months}
            searchId={search.id}
            empty="Nothing matches all of these criteria. Try loosening one in Adjust search."
          />
        </section>
      </div>
    </div>
  );
}

function Stat({ value, label }) {
  return (
    <div>
      <div className="font-display text-3xl tabular-nums">{value}</div>
      <div className="text-xs text-white/75">{label}</div>
    </div>
  );
}

export default function ResultsPage({ params, searchParams }) {
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-8">
      <Suspense fallback={<LoadingScreen />}>
        <Results params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
