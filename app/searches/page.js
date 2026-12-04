import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { db } from "@/lib/supabase";
import { currentUserId } from "@/lib/auth";
import { searchArea, timeAgo } from "@/lib/search";

export const metadata = { title: "Previous searches · ApartmentFinder" };

const longDate = (iso) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

async function SearchList() {
  const userId = await currentUserId();
  await connection();
  const { data: searches, error } = await db()
    .from("searches")
    .select("id, name, last_run_at, cities, stay_months, min_price, max_price, beds_min, beds_max, destinations(label, city)")
    .eq("user_id", userId)
    .order("last_run_at", { ascending: false });
  if (error) {
    return (
      <p className="mt-6 rounded-xl bg-brand-50 p-4 text-sm text-brand-800">
        Can&apos;t load searches: {error.message}. (Did you run migration 006?)
      </p>
    );
  }
  if (!searches.length) {
    return (
      <div className="mt-8 rounded-3xl border-2 border-dashed border-brand-200 bg-white/70 p-12 text-center">
        <div className="text-4xl" aria-hidden="true">🔎</div>
        <p className="mt-3 text-foreground/70">No searches yet.</p>
        <Link href="/searches/new" className="mt-4 inline-block rounded-xl bg-brand-600 px-5 py-2.5 font-semibold text-white hover:bg-brand-700">
          Start your first search
        </Link>
      </div>
    );
  }

  return (
    <ul className="mt-8 grid gap-4 sm:grid-cols-2">
      {searches.map((s, i) => {
        const chips = [
          s.stay_months && `${s.stay_months} mo stay`,
          (s.min_price != null || s.max_price != null) &&
            `${s.min_price != null ? `$${Number(s.min_price).toLocaleString()}` : "$0"}–${s.max_price != null ? `$${Number(s.max_price).toLocaleString()}` : "any"}`,
          (s.beds_min != null || s.beds_max != null) && `${s.beds_min ?? 0}–${s.beds_max ?? "any"} bd`,
          s.destinations.length && `${s.destinations.length} commute point${s.destinations.length > 1 ? "s" : ""}`,
        ].filter(Boolean);
        return (
          <li key={s.id} className="af-fade-up" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
            <Link
              href={`/searches/${s.id}`}
              className="group block h-full rounded-2xl border border-brand-100 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md"
            >
              <div className="flex items-start justify-between gap-3">
                <h2 className="font-display text-2xl text-brand-800 group-hover:text-brand-600">{s.name}</h2>
                <span className="mt-1 text-brand-400 transition group-hover:translate-x-0.5" aria-hidden="true">→</span>
              </div>
              <p className="mt-1 text-sm text-foreground/75">📍 {searchArea(s, s.destinations)}</p>
              <p className="mt-0.5 text-xs text-foreground/50">
                Last searched {longDate(s.last_run_at)} · {timeAgo(s.last_run_at)}
              </p>
              {chips.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {chips.map((c) => (
                    <span key={c} className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs text-brand-800">
                      {c}
                    </span>
                  ))}
                </div>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export default function SearchesPage() {
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl text-brand-800">Previous searches</h1>
          <p className="mt-1 text-foreground/60">Pick one to see its criteria and run it again with today&apos;s listings.</p>
        </div>
        <Link href="/searches/new" className="rounded-xl bg-brand-600 px-4 py-2.5 font-semibold text-white shadow-sm hover:bg-brand-700">
          + New search
        </Link>
      </div>
      <Suspense fallback={<div className="af-shimmer mt-8 h-40 rounded-2xl border border-brand-100 bg-white" />}>
        <SearchList />
      </Suspense>
    </main>
  );
}
