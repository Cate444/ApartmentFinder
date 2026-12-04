-- Migration 009: real logins (Supabase Auth)
-- Run AFTER 008: Supabase → SQL Editor → New query → paste → Run.
--
-- Each person who signs up gets a Supabase Auth account (auth.users: email + hashed password) and,
-- on their first page load, a row in our users table linked by auth_id (lib/auth.js makes it).
-- Everything else already has a user_id, so each person sees only their own searches, commute
-- points, shortlist, notes, quotes, and cost numbers. Listings and vendors stay shared.

-- auth_id must be a real login; deleting the login deletes the user and (by cascade) their data
alter table users
  add constraint users_auth_id_fkey foreign key (auth_id) references auth.users(id) on delete cascade;

-- ---------------------------------------------------------------------------
-- ONE-TIME, AFTER you create your own account in the app: move the old built-in user's data
-- (your searches, shortlist, notes) onto your account. Put your sign-up email in BOTH places, then run
-- this block on its own.
-- ---------------------------------------------------------------------------
-- begin;
--   -- the empty users row the app made for your new login: its data moves to the old row instead
--   delete from users where email = 'YOUR_EMAIL' and id <> '00000000-0000-0000-0000-000000000001';
--   update users
--     set auth_id = (select id from auth.users where email = 'YOUR_EMAIL'),
--         email   = 'YOUR_EMAIL'
--     where id = '00000000-0000-0000-0000-000000000001';
-- commit;
