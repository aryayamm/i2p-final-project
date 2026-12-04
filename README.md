# AgoraP2P

I2P final project — Arya, Andrew, and Isaiah.

A working classroom MVP for NTHU and NYCU: negotiable listings, seller-selected auctions, wanted posts, in-app messaging, and two-party completion/reviews. Payment and pickup are arranged between students.

## Run locally first (or not, idk)

No provider accounts are needed for the local core flows. Use PostgreSQL, local development email links, and optional photo/AI integrations. No substitute prices or fake uploads are generated when keys are absent.

Requirements: Python 3.12 recommended, Node.js 22+, PostgreSQL 17. The existing workspace was tested using Python 3.9.6; its Apple LibreSSL runtime emits an urllib3 warning. Use a current Python installation linked against OpenSSL before testing external HTTPS integrations.

```sh
python3 -m venv .venv
.venv/bin/pip install -r backend/requirements.txt
createdb agorap2p
cp backend/.env.example backend/.env
python3 -c 'import secrets; print(secrets.token_urlsafe(48))'
```

Put the generated value in `backend/.env` as `JWT_SECRET`. Set `DATABASE_URL` to your local PostgreSQL connection. The example uses port 5432; this workspace's isolated development database uses **55432**. Keep `FRONTEND_URL=http://localhost:3000`, `ENVIRONMENT=local`, and `DEV_MODE=true`.

```sh
cd backend
../.venv/bin/alembic upgrade head
PYTHONPATH=. ../.venv/bin/python scripts/seed.py
../.venv/bin/uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

In another terminal:

```sh
cd frontend
cp .env.example .env.local
npm ci
npm run dev
```

Open **http://localhost:3000** (use this exact origin, not 127.0.0.1, unless you change `FRONTEND_URL`). API documentation: http://127.0.0.1:8000/docs. Unsafe API calls require `Origin: http://localhost:3000`, including calls from API clients.

Seed accounts, both with password `Classroom-demo-123`:

| Email | Public username |
| --- | --- |
| demo_seller@nthu.edu.tw | demo_seller |
| demo_buyer@nycu.edu.tw | demo_buyer |

The seed script is idempotent, labels all records, sends no email, and refuses production or non-DEV_MODE execution. Seed users are preverified **for demonstration only**. Never use their credentials or records with real users.

For this workspace's installed Homebrew tools, add `/opt/homebrew/opt/node@22/bin` and `/opt/homebrew/opt/postgresql@17/bin` to your shell PATH. Restart its isolated database with `pg_ctl -D .local/postgres -l .local/postgres.log -o '-p 55432 -h 127.0.0.1 -k /tmp' start` from the repository root. It binds only to loopback and uses local trust authentication; it is not a deployment configuration.

## Structure

- `backend/app/core/`: configuration, database sessions, Argon2 hashing, JWT cookies, persistent rate limits.
- `backend/app/models/`: PostgreSQL entities and database constraints.
- `backend/app/schemas/`: Pydantic inputs, exact validation, structured AI output validation.
- `backend/app/services/`: email tokens/delivery, listing rules/serialization, Gemini requests.
- `backend/app/routers/`: authentication, listing/search/bids, transactions/reviews, profiles/forum, images/AI.
- `backend/migrations/`: Alembic schema history.
- `backend/scripts/seed.py`: labeled Python demo seeder.
- `backend/tests/`: PostgreSQL-backed pytest suite; providers are mocked where indicated.
- `frontend/src/app/` contains the route pages and shared design tokens in `globals.css`. Landing-page styles live in `landing.css`.
- `frontend/src/components/` contains the header and footer, landing feeds, listing cards, contact fields, deal tracker, notifications and shared dialogs.
- `frontend/src/proxy.ts` redirects bookmarked listing searches and filters such as `/?category=Books` to `/marketplace` with their query parameters.

| Area | Browser routes |
| --- | --- |
| Discovery | `/` for the landing page, `/marketplace` for search, filters and pagination, `/listings/[id]` for item details |
| Posting and profiles | `/sell`, `/forum`, `/forum/new`, `/profile/[id]` |
| Exchanges | `/deals` for action items and history, `/transactions/[id]` for a participant’s tracker and reviews, `/guide` for the walkthrough |
| Accounts | `/login`, `/register`, `/verify-email`, `/reset-password` |

