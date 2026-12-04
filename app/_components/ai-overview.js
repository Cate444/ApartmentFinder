"use client";

import { useState, useTransition } from "react";
import { makeOverview } from "./actions";

const COSTS = [
  ["utilities_monthly", "Utilities", "/mo"],
  ["parking_monthly", "Parking", "/mo"],
  ["move_in_fees", "Move-in fees", " one-time"],
  ["refundable_deposit", "Deposit (refundable)", ""],
];

const dollars = (n) => `$${Math.round(Number(n)).toLocaleString()}`;
const range = ({ low, high }) => (Math.round(low) === Math.round(high) ? dollars(low) : `${dollars(low)}–${dollars(high)}`);

// "✨ AI overview" on a listing's page: pros, cons, and cost estimates.
// Made on demand (one API call) and cached per listing + search.
export default function AiOverview({ listingId, searchId, summary }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState(null);

  function run(redo) {
    startTransition(async () => {
      const res = await makeOverview(listingId, searchId, redo);
      setError(res?.error ?? null);
    });
  }

  if (!summary) {
    return (
      <div>
        <p className="text-sm text-foreground/60">
          AI reads the whole post and weighs it against your search: pros, cons, and what the costs it doesn&apos;t list
          will likely be. Takes about 5 seconds.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => run(false)}
            disabled={pending}
            className="rounded-full bg-brand-600 px-3 py-1 text-xs font-medium text-white hover:bg-brand-700 disabled:opacity-60"
          >
            {pending ? "✨ Reading the listing…" : "✨ Get the AI overview"}
          </button>
          {error && <span className="text-xs text-red-600">{error}</span>}
        </div>
      </div>
    );
  }

  const costs = summary.estimated_costs ?? {};
  return (
    <div className={`text-sm ${pending ? "opacity-60" : ""}`}>
      <div className="flex justify-end">
        <span className="text-[11px] text-foreground/50">
          Made {new Date(summary.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })} ·{" "}
          <button type="button" onClick={() => run(true)} disabled={pending} className="underline hover:text-brand-700">
            {pending ? "redoing…" : "redo"}
          </button>
        </span>
      </div>

      <div className="mt-2 grid gap-4 sm:grid-cols-2">
        <ul className="space-y-1">
          {summary.pros.map((p) => (
            <li key={p} className="flex gap-1.5">
              <span className="text-green-700" aria-label="Pro">＋</span>
              <span>{p}</span>
            </li>
          ))}
        </ul>
        <ul className="space-y-1">
          {summary.cons.map((c) => (
            <li key={c} className="flex gap-1.5">
              <span className="text-brand-700" aria-label="Con">－</span>
              <span>{c}</span>
            </li>
          ))}
        </ul>
      </div>

      <table className="mt-3 w-full max-w-md text-xs">
        <tbody>
          {COSTS.filter(([key]) => costs[key]).map(([key, label, unit]) => (
            <tr key={key} title={costs[key].reason}>
              <td className="py-0.5 pr-4">
                {label}
                <span className="text-foreground/50"> ({costs[key].stated ? "listed" : "estimate"})</span>
              </td>
              <td className="text-right tabular-nums">
                {range(costs[key])}
                {unit}
              </td>
              <td className="hidden pl-3 text-foreground/50 sm:table-cell">{costs[key].reason}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
    </div>
  );
}
