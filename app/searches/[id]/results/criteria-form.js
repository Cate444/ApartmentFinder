"use client";

import { useActionState } from "react";
import { updateSearch } from "../../actions";
import { AMENITY_OPTIONS, CITY_OPTIONS, FURNISHED_OPTIONS } from "@/lib/search";

const box =
  "mt-1 block w-full rounded-lg border border-brand-200 bg-white px-2 py-1.5 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100";
const label = "block text-xs font-medium text-foreground/65";
const v = (x) => (x == null ? "" : String(Number(x)));

function Pair({ title, minName, maxName, min, max, step = "1", prefix }) {
  return (
    <fieldset>
      <legend className={label}>{title}</legend>
      <div className="flex items-center gap-1.5">
        <input name={minName} aria-label={`${title} min`} type="number" min="0" step={step} defaultValue={v(min)} placeholder={prefix ? `${prefix} min` : "min"} className={box} />
        <span className="mt-1 text-foreground/40">–</span>
        <input name={maxName} aria-label={`${title} max`} type="number" min="0" step={step} defaultValue={v(max)} placeholder={prefix ? `${prefix} max` : "max"} className={box} />
      </div>
    </fieldset>
  );
}

function CheckList({ title, name, options, selected, emptyText }) {
  return (
    <details className="group rounded-lg border border-brand-100 bg-white">
      <summary className="cursor-pointer list-none px-2.5 py-1.5 text-xs font-medium text-foreground/65">
        {title}: <span className="text-foreground">{selected.length ? `${selected.length} picked` : emptyText}</span>
        <span className="float-right text-brand-500 group-open:rotate-180">▾</span>
      </summary>
      <div className="grid max-h-56 grid-cols-1 gap-1 overflow-y-auto border-t border-brand-100 p-2.5">
        {options.map(([value, text]) => (
          <label key={value} className="flex items-center gap-2 text-sm">
            <input type="checkbox" name={name} value={value} defaultChecked={selected.includes(value)} className="accent-brand-600" />
            {text}
          </label>
        ))}
      </div>
    </details>
  );
}

// Edit a search while looking at its results. Blank = don't care. Saving updates the search and re-runs it.
export default function CriteriaForm({ search }) {
  const [state, formAction, pending] = useActionState(updateSearch, { ok: false, errors: {}, message: "" });
  const e = state.errors ?? {};

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="search_id" value={search.id} />
      <label className={label}>
        Search name
        <input name="name" defaultValue={search.name} className={box} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className={label}>
          Stay (months)
          <select name="stay_months" defaultValue={search.stay_months ?? 4} className={box}>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 18, 24].map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>
        <label className={label}>
          Move-in
          <input name="start_date" type="date" defaultValue={search.start_date ?? ""} className={box} />
        </label>
      </div>
      <Pair title="Rent / month" minName="min_price" maxName="max_price" min={search.min_price} max={search.max_price} step="50" prefix="$" />
      {(e.min_price || e.max_price) && <p className="text-xs text-brand-700">{e.min_price ?? e.max_price}</p>}
      <Pair title="Bedrooms" minName="beds_min" maxName="beds_max" min={search.beds_min} max={search.beds_max} />
      {(e.beds_min || e.beds_max) && <p className="text-xs text-brand-700">{e.beds_min ?? e.beds_max}</p>}
      <Pair title="Bathrooms" minName="baths_min" maxName="baths_max" min={search.baths_min} max={search.baths_max} step="0.5" />
      {(e.baths_min || e.baths_max) && <p className="text-xs text-brand-700">{e.baths_min ?? e.baths_max}</p>}
      <label className={label}>
        Max commute (minutes, longest drive)
        <input name="max_commute_minutes" type="number" min="1" step="1" placeholder="Don't care" defaultValue={search.max_commute_minutes ?? ""} className={box} />
        {e.max_commute_minutes && <span className="text-xs text-brand-700">{e.max_commute_minutes}</span>}
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className={label}>
          Furnished
          <select name="furnished" defaultValue={search.furnished ?? "any"} className={box}>
            {FURNISHED_OPTIONS.map(([val, text]) => (
              <option key={val} value={val}>
                {text}
              </option>
            ))}
          </select>
        </label>
        <label className="mt-5 flex items-center gap-2 text-sm">
          <input type="checkbox" name="needs_pets" defaultChecked={search.needs_pets} className="accent-brand-600" />
          🐾 Must allow pets
        </label>
      </div>
      <CheckList title="Cities" name="cities" options={CITY_OPTIONS.map((c) => [c, c])} selected={search.cities ?? []} emptyText="anywhere" />
      <CheckList title="Nice-to-haves (rank higher)" name="must_haves" options={AMENITY_OPTIONS} selected={search.must_haves ?? []} emptyText="none" />

      <button
        disabled={pending}
        className="w-full rounded-xl bg-brand-600 py-2.5 font-semibold text-white shadow-sm transition hover:bg-brand-700 disabled:opacity-60"
      >
        {pending ? "Updating results…" : "Update results"}
      </button>
      {state.message && <p className={`text-center text-xs ${state.ok ? "text-green-700" : "text-brand-700"}`}>{state.message}</p>}
    </form>
  );
}
