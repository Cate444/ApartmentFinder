# ERD — ApartmentFinder (current)

This is the database as built through migration 009. The [initial ERD in PROPOSAL.md](PROPOSAL.md#initial-erd) is the original 11/16 design. It is kept as submitted.

**What changed since the proposal.** A user interview on 11/18 showed that short-term pricing is set by the **vendor** (the property manager), not by each listing. One answer from a vendor ("+$150/mo for leases under 12 months") applies to every unit they manage. So the design gained:

- a `vendors` table holding the short-term terms: a monthly premium (x), a one-time flat fee (y), and a `not_viable` flag
- `listings.vendor_id` links each listing to its vendor
- crawl and AI-extraction columns on `listings`: the source's post id for de-duplication, rental type, occupancy (singles vs. married), level, utilities, and AI tracking

**Commute points (11/30).** `destinations` can belong to a **user** directly as well as to a search (migration 005). Each destination still needs an owner: a user, a search, or both. Points made in the new-search survey belong to both.

**Searches drive the app (11/30).** The app now starts with a survey that saves a `searches` row, and its results page filters the listings by it. Every question can be answered "don't care", stored as NULL (or `'any'`, `false`, an empty list), which means "don't filter on this". Migration 006 made the dates optional and added stay length, max beds/baths, max commute, and `last_run_at` (shown as "last searched"). Destinations gained a `city`, used for a search's general area.

**Per-listing quotes (11/30).** Many Craigslist posts name no landlord, so short-term terms can't go on a vendor. Migration 007 rebuilt the unused `short_term_quotes` table with the same fields as the vendor terms, one row per listing and user. A listing's own quote wins over its vendor's terms.

**AI overviews and your own numbers (12/02).** `ai_summaries` is now in use: on a listing's page you can ask for an AI overview, which is saved per listing and search (pros and cons depend on the search's criteria). Its `estimated_costs` holds dollar ranges for utilities, parking, move-in fees, and the refundable deposit; the move-in estimate feeds the stay total. Migration 008 added four `*_override` columns to `user_listings`: your own rent, utilities, move-in fees, and deposit for a listing (for example after a phone call). They are per user, so they sit next to your status and notes; null means "use the listing's number or our estimate".

**Logins (12/03).** People now sign up and log in with an email and password through Supabase Auth, which keeps the accounts (and hashed passwords) in its own `auth.users` table. Our `users` table stays the owner of everything; migration 009 made `users.auth_id` a foreign key to `auth.users(id)` with `on delete cascade`, so deleting a login deletes that person's searches, commute points, saved listings, notes, quotes, and cost numbers. The first time someone logs in, the app makes their `users` row. Listings, vendors, and drive times stay shared by everyone.