## Assumptions

- For negotiable listings, a buyer can request to buy and share their saved profile contact with the seller. A declined or cancelled deal withdraws the selected buyer’s request. They can request again using the same row. Other pending requests remain in place until the listing is sold or closed.

- Use `/forum/new` to create a wanted post. New wanted posts redirect to `/forum?post=<id>` with the matching feed entry expanded.
- Campus remains derived from the account email. Bio is the only new editable text field (500 characters; Unicode text is allowed, invisible control characters are rejected). Contact handle reuses the existing private contact value.
- Avatars and wanted reference pictures reuse the verified-user Cloudinary upload pipeline. Each image can belong to one listing, wanted post, or avatar at a time. Removing/replacing it detaches it; unused uploads can be permanently deleted through the sell form's existing library.
- The Transactions profile tab is owner-only. Other visitors see Listings, Wanted, and Reviews; transaction/contact permissions are unchanged.
- The supplied logo remains intact. Derived App Router icons use a padded square canvas, and the navbar displays the derived image beside the wordmark.

- Categories: Books, Electronics, Furniture, Clothing, Sports, Appliances, Kitchen & Dining, Home & Dorm, Bags & Accessories, Shoes, Bikes & Scooters, Stationery & Supplies, Musical Instruments, Games & Hobbies, Beauty & Personal Care, Other. Conditions: New, Like new, Good, Fair. The API supplies these options.
- Public usernames are immutable, lowercase, and 3–30 letters/numbers/underscores. Email addresses are normalized to lowercase; complete domains are matched against `ALLOWED_DOMAINS`.
- Prices may be zero (free items), must be whole NT$, and are capped at NT$100,000,000. Auction increments must be positive.
- Photos are optional, up to eight. This permits a truthful local demo without Cloudinary. There are no fake image URLs in seed data.
- One supplied contact method/value per profile, listing, or wanted post is sufficient. Profile contact is required before bidding or accepting, so auction sellers and exchange partners can actually reach the buyer.
- Auction sellers can view bidder contact **only after expiry**, only for actual bidders. Public rankings never contain login emails or personal contact values.
- The marketplace includes available, reserved, in-progress, and ended auctions, clearly labeled; sold/closed items remain accessible through profiles and historical URLs. Available auctions derive their expired status on every access from database time and bid history; no scheduler or always-on worker is required.
- Expired auctions cannot be edited or restarted. They can be closed; historical bid/transaction records cannot be deleted. Cancelled/declined records remain accessible to their participants.
- Listing edits replace the submitted content and photo selection. Removing a photo detaches it; the seller can delete it from “Unused uploaded photos” on the sell form. Listing deletion also detaches photos for explicit cleanup.
- Sellers pick a pending request and confirm the agreed price, or expand the exact-username fallback. Auction price is always the selected bidder's recorded highest bid, regardless of any price sent by a client.
- Basic fixed-window rate limits use PostgreSQL: login 20/hour/account; registration 5/hour/email; resend/reset 3/hour/email; AI 5/hour/user; uploads 30/hour/user. Authentication also has a shared IP limit ten times the per-email limit. Proxy IPs may share that limit; arbitrary forwarded headers are not trusted.
- The in-app Action needed bell and My deals reflect current transaction and auction states. The bell polls every 30 seconds while the tab is visible. Deal alerts have no email or push delivery. No bid retractions, automatic auction sale, fraud scoring, disputes, or background keep-alives.

## Authentication and state integrity

### Purchase requests

On an available negotiable listing, **Request to buy** asks for consent before sharing the buyer’s saved contact method and value with that listing’s seller. **Who wants this?** is the seller’s searchable list. The `purchase_requests` table keeps one row per listing and buyer. The API caps each listing at 50 pending requests and rate-limits creation attempts to 20 per user per hour.

