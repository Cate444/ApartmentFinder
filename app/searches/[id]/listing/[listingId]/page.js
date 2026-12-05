import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { db } from "@/lib/supabase";
import { criteriaFrom, amenityLabel } from "@/lib/search";
import { loadFeedData, loadCommutes, loadOverviews, buildFeed, MatchBadge, TermsBadge, money } from "@/app/_components/feed";
import { StatusButtons, NotesForm } from "@/app/_components/listing-actions";
import AiOverview from "@/app/_components/ai-overview";
import CostEditor from "@/app/_components/cost-editor";
import ShortTermBox from "@/app/_components/short-term-box";
import LoadingScreen from "@/app/_components/loading-screen";
import { loadSearch } from "../../load-search";

export const metadata = { title: "Listing · ApartmentFinder" };

// One listing, seen through a search: the search decides the stay length, commute points, and
// nice-to-haves. Cards on the results page and the Saved page link here.
async function Listing({ params, searchParams }) {
  await connection();
  const [{ id, listingId }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(listingId)) notFound();
  const found = await loadSearch(id);
  if (!found) notFound();
  const { search, points } = found;
  const criteria = criteriaFrom(search);

  const [data, overviews] = await Promise.all([loadFeedData({ listingId }), loadOverviews(search.id)]);
  if (!data.listings.length) notFound();
  const { byListing } = await loadCommutes(data.listings, points);
  const [l] = buildFeed({ data, points, commutes: byListing, criteria, view: "detail", overviews });

  // How many listings the landlord has (their short-term answer covers all of them)
  let vendorListingCount = 0;
  if (l.vendor_id) {
    const { count } = await db()
      .from("listings")
      .select("id", { count: "exact", head: true })
      .eq("vendor_id", l.vendor_id)
      .eq("is_active", true);
    vendorListingCount = count ?? 0;
  }

  const back =
    sp.from === "shortlist" || sp.added ? { href: "/shortlist", text: "← Your saved listings" } : { href: `/searches/${id}/results`, text: "← Results" };
  const facts = [
    `${l.beds ?? "?"} bd · ${l.baths ?? "?"} ba`,
    l.city,
    l.level && `${l.level} level`,
    l.furnished === true && "furnished",
    l.pets_allowed === true && "pets OK",
    l.pets_allowed === false && "no pets",
  ].filter(Boolean);
  const missing = l.wanted.filter((a) => !l.matched.includes(a));

  return (
    <div className="af-fade-up">
      <Link href={back.href} className="text-sm text-foreground/60 hover:text-brand-700">
        {back.text}
      </Link>
      {sp.added && (
        <p className="mt-3 rounded-xl bg-green-50 p-3 text-sm text-green-900 ring-1 ring-green-200">
          {sp.added === "already"
            ? "We already had this listing, so here it is. It's on your Saved page."
            : "Added and saved ✓ The AI read the post; check the facts and numbers below, and fix any under Edit numbers."}
        </p>
      )}

      {/* Header */}
      <header className="mt-3 rounded-3xl border border-brand-100 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-3xl text-brand-800">{l.title}</h1>
            <p className="mt-1 text-sm text-foreground/60">{facts.join(" · ")}</p>
            {l.address && <p className="text-sm text-foreground/50">📍 {l.address}</p>}
            <div className="mt-3 flex flex-wrap gap-1.5">
              {l.wanted.length > 0 && <MatchBadge wanted={l.wanted} matched={l.matched} />}
              <TermsBadge cost={l.cost} terms={l.terms} />
            </div>
          </div>
          <div className="text-right">
            {l.cost.total != null ? (
              <>
                <div className="text-[11px] font-semibold uppercase tracking-wide text-foreground/50">{criteria.months}-month total</div>
                <div className="font-display text-4xl leading-none text-brand-700 tabular-nums">
                  {l.cost.hasEstimate && <span className="text-lg text-foreground/40">~</span>}
                  {money(l.cost.total)}
                </div>
                <div className="mt-1 text-xs text-foreground/60">≈ {money(l.cost.total / criteria.months)}/mo all-in</div>
              </>
            ) : (
              <div className="text-sm text-foreground/60">{money(l.base_rent)}/mo · no short lease</div>
            )}
          </div>
        </div>
        <div className="mt-4">
          <StatusButtons key={l.status} listingId={l.id} status={l.status} />
        </div>
        {l.is_active === false && (
          <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">This post has been taken down since we found it.</p>
        )}
      </header>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-6">
          <Section title="AI overview">
            <AiOverview listingId={l.id} searchId={search.id} summary={l.overview} />
          </Section>

          <Section id="short-term" title="Short-term price" note="Most landlords charge extra for a lease under 12 months. Ask them, then record it here.">
            <ShortTermBox
              listingId={l.id}
              cost={l.cost}
              terms={l.terms}
              vendor={l.vendor}
              quote={l.quote}
              vendorListingCount={vendorListingCount}
            />
          </Section>

          <Section title="How we got the total" note={`For a ${criteria.months}-month stay, from your search “${search.name}”.`}>
            <CostEditor
              listing={{ id: l.id, base_rent: l.base_rent, lease_terms: l.lease_terms }}
              cost={l.cost}
              months={criteria.months}
              overrides={l.overrides}
            />
          </Section>
        </div>

        <aside className="space-y-6">
          <Section title="Where we found it">
            <p className="text-sm">
              {l.source?.name ?? "Unknown site"}
              {l.created_by && <span className="text-foreground/50"> · pasted by you</span>}
              {l.first_seen_at && (
                <span className="text-foreground/50">
                  {" "}
                  · since {new Date(l.first_seen_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                </span>
              )}
            </p>
            {l.vendor_name && <p className="mt-1 text-sm text-foreground/70">Listed by {l.vendor_name}</p>}
            {l.vendor?.phone && <p className="text-sm text-foreground/70">📞 {l.vendor.phone}</p>}
            {l.url && (
              <a
                href={l.url}
                target="_blank"
                rel="noreferrer"
                className="mt-4 block rounded-xl bg-brand-600 px-4 py-3 text-center text-base font-semibold text-white shadow-sm hover:bg-brand-700"
              >
                View the real listing on {l.source?.name ?? "the site"} ↗
              </a>
            )}
          </Section>

          {points.length > 0 && (
            <Section title="Commute">
              <ul className="space-y-1 text-sm">
                {points.map((p) => {
                  const d = l.drives.find((x) => x.label === p.label);
                  return (
                    <li key={p.id} className="flex justify-between gap-3">
                      <span>🚗 {p.label}</span>
                      <span className="tabular-nums text-foreground/70">{d ? `${d.minutes} min` : "unknown"}</span>
                    </li>
                  );
                })}
              </ul>
            </Section>
          )}

          {l.wanted.length > 0 && (
            <Section title="Nice-to-haves">
              <ul className="space-y-0.5 text-sm">
                {l.matched.map((a) => (
                  <li key={a} className="text-green-800">✓ {amenityLabel[a] ?? a}</li>
                ))}
                {missing.map((a) => (
                  <li key={a} className="text-foreground/50">– {amenityLabel[a] ?? a} (not mentioned)</li>
                ))}
              </ul>
            </Section>
          )}

          <Section title="Notes">
            <NotesForm listingId={l.id} notes={l.notes} />
          </Section>
        </aside>
      </div>
    </div>
  );
}

function Section({ id, title, note, children }) {
  return (
    <section id={id} className="scroll-mt-20 rounded-2xl border border-brand-100 bg-white p-5 shadow-sm">
      <h2 className="font-display text-xl text-brand-800">{title}</h2>
      {note && <p className="mb-3 text-xs text-foreground/50">{note}</p>}
      <div className={note ? "" : "mt-3"}>{children}</div>
    </section>
  );
}

export default function ListingPage({ params, searchParams }) {
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8">
      <Suspense fallback={<LoadingScreen title="Opening the listing" />}>
        <Listing params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
