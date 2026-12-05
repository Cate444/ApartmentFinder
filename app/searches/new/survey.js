"use client";

import { useActionState, useState } from "react";
import { createSearch } from "../actions";
import { AMENITY_OPTIONS, CITY_OPTIONS, FURNISHED_OPTIONS, amenityLabel, autoSearchName } from "@/lib/search";

const EMPTY = {
  name: "",
  stay_months: 4,
  start_date: "",
  points: [],
  max_commute_minutes: null,
  min_price: "",
  max_price: "",
  beds_min: "",
  beds_max: "",
  baths_min: "",
  baths_max: "",
  needs_pets: false,
  furnished: "any",
  must_haves: [],
  cities: [],
};

// What "Don't care" resets on each step
const CLEAR = {
  stay: { stay_months: 4, start_date: "" },
  commute: { points: [], max_commute_minutes: null },
  maxCommute: { max_commute_minutes: null },
  budget: { min_price: "", max_price: "" },
  size: { beds_min: "", beds_max: "", baths_min: "", baths_max: "" },
  lifestyle: { needs_pets: false, furnished: "any" },
  mustHaves: { must_haves: [] },
  cities: { cities: [] },
};

const input =
  "mt-1 block w-full rounded-xl border border-brand-200 bg-white px-3 py-2.5 text-base outline-none transition focus:border-brand-500 focus:ring-4 focus:ring-brand-100";
const money = (n) => `$${Number(n).toLocaleString()}`;

function Chip({ on, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`rounded-full border px-4 py-2 text-sm font-medium transition ${
        on ? "border-brand-600 bg-brand-600 text-white shadow-sm" : "border-brand-200 bg-white text-foreground/80 hover:border-brand-400 hover:bg-brand-50"
      }`}
    >
      {children}
    </button>
  );
}

function NumberField({ label, value, onChange, prefix, step = "1", placeholder = "Any" }) {
  return (
    <label className="block text-sm font-medium text-foreground/75">
      {label}
      <div className="relative">
        {prefix && <span className="absolute left-3 top-1/2 mt-0.5 -translate-y-1/2 text-foreground/40">{prefix}</span>}
        <input
          type="number"
          min="0"
          step={step}
          inputMode="decimal"
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          className={`${input} ${prefix ? "pl-7" : ""}`}
        />
      </div>
    </label>
  );
}

const toggle = (list, item) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

