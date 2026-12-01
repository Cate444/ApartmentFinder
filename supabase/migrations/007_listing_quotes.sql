-- Migration 007: short-term terms for a single listing
-- Run AFTER 006: Supabase → SQL Editor → New query → paste → Run.
--
-- Most short-term terms belong to a vendor (one answer covers all their listings). But many Craigslist
-- posts name no landlord at all, so "Record short-term terms" on those saves the answer for just that
-- listing. The table from 001 was never used (0 rows), so it is rebuilt with the same fields as the
-- vendor terms; the cost math then treats both the same way. A listing's own quote wins over its
-- vendor's terms.

drop table short_term_quotes;

create table short_term_quotes (
  id                          uuid primary key default gen_random_uuid(),
  listing_id                  uuid not null references listings(id) on delete cascade,
  user_id                     uuid not null references users(id) on delete cascade,
  -- same meanings as vendors.short_term_policy ('unknown' isn't stored: no row = not asked)
  short_term_policy           text not null check (short_term_policy in ('none','premium','flat_fee','both','refuses')),
  short_term_monthly_premium  numeric(10,2) check (short_term_monthly_premium >= 0),
  short_term_flat_fee         numeric(10,2) check (short_term_flat_fee >= 0),
  min_lease_months            int check (min_lease_months > 0),
  phone                       text,
  notes                       text,
  quoted_at                   timestamptz not null default now(),
  unique (listing_id, user_id),  -- one current answer per listing; saving again updates it
  check (short_term_policy not in ('premium','both')  or short_term_monthly_premium is not null),
  check (short_term_policy not in ('flat_fee','both') or short_term_flat_fee is not null)
);

alter table short_term_quotes enable row level security;
