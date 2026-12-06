# ApartmentFinder: Final Report

CS 452 Final Project · Repo: https://github.com/Cate444/ApartmentFinder · Live app: https://apartment-finder-cate444.vercel.app

[Proposal](PROPOSAL.md) · [Plan](PLAN.md) · [Current ERD](ERD.md) · [Hours log](PROJECT_LOG.md)

## Project summary

ApartmentFinder helps people who need housing for a few months (an internship, a contract, a move) find a rental in Utah County and see what the **whole stay** will really cost. It collects over 1,000 listings from Craigslist and Rentler (plus any post you paste in) into one Postgres database. It then ranks them against your search by total cost: rent, the short-term premium a landlord charges for a lease under 12 months, utilities, and move-in fees. Each listing also shows drive times to the places you need to go and an AI summary of its pros and cons. This is a place to compare the over all cost and benefits of a short term stay. 

## Demo

> **TODO:** add the demo video or GIF here, e.g. `![Demo](docs/demo.gif)` or a YouTube/Loom link.

Suggested demo path (about 2 minutes):

1. Welcome page → **Start a new search**: 4 months, commute to work in Lehi and school at BYU, max 30-minute drive, budget, nice-to-haves.
2. Results ranked by total cost, with the longest drive for each listing.
3. Open a listing: AI overview, **How we got the total** line by line, and **Edit numbers**.
4. **Short-term price** box: record "+$100/mo" from a phone call, and the total updates.
5. **Paste a listing** from Facebook Marketplace, and it appears with its own total and drive times.

## Diagrams

### System design

```mermaid
flowchart LR
    U(["User in a<br/>web browser"])
    subgraph Vercel["Next.js 16 app on Vercel"]
        P["proxy.js<br/>login check"]
        UI["Pages<br/>(server components)"]
        SA["Server actions<br/>+ cost engine"]
    end
    subgraph Local["Run by hand (npm scripts)"]
        CR["Crawlers<br/>Craigslist · Rentler"]
        EN["AI enrich step"]
    end
    DB[("Supabase<br/>PostgreSQL")]
    AUTH["Supabase Auth"]
    AI["OpenAI<br/>gpt-5.4-mini"]
    MAP["OpenStreetMap<br/>Nominatim + OSRM"]
    WEB["Craigslist ·<br/>Rentler"]

    U --> P --> UI
    UI <--> SA
    P <-->|"session cookie"| AUTH
    SA <-->|"SQL"| DB
    SA -->|"pasted post,<br/>listing + search"| AI
    SA -->|"addresses"| MAP
    CR -->|"fetch pages"| WEB
    CR -->|"new listings,<br/>price snapshots"| DB
    EN -->|"post text"| AI
    EN -->|"rental type, fees,<br/>vendor, lease terms"| DB
```

### Database (ERD)

**How to read the diagram.** Each box is one table. It lists every column, with its type on the left, then the column name, then a key marker: **PK** (primary key), **FK** (foreign key), or **UK** (unique). Coded columns have a short note on the right listing their allowed values or meaning. Each line joins two tables and is labeled with the foreign key column that makes the link; for example, `listings.vendor_id` points to `vendors.id`. The line ends show how many rows can be on each side: `||` = exactly one, `o|` = zero or one, and the crow's foot `o{` = zero or more.

There are 12 boxes:

- **`listings`** (center) is the hub: one row per real rental post, with its rent, size, utilities, fees, lease terms, and the fields the AI fills in. Almost every other table links to it.
- **Shared by everyone:** `sources` (the site a listing came from), `vendors` (property managers and their short-term terms), `price_snapshots` (rent history), and `commutes` (cached drive minutes between a listing and a destination).
- **Owned by one user:** `searches`, `destinations` (commute points), `user_listings` (saved / not interested, notes, and your own cost numbers), `short_term_quotes`, and `ai_summaries` (made for a listing within one search).
- **Logins:** `auth_users` is Supabase Auth's own account table (email and hashed password). Our `users` table links to it through `users.auth_id`.
- **Linking tables:** `user_listings` and `commutes` use two foreign keys together as their primary key (PK, FK), so each user–listing or listing–destination pair appears only once.

