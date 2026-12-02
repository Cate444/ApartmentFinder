import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { db } from "@/lib/supabase";
import { DEFAULT_USER_ID } from "@/lib/constants";
import { criteriaFrom } from "@/lib/search";
import { loadFeedData, loadCommutes, buildFeed, FeedList } from "@/app/_components/feed";
import LoadingScreen from "@/app/_components/loading-screen";

export const metadata = { title: "Shortlist · ApartmentFinder" };

async function Shortlist({ searchParams }) {
  await connection();
  const sp = await searchParams;
  const view = sp.view === "rejected" ? "rejected" : "shortlist";

  // Totals and drive times follow your most recent search
  const { data: latest } = await db()
    .from("searches")
    .select("*, destinations(id, label, address, lat, lng, city)")
    .eq("user_id", DEFAULT_USER_ID)
    .order("last_run_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const criteria = criteriaFrom(latest ?? {});
  const points = latest?.destinations ?? [];

  const data = await loadFeedData();
  const { byListing } = await loadCommutes(data.listings, points);
  const feed = buildFeed({ data, points, commutes: byListing, criteria, view });
  // AI overviews made for this search (shortlist tab only)
  let overview = null;
  if (latest && view === "shortlist") {
    const { data: rows } = await db()
      .from("ai_summaries")
      .select("*")
      .eq("search_id", latest.id)
      .in("listing_id", feed.map((l) => l.id));
    overview = { searchId: latest.id, summaries: new Map((rows ?? []).map((r) => [r.listing_id, r])) };
  }
  const count = (status) => [...data.mine.values()].filter((u) => status.includes(u.status)).length;

  const tab = (v, text) => (
    <Link
      href={v === "shortlist" ? "/shortlist" : "/shortlist?view=rejected"}
      className={`-mb-px border-b-2 px-4 py-2 text-sm font-medium ${
        view === v ? "border-brand-600 text-brand-700" : "border-transparent text-foreground/55 hover:text-brand-700"
      }`}
    >
      {text}
    </Link>
  );

  return (
    <div className="af-fade-up">
      <nav className="mt-6 flex gap-1 border-b border-brand-100">
        {tab("shortlist", `⭐ Saved (${count(["saved"])})`)}
        {tab("rejected", `Not interested (${count(["rejected"])})`)}
      </nav>
      <p className="mt-4 text-sm text-foreground/60">
        {view === "shortlist"
          ? "Everything you saved, cheapest total first."
          : "Places you passed on. Click the button again to bring one back."}{" "}
        Totals are for a {criteria.months}-month stay
        {latest ? (
          <>
            {" "}
            and drive times use{" "}
            <Link href={`/searches/${latest.id}`} className="text-brand-700 underline">
              {latest.name}
            </Link>
          </>
        ) : null}
        .
      </p>
      <FeedList
        feed={feed}
        months={criteria.months}
        overview={overview}
        empty={view === "shortlist" ? "Nothing saved yet. Tap ⭐ Save on a listing in your search results." : "Nothing marked not interested."}
      />
    </div>
  );
}

export default function ShortlistPage({ searchParams }) {
  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-10">
      <h1 className="font-display text-4xl text-brand-800">Your shortlist</h1>
      <Suspense fallback={<LoadingScreen title="Pulling up your shortlist" />}>
        <Shortlist searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
