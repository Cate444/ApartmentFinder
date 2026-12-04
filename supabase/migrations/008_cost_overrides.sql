-- Migration 008: your own numbers for a listing's cost
-- Run AFTER 007: Supabase → SQL Editor → New query → paste → Run.
--
-- On a listing's page you can correct any line of the cost breakdown (e.g. after calling: "rent is
-- really $1,150", "utilities run about $90"). These are yours, not facts about the listing, so they
-- live on user_listings (one row per user + listing) next to your status and notes.
-- null = use what the listing says (or our estimate). Short-term terms keep their own home
-- (vendors / short_term_quotes), since one answer can cover all of a vendor's listings.

alter table user_listings
  add column rent_override               numeric(10,2) check (rent_override > 0),
  add column utilities_monthly_override  numeric(10,2) check (utilities_monthly_override >= 0),
  add column move_in_fees_override       numeric(10,2) check (move_in_fees_override >= 0),
  add column deposit_override            numeric(10,2) check (deposit_override >= 0);
