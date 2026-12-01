import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { describeCriteria, searchArea, timeAgo } from "@/lib/search";
import { searchAgain, deleteSearch } from "../actions";
import { loadSearch } from "./load-search";

export const metadata = { title: "Search · ApartmentFinder" };

async function SearchSummary({ params }) {
  await connection();
  const { id } = await params;
  const found = await loadSearch(id);
  if (!found) notFound();
  const { search, points } = found;
  const rows = describeCriteria(search, points);

  return (
    <div className="af-fade-up">
      <Link href="/searches" className="text-sm text-foreground/60 hover:text-brand-700">
        ← Previous searches
      </Link>
      <div className="mt-3 rounded-3xl border border-brand-100 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-4xl text-brand-800">{search.name}</h1>
            <p className="mt-1 text-foreground/70">📍 {searchArea(search, points)}</p>
            <p className="mt-0.5 text-sm text-foreground/50">
              Last searched {new Date(search.last_run_at).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })} ·{" "}
              {timeAgo(search.last_run_at)}
            </p>
          </div>
          <form action={searchAgain}>
            <input type="hidden" name="search_id" value={search.id} />
            <button className="rounded-xl bg-brand-600 px-6 py-3 text-lg font-semibold text-white shadow-md transition hover:-translate-y-0.5 hover:bg-brand-700">
              Search again →
            </button>
          </form>
        </div>
        <p className="mt-3 text-sm text-foreground/55">Search again pulls today&apos;s listings with these criteria.</p>

        <dl className="mt-6 divide-y divide-brand-100 rounded-2xl border border-brand-100">
          {rows.map(([label, value]) => (
            <div key={label} className="flex gap-4 px-4 py-3 text-sm">
              <dt className="w-36 shrink-0 text-foreground/55">{label}</dt>
              <dd className={value === "Don't care" || value === "None" ? "text-foreground/40" : "font-medium"}>{value}</dd>
            </div>
          ))}
        </dl>

        {points.length > 0 && (
          <ul className="mt-4 flex flex-wrap gap-2">
            {points.map((p) => (
              <li key={p.id} className="rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-sm">
                📍 <span className="font-medium text-brand-800">{p.label}</span>{" "}
                <span className="text-foreground/55">{p.address}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <form action={deleteSearch} className="mt-4 text-right">
        <input type="hidden" name="search_id" value={search.id} />
        <button className="text-xs text-foreground/45 hover:text-brand-700 hover:underline">Delete this search</button>
      </form>
    </div>
  );
}

export default function SearchPage({ params }) {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10">
      <Suspense fallback={<div className="af-shimmer h-96 rounded-3xl border border-brand-100 bg-white" />}>
        <SearchSummary params={params} />
      </Suspense>
    </main>
  );
}
