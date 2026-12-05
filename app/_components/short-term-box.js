"use client";

import { useState } from "react";
import TermsForm from "./terms-form";

const money = (n) => `$${Math.round(Number(n)).toLocaleString()}`;

// Its own box on a listing's page: what the landlord charges for a short lease, and a big button to
// record it after you call. Opens on its own while the price is still unknown.
export default function ShortTermBox({ listingId, cost, terms, vendor, quote, vendorListingCount }) {
  const unknown = cost.status === "unknown";
  const [open, setOpen] = useState(unknown);

  let status;
  if (cost.status === "refuses") status = { tone: "bg-neutral-100 text-neutral-700", text: "✕ They only do 12-month leases." };
  else if (unknown)
    status = {
      tone: "bg-amber-50 text-amber-900 ring-1 ring-amber-200",
      text: "? Unknown. Call and ask what a short lease costs, then record the answer here. Until then the total leaves it out.",
    };
  else if (cost.status === "known") {
    const parts = [
      terms.short_term_monthly_premium != null && `+${money(terms.short_term_monthly_premium)} per month`,
      terms.short_term_flat_fee != null && `a ${money(terms.short_term_flat_fee)} one-time fee`,
    ].filter(Boolean);
    status = {
      tone: "bg-green-50 text-green-900 ring-1 ring-green-200",
      text: `✓ ${parts.length ? `Short lease costs ${parts.join(" and ")}.` : "No extra charge for a short lease."}`,
    };
  }

  return (
    <div>
      {status && <p className={`rounded-xl p-3 text-sm ${status.tone}`}>{status.text}</p>}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mt-3 w-full rounded-xl border-2 border-dashed border-brand-300 bg-brand-50/40 px-4 py-3 text-base font-semibold text-brand-700 hover:bg-brand-50"
        >
          📞 {unknown ? "Record what they told you" : "Change the short-term terms"}
        </button>
      )}
      {open && <TermsForm listingId={listingId} vendor={vendor} quote={quote} vendorListingCount={vendorListingCount} />}
    </div>
  );
}
