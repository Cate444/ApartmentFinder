// Cost engine: total cost of a stay, following the cost model in PLAN.md.
//
//   premium known  → (rent + premium) × months + utilities
//   flat fee known → rent × months + flat fee + utilities
//   both           → (rent + premium) × months + flat fee + utilities
//   none           → rent × months + utilities
//   refuses        → no short-term total ("12-month lease only")
//   unknown        → base total, flagged "short-term price unknown — ask"
//
// Utilities: included → $0; flat → the stated fee; variable or not stated → the stated amount,
// otherwise a rough rule-of-thumb estimate (always labeled as an estimate).

// Rough Utah County monthly utilities when a listing doesn't say (placeholder until the AI estimate step)
export const estimateUtilities = (beds) => 80 + 45 * Math.max(1, Number(beds) || 1);

export function utilitiesPerMonth(listing) {
  const { utilities_type: type, utilities_monthly: amount, beds } = listing;
  if (type === "included") return { amount: 0, estimated: false, label: "included" };
  if (amount != null) return { amount: Number(amount), estimated: type !== "flat", label: type === "flat" ? "flat fee" : "stated" };
  return { amount: estimateUtilities(beds), estimated: true, label: type === "variable" ? "est., you pay usage" : "est., not stated" };
}

/**
 * @param listing  { base_rent, beds, utilities_type, utilities_monthly }
 * @param terms    { short_term_policy, short_term_monthly_premium, short_term_flat_fee } or null (unknown)
 * @param months   length of the stay
 * @returns { status, total, lines: [{label, amount, estimated}], hasEstimate }
 */
export function stayCost(listing, terms, months) {
  const rent = Number(listing.base_rent);
  const policy = terms?.short_term_policy ?? "unknown";
  if (!Number.isFinite(rent) || rent <= 0) return { status: "no_price", total: null, lines: [], hasEstimate: false };
  if (policy === "refuses") return { status: "refuses", total: null, lines: [], hasEstimate: false };

  const premium = ["premium", "both"].includes(policy) ? Number(terms.short_term_monthly_premium) : 0;
  const fee = ["flat_fee", "both"].includes(policy) ? Number(terms.short_term_flat_fee) : 0;
  const util = utilitiesPerMonth(listing);

  const lines = [{ label: `Rent $${rent.toLocaleString()} × ${months} mo`, amount: rent * months, estimated: false }];
  if (premium) lines.push({ label: `Short-term premium $${premium} × ${months} mo`, amount: premium * months, estimated: false });
  if (fee) lines.push({ label: "Short-term fee (one-time)", amount: fee, estimated: false });
  lines.push({
    label: `Utilities ${util.amount ? `$${util.amount} × ${months} mo` : ""} (${util.label})`.replace("  ", " "),
    amount: util.amount * months,
    estimated: util.estimated,
  });

  return {
    status: policy === "unknown" ? "unknown" : "known",
    total: lines.reduce((sum, l) => sum + l.amount, 0),
    lines,
    hasEstimate: lines.some((l) => l.estimated),
  };
}

// ---------------------------------------------------------------------------
// SAMPLE short-term terms, for previewing the feed before any vendor has been called.
// Deterministic (same id → same sample), and every result is marked sample: true.
// ---------------------------------------------------------------------------
function hash(text) {
  let h = 2166136261;
  for (const c of String(text)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

export function sampleTerms(id) {
  const h = hash(id);
  const step = (n, lo, hi) => lo + (Math.floor(h / n) % ((hi - lo) / 25 + 1)) * 25; // multiples of $25
  const kinds = ["premium", "premium", "flat_fee", "flat_fee", "both", "none", "refuses"];
  const policy = kinds[h % kinds.length];
  return {
    sample: true,
    short_term_policy: policy,
    short_term_monthly_premium: ["premium", "both"].includes(policy) ? step(7, 75, 300) : null,
    short_term_flat_fee: ["flat_fee", "both"].includes(policy) ? step(97, 250, 750) : null,
  };
}
