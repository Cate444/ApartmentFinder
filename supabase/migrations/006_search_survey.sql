-- Migration 006: searches hold everything the new-search survey asks
-- Run AFTER 005: Supabase → SQL Editor → New query → paste → Run.
--
-- Every question in the survey can be answered "don't care", which is stored as NULL (or 'any' /
-- false / an empty list) and means "don't filter on this". So dates are optional now, and the
-- stay length is stored directly in months for the cost math.

alter table searches
  alter column start_date drop not null,
  alter column end_date   drop not null,
  add column stay_months          int check (stay_months between 1 and 24),
  add column beds_max             numeric(3,1),
  add column baths_max            numeric(3,1),
  add column max_commute_minutes  int check (max_commute_minutes > 0),
  add column last_run_at          timestamptz not null default now(),
  add constraint searches_beds_range  check (beds_min  is null or beds_max  is null or beds_min  <= beds_max),
  add constraint searches_baths_range check (baths_min is null or baths_max is null or baths_min <= baths_max);

-- City of each commute point (from the address lookup), for a search's "general area"
alter table destinations add column city text;

create index searches_last_run_idx on searches(user_id, last_run_at desc);