// today: from the server (for the suggested name); missing while the page is still loading
export default function Survey({ suggestions, today }) {
  const [a, setA] = useState(EMPTY);
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState({ label: "", address: "" });
  const [state, formAction, pending] = useActionState(createSearch, { ok: false, message: "" });
  const set = (patch) => setA((prev) => ({ ...prev, ...patch }));

  const range = (min, max, fmt = (x) => x) =>
    min === "" && max === "" ? null : min !== "" && max !== "" ? `${fmt(min)} – ${fmt(max)}` : min !== "" ? `${fmt(min)}+` : `up to ${fmt(max)}`;

  const steps = [
    {
      key: "stay",
      title: "How long are you staying?",
      hint: "Totals are calculated for your whole stay, not just one month's rent.",
      body: (
        <>
          <div className="flex flex-wrap gap-2">
            {[1, 2, 3, 4, 5, 6, 9, 12].map((m) => (
              <Chip key={m} on={a.stay_months === m} onClick={() => set({ stay_months: m })}>
                {m} month{m > 1 ? "s" : ""}
              </Chip>
            ))}
          </div>
          <label className="mt-6 block max-w-xs text-sm font-medium text-foreground/75">
            Move-in date <span className="font-normal text-foreground/50">(optional)</span>
            <input type="date" value={a.start_date} onChange={(e) => set({ start_date: e.target.value })} className={input} />
          </label>
          <p className="mt-1 text-xs text-foreground/50">We&apos;ll hide places that won&apos;t be ready within 2 weeks of it.</p>
        </>
      ),
    },
    {
      key: "commute",
      title: "Where do you need to get to?",
      hint: "Work, campus, family: add as many as you like. Each place shows its longest drive.",
      body: (
        <>
          {a.points.length > 0 && (
            <ul className="mb-4 flex flex-wrap gap-2">
              {a.points.map((p, i) => (
                <li key={`${p.label}-${i}`} className="flex items-center gap-1.5 rounded-full border border-brand-200 bg-brand-50 py-1 pl-3 pr-1 text-sm">
                  📍 <span className="font-medium text-brand-800">{p.label}</span>
                  <span className="max-w-48 truncate text-foreground/55">{p.city ?? p.address}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${p.label}`}
                    onClick={() => set({ points: a.points.filter((_, j) => j !== i) })}
                    className="rounded-full px-1.5 text-brand-700/70 hover:bg-brand-100"
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="grid gap-3 sm:grid-cols-[10rem_1fr_auto] sm:items-end">
            <label className="text-sm font-medium text-foreground/75">
              Label <span className="font-normal text-foreground/50">(work, school…)</span>
              <input value={draft.label} placeholder="Work" onChange={(e) => setDraft({ ...draft, label: e.target.value })} className={input} />
            </label>
            <label className="text-sm font-medium text-foreground/75">
              Address or place
              <input
                value={draft.address}
                placeholder="Thanksgiving Point, Lehi, UT"
                onChange={(e) => setDraft({ ...draft, address: e.target.value })}
                className={input}
              />
            </label>
            <button
              type="button"
              disabled={!draft.label.trim() || !draft.address.trim()}
              onClick={() => {
                set({ points: [...a.points, { label: draft.label.trim(), address: draft.address.trim() }] });
                setDraft({ label: "", address: "" });
              }}
              className="rounded-xl border border-brand-300 bg-white px-4 py-2.5 font-medium text-brand-700 hover:bg-brand-50 disabled:opacity-40"
            >
              + Add
            </button>
          </div>
          {suggestions.filter((s) => !a.points.some((p) => p.address === s.address)).length > 0 && (
            <div className="mt-5">
              <p className="text-xs font-medium uppercase tracking-wide text-foreground/45">Used before</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {suggestions
                  .filter((s) => !a.points.some((p) => p.address === s.address))
                  .map((s) => (
                    <button
                      key={s.address}
                      type="button"
                      onClick={() => set({ points: [...a.points, s] })}
                      className="rounded-full border border-dashed border-brand-300 px-3 py-1 text-sm text-brand-700 hover:bg-brand-50"
                    >
                      + {s.label} <span className="text-foreground/50">({s.city ?? s.address})</span>
                    </button>
                  ))}
              </div>
            </div>
          )}
        </>
      ),
    },
    {
      key: "maxCommute",
      title: "What's the longest drive you'd put up with?",
      hint: a.points.length
        ? "Places where any of your drives is longer get hidden. Times assume no traffic."
        : "You didn't add any commute points, so this won't filter anything. Feel free to skip.",
      body: (
        <>
          <div className="flex flex-wrap gap-2">
            {[10, 15, 20, 25, 30, 40, 60].map((m) => (
              <Chip key={m} on={a.max_commute_minutes === m} onClick={() => set({ max_commute_minutes: m })}>
                {m} min
              </Chip>
            ))}
          </div>
          <div className="mt-5 max-w-40">
            <NumberField
              label="Or exactly"
              value={a.max_commute_minutes ?? ""}
              placeholder="Minutes"
              onChange={(v) => set({ max_commute_minutes: v === "" ? null : Number(v) })}
            />
          </div>
        </>
      ),
    },
    {
      key: "budget",
      title: "What's your monthly rent budget?",
      hint: "Leave either side blank if it doesn't matter.",
      body: (
        <div className="grid max-w-md grid-cols-2 gap-4">
          <NumberField label="Min rent" prefix="$" step="50" value={a.min_price} onChange={(v) => set({ min_price: v })} />
          <NumberField label="Max rent" prefix="$" step="50" value={a.max_price} onChange={(v) => set({ max_price: v })} />
        </div>
      ),
    },
    {
      key: "size",
      title: "How much space do you need?",
      hint: "A max helps hide big per-bedroom student houses (a $500 4-bed is usually singles housing).",
      body: (
        <div className="grid max-w-md grid-cols-2 gap-4">
          <NumberField label="Min bedrooms" value={a.beds_min} onChange={(v) => set({ beds_min: v })} />
          <NumberField label="Max bedrooms" value={a.beds_max} onChange={(v) => set({ beds_max: v })} />
          <NumberField label="Min bathrooms" step="0.5" value={a.baths_min} onChange={(v) => set({ baths_min: v })} />
          <NumberField label="Max bathrooms" step="0.5" value={a.baths_max} onChange={(v) => set({ baths_max: v })} />
        </div>
      ),
    },
    {
      key: "lifestyle",
      title: "Pets and furniture",
      body: (
        <>
          <p className="text-sm font-medium text-foreground/75">Do you have pets?</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Chip on={a.needs_pets} onClick={() => set({ needs_pets: true })}>Yes, must allow pets</Chip>
            <Chip on={!a.needs_pets} onClick={() => set({ needs_pets: false })}>Don&apos;t care</Chip>
          </div>
          <p className="mt-6 text-sm font-medium text-foreground/75">Furnished?</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {FURNISHED_OPTIONS.map(([v, label]) => (
              <Chip key={v} on={a.furnished === v} onClick={() => set({ furnished: v })}>
                {label}
              </Chip>
            ))}
          </div>
        </>
      ),
    },
    {
      key: "mustHaves",
      title: "What would you love to have?",
      hint: "Places that mention more of these rank higher. Nothing gets hidden: lots of posts never mention their dishwasher or AC.",
      body: (
        <div className="flex flex-wrap gap-2">
          {AMENITY_OPTIONS.map(([k, label]) => (
            <Chip key={k} on={a.must_haves.includes(k)} onClick={() => set({ must_haves: toggle(a.must_haves, k) })}>
              {label}
            </Chip>
          ))}
        </div>
      ),
    },
    {
      key: "cities",
      title: "Any cities in particular?",
      hint: "Pick none to search all of Utah County.",
      body: (
        <div className="flex flex-wrap gap-2">
          {CITY_OPTIONS.map((c) => (
            <Chip key={c} on={a.cities.includes(c)} onClick={() => set({ cities: toggle(a.cities, c) })}>
              {c}
            </Chip>
          ))}
        </div>
      ),
    },
    {
      key: "review",
      title: "Looks good?",
      hint: "Name your search so you can find it again later, or leave it blank and we\u2019ll name it for you.",
      body: (
        <>
          <label className="block max-w-md text-sm font-medium text-foreground/75">
            Search name <span className="font-normal text-foreground/50">(optional)</span>
            <input value={a.name} placeholder={today ? autoSearchName(a.points, a.stay_months, today) : ""} onChange={(e) => set({ name: e.target.value })} className={input} />
          </label>
          <dl className="mt-6 divide-y divide-brand-100 rounded-2xl border border-brand-100 bg-white">
            {[
              ["Stay", `${a.stay_months} months${a.start_date ? ` from ${a.start_date}` : ""}`, 0],
              ["Commute points", a.points.map((p) => p.label).join(", ") || "None", 1],
              ["Max commute", a.max_commute_minutes ? `${a.max_commute_minutes} min` : null, 2],
              ["Rent", range(a.min_price, a.max_price, money), 3],
              ["Bedrooms", range(a.beds_min, a.beds_max), 4],
              ["Bathrooms", range(a.baths_min, a.baths_max), 4],
              ["Pets", a.needs_pets ? "Must allow pets" : null, 5],
              ["Furnished", a.furnished === "any" ? null : a.furnished, 5],
              ["Nice-to-haves", a.must_haves.map((k) => amenityLabel[k]).join(", ") || null, 6],
              ["Cities", a.cities.join(", ") || "Anywhere in Utah County", 7],
            ].map(([label, value, goTo]) => (
              <div key={label} className="flex items-center gap-4 px-4 py-2.5 text-sm">
                <dt className="w-36 shrink-0 text-foreground/55">{label}</dt>
                <dd className={`flex-1 ${value ? "font-medium" : "text-foreground/40"}`}>{value ?? "Don't care"}</dd>
                <button type="button" onClick={() => setStep(goTo)} className="text-xs text-brand-700 hover:underline">
                  Edit
                </button>
              </div>
            ))}
          </dl>
        </>
      ),
    },
  ];

  const current = steps[step];
  const last = step === steps.length - 1;
  const next = () => setStep((s) => Math.min(s + 1, steps.length - 1));
  const back = () => setStep((s) => Math.max(s - 1, 0));
  const dontCare = () => {
    set(CLEAR[current.key]);
    next();
  };
  // A server error about a commute address sends you back to that question
  const errorStep = state.step === "commute" ? 1 : null;

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <div className="flex items-center justify-between text-xs font-medium text-foreground/50">
        <span>
          Question {step + 1} of {steps.length}
        </span>
        {step > 0 && (
          <button type="button" onClick={back} className="hover:text-brand-700">
            ← Back
          </button>
        )}
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-brand-100">
        <div className="h-full rounded-full bg-brand-500 transition-all duration-500" style={{ width: `${((step + 1) / steps.length) * 100}%` }} />
      </div>

      <section key={current.key} className="af-fade-up mt-8 rounded-3xl border border-brand-100 bg-white p-6 shadow-sm sm:p-8">
        <h1 className="font-display text-3xl text-brand-800 sm:text-4xl">{current.title}</h1>
        {current.hint && <p className="mt-2 text-foreground/60">{current.hint}</p>}
        <div className="mt-6">{current.body}</div>
      </section>

      {state.message && !state.ok && (
        <div className="mt-4 rounded-xl border border-brand-200 bg-brand-50 p-3 text-sm text-brand-800">
          {state.message}
          {errorStep != null && step !== errorStep && (
            <button type="button" onClick={() => setStep(errorStep)} className="ml-2 font-medium underline">
              Fix it
            </button>
          )}
        </div>
      )}

      <div className="mt-6 flex items-center justify-between gap-3">
        {!last ? (
          <button type="button" onClick={dontCare} className="rounded-xl px-4 py-3 text-sm font-medium text-foreground/60 hover:bg-brand-50 hover:text-brand-700">
            {current.key === "commute" ? "No commute to worry about" : "Don't care"}
          </button>
        ) : (
          <span />
        )}
        {!last ? (
          <button type="button" onClick={next} className="rounded-xl bg-brand-600 px-6 py-3 font-semibold text-white shadow-sm transition hover:bg-brand-700">
            Next →
          </button>
        ) : (
          <form action={formAction}>
            <input type="hidden" name="answers" value={JSON.stringify(a)} />
            <button
              disabled={pending}
              className="rounded-xl bg-brand-600 px-6 py-3 font-semibold text-white shadow-md transition hover:bg-brand-700 disabled:opacity-60"
            >
              {pending ? "Saving your search…" : "Find apartments 🏠"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
