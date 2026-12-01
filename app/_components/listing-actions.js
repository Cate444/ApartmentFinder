"use client";

import { useActionState, useOptimistic, useState, useTransition } from "react";
import { setListingStatus, saveListingNotes } from "./actions";
import TermsForm from "./terms-form";

const BUTTONS = [
  { status: "saved", label: "⭐ Save", active: "⭐ Saved", on: "bg-yellow-100 text-yellow-900" },
  { status: "rejected", label: "✕ Not interested", active: "✕ Not interested", on: "bg-neutral-200 text-neutral-700" },
];

// Buttons on each listing card: Save (shortlist), Not interested, notes, and recording what the
// landlord said about short leases (saved on the vendor, separate from the shortlist).
// Clicking an active Save / Not interested button again clears it.
export default function ListingActions({ listingId, status, notes, vendor, quote, vendorListingCount }) {
  const [showTerms, setShowTerms] = useState(false);
  const termsKnown = Boolean(quote) || (vendor && vendor.short_term_policy !== "unknown");
  const [shown, setShown] = useOptimistic(status ?? "new"); // flips instantly, then follows the server
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState(null);
  const [notesState, notesAction, savingNotes] = useActionState(saveListingNotes, { ok: false, message: "" });

  function choose(next) {
    const value = shown === next ? "new" : next;
    startTransition(async () => {
      setShown(value);
      const res = await setListingStatus(listingId, value);
      setError(res?.error ?? null);
    });
  }

  return (
    <div className="mt-3">
      <div className="flex flex-wrap items-center gap-2">
        {BUTTONS.map((b) => {
          const isOn = shown === b.status;
          return (
            <button
              key={b.status}
              type="button"
              onClick={() => choose(b.status)}
              disabled={pending}
              aria-pressed={isOn}
              className={`rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors disabled:opacity-60 ${
                isOn ? `${b.on} border-transparent` : "border-brand-200 bg-white text-foreground/80 hover:bg-brand-50"
              }`}
            >
              {isOn ? b.active : b.label}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setShowTerms((v) => !v)}
          aria-expanded={showTerms}
          className={`rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors ${
            showTerms ? "border-transparent bg-blue-100 text-blue-900" : "border-brand-200 bg-white text-foreground/80 hover:bg-brand-50"
          }`}
        >
          📞 {termsKnown ? "Edit short-term terms" : "Record short-term terms"}
        </button>
        {error && <span className="text-xs text-red-600">{error}</span>}
      </div>
      {showTerms && <TermsForm listingId={listingId} vendor={vendor} quote={quote} vendorListingCount={vendorListingCount} />}

      <details className="mt-2 text-sm" open={Boolean(notes)}>
        <summary className="cursor-pointer text-xs text-foreground/60 hover:text-brand-700">{notes ? "Notes" : "Add notes"}</summary>
        <form action={notesAction} className="mt-1 flex flex-wrap items-start gap-2">
          <input type="hidden" name="listing_id" value={listingId} />
          <textarea
            name="notes"
            rows={2}
            defaultValue={notes ?? ""}
            placeholder="e.g. Called 12/2: +$150/mo for 6 months. Call back Friday."
            className="min-w-64 flex-1 rounded-lg border border-brand-200 bg-white px-2 py-1 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
          />
          <button
            disabled={savingNotes}
            className="rounded-lg bg-brand-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-brand-700 disabled:opacity-50"
          >
            {savingNotes ? "Saving…" : "Save notes"}
          </button>
          {notesState.message && (
            <span className={`self-center text-xs ${notesState.ok ? "text-green-700" : "text-brand-700"}`}>
              {notesState.message}
            </span>
          )}
        </form>
      </details>
    </div>
  );
}
