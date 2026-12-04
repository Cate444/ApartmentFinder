// The original built-in user (see supabase/seed.sql). The app now uses the logged-in user (lib/auth.js);
// this id is only checked by scripts/check-db.mjs, and migration 009 links it to the owner's login.
export const DEFAULT_USER_ID = "00000000-0000-0000-0000-000000000001";

// Every table in supabase/migrations/
export const TABLES = [
  "users",
  "searches",
  "destinations",
  "sources",
  "listings",
  "price_snapshots",
  "short_term_quotes",
  "user_listings",
  "commutes",
  "ai_summaries",
  "vendors",
];
