// Cost engine: total cost of a stay, following the cost model in PLAN.md.
//
//   premium known  → (rent + premium) × months + utilities
//   flat fee known → rent × months + flat fee + utilities
//   both           → (rent + premium) × months + flat fee + utilities
//   none           → rent × months + utilities
//   refuses        → no short-term total ("12-month lease only")
//   unknown        → base total, flagged "short-term price unknown — ask"
//
// Every total also adds one-time move-in fees (see moveInFees below). A refundable deposit is shown
// as cash due at move-in but left out of the total, since you get it back.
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

// ---------------------------------------------------------------------------
// One-time move-in fees (PLAN.md: application + admin + non-refundable deposit), plus pet fees when
// the search needs pets. Sources, best first:
//   1. the AI overview's move-in fee estimate (it read the whole post, so it catches admin fees)
//   2. the fees posted on the listing (Rentler's "Policies & fees"; Craigslist's application fee note)
//   3. a typical application fee, labeled as an estimate
// ---------------------------------------------------------------------------
export const ADULTS = 2; // a couple applying together
export const ESTIMATED_APPLICATION_FEE = 50; // one fee; many places charge per adult, so a rough couple total

// 35 → 35; "$1,200 per adult" → 1200; anything else → null
const dollars = (v) => {
  if (typeof v === "number") return v;
  const m = String(v ?? "").match(/\$\s*([\d,]+(?:\.\d+)?)/);
  return m ? Number(m[1].replace(/,/g, "")) : null;
};

export function moveInFees(listing, { overview = null, needsPets = false, months = 1 } = {}) {
  const fees = listing.fees ?? {};
  const lines = [];
  const aiFees = overview?.estimated_costs?.move_in_fees;

  if (aiFees) {
    lines.push({
      label: `Move-in fees (AI ${aiFees.stated ? "read from the listing" : "estimate"})`,
      amount: Math.round((aiFees.low + aiFees.high) / 2),
      estimated: !aiFees.stated,
      oneTime: true,
    });
  } else {
    // A couple is two applicants: double a fee that's charged per adult
    const perAdult = /per (adult|person|applicant|individual)|each (adult|person|applicant)|\/ ?(adult|person|applicant)/i.test(
      String(fees.application_fee_details ?? "")
    );
    const posted = dollars(fees.application) ?? dollars(fees.application_fee_details);
    const application = posted != null && perAdult ? posted * ADULTS : posted;
    lines.push({
      label: perAdult ? `Application fee ($${posted} × ${ADULTS} adults)` : "Application fee",
      amount: application ?? ESTIMATED_APPLICATION_FEE,
      estimated: application == null,
      oneTime: true,
    });
    const deposit = dollars(fees.deposit);
    const refundable = dollars(fees.deposit_refundable_amount);
    if (deposit != null && refundable != null && deposit > refundable) {
      lines.push({ label: "Non-refundable part of deposit", amount: deposit - refundable, estimated: false, oneTime: true });
    }
  }

  if (needsPets) {
    const petDeposit = dollars(fees.pet_deposit);
    const petRent = dollars(fees.pet_rent_monthly);
    if (petDeposit) lines.push({ label: "Pet deposit", amount: petDeposit, estimated: false, oneTime: true });
    if (petRent) lines.push({ label: `Pet rent $${petRent} × ${months} mo`, amount: petRent * months, estimated: false });
  }

  // Cash due at move-in that comes back: the refundable amount if posted, else the whole deposit
  const refundableDeposit = dollars(fees.deposit_refundable_amount) ?? dollars(fees.deposit);
  return { lines: lines.filter((l) => l.amount > 0), refundableDeposit: refundableDeposit || null };
}

// Your own numbers for a listing (user_listings.*_override, migration 008); null = not set
export function overridesFrom(userListing) {
  const n = (v) => (v == null ? null : Number(v));
  return {
    rent: n(userListing?.rent_override),
    utilities_monthly: n(userListing?.utilities_monthly_override),
    move_in_fees: n(userListing?.move_in_fees_override),
    deposit: n(userListing?.deposit_override),
  };
}

/**
 * @param listing  { base_rent, beds, utilities_type, utilities_monthly, fees }
 * @param terms    { short_term_policy, short_term_monthly_premium, short_term_flat_fee } or null (unknown)
 * @param months   length of the stay
 * @param extras   { overview (ai_summaries row), needsPets } for the move-in fees;
 *                 { overrides } from overridesFrom(): your numbers win over the listing's
 * @returns { status, total, lines: [{label, amount, estimated, oneTime, field, yours}], hasEstimate, refundableDeposit }
 *          field = which override edits the line ("rent" | "utilities_monthly" | "move_in_fees")
 */
export function stayCost(listing, terms, months, extras = {}) {
  const yours = extras.overrides ?? {};
  const rent = yours.rent ?? Number(listing.base_rent);
  const policy = terms?.short_term_policy ?? "unknown";
  const empty = { total: null, lines: [], hasEstimate: false, refundableDeposit: null };
  if (!Number.isFinite(rent) || rent <= 0) return { status: "no_price", ...empty };
  if (policy === "refuses") return { status: "refuses", ...empty };

  const premium = ["premium", "both"].includes(policy) ? Number(terms.short_term_monthly_premium) : 0;
  const fee = ["flat_fee", "both"].includes(policy) ? Number(terms.short_term_flat_fee) : 0;
  const util =
    yours.utilities_monthly != null
      ? { amount: yours.utilities_monthly, estimated: false, label: "your number" }
      : utilitiesPerMonth(listing);

  const lines = [
    {
      label: `Rent $${rent.toLocaleString()} × ${months} mo`,
      amount: rent * months,
      estimated: false,
      field: "rent",
      yours: yours.rent != null,
    },
  ];
  if (premium) lines.push({ label: `Short-term premium $${premium} × ${months} mo`, amount: premium * months, estimated: false, field: "terms" });
  if (fee) lines.push({ label: "Short-term fee (one-time)", amount: fee, estimated: false, oneTime: true, field: "terms" });
  lines.push({
    label: `Utilities ${util.amount ? `$${util.amount} × ${months} mo` : ""} (${util.label})`.replace("  ", " "),
    amount: util.amount * months,
    estimated: util.estimated,
    field: "utilities_monthly",
    yours: yours.utilities_monthly != null,
  });

  const moveIn = moveInFees(listing, { ...extras, months });
  if (yours.move_in_fees != null) {
    // Your number replaces the one-time move-in fees; monthly pet rent still applies
    lines.push({ label: "Move-in fees (your number)", amount: yours.move_in_fees, estimated: false, oneTime: true, field: "move_in_fees", yours: true });
    lines.push(...moveIn.lines.filter((l) => !l.oneTime));
  } else {
    lines.push(...moveIn.lines.map((l) => (l.oneTime ? { ...l, field: "move_in_fees" } : l)));
  }

  return {
    status: policy === "unknown" ? "unknown" : "known",
    total: lines.reduce((sum, l) => sum + l.amount, 0),
    lines,
    hasEstimate: lines.some((l) => l.estimated),
    refundableDeposit: yours.deposit ?? moveIn.refundableDeposit,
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
