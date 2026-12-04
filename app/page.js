import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { db } from "@/lib/supabase";
import { currentUserId } from "@/lib/auth";
import { timeAgo } from "@/lib/search";
import { isCoupleFriendly } from "@/app/_components/feed";
import CityChart from "@/app/_components/city-chart";
import HouseMark from "@/app/_components/house-mark";

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};

// The two big choices. "Previous searches" shows how many there are and when the last one ran.
async function Choices() {
  const userId = await currentUserId();
  await connection();
  const { data: searches } = await db()
    .from("searches")
    .select("last_run_at")
    .eq("user_id", userId)
    .order("last_run_at", { ascending: false });
  const count = searches?.length ?? 0;
  return <ChoiceCards count={count} last={searches?.[0]?.last_run_at} />;
}

function ChoiceCards({ count, last }) {
  const card =
    "group relative flex flex-col overflow-hidden rounded-3xl border p-7 shadow-sm transition hover:-translate-y-1 hover:shadow-lg";
  return (
    <div className="mt-10 grid gap-5 sm:grid-cols-2">
      <Link href="/searches/new" className={`${card} border-brand-600 bg-brand-600 text-white`}>
        <span className="text-4xl" aria-hidden="true">🔎</span>
        <h2 className="mt-4 font-display text-3xl">Start a new search</h2>
        <p className="mt-2 text-white/80">
          Answer a few quick questions: where you commute, your budget, how much space you need.
        </p>
        <span className="mt-6 font-semibold">Let&apos;s go →</span>
      </Link>
      <Link href="/searches" className={`${card} border-brand-200 bg-white`}>
        <span className="text-4xl" aria-hidden="true">🗂️</span>
        <h2 className="mt-4 font-display text-3xl text-brand-800">See previous searches</h2>
        <p className="mt-2 text-foreground/65">
          {count
            ? `${count} saved search${count === 1 ? "" : "es"}, last run ${timeAgo(last)}. Pick one to run it again with today's listings.`
            : "Nothing saved yet. Your searches will show up here."}
        </p>
        <span className="mt-6 font-semibold text-brand-700">Open →</span>
      </Link>
    </div>
  );
}

// Live numbers about the data, plus units per city
async function Market() {
  await connection();
  const { data: listings } = await db()
    .from("listings")
    .select("city, base_rent, rental_type, occupancy, is_housing, source_id")
    .eq("is_active", true)
    .range(0, 9999);
  if (!listings?.length) return null;
  const couple = listings.filter(isCoupleFriendly);
  const rents = couple.map((l) => Number(l.base_rent)).filter((r) => r > 0);

  const byCity = new Map();
  for (const l of couple) {
    const rent = Number(l.base_rent);
    if (!rent) continue;
    const city = l.city ?? "Unknown";
    byCity.set(city, [...(byCity.get(city) ?? []), rent]);
  }
  const sorted = [...byCity.entries()].sort((a, b) => b[1].length - a[1].length);
  const groups = sorted.slice(0, 8);
  const other = sorted.slice(8).flatMap(([, r]) => r);
  if (other.length) groups.push([`Other (${sorted.length - 8} cities)`, other]);
  const rows = groups.map(([city, r]) => ({ city, count: r.length, median: median(r), min: Math.min(...r), max: Math.max(...r) }));

  const stats = [
    [listings.length.toLocaleString(), "listings tracked"],
    [couple.length.toLocaleString(), "couple-friendly units"],
    [`$${median(rents).toLocaleString()}`, "median rent"],
    [new Set(listings.map((l) => l.source_id)).size, "rental sites"],
  ];

  return (
    <section className="mt-16">
      <h2 className="font-display text-2xl text-brand-800">What&apos;s on the market right now</h2>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map(([value, label]) => (
          <div key={label} className="rounded-2xl border border-brand-100 bg-white p-4 shadow-sm">
            <div className="font-display text-3xl text-brand-700 tabular-nums">{value}</div>
            <div className="text-sm text-foreground/60">{label}</div>
          </div>
        ))}
      </div>
      <div className="mt-4 rounded-2xl border border-brand-100 bg-white p-4 shadow-sm">
        <CityChart rows={rows} />
      </div>
    </section>
  );
}

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-14">
      <section className="af-fade-up text-center">
        <HouseMark className="mx-auto size-16 drop-shadow-md" />
        <h1 className="mt-5 font-display text-6xl text-brand-700 sm:text-7xl">ApartmentFinder</h1>
        <p className="mx-auto mt-4 max-w-xl text-lg text-foreground/70">
          Short stay, real numbers. We rank Utah County rentals by what your whole stay will actually cost, and how far
          you&apos;ll drive.
        </p>
      </section>

      <Suspense fallback={<ChoiceCards count={0} />}>
        <Choices />
      </Suspense>

      <Suspense fallback={<div className="af-shimmer mt-16 h-64 rounded-2xl border border-brand-100 bg-white" />}>
        <Market />
      </Suspense>
    </main>
  );
}
