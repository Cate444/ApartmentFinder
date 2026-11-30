"use client";

import { useActionState } from "react";
import { addCommutePoint, deleteCommutePoint } from "./actions";

const initialState = { ok: false, errors: {}, message: "", values: { label: "", address: "" } };
const inputClass = "mt-1 block w-full rounded-md border border-black/15 bg-transparent px-2 py-1.5 text-sm dark:border-white/20";

// The places you commute to. Each listing card shows its longest drive among these.
export default function CommutePoints({ points }) {
  const [state, formAction, pending] = useActionState(addCommutePoint, initialState);
  const e = state.errors ?? {};

  return (
    <section className="mt-8 rounded-lg border border-black/10 p-4 dark:border-white/15">
      <h2 className="font-semibold">Commute points</h2>
      <p className="mt-0.5 text-sm opacity-70">
        Add every place you need to get to. Each listing shows its longest drive (no traffic) and where to.
      </p>

      {points.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {points.map((p) => (
            <li
              key={p.id}
              title={p.address}
              className="flex items-center gap-1.5 rounded-full bg-black/5 py-0.5 pl-3 pr-1 text-sm dark:bg-white/10"
            >
              <span className="font-medium">{p.label}</span>
              <span className="max-w-48 truncate opacity-60">{p.address}</span>
              <form action={deleteCommutePoint}>
                <input type="hidden" name="id" value={p.id} />
                <button
                  aria-label={`Remove ${p.label}`}
                  className="rounded-full px-1.5 opacity-60 hover:bg-black/10 hover:opacity-100 dark:hover:bg-white/15"
                >
                  ×
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}

      {/* key resets the inputs after a successful add */}
      <form key={state.ok ? state.message : "form"} action={formAction} className="mt-3 flex flex-wrap items-start gap-3">
        <label className="text-xs font-medium">
          Name
          <input name="label" placeholder="Work" defaultValue={state.values?.label} className={`${inputClass} w-32`} />
          {e.label && <span className="mt-1 block text-xs text-red-600">{e.label}</span>}
        </label>
        <label className="min-w-64 flex-1 text-xs font-medium">
          Address or place
          <input
            name="address"
            placeholder="Thanksgiving Point, Lehi, UT"
            defaultValue={state.values?.address}
            className={inputClass}
          />
          {e.address && <span className="mt-1 block text-xs text-red-600">{e.address}</span>}
        </label>
        <button
          disabled={pending}
          className="mt-5 rounded-md bg-foreground px-3 py-1.5 text-sm font-medium text-background disabled:opacity-50"
        >
          {pending ? "Adding… (finding drive times)" : "Add point"}
        </button>
      </form>
      {state.message && (
        <p className={`mt-2 text-xs ${state.ok ? "text-green-700 dark:text-green-400" : "text-red-600"}`}>
          {state.message}
        </p>
      )}
    </section>
  );
}
