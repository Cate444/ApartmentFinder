"use client";

import { useActionState, useOptimistic, useState, useTransition } from "react";
import { setListingStatus, saveListingNotes } from "./actions";

const BUTTONS = [
  { status: "saved", label: "⭐ Save", active: "⭐ Saved", on: "bg-yellow-100 text-yellow-900" },
  { status: "rejected", label: "✕ Not interested", active: "✕ Not interested", on: "bg-neutral-200 text-neutral-700" },
];

// Save (shortlist) and Not interested. Clicking an active button again clears it.
export function StatusButtons({ listingId, status }) {
  const [shown, setShown] = useOptimistic(status ?? "new"); // flips instantly, then follows the server
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState(null);

  function choose(next) {
    const value = shown === next ? "new" : next;
    startTransition(async () => {
      setShown(value);
      const res = await setListingStatus(listingId, value);
      setError(res?.error ?? null);
    });
  }

  return (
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
      {error && <span className="text-xs text-red-600">{error}</span>}
    </div>
  );
}

// Your notes on a listing (user_listings.notes)
export function NotesForm({ listingId, notes }) {
  const [state, action, saving] = useActionState(saveListingNotes, { ok: false, message: "" });
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="listing_id" value={listingId} />
      <textarea
        name="notes"
        rows={4}
        defaultValue={notes ?? ""}
        placeholder="e.g. Called 12/2: +$150/mo for 6 months. Call back Friday."
        className="block w-full rounded-lg border border-brand-200 bg-white px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
      />
      <div className="flex items-center gap-3">
        <button
          disabled={saving}
          className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-700 disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save notes"}
        </button>
        {state.message && <span className={`text-xs ${state.ok ? "text-green-700" : "text-brand-700"}`}>{state.message}</span>}
      </div>
    </form>
  );
}
