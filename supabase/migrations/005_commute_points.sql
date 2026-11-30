-- Migration 005: commute points that belong to a user, not only to a saved search
-- Run AFTER 004: Supabase → SQL Editor → New query → paste → Run.
--
-- The listings page lets you add any number of commute points (work, campus, family...). Each
-- listing then shows its longest drive among them. Those points belong to the user; a saved search
-- can still own its own destinations later, so a row needs one owner or the other.

alter table destinations
  alter column search_id drop not null,
  add column user_id    uuid references users(id) on delete cascade,
  add column created_at timestamptz not null default now(),
  add constraint destinations_owner_check check (search_id is not null or user_id is not null);

create index destinations_user_idx on destinations(user_id);
