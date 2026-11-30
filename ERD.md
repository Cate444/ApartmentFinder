# ERD — ApartmentFinder (current)

This is the database as built through migration 005. The [initial ERD in PROPOSAL.md](PROPOSAL.md#initial-erd) is the original 11/16 design. It is kept as submitted.

**What changed since the proposal.** A user interview on 11/18 showed that short-term pricing is set by the **vendor** (the property manager), not by each listing. One answer from a vendor ("+$150/mo for leases under 12 months") applies to every unit they manage. So the design gained:

- a `vendors` table holding the short-term terms: a monthly premium (x), a one-time flat fee (y), and a `not_viable` flag
- `listings.vendor_id` links each listing to its vendor
- crawl and AI-extraction columns on `listings`: the source's post id for de-duplication, rental type, occupancy (singles vs. married), level, utilities, and AI tracking

**Commute points (11/30).** Commute points are now managed on the listings page, not inside a saved search, so `destinations` can belong to a **user** directly (migration 005). Each destination still needs an owner: a user, a search, or both.

```mermaid
erDiagram
    vendors |o--o{ listings : "manages"
    sources ||--o{ listings : provides
    listings ||--o{ price_snapshots : "price history"
    users |o--o{ listings : "pastes"
    users ||--o{ searches : creates
    searches |o--o{ destinations : "commutes to"
    users |o--o{ destinations : "commutes to"
    listings ||--o{ short_term_quotes : "quoted for"
    users ||--o{ short_term_quotes : records
    users ||--o{ user_listings : tracks
    listings ||--o{ user_listings : "tracked as"
    listings ||--o{ commutes : ""
    destinations ||--o{ commutes : ""
    listings ||--o{ ai_summaries : ""
    searches ||--o{ ai_summaries : ""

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
        uuid created_by FK "user who pasted it; null = crawler"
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
    users {
        uuid id PK
        uuid auth_id UK
        text name
        text email UK
    }
    searches {
        uuid id PK
        uuid user_id FK
        text name
        date start_date
        date end_date
        int date_flex_days
        numeric min_price
        numeric max_price
        numeric beds_min
        numeric baths_min
        text furnished "any, furnished, unfurnished"
        boolean needs_pets
        text_array cities
        text_array must_haves
        text_array nice_to_haves
    }
    destinations {
        uuid id PK
        uuid search_id FK "null when owned by a user"
        uuid user_id FK "null when owned by a search"
        text label
        text address
        float lat "from geocoding the address"
        float lng
        int max_minutes
        timestamptz created_at
    }
    short_term_quotes {
        uuid id PK
        uuid listing_id FK
        uuid user_id FK
        text quote_type "monthly_premium, flat_fee, refused, unknown"
        numeric amount
        int lease_months
    }
    user_listings {
        uuid user_id PK, FK
        uuid listing_id PK, FK
        text status "new, saved, contacted, rejected"
        text notes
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
        jsonb estimated_costs
    }
```

## Table status

| Table | Role | In use? |
|---|---|---|
| `listings` | One row per real listing; the hub of the design | Yes: filled by the crawler and the AI step |
| `vendors` | Short-term terms per property manager | Yes: found by the AI step; terms recorded on the call sheet |
| `sources` | Where listings come from (Craigslist, Rentler, paste, …) | Yes: seeded; each listing card shows its source |
| `price_snapshots` | Rent history; a row each time a price is seen or changes | Yes |
| `users` | Owner of searches, quotes, notes | One default user (no login yet) |
| `searches` | Saved stay criteria | Form built; saving is next |
| `destinations` | Places to commute to | Yes: commute points added on the listings page (owned by the user) |
| `short_term_quotes` | A quote for one listing, when it differs from its vendor's policy | Not yet; vendor terms cover most cases |
| `user_listings` | Per-user saved / contacted / rejected status | Not yet |
| `commutes` | Cached drive times, listing × destination | Yes: filled when a point is added and for newly crawled listings |
| `ai_summaries` | Pros/cons and estimated extra costs, per listing × search | Not yet |

## Design notes

- **Short-term pricing:** the vendor's terms are the default for all of their listings. A `short_term_quotes` row for a specific listing will override them; that part isn't built yet. A vendor that refuses short leases gets `not_viable = true`, a generated column, so its listings drop out of the ranking.
- **Rows are kept, not deleted:** deleted posts and repeat posts of the same unit get `is_active = false`. This keeps their price history and lets the crawler recognize them so it doesn't add them again.
- **De-duplication:** `unique (source_id, source_listing_id)` catches a post that Craigslist re-lists under a new URL. Repeat posts of the same unit (same address, rent, beds, baths and square feet) are hidden by [lib/dedupe.js](lib/dedupe.js).
- **Constraints:** check constraints limit every coded value (policy, rental type, occupancy, level, utilities type, status). A premium or fee policy requires its dollar amount. Rents and fees can't be negative.
- **Commute cache:** a drive time is looked up once per listing and destination and stored in `commutes`. The listings page uses it for each listing's longest drive and the max-commute filter. Deleting a destination deletes its drive times (`on delete cascade`).
- **Security:** row level security is on for every table with no public policies. Only server code using the service key can read or write data.

The SQL is in [supabase/migrations/](supabase/migrations/): 001 is the base schema, 002 adds vendors and crawl columns, 003 occupancy, 004 AI extraction, and 005 user-owned commute points.