**Pasted listings (12/05).** Anyone can paste a post from a site we don't crawl (Facebook Marketplace, KSL, a complex's website). The AI reads it into a normal `listings` row with `created_by` set to that user and `source_id` set to the site the link is from ("Manual paste" when there's no link). No schema change was needed: `created_by` and the `paste` source kind were in the original design. A pasted listing is private: only its `created_by` user sees it, and the call sheet, duplicate hiding, and dead-post cleanup skip it.

**How to read the diagram.** Each box is one table. It lists every column, with its type on the left, then the column name, then a key marker: **PK** (primary key), **FK** (foreign key), or **UK** (unique). Coded columns have a short note on the right listing their allowed values or meaning. Each line joins two tables and is labeled with the foreign key column that makes the link; for example, `listings.vendor_id` points to `vendors.id`. The line ends show how many rows can be on each side: `||` = exactly one, `o|` = zero or one, and the crow's foot `o{` = zero or more.

There are 12 boxes:

- **`listings`** (center) is the hub: one row per real rental post, with its rent, size, utilities, fees, lease terms, and the fields the AI fills in. Almost every other table links to it.
- **Shared by everyone:** `sources` (the site a listing came from), `vendors` (property managers and their short-term terms), `price_snapshots` (rent history), and `commutes` (cached drive minutes between a listing and a destination).
- **Owned by one user:** `searches`, `destinations` (commute points), `user_listings` (saved / not interested, notes, and your own cost numbers), `short_term_quotes`, and `ai_summaries` (made for a listing within one search).
- **Logins:** `auth_users` is Supabase Auth's own account table (email and hashed password). Our `users` table links to it through `users.auth_id`.
- **Linking tables:** `user_listings` and `commutes` use two foreign keys together as their primary key (PK, FK), so each user–listing or listing–destination pair appears only once.

```mermaid
erDiagram
    auth_users ||--o| users : "users.auth_id"
    users ||--o{ searches : "searches.user_id"
    users |o--o{ listings : "listings.created_by (pasted)"
    users |o--o{ destinations : "destinations.user_id"
    searches |o--o{ destinations : "destinations.search_id"
    users ||--o{ user_listings : "user_listings.user_id"
    listings ||--o{ user_listings : "user_listings.listing_id"
    users ||--o{ short_term_quotes : "short_term_quotes.user_id"
    listings ||--o{ short_term_quotes : "short_term_quotes.listing_id"
    sources ||--o{ listings : "listings.source_id"
    vendors |o--o{ listings : "listings.vendor_id"
    listings ||--o{ price_snapshots : "price_snapshots.listing_id"
    listings ||--o{ commutes : "commutes.listing_id"
    destinations ||--o{ commutes : "commutes.destination_id"
    listings ||--o{ ai_summaries : "ai_summaries.listing_id"
    searches ||--o{ ai_summaries : "ai_summaries.search_id"

    vendors {
        uuid id PK
        text name UK "unique, case-insensitive"
        text website
        text phone
        text short_term_policy "unknown, none, premium, flat_fee, both, refuses"
        numeric short_term_monthly_premium "x: extra $ per month"
        numeric short_term_flat_fee "y: one-time $"
        int min_lease_months
        boolean not_viable "generated: policy = refuses"
        text notes
        timestamptz updated_at
    }
    listings {
        uuid id PK
        int source_id FK "unique with source_listing_id"
        text source_listing_id "site's own post id"
        uuid vendor_id FK "null = private landlord or unknown"
        uuid created_by FK "user who pasted it (only they see it); null = crawled, shared"
        text url UK
        text title
        text property_name
        text address
        text city
        numeric base_rent
        numeric beds
        numeric baths
        int sqft
        text rental_type "whole_unit, private_room, shared_room"
        text occupancy "singles_only, married_only, anyone"
        text level "basement, ground, upper"
        text utilities_type "included, flat, variable"
        numeric utilities_monthly
        text_array utilities_included
        text_array amenities
        boolean furnished
        boolean pets_allowed
        jsonb lease_terms "lengths offered, short-term notes"
        jsonb fees
        text raw_text "original post, for re-processing"
        boolean is_housing "AI: false = commercial or not a rental"
        timestamptz ai_extracted_at "null = AI step not run yet"
        text ai_model
        timestamptz posted_at
        timestamptz first_seen_at
        timestamptz last_seen_at
        boolean is_active "false = removed or repeat post"
    }
    sources {
        int id PK
        text name UK
        text kind "scraper or paste"
        text base_url
        timestamptz last_run_at
    }
    price_snapshots {
        bigint id PK
        uuid listing_id FK
        numeric rent
        timestamptz captured_at
    }
    auth_users {
        uuid id PK "Supabase Auth (auth.users)"
        text email
        text encrypted_password "hashed by Supabase"
    }
    users {
        uuid id PK
        uuid auth_id UK, FK "auth.users(id), on delete cascade"
        text name
        text email UK
    }
    searches {
        uuid id PK
        uuid user_id FK
        text name
        date start_date "null = not sure yet"
        date end_date
        int date_flex_days
        numeric min_price
        numeric max_price
        int stay_months "for the cost math"
        numeric beds_min
        numeric beds_max
        numeric baths_min
        numeric baths_max
        int max_commute_minutes "longest drive allowed"
        text furnished "any, furnished, unfurnished"
        boolean needs_pets
        text_array cities
        text_array must_haves
        text_array nice_to_haves
        timestamptz last_run_at "last searched"
    }
    destinations {
        uuid id PK
        uuid search_id FK "null when owned by a user"
        uuid user_id FK "null when owned by a search"
        text label
        text address
        float lat "from geocoding the address"
        float lng
        text city "from geocoding; a search's general area"
        int max_minutes
        timestamptz created_at
    }
    short_term_quotes {
        uuid id PK
        uuid user_id FK
        uuid listing_id FK "unique with user_id"
        text short_term_policy "none, premium, flat_fee, both, refuses"
        numeric short_term_monthly_premium
        numeric short_term_flat_fee
        int min_lease_months
        text phone
        text notes
        timestamptz quoted_at
    }
    user_listings {
        uuid user_id PK, FK
        uuid listing_id PK, FK
        text status "new, saved, rejected (contacted: older rows)"
        text notes
        numeric rent_override "your number; null = the listing's"
        numeric utilities_monthly_override
        numeric move_in_fees_override "one-time total"
        numeric deposit_override "refundable; not in the total"
        timestamptz updated_at
    }
    commutes {
        uuid listing_id PK, FK
        uuid destination_id PK, FK
        int minutes "drive time, no traffic"
        timestamptz computed_at
    }
    ai_summaries {
        uuid id PK
        uuid listing_id FK "unique with search_id"
        uuid search_id FK
        text_array pros
        text_array cons
        jsonb estimated_costs "low/high/stated/reason per cost"
        text model
        timestamptz created_at
    }
```

## Table status

| Table | Role | In use? |
|---|---|---|
| `listings` | One row per real listing; the hub of the design | Yes: filled by the crawlers and the AI step, plus listings users paste (private to them) |
| `vendors` | Short-term terms per property manager or private landlord | Yes: found by the AI step or Rentler's "Listed by"; terms recorded on the call sheet or a listing card |
| `sources` | Where listings come from (Craigslist, Rentler, Facebook Marketplace, manual paste, …) | Yes: seeded; each listing's page shows its source |
| `price_snapshots` | Rent history; a row each time a price is seen or changes | Yes |
| `users` | Owner of searches, quotes, notes, pasted listings | Yes: one row per login, made on first login (`auth_id` → Supabase Auth) |
| `auth.users` | Supabase Auth's accounts: email and hashed password | Yes: managed by Supabase, not by our migrations |
| `searches` | Saved stay criteria | Yes: made by the new-search survey; previous searches can be run again |
| `destinations` | Places to commute to | Yes: each search's commute points |
| `short_term_quotes` | Short-term terms for one listing, when no landlord is named | Yes: "Record short-term terms" on an anonymous post |
| `user_listings` | Per-user saved / not interested status, notes, and your own cost numbers | Yes: the Saved page and each listing's page |
| `commutes` | Cached drive times, listing × destination | Yes: filled when a point is added and for newly crawled listings |
| `ai_summaries` | Pros/cons and estimated extra costs, per listing × search | Yes: made on request from a listing's page, then cached |

## Design notes

- **Short-term pricing:** the vendor's terms are the default for all of their listings. A `short_term_quotes` row for a specific listing overrides them; it is used for posts that name no landlord. A vendor that refuses short leases gets `not_viable = true`, a generated column, so its listings drop out of the ranking.
- **Rows are kept, not deleted:** deleted posts and repeat posts of the same unit get `is_active = false`. This keeps their price history and lets the crawler recognize them so it doesn't add them again.
- **De-duplication:** `unique (source_id, source_listing_id)` catches a post that Craigslist re-lists under a new URL. Repeat posts of the same unit (same address, rent, beds, baths and square feet) are hidden by [lib/dedupe.js](lib/dedupe.js).
- **Constraints:** check constraints limit every coded value (policy, rental type, occupancy, level, utilities type, status). A premium or fee policy requires its dollar amount. Rents and fees can't be negative.
- **Stay total:** rent × months + short-term premium/fee + utilities + one-time move-in fees (application, non-refundable deposit, pet fees if needed). Each amount comes from, best first: your override, the AI overview, the posted fees, then a labeled estimate. See [lib/cost.js](lib/cost.js).
- **Commute cache:** a drive time is looked up once per listing and destination and stored in `commutes`. The results page uses it for each listing's longest drive, the max-commute filter, and the commute sort. Deleting a destination deletes its drive times (`on delete cascade`).
- **Security:** row level security is on for every table with no public policies. Only server code using the service key can read or write data. Supabase Auth only proves who is logged in; every query then filters by that user's `users.id` (see [lib/auth.js](lib/auth.js)), and the listings feed shows crawled listings plus only the ones you pasted.

The SQL is in [supabase/migrations/](supabase/migrations/): 001 is the base schema, 002 adds vendors and crawl columns, 003 occupancy, 004 AI extraction, 005 user-owned commute points, 006 the search survey fields, 007 per-listing quotes, 008 your own cost numbers, and 009 logins (`users.auth_id` → `auth.users`).
