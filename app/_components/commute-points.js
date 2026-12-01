"use client";

import { useActionState } from "react";
import { addCommutePoint, deleteCommutePoint } from "./actions";

const initialState = { ok: false, errors: {}, message: "", values: { label: "", address: "" } };
const inputClass =
  "mt-1 block w-full rounded-lg border border-brand-200 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100";

// The places this search commutes to. Each listing shows its longest drive among these.
export default function CommutePoints({ points, searchId }) {
  const [state, formAction, pending] = useActionState(addCommutePoint, initialState);
  const e = state.errors ?? {};

  return (
    <div>
      {points.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {points.map((p) => (
            <li
              key={p.id}
              title={p.address}
              className="flex items-center gap-1.5 rounded-full border border-brand-200 bg-brand-50 py-0.5 pl-3 pr-1 text-sm"
            >
              <span aria-hidden="true">📍</span>
              <span className="font-medium text-brand-800">{p.label}</span>
              <span className="max-w-40 truncate text-foreground/55">{p.city ?? p.address}</span>
              <form action={deleteCommutePoint}>
                <input type="hidden" name="id" value={p.id} />
                <button
                  aria-label={`Remove ${p.label}`}
                  className="rounded-full px-1.5 text-brand-700/70 hover:bg-brand-100 hover:text-brand-800"
                >
                  ×
                </button>
              </form>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-foreground/60">No commute points yet. Add one to see drive times.</p>
      )}

      {/* key resets the inputs after a successful add */}
      <form key={state.ok ? state.message : "form"} action={formAction} className="mt-3 flex flex-wrap items-start gap-2">
        <input type="hidden" name="search_id" value={searchId ?? ""} />
        <label className="text-xs font-medium text-foreground/70">
          Name
          <input name="label" placeholder="Work" defaultValue={state.values?.label} className={`${inputClass} w-28`} />
          {e.label && <span className="mt-1 block text-xs text-brand-700">{e.label}</span>}
        </label>
        <label className="min-w-56 flex-1 text-xs font-medium text-foreground/70">
          Address or place
          <input
            name="address"
            placeholder="Thanksgiving Point, Lehi, UT"
            defaultValue={state.values?.address}
            className={inputClass}
          />
          {e.address && <span className="mt-1 block text-xs text-brand-700">{e.address}</span>}
        </label>
        <button
          disabled={pending}
          className="mt-5 rounded-lg border border-brand-300 bg-white px-3 py-1.5 text-sm font-medium text-brand-700 hover:bg-brand-50 disabled:opacity-50"
        >
          {pending ? "Finding it…" : "+ Add point"}
        </button>
      </form>
      {state.message && (
        <p className={`mt-2 text-xs ${state.ok ? "text-green-700" : "text-brand-700"}`}>{state.message}</p>
      )}
    </div>
  );
}
