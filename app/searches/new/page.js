import { Suspense } from "react";
import { connection } from "next/server";
import { db } from "@/lib/supabase";
import { DEFAULT_USER_ID } from "@/lib/constants";
import Survey from "./survey";

export const metadata = { title: "New search · ApartmentFinder" };

// Commute points from earlier searches, offered as one-click picks (newest first, one per address)
async function SurveyWithSuggestions() {
  await connection();
  const { data } = await db()
    .from("destinations")
    .select("label, address, lat, lng, city")
    .eq("user_id", DEFAULT_USER_ID)
    .order("created_at", { ascending: false })
    .limit(50);
  const seen = new Set();
  const suggestions = (data ?? []).filter((p) => p.lat != null && !seen.has(p.address) && seen.add(p.address)).slice(0, 8);
  return <Survey suggestions={suggestions} />;
}

export default function NewSearchPage() {
  return (
    <main>
      <Suspense fallback={<Survey suggestions={[]} />}>
        <SurveyWithSuggestions />
      </Suspense>
    </main>
  );
}