More background on each table, and how the design changed, is in [ERD.md](ERD.md). The original design is in [PROPOSAL.md](PROPOSAL.md#initial-erd).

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

The biggest change from the proposal is the **vendors** table. On 11/18 I interviewed someone who rents short-term. They explained that the short-term price is set by the **property manager**, not by each listing. So one phone call ("+$150/mo for under 12 months") answers the question for every unit that company manages. Short-term terms moved from per-listing quotes to the vendor. `short_term_quotes` stayed for posts that name no landlord.

### How a stay total is built

```mermaid
flowchart TD
    R["Rent × months"] --> T(("Stay<br/>total"))
    S["Short-term premium × months<br/>and/or one-time fee<br/>(your quote → vendor's terms → unknown)"] --> T
    UT["Utilities × months<br/>(included → flat fee → stated → estimate)"] --> T
    M["One-time move-in fees<br/>(your number → AI estimate → posted fees → $50 estimate)<br/>application fee × 2 if charged per adult,<br/>non-refundable deposit, pet fees"] --> T
    D["Refundable deposit"] -. "shown, not added<br/>(you get it back)" .-> T
```

Every line shows where its number came from: the post, your own number, or an estimate. A landlord that only does 12-month leases gets no total and drops out of the ranking.

## What I learned

1. **Talk to a user before building out the schema.** My first design put short-term prices on each listing. A 30-minute interview showed the price belongs to the property manager. Adding a `vendors` table turned "call 800 listings" into "call about 20 companies". That one change shaped the crawler, the AI extraction, the call sheet, and the cost engine. Changing the schema after the interview was cheap. Changing it after the feature was built would not have been.
2. **Real-world data is messy, and the database has to keep rows rather than delete them.** Craigslist re-posts the same unit under new URLs, complexes post one floor plan dozens of times, and posts vanish. I learned to use a unique key on `(source_id, source_listing_id)` to catch re-posts. Repeats and dead posts get `is_active = false` instead of being deleted, so price history survives and the crawler doesn't re-add them. I also learned to trust a typed address over a site's own "area" field: that fixed the city on 169 listings.
3. **AI is most useful when it fills a strict schema, and when it's cached.** Asking the model for free-form text gave inconsistent answers. Using OpenAI Structured Outputs with a strict JSON schema (enums for rental type, occupancy, level, and so on) turned messy post text into clean columns my SQL could filter on. Caching results (`ai_extracted_at`, the `ai_summaries` table) keeps the cost low: each listing is read once, and summaries are only made when someone asks.
4. **Testing with real people finds problems I couldn't see myself.** Every round of feedback (the interview, a test with a friend on 11/30, and three testers on 12/03) changed the app. Examples: a confusing total, a commute panel testers couldn't find, must-haves that filtered out every result, a short-term button too small to notice, and a cluttered welcome page. Several of the features I'm proudest of came straight from watching someone else get stuck.
5. **Logins change every query.** Adding Supabase Auth was the easy part. The work was making sure every page and server action asks "who is this?" first and filters by that user. I also had to decide which data is shared (listings, vendors) and which is private (searches, notes, pasted listings).

## Does the project integrate with AI?

Yes, in three places. All use OpenAI `gpt-5.4-mini` with Structured Outputs (a strict JSON schema, so the answer always has the same shape):

| Where | What the AI does | When |
|---|---|---|
| **Enrich step** ([scripts/enrich-listings.mjs](scripts/enrich-listings.mjs)) | Reads each crawled post and fills in what the site doesn't give as data: whole unit vs. room, singles vs. married, basement/upper level, utilities included or flat fee, the property manager's name (to link the vendor), lease lengths, and short-term notes | Once per listing after a crawl (1,117 listings so far) |
| **AI overview** ([lib/overview.js](lib/overview.js)) | Weighs one listing against *your* search: pros and cons, plus dollar ranges for costs the post doesn't list (utilities, parking, move-in fees, deposit). The move-in fee estimate feeds the stay total. | Only when you click "Get the AI overview"; saved per listing + search |
| **Paste a listing** ([lib/paste.js](lib/paste.js)) | Turns a copied post from any site (Facebook Marketplace, KSL, a complex's website) into a full listing row: rent, beds/baths, address, fees, amenities, lease terms | When you paste a post |

Our own rules run after the model answers. For example, a per-room rental is assumed to be singles-only, a per-adult application fee is doubled for a couple, and the AI may add "no" to a field the crawler marked "yes" but never overwrite it. Every AI estimate is labeled as an estimate in the app, and you can replace it with your own number.

## How I used AI to build the project

I built this with Claude Code (an AI coding assistant) as a pair programmer, in short sessions that matched my [hours log](PROJECT_LOG.md).

- **Design:** I described the problem and my interview notes; we talked through schema options together (for example, vendor-level vs. listing-level short-term terms) before writing migrations. I made the decisions; the AI drafted the SQL.
- **Code:** the AI wrote most of the first drafts of the crawlers, cost engine, pages, and migrations. I tested each piece in the app and asked for changes. Changes I asked for: double the per-adult fee, remove the "questions to ask the landlord" section, simplify the listing cards.
- **Debugging:** it helped track down problems like a wrong Supabase URL, the wrong city on 169 listings, drive times that didn't show on the first load, and a Next.js 16 error where checking the login read the clock during prerendering.
- **Keeping up with new tools:** Next.js 16 changed several APIs (middleware is now `proxy.js`, and new caching rules), so I had the AI read the docs that ship with the installed version before writing code.
- **What I learned about working with AI:** it's fast at drafts but needs a person to test real behavior and say what matters to users. Most of my time went to trying the app, deciding what to change, and checking the numbers by hand.

## Why this project is interesting to me

> **DRAFT: check this sounds like you, then delete this line.**

I'm getting married, and we need a place for just a few months: married housing, close enough to both of our commutes, for a stay shorter than a normal 12-month lease. Looking for it was frustrating. Listings are scattered across Craigslist, Rentler, KSL, and Facebook. Most don't say whether a short lease is even possible, and the ones that do bury the price ("+$150/mo", "a $500 fee") in the description. Comparing two places meant doing the math by hand, and the cheapest monthly rent was often not the cheapest stay.

It's also a real database problem. The data comes from messy, inconsistent sources and has to be cleaned into one schema. The key fact (the short-term price) lives on a different entity than the listing (the property manager). The answer users care about, the total cost of the stay, is computed by combining several tables.

## Failover, scaling, performance, authentication, concurrency

### Authentication

- **Logins:** email and password through **Supabase Auth**. The session is kept in a secure cookie using `@supabase/ssr`.
- **Two checks on every request:**
  1. [proxy.js](proxy.js) runs first and sends anyone not logged in to `/login`. It also refreshes expired sessions.
  2. Every page and server action then calls `currentUserId()` ([lib/auth.js](lib/auth.js)), which verifies the token's signature with `getClaims()` and finds or creates that person's `users` row.
- **Data access:** the database is only reached from server code using a secret service key. Row level security is on for every table with no public policies, so the browser can never query the database directly. Every query filters by the logged-in user's id.
- **Linking accounts:** `users.auth_id` is a foreign key to `auth.users` with `on delete cascade`, so deleting an account deletes that person's data.
- **What's private:** searches, saved listings, notes, quotes, cost numbers, and pasted listings belong to one user. Listings, vendors, and drive times are shared.
- **Testing switch:** an `AUTH_BYPASS` environment variable turns logins off for quick in-person testing. It's off in normal use.

### Performance

- **Drive-time cache:** times are looked up once per listing and place, then stored in `commutes` (4,700+ rows). OSRM's table service returns up to 100 drive times in one request, so a new commute point costs a few requests instead of hundreds.
- **AI caching:** each crawled post is read by the AI once (`ai_extracted_at`). Overviews are only made on request and saved per listing and search.
- **Streaming pages:** Next.js Partial Prerendering sends the page shell instantly and streams in the data. A loading screen covers the slow first load of a new search's drive times.
- **Indexes:** on `city`, `base_rent`, `is_active`, and `source_id`, plus unique keys that also serve lookups.
- **Known limit:** the results page loads all active listings (about 850) and filters and costs them in JavaScript, because the total depends on per-user overrides, vendor terms, and AI estimates. That's fast at this size. At 10× the data I'd move the basic filters (price, beds, city, active) into the SQL query and only cost what's left.

### Scaling

- **New regions:** adding a region means adding sources and crawlers, not changing the schema. Listings carry their own city, state, and coordinates, and searches carry their own commute points.
- **Many users:** listings, vendors, and drive times are shared, so a new user adds only small per-user rows.
- **Hosting:** Vercel runs the app as serverless functions that scale with traffic. Supabase Postgres can move to a bigger plan or add read replicas if needed.
- **Free services:** OpenStreetMap's Nominatim allows 1 request per second, and the OSRM demo server isn't for heavy use. At real scale I'd switch to a paid mapping API or host OSRM myself.

### Failover

- **Database:** Supabase runs and manages Postgres. The free plan I'm on doesn't include restorable backups, so my recovery path is rebuilding: every schema change is a numbered migration file in [supabase/migrations/](supabase/migrations/), and the crawlers and enrich step can refill the listings. For a real launch, I'd move to a paid plan with daily backups and point-in-time recovery.
- **Graceful degradation:** if an outside service fails, the app keeps working with less information:
  - **Maps service down:** listings show "unknown" drive times, with a note.
  - **AI fails:** the button shows an error and the total falls back to posted fees or a labeled estimate.
  - **Pasted address not found:** the listing still saves, just without drive times.
- **Nothing is deleted:** removed or repeat posts are marked inactive, not deleted, so a bad crawl or cleanup run can be undone.
- **Hosting:** Vercel keeps every deployment, so a bad release can be rolled back with one click.

### Concurrency

- **Upserts instead of check-then-insert:** saving a status, notes, or an AI overview uses `upsert ... on conflict` (for example `user_id, listing_id`). Two quick clicks or two tabs can't create duplicate rows.
- **Unique constraints:** `unique (source_id, source_listing_id)` stops two crawler runs from adding the same post twice. Vendor names are unique ignoring case. When two inserts race, the vendor matcher catches the unique-violation error and uses the existing row.
- **Crawlers:** the AI enrich step runs 5 listings at a time, and the crawlers pause between requests to respect each site and Nominatim's 1-request-per-second rule.
- **Shared terms:** short-term terms on a vendor are shared on purpose. If two people record terms for the same company, the latest answer wins and is stamped with `updated_at`.

## By the numbers

| | |
|---|---|
| Listings collected | 1,117 (856 active), from Craigslist and Rentler, plus pasted posts |
| Vendors (property managers and landlords) | 395 |
| Drive times cached | 4,700+ |
| Price snapshots | 1,160+ |
| Tables / migrations | 11 tables, 9 migrations |
| User feedback | 1 interview + 2 rounds of user testing (4 testers) |
| Hours | 20 (see [PROJECT_LOG.md](PROJECT_LOG.md)) |
| AI cost | **TODO:** check the OpenAI usage page (budget was under $10) |

## Plan vs. what got built

- **Built as planned:** saved searches, the cost engine with short-term pricing, recording a landlord's terms, commute times ranked by the longest drive, AI pros/cons and cost estimates, the Craigslist crawler, paste-a-listing, and deployment.
- **Changed:** Rentler replaced KSL and the RentCafe/Entrata platforms. KSL and Trulia block bots, and Rentler has structured data for 600 Utah County listings. I used plain `fetch` + Cheerio instead of Playwright, since neither site needed a real browser.
- **Added (from feedback, beyond the plan):**
  - the vendors table and call sheet
  - your own numbers on any cost line
  - one-time move-in fees in every total
  - a page for each listing
  - logins (a stretch goal in the plan)
- **Cut:** scheduled crawling, price-drop alerts, scam warnings, and a second metro area.

## Class channel post

> **TODO:** link to your post in the class channel here.

## Sharing

> **TODO:** "yes, share" or "no, don't share".