| API endpoint | Purpose |
| --- | --- |
| `POST /listings/{id}/requests` | Create a request or reactivate a withdrawn one |
| `GET /listings/{id}/requests/me` | Read your own request status |
| `DELETE /listings/{id}/requests/me` | Withdraw your pending request |
| `GET /listings/{id}/requests?q=...` | Seller-only search by public username or display name |
| `POST /listings/{id}/select-buyer` | Confirm a request with `request_id` and the agreed `price`, or use the existing `username` fallback |

FastAPI owns permissions and consequential validation. Passwords use Argon2. Sessions use signed HS256 JWTs, seven-day expiry, issuer/audience checks, and a database session version. Logout invalidates all sessions for that account; password reset also invalidates existing sessions.

The JWT is stored only in an **HttpOnly, SameSite=Lax cookie**, with `Secure` outside local development. It is not put in localStorage or returned to JavaScript. Next.js proxies `/api/*` to FastAPI on the server, keeping cookies first-party across Vercel/Render provider subdomains. Mutation requests must have the exact configured frontend Origin. Production uses HTTPS; private API responses are `no-store`. University login email is returned only in the owner's session response, not in public profiles, bid rankings, listing feeds, or contacts unless explicitly supplied as contact data.

Verification/reset tokens are cryptographically random, stored as SHA-256 digests, expire after 60 minutes, and are single-use. Resend invalidates older same-purpose links. Reset-request wording does not reveal account existence (DEV_MODE links deliberately differ for isolated testing).

Bids lock the listing row with `SELECT ... FOR UPDATE` and check PostgreSQL `clock_timestamp()` **after the lock is acquired**. Using transaction-start `now()` here would allow a request waiting on a lock to slip past the deadline. Selection and transaction actions lock listing then transaction. A partial unique index also prevents multiple pending/in-progress transactions per listing. Both completion flags must be true before sold/completed state and reviews unlock. One review per author/transaction is enforced in PostgreSQL.

## Email setup

**Start with local DEV_MODE. Do not buy anything for the local demonstration.** Real student email delivery later requires a domain you own or a domain/subdomain the university authorizes you to use. A free website subdomain is sufficient for hosting, but does not give you DNS control for an email sending domain.

1. Create a Resend Free account and add a sending domain/subdomain you control, such as `mail.your-domain.example`.
2. At the authoritative DNS provider, add the exact **DKIM TXT**, **SPF TXT**, and **return-path MX** records Resend displays. Names/values depend on the domain and sending region; copy them from your own dashboard, not this example. Do not replace unrelated existing MX records for your main mailbox domain. Add the suggested DMARC TXT policy after checking your domain's existing policy.
3. Wait for Resend's domain status to become verified. Choose `EMAIL_FROM` on that verified domain and set `EMAIL_API_KEY` only on FastAPI.
4. Set `FRONTEND_URL` to the final HTTPS frontend origin so email links return to the application.
5. Disable DEV_MODE before real users register and test actual delivery to both universities.

The default Resend test sender **cannot send verification emails to arbitrary students**. It is not a production fallback. Gmail SMTP is not the default alternative: Render Free blocks outbound SMTP ports 25, 465, and 587. This implementation calls Resend's HTTPS API.

