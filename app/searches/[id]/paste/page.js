import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import LoadingScreen from "@/app/_components/loading-screen";
import { loadSearch } from "../load-search";
import PasteForm from "./paste-form";

export const metadata = { title: "Paste a listing · ApartmentFinder" };

async function Paste({ params }) {
  await connection();
  const { id } = await params;
  const found = await loadSearch(id);
  if (!found) notFound();
  const { search } = found;

  return (
    <div className="af-fade-up">
      <Link href={`/searches/${id}/results`} className="text-sm text-foreground/60 hover:text-brand-700">
        ← Results
      </Link>
      <h1 className="mt-3 font-display text-4xl text-brand-800">Add a listing from another site</h1>
      <p className="mt-2 max-w-2xl text-foreground/65">
        Found a place on Facebook Marketplace, KSL, or a complex&apos;s website? Paste the post and we&apos;ll read it, work out the total
        for your search “{search.name}”, and add it to your Saved listings. Only you can see listings you paste.
      </p>
      <div className="mt-6 rounded-3xl border border-brand-100 bg-white p-6 shadow-sm">
        <PasteForm searchId={search.id} />
      </div>
    </div>
  );
}

export default function PastePage({ params }) {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8">
      <Suspense fallback={<LoadingScreen title="Opening" />}>
        <Paste params={params} />
      </Suspense>
    </main>
  );
}
