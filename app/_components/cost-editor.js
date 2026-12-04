"use client";

import { useActionState, useState } from "react";
import { saveCostOverrides } from "./actions";
import TermsForm from "./terms-form";

const money = (n) => (n == null ? "?" : `$${Math.round(Number(n)).toLocaleString()}`);
const box =
  "mt-1 block w-full rounded-lg border border-brand-200 bg-white px-2 py-1.5 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100";

// The cost breakdown on a listing's page: every line of the total, where it came from, and two ways
// to change it: your own numbers (rent, utilities, move-in fees, deposit) and the landlord's
// short-term terms (saved on the vendor, so it covers all their listings).
export default function CostEditor({ listing, cost, months, overrides, vendor, quote, vendorListingCount }) {
  const [open, setOpen] = useState(null); // "numbers" | "terms" | null
  const toggle = (which) => setOpen((v) => (v === which ? null : which));

  return (
    <div>
      {cost.status === "refuses" && (
        <p className="rounded-xl bg-neutral-100 p-3 text-sm text-neutral-700">
          The landlord only does 12-month leases, so there&apos;s no short-stay total. If that changes, update the short-term terms below.
        </p>
      )}
      {cost.status === "no_price" && (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">The post has no rent price. Enter it under Edit numbers.</p>
      )}

      {cost.lines.length > 0 && (
        <table className="w-full text-sm">
          <tbody>
            {cost.lines.map((line) => (
              <tr key={line.label} className="border-b border-brand-50">
                <td className="py-1.5 pr-4">
                  {line.label}
                  {line.estimated && <span className="ml-1.5 rounded bg-amber-50 px-1.5 text-[11px] text-amber-800">estimate</span>}
                  {line.yours && <span className="ml-1.5 rounded bg-blue-50 px-1.5 text-[11px] text-blue-800">your number</span>}
                  {line.oneTime && <span className="ml-1.5 text-[11px] text-foreground/45">one-time</span>}
                </td>
                <td className="py-1.5 text-right tabular-nums">{money(line.amount)}</td>
              </tr>
            ))}
            {cost.status === "unknown" && (
              <tr className="border-b border-brand-50">
                <td className="py-1.5 pr-4 text-amber-700">
                  + short-term premium or fee{" "}
                  <button type="button" onClick={() => toggle("terms")} className="underline">
                    (unknown: record it)
                  </button>
                </td>
                <td className="py-1.5 text-right">?</td>
              </tr>
            )}
            <tr className="font-semibold">
              <td className="pt-2 pr-4">Total for {months} months</td>
              <td className="pt-2 text-right font-display text-xl text-brand-700 tabular-nums">{money(cost.total)}</td>
            </tr>
            <tr className="text-xs text-foreground/55">
              <td className="pr-4">≈ per month, all-in</td>
              <td className="text-right tabular-nums">{money(cost.total / months)}</td>
            </tr>
          </tbody>
        </table>
      )}
      {cost.refundableDeposit && (
        <p className="mt-3 text-xs text-foreground/60">
          Plus a <span className="font-semibold">{money(cost.refundableDeposit)}</span> refundable deposit due at move-in (not in the
          total, since you get it back){overrides.deposit != null ? " · your number" : ""}.
        </p>
      )}
      {listing.lease_terms?.short_term_notes && (
        <p className="mt-2 text-xs text-foreground/60">The post says: “{listing.lease_terms.short_term_notes}”</p>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <ToggleButton active={open === "numbers"} onClick={() => toggle("numbers")}>
          ✏️ Edit numbers
        </ToggleButton>
        <ToggleButton active={open === "terms"} onClick={() => toggle("terms")}>
          📞 {quote || (vendor && vendor.short_term_policy !== "unknown") ? "Edit short-term terms" : "Record short-term terms"}
        </ToggleButton>
      </div>
      {open === "numbers" && (
        // Remount after a reset so the boxes empty out
        <NumbersForm key={Object.values(overrides).every((v) => v == null) ? "none" : "some"} listing={listing} cost={cost} overrides={overrides} months={months} />
      )}
      {open === "terms" && <TermsForm listingId={listing.id} vendor={vendor} quote={quote} vendorListingCount={vendorListingCount} />}
    </div>
  );
}

function ToggleButton({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={active}
      className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
        active ? "border-transparent bg-blue-100 text-blue-900" : "border-brand-200 bg-white text-foreground/80 hover:bg-brand-50"
      }`}
    >
      {children}
    </button>
  );
}

// Your numbers win over the listing's. Placeholders show what's used now, so blank = keep that.
function NumbersForm({ listing, cost, overrides, months }) {
  const [state, action, pending] = useActionState(saveCostOverrides, { ok: false, errors: {}, message: "" });
  const e = state.errors ?? {};
  const lineSum = (field) => cost.lines.filter((l) => l.field === field && l.oneTime).reduce((s, l) => s + l.amount, 0);
  const utilities = cost.lines.find((l) => l.field === "utilities_monthly");

  const fields = [
    ["rent_override", "Rent per month", overrides.rent, listing.base_rent],
    ["utilities_monthly_override", "Utilities per month", overrides.utilities_monthly, utilities ? utilities.amount / months : null],
    ["move_in_fees_override", "Move-in fees, one-time total", overrides.move_in_fees, lineSum("move_in_fees")],
    ["deposit_override", "Refundable deposit", overrides.deposit, cost.refundableDeposit],
  ];

  return (
    <form action={action} className="mt-3 rounded-xl border border-brand-100 bg-brand-50/50 p-3">
      <input type="hidden" name="listing_id" value={listing.id} />
      <p className="text-xs text-foreground/60">
        Got a real number (after a call or tour)? Enter it to replace the listing&apos;s or our estimate. Leave a box blank to keep what&apos;s
        shown in grey. Only affects this listing.
      </p>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        {fields.map(([name, label, value, current]) => (
          <label key={name} className="block text-xs font-medium text-foreground/65">
            {label}
            <input
              name={name}
              inputMode="decimal"
              defaultValue={value ?? ""}
              placeholder={current != null ? `$${Math.round(current).toLocaleString()}` : "$"}
              className={box}
            />
            {e[name] && <span className="mt-0.5 block text-xs text-brand-700">{e[name]}</span>}
          </label>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          name="intent"
          value="save"
          disabled={pending}
          className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-700 disabled:opacity-50"
        >
          {pending ? "Saving…" : "Save numbers"}
        </button>
        {Object.values(overrides).some((v) => v != null) && (
          <button name="intent" value="reset" disabled={pending} className="text-xs text-foreground/60 underline hover:text-brand-700">
            Use the listing&apos;s numbers again
          </button>
        )}
        {state.message && <span className={`text-xs ${state.ok ? "text-green-700" : "text-brand-700"}`}>{state.message}</span>}
      </div>
    </form>
  );
}