Sources: [Resend domains](https://resend.com/docs/dashboard/domains/introduction), [Resend sending API](https://resend.com/docs/api-reference/emails/send-email), [Render Free](https://render.com/docs/free).

## DEV_MODE

`DEV_MODE=true` sends no email. Verification/reset links appear in API responses, FastAPI logs, and clearly labeled UI links. Development verification **does not prove mailbox ownership**.

Use only locally (`ENVIRONMENT=local`, loopback frontend) or in an isolated demo (`ENVIRONMENT=demo`) with no real-user data. `ENVIRONMENT=production` rejects DEV_MODE, non-HTTPS frontend origins, and missing email configuration at startup. Publicly accessible demo links must not contain real users or contact details. The included deployment instructions default to production with DEV_MODE off.

## Deployment (connect accounts later)

No cloud resources have been created or deployed. No paid upgrades are enabled. Use the following order when you have accounts and a verified sender.

### 1. Neon Free

Create a Free project near the Render region. Copy the pooled PostgreSQL connection string and retain `sslmode=require`. Use SQLAlchemy's `postgresql+psycopg2://` prefix. Store it as Render's `DATABASE_URL`; never put it in a `NEXT_PUBLIC_*` variable. Neon stores all persistent application data. Do not create Render's expiring free PostgreSQL database.

Run `alembic upgrade head` against this database before first use. Review migrations before applying later schema changes. The app does not run `create_all()` in production.

### 2. Cloudinary Free and Google AI Studio

On Render set `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET`. Uploads pass through FastAPI, which validates content type, decodes the image, rejects files over 8 MB/25 megapixels, strips metadata by re-encoding, resizes to at most 1600×1600 WebP, and requests one fixed 480×360-limited thumbnail. URLs, public/asset IDs, dimensions, byte count, ownership, and order are stored in PostgreSQL. Deletion calls Cloudinary's actual destroy API. No unsigned upload preset is needed.

Create a Google AI Studio key on a **Free-tier project without billing**, and set `GEMINI_API_KEY`. Default model: `gemini-3.5-flash-lite`, currently documented with free input/output. Recheck availability and account-specific limits when connecting. `GEMINI_MODEL` is configurable; there is no automatic paid fallback. The backend uses the documented REST `generateContent` API with JSON Schema output and Pydantic validation. Only item title, description, category, condition and optional reference price (whole NT$0–100,000,000) and reference note (100 characters) are sent. Keep those text fields free of personal data. Account, contact, pickup and photo fields are excluded. Gemini does not search current listings. Sellers request estimates manually from the sell/edit form, with five uncached requests per hour per account. Cached results are private to the owner and keyed by the item details and reference inputs. Results include a whole-NT$ range, confidence and up to three factors. Fast-moving items without a reference price get low confidence and a warning. A seller may opt in to publish a read-only snapshot, remove it later, or rerun after changing item details. Publication defaults off. Existing listings retain their categories; legacy estimates are private.

### 3. Render Free API

Create a **Python web service**, select **Free**, and connect this repository. Root directory: `backend`. Build command: `pip install -r requirements.txt`. Start command:

```sh
alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port "$PORT" --workers 1
```

Use Python 3.12 (select a currently supported patch in Render). Set `/health` as the health-check path. Do not add cron jobs, Redis, disks, or a Render database. Startup migrations are intentional because Free does not provide the same pre-deploy command facilities as paid services; use only one instance and review migrations before redeploying.

Set `ENVIRONMENT=production`, `DEV_MODE=false`, a newly generated `JWT_SECRET`, `DATABASE_URL`, `FRONTEND_URL`, the Resend variables, and optional Cloudinary/Gemini variables from `backend/.env.example`. Use the service's `onrender.com` URL for the frontend API origin. The backend must not store persistent data on its filesystem.

### 4. Vercel Hobby frontend

Import the same repository. Root directory: `frontend`. Framework: Next.js. Node.js 22. Install: `npm ci`; build: `npm run build`. Set server-side `API_ORIGIN=https://YOUR-SERVICE.onrender.com`, with no trailing slash. Do not add provider secrets to the frontend.

Use the generated `vercel.app` production domain and set it exactly as Render's `FRONTEND_URL`, without a trailing slash. Redeploy after changing these values because rewrites are resolved during build. Preview deployment origins are intentionally not authorized for mutations. Verify the production `/api/auth/me` response, registration email, cookie flags, and transaction flows after both services are configured.

Vercel Hobby is limited to personal, non-commercial use. Keep this as a classroom demonstration; a real commercial marketplace requires reviewing the hosting terms and plans first. No custom website domain is required.

## Free-tier constraints

Checked against official provider pages on **2026-11-05**. Quotas and eligibility can change; check the linked dashboards before deployment. Three months of light classroom use is the target, not a guarantee of unlimited use.

| Service | Current documented Free/Hobby constraints and app behavior |
| --- | --- |
| [Neon](https://neon.com/pricing) | 100 CU-hours/month/project and **1 GB** storage/project (the older 0.5 GB figure is outdated). Use scale-to-zero and a small connection pool. |
| [Render](https://render.com/docs/free) | 750 Free instance hours/workspace/month; sleeps after 15 minutes without traffic; wake-up can take about a minute. No persistent local files. SMTP ports are blocked. Let it sleep; no keep-alive traffic. |
| [Cloudinary](https://cloudinary.com/pricing) | 25 monthly credits shared by transformations/storage/delivery. Fixed resized originals and one thumbnail avoid unbounded transformation variants. Review usage and delete unused photos. |
| [Gemini](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite) | Free input/output for the selected model; rate limits depend on model/project and may change. Five requests/hour/user in the app, cached results, no automatic calls. Free-tier content may be used to improve Google's products. |
| [Resend](https://resend.com/pricing) | 3,000 emails/month and 100/day, with verified sending-domain requirements. Resend and reset endpoints are limited. |
| [Vercel Hobby](https://vercel.com/docs/plans/hobby) | Personal/non-commercial only; currently includes 100 GB fast data transfer and 1 million CDN requests. This app avoids Vercel image transformations by using Cloudinary URLs. |

The UI polls auction data every 15 seconds only while the detail page is visible and bidding remains open. Countdown rendering is local; the API decides deadline eligibility. Cold-start or provider errors are reported without fake success. Photos and estimates are optional and missing services do not block publishing.

## Known limitations

- Live Neon, Render, Vercel, Cloudinary, Resend, and Gemini operation has **not** been verified with account credentials; none were supplied. Provider code is implemented, but real upload/delete, email delivery/DNS, model access, cold starts, and cross-provider production cookies need deployment testing.
- No real listing photos are seeded. No-photo placeholders explicitly state that no photo was supplied.
- Cloudinary operations and PostgreSQL commits cannot form one distributed transaction. A database outage immediately after an upload could leave an orphaned Cloudinary asset; use Cloudinary's dashboard to reconcile in that exceptional case. Detached uploads remain stored until explicitly deleted.
- Fixed-window rate limits are basic abuse controls, not fraud prevention. Proxy IP limits may be shared, and participants arrange the exchange externally.
- Profile/history lists are not paginated in this light-use MVP. Marketplace and wanted feed pagination/search are server-side. Public users/avatars/ratings are batched for listing feeds, bids, forum feeds, profile reviews and transaction lists; wanted images are batched in feeds/profiles. Some existing listing/history queries remain per-item and are not optimized for large traffic.
- The example local database uses trust authentication on loopback only. Production must use Neon credentials/TLS and a new random JWT secret.
- Auction expiry is a derived API state rather than a scheduled database mutation; it is evaluated on every read/action, including after cold starts.
- No claims of verified enrollment, guaranteed payment, or one account per human. False bids can disrupt bidding.

- The UI revision was tested locally without Cloudinary credentials. Avatar preview/error feedback was checked in the browser; successful avatar/reference-picture uploads and ownership were tested with a mocked Cloudinary provider, not the live service.

## Python code proportion

Run `python3 scripts/language_breakdown.py` from the repository root. The calculation includes handwritten `backend/app`, the Python seeder, TypeScript/TSX under `frontend/src`, and application CSS. It excludes dependencies, generated code, package lockfiles, tool-generated migrations, build output, configuration, and the measurement script itself. Tests are reported separately.

The current UI revision measures **41.6% Python by non-whitespace source bytes including CSS**, or **46.8% among Python and TypeScript/TSX**. The expanded UI reduced the earlier proportion. This is not a strict 50% line-count result; no filler or duplicated business rules were added to change the ratio. Re-run the script for exact counts after edits. Tests and migrations are excluded from the application ratio.

| Handwritten source | Nonblank lines | Raw bytes | Non-whitespace bytes |
| --- | ---: | ---: | ---: |
| Python application + seeder | 1,154 | 65,766 | 53,887 |
| TypeScript/TSX application | 3,027 | 96,312 | 61,189 |
| CSS application | 1,044 | 18,018 | 14,451 |
| Python tests (separate) | 485 | 29,271 | 25,126 |

Authentication, permissions, search, auctions, transactions, reviews, image ownership, profile validation, email, and AI remain Python responsibilities.

## Tests actually run

UI revision, 12 November 2026: **40 pytest cases passed** against `postgresql+psycopg2://127.0.0.1:55432/agorap2p_ui_test`. New cases cover profile lengths/control characters, read-only campus, public/private serialization, avatar replacement/removal, cross-owner image rejection, cross-purpose image rejection, wanted attachment/detachment, mocked upload reuse, bid/transaction/review avatars, and unverified upload restrictions. Existing auction, concurrency, authentication and transaction tests still pass. Python 3.9's existing LibreSSL warning remains.

Both new Alembic migrations (`a104_profile_avatar`, `a105_wanted_images`) were applied on a fresh disposable local database, downgraded to the original migration there, then upgraded again. `alembic upgrade head` also succeeded against the current local `agorap2p` database on port 55432. No Neon database was used. The original migration was not edited.

See [UI verification and manual checks](docs/ui-verification.md) for the current browser checks, contrast ratios, and remaining manual checks. The following records describe the original MVP verification, before this UI revision:

Backend command (dedicated disposable PostgreSQL database only):

```sh
createdb agorap2p_test
TEST_DATABASE_URL=postgresql+psycopg2://localhost:5432/agorap2p_test .venv/bin/python -m pytest backend/tests -q
```

Tests refuse database names without an `_test` suffix and truncate that database's application tables. Do not point them at any database containing data you want to keep.

- **29 pytest cases passed** on local PostgreSQL 17: exact domains, token expiry/reuse, duplicate registration, reset/logout session invalidation, Origin checks/rate limits, unverified restrictions, ownership/private contacts, minimum/self/late/concurrent bids, deadline-after-lock-wait, rankings/history, price filters, expired auction selection, concurrent buyer selection, reservations/decline/cancellation, both-party completion/reviews, wanted lifecycle, image compression/invalid types/ownership, and mocked Gemini validation/failure/cache behavior.
- `npm run typecheck`: passed.
- `npm run build` using Next.js 16.4.5's supported webpack builder: passed, including the product routes present at the time. Turbopack production building initially failed due to a local worker/port restriction; the build script uses webpack.
- Alembic initial migration: generated and applied to the local app database.
- Python seeder: executed successfully against the isolated demo database.
- Browser checks: registered a labeled demo user, opened DEV verification link, logged in, saved Profile contact details, published/found a negotiable listing, observed Gemini-unavailable without blocking publication, matched/selected a buyer, accepted as buyer, confirmed as both participants, submitted a seller review, and created/edited/closed a wanted post. Published a short-deadline auction, placed a bid, waited for its real deadline, observed Awaiting seller selection, selected the bidder at their recorded highest bid, accepted, and confirmed completion as both participants. Desktop (1280px) and mobile (390px) layouts had no horizontal overflow; mobile filters opened, applied a category, and returned the matching listing.

Provider tests use mocks or deliberately missing credentials; they do not establish that any live external service works. Browser checks are manual tool-driven checks against the running local app, not a retained Playwright test suite.

## Staff report review

Sign in with your verified staff account and open `/admin`. Set `ADMIN_USER_ID` in the
backend service environment to the existing verified account’s immutable user ID.
Use the ID from that environment’s database. An empty setting denies staff access.
The web server proxies the page to FastAPI using the normal session cookie.

Apply Alembic migration `a109_moderation_actions` before enabling the page.
Open a report to review its latest 20 messages in chronological order. Resolve or
dismiss it with a short note. The decision records the report, staff ID and time
in the same transaction that removes it from the open queue. The participants
and their messages are unaffected.

Use **Reviewed** to find past decisions, filter by resolved or dismissed, and
read the saved note. **Stats** shows all-time marketplace and report totals.
The deal completion rate divides completed deals by all started deals, including
pending, declined, and cancelled deals. With no deals it displays a dash.
The staff **Activity** tab shows daily totals for the last 7 or 30 Taipei calendar days. Download the same counts as CSV for a class presentation.
