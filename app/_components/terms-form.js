"use client";

import { useActionState, useState } from "react";
import { recordShortTermTerms } from "./actions";
import { POLICIES, policyByValue } from "@/app/vendors/policies";

const box =
  "mt-1 block w-full rounded-lg border border-brand-200 bg-white px-2 py-1.5 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100 disabled:bg-neutral-50 disabled:opacity-50";
const label = "block text-xs font-medium text-foreground/65";

// "What did they say about a short lease?" Saved on the vendor, so it updates every listing from them.
export default function TermsForm({ listingId, vendor, quote, vendorListingCount }) {
  const [state, formAction, pending] = useActionState(recordShortTermTerms, { ok: false, errors: {}, message: "" });
  // Prefill from what's on file: the listing's own answer, else the vendor's
  const known = quote ?? (vendor && vendor.short_term_policy !== "unknown" ? vendor : null);
  const [policy, setPolicy] = useState(known?.short_term_policy ?? "");
  const { needsPremium, needsFee } = policyByValue[policy] ?? {};
  const e = state.errors ?? {};
  const err = (k) => e[k] && <span className="mt-0.5 block text-xs text-brand-700">{e[k]}</span>;

  return (
    <form action={formAction} className="mt-3 rounded-xl border border-brand-100 bg-brand-50/50 p-3">
      <input type="hidden" name="listing_id" value={listingId} />
      <input type="hidden" name="vendor_id" value={vendor?.id ?? ""} />

      <p className="text-xs text-foreground/60">
        {vendor ? (
          <>
            Saved for <span className="font-semibold text-foreground">{vendor.name}</span>
            {vendorListingCount > 1 ? `: updates the total on all ${vendorListingCount} of their listings.` : "."}
          </>
        ) : (
          "No landlord is named on this post."
        )}{" "}
        Recording terms doesn&apos;t save the listing.
      </p>

      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        {!vendor && (
          <label className={`${label} sm:col-span-2`}>
            Company or landlord name <span className="font-normal text-foreground/45">(optional)</span>
            <input name="vendor_name" placeholder="e.g. Horizon Management" className={box} />
            <span className="mt-0.5 block text-xs font-normal text-foreground/45">
              Leave blank to save for just this listing. Add a name if they have other places, and it applies to all of them.
            </span>
            {err("vendor_name")}
          </label>
        )}
        <label className={`${label} sm:col-span-2`}>
          What did they say about a short lease?
          <select name="short_term_policy" value={policy} onChange={(ev) => setPolicy(ev.target.value)} className={box}>
            <option value="" disabled>
              Pick one…
            </option>
            {POLICIES.filter((p) => p.value !== "unknown").map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
          {err("short_term_policy")}
        </label>
        <label className={label}>
          Extra $ per month
          <input
            name="short_term_monthly_premium"
            type="number"
            min="0"
            step="1"
            disabled={!needsPremium}
            defaultValue={known?.short_term_monthly_premium ?? vendor?.short_term_monthly_premium ?? ""}
            className={box}
          />
          {err("short_term_monthly_premium")}
        </label>
        <label className={label}>
          One-time fee $
          <input
            name="short_term_flat_fee"
            type="number"
            min="0"
            step="1"
            disabled={!needsFee}
            defaultValue={known?.short_term_flat_fee ?? vendor?.short_term_flat_fee ?? ""}
            className={box}
          />
          {err("short_term_flat_fee")}
        </label>
        <label className={label}>
          Shortest lease (months)
          <input name="min_lease_months" type="number" min="1" step="1" defaultValue={known?.min_lease_months ?? vendor?.min_lease_months ?? ""} className={box} />
          {err("min_lease_months")}
        </label>
        <label className={label}>
          Phone
          <input name="phone" type="tel" defaultValue={known?.phone ?? vendor?.phone ?? ""} className={box} />
        </label>
        <label className={`${label} sm:col-span-2`}>
          Notes (who you talked to, conditions…)
          <textarea name="notes" rows={2} defaultValue={known?.notes ?? vendor?.notes ?? ""} className={box} />
        </label>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          disabled={pending}
          className="rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
        >
          {pending ? "Saving…" : "Save terms"}
        </button>
        {state.message && (
          <span className={`text-xs ${state.ok ? "text-green-700" : "text-brand-700"}`}>{state.message}</span>
        )}
      </div>
    </form>
  );
}
