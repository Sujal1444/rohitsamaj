# Rohit Samaj — Project Documentation (for architecture review)

> **Purpose of this document:** Give an external reviewer (e.g. ChatGPT) a complete, accurate picture of the system so they can critique architecture, security, data model, and API design.  
> **Source of truth:** This repository’s React / TanStack Start / MongoDB codebase (not the separate WordPress port under XAMPP).

---

## 1. Executive summary

**Rohit Samaj** is a bilingual (UK / India) **local business directory** web application.

Users can:

- Browse country-scoped categories and listings
- Search / filter / sort listings
- Register, log in, manage account, save listings
- Submit new listings for admin moderation (`pending`)
- Admins manage users, listings, and categories via `/admin`

**Live / preview references**

- Production-style sites: `https://rohitsamaj.com/...` (legacy WordPress marketing site)
- App preview: `https://rohitsamaj.vercel.app/india`
- Local default: `http://localhost:8080` (`/` redirects to `/uk`)

---

## 2. Important stack clarification (read first)

### What this project actually uses

| Layer | Technology |
| --- | --- |
| UI | **React 19** |
| Routing / SSR / full-stack | **TanStack Router + TanStack Start** (Vite) |
| Styling | Tailwind CSS v4 + Radix UI primitives |
| Data | **MongoDB** (official Node driver `mongodb`) |
| Auth | Cookie sessions + **bcryptjs** (no OAuth provider) |
| Validation | **Zod** on server functions |
| Email | **Nodemailer** (optional SMTP) |
| Deploy | Vite/Nitro (Vercel preset when `VERCEL` is set); Lovable-connected repo |

### What this project does **not** use

- **Not Express.js.** There is no `express` app, no Express routers, no `app.listen`.  
  Backend logic is exposed as **TanStack Start server functions** (`createServerFn`) plus one file-route HTTP handler for images.
- **Not Next.js / not NestJS.**
- **Not Mongoose** — raw MongoDB driver + typed document interfaces.

**Reviewer note:** When comparing to a classic “React + Express + MongoDB” MERN app, treat TanStack Start server functions as the **API layer** (RPC-style, type-safe, CSRF-protected), not REST controllers on Express. Section 5.6 maps each function to a conceptual Express REST shape for comparison.

---

## 3. System design

### 3.1 High-level architecture

```text
┌─────────────────────────────────────────────────────────────┐
│ Browser (React SPA + SSR hydration)                         │
│  TanStack Router routes · React Query where used            │
│  Cookie: rs_session (httpOnly)                              │
└───────────────────────────┬─────────────────────────────────┘
                            │ Server functions / SSR loaders
                            ▼
┌─────────────────────────────────────────────────────────────┐
│ TanStack Start server (Vite / Nitro)                        │
│  src/server.ts — SSR fetch wrapper + error HTML             │
│  src/start.ts — CSRF middleware for serverFn + error MW     │
│  src/api/*.ts — createServerFn API surface                  │
│  src/api/*.server.ts — DB / auth / seed implementation      │
└───────────────────────────┬─────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│ MongoDB database: rohitsamaj (default)                      │
│  Collections: users, sessions, categories, listings         │
│  GridFS bucket: listingImages                               │
└─────────────────────────────────────────────────────────────┘
```

### 3.2 Request flow patterns

1. **Public directory pages (SSR)**  
   Route loaders call server modules / server functions → MongoDB (or static fallback from `directory-content.ts` if DB is down) → render HTML.

2. **Mutations (auth, submit listing, admin CRUD)**  
   Client calls `*Fn()` server functions → Zod validation → auth checks (`requireUser` / `requireAdmin`) → MongoDB write → typed result `{ ok, ... }`.

3. **Listing images**  
   Uploads may be stored as data URLs then persisted to **GridFS**; served via:  
   `GET /api/listing-images/$id`

4. **Search UX**  
   Home `/uk` or `/india` is browse mode. Submitting the hero search navigates to `/uk/listings` or `/india/listings` with URL search params; filtering/sorting is mostly **client-side** over published listings for that country.

### 3.3 Country model

- Two markets: **`UK`** | **`India`**
- URL prefixes: `/uk/...`, `/india/...`
- Categories and listings are **country-scoped** (unique on `{ country, slug }`)
- Country switcher jumps to the other country’s **home**, not the deep-linked equivalent page

### 3.4 Roles & access control

| Role | Capabilities |
| --- | --- |
| Anonymous | Browse public pages, register, login, forgot password |
| `user` | Account, save listings, submit listings (`pending`) |
| `admin` | All user capabilities + `/admin` CMS (users, listings, categories, dashboard) |

Guards:

- `getSessionUser()` — soft; DB failure returns `null` so public pages still work
- `requireUser()` — throws `UNAUTHORIZED`
- `requireAdmin()` — throws `FORBIDDEN` if not admin

### 3.5 Security controls (current)

- Passwords hashed with **bcrypt** (cost factor 10)
- Session token: random 32 bytes; stored as **SHA-256(token:SESSION_SECRET)** in MongoDB
- Cookie `rs_session`: `httpOnly`, `sameSite=lax`, `secure` in production, 14-day maxAge
- Sessions TTL index on `expiresAt` (`expireAfterSeconds: 0`)
- **CSRF middleware** on server functions (`createCsrfMiddleware` in `src/start.ts`)
- Zod validation on mutating server functions
- Password reset tokens stored on user doc (1-hour expiry)

**Suggested review topics**

- Reset tokens stored in plaintext on the user document (not hashed)
- Large base64/image payloads allowed on listing `image` (max ~14MB string) — DoS / payload size risk
- Default/dev admin credentials documented for local testing
- No rate limiting on login / forgot-password
- No Express-style middleware stack (helmet, morgan, etc.) — different attack surface via Start

---

## 4. Database design (MongoDB)

**Database name:** `MONGODB_DB` (default `rohitsamaj`)  
**URI:** `MONGODB_URI` (default `mongodb://127.0.0.1:27017`)

### 4.1 ER-style overview

```text
users 1───* sessions
users 1───* listings (via listings.ownerId, optional)
categories  (logical) ── listings.category (string name, not ObjectId FK)
listings.image → either static path (/images/...) or /api/listing-images/{gridFsId}
```

There is **no formal foreign-key** between listings and categories: listing stores `category` as a **string name** (e.g. `"Cafe"`), matched against category `name` / `slug` in app logic.

### 4.2 Collection: `users`

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | |
| `name` | string | |
| `email` | string | unique, lowercased |
| `passwordHash` | string | bcrypt |
| `role` | `"admin"` \| `"user"` | |
| `status` | `"active"` \| `"disabled"` | disabled users cannot session |
| `savedListingIds` | string[] | listing business ids (`ListingDoc.id`) |
| `resetToken` | string \| null | password reset |
| `resetExpires` | Date \| null | |
| `createdAt` / `updatedAt` | Date | |

**Indexes:** unique `{ email: 1 }`; sparse `{ resetToken: 1 }`

### 4.3 Collection: `sessions`

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | |
| `userId` | ObjectId | → users |
| `tokenHash` | string | unique |
| `expiresAt` | Date | TTL |
| `createdAt` | Date | |

**Indexes:** unique `{ tokenHash: 1 }`; TTL `{ expiresAt: 1 }` expireAfterSeconds: 0

### 4.4 Collection: `categories`

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | |
| `name` | string | display name |
| `slug` | string | slugify(name) |
| `country` | `"UK"` \| `"India"` | |
| `image` | string | URL/path |
| `groupIds` | string[] | e.g. `food`, `property`, `services`, `lifestyle` |
| `serviceOrder` | number | order in “Services For You” |
| `sourceUrl` | string | attribution / legacy URL |
| `createdAt` / `updatedAt` | Date | |

**Indexes:** unique `{ country: 1, slug: 1 }`

**Category groups (UI chips)** — `src/lib/directory-content.ts`: `all`, `food`, `property`, `services`, `lifestyle`

### 4.5 Collection: `listings`

| Field | Type | Notes |
| --- | --- | --- |
| `_id` | ObjectId | Mongo id |
| `id` | string | stable app id (unique); seeded or `submission-...` |
| `name` | string | |
| `slug` | string | |
| `category` | string | category **name** |
| `directoryType` | enum | Business, Classified, General, Hotels, Place, Restaurant |
| `country` | `"UK"` \| `"India"` | |
| `city` | string | |
| `image` | string | path or `/api/listing-images/...` |
| `rating` | number \| null | |
| `reviews` | number | |
| `phone` / `phoneHref` | string | tel:+44 / +91 derived |
| `address` | string | |
| `description` | string | |
| `serviceDetails` | string[] | |
| `sourceUrl` | string | |
| `featured` | boolean | |
| `listedAt` | string \| null | for newest/oldest sort |
| `status` | `"published"` \| `"pending"` \| `"rejected"` | |
| `ownerId` | string \| null | submitting user id |
| `createdAt` / `updatedAt` | Date | |

**Indexes:** unique `{ country: 1, slug: 1 }`; `{ status: 1, country: 1 }`; unique `{ id: 1 }`

### 4.6 GridFS: `listingImages`

- Bucket name: `listingImages`
- Used when listing images are uploaded rather than static `public/` files
- Public read: `GET /api/listing-images/$id`

### 4.7 Seeding

`seedDatabase()` (`src/api/seed.server.ts`):

1. Ensures indexes  
2. Creates admin user from env if missing  
3. If categories empty → insert UK + India catalogs from `directory-content.ts`  
4. If listings empty → insert sample listings  
5. Migrates newly bundled categories into older DBs  

**Static fallback:** If MongoDB is unreachable, public reads fall back to in-repo `directory-content.ts`.

---

## 5. API surface (server functions)

These are **TanStack Start server functions**, not Express REST routes. Conceptually they are the API.

### 5.1 Auth — `src/api/auth.ts`, `src/api/auth-actions.ts`

| Function | Method | Auth | Input (Zod) | Result |
| --- | --- | --- | --- | --- |
| `getCurrentUser` | GET | optional | — | `PublicUser \| null` |
| `logoutFn` | POST | optional | — | `{ ok: true }` |
| `registerFn` | POST | public | `{ name, email, password }` | `{ ok, user }` or `{ ok:false, error }` |
| `loginFn` | POST | public | `{ email, password }` | `{ ok, user }` or error codes |
| `forgotPasswordFn` | POST | public | `{ email }` | always `{ ok:true }`; may include `resetUrl` if SMTP unset |
| `resetPasswordFn` | POST | public | `{ token, password }` | `{ ok }` or `INVALID_TOKEN` |
| `updateProfileFn` | POST | user | `{ name, email, currentPassword?, newPassword? }` | `{ ok, user }` or errors |

**Error codes:** `EMAIL_IN_USE`, `INVALID_CREDENTIALS`, `DISABLED`, `UNAUTHORIZED`, `PASSWORD_REQUIRED`, `INVALID_TOKEN`, `FAILED`

### 5.2 Listings — `src/api/listings.ts`

| Function | Method | Auth | Purpose |
| --- | --- | --- | --- |
| `fetchPublishedListingsFn` | GET | public | Published listings, optional `country` |
| `fetchListingFn` | GET | public | One published listing by `country` + `slug` |
| `submitListingFn` | POST | user | Create listing with `status: pending` |
| `adminListListingsFn` | GET | admin | Filter by country/status/q |
| `adminSaveListingFn` | POST | admin | Create/update listing |
| `adminSetListingStatusFn` | POST | admin | published / pending / rejected |
| `adminDeleteListingFn` | POST | admin | Delete by listing `id` |
| `toggleSavedListingFn` | POST | user | Toggle id in `user.savedListingIds` |
| `getSavedListingsFn` | GET | user | Full saved listing objects |
| `getSavedIdsFn` | GET | user | Saved id list |

### 5.3 Categories — `src/api/categories.ts`

| Function | Method | Auth | Purpose |
| --- | --- | --- | --- |
| `fetchCategoriesFn` | GET | public | Categories, optional country |
| `fetchCategoryFn` | GET | public | By country + slug |
| `adminListCategoriesFn` | GET | admin | Admin list |
| `adminSaveCategoryFn` | POST | admin | Create/update |
| `adminDeleteCategoryFn` | POST | admin | Delete by Mongo id string |

### 5.4 Users / dashboard — `src/api/users.ts`

| Function | Method | Auth | Purpose |
| --- | --- | --- | --- |
| `adminDashboardFn` | GET | admin | Counts (users, listings by status, categories) |
| `adminListUsersFn` | GET | admin | Optional search `q` |
| `adminCreateUserFn` | POST | admin | Create user with role |
| `adminUpdateUserFn` | POST | admin | Update role / status / name |

### 5.5 HTTP route (REST-like)

| Route | Method | Purpose |
| --- | --- | --- |
| `/api/listing-images/$id` | GET | Stream GridFS image bytes with cache headers |

### 5.6 Mapping to Express-style REST (conceptual only)

If the same product were rebuilt with Express:

```text
POST   /api/auth/register          → registerFn
POST   /api/auth/login             → loginFn
POST   /api/auth/logout            → logoutFn
GET    /api/auth/me                → getCurrentUser
POST   /api/auth/forgot-password   → forgotPasswordFn
POST   /api/auth/reset-password    → resetPasswordFn
PATCH  /api/account                → updateProfileFn

GET    /api/listings?country=UK    → fetchPublishedListingsFn
GET    /api/listings/:country/:slug → fetchListingFn
POST   /api/listings               → submitListingFn
GET    /api/admin/listings         → adminListListingsFn
PUT    /api/admin/listings         → adminSaveListingFn
PATCH  /api/admin/listings/status  → adminSetListingStatusFn
DELETE /api/admin/listings         → adminDeleteListingFn

GET    /api/categories             → fetchCategoriesFn
...
GET    /api/listing-images/:id     → already a real HTTP route
```

---

## 6. Frontend (React) design

### 6.1 Structure

```text
src/
  routes/                 # File-based TanStack Router routes
  components/site/        # Public directory UI
  components/admin/       # Admin shell
  components/ui/          # Radix/shadcn-style primitives
  api/                    # Server functions + *.server.ts domain logic
  lib/                    # Shared domain (directory-content, site, auth-types)
  styles.css              # Design tokens / global styles
```

### 6.2 Key public routes

| Path | Description |
| --- | --- |
| `/` | Redirect → `/uk` |
| `/uk`, `/india` | Country home: hero search, categories, listings, Services For You |
| `/uk/listings`, `/india/listings` | Search results (query params) |
| `/uk/category/$slug`, `/india/category/$slug` | Category archive |
| `/uk/listing/$slug`, `/india/listing/$slug` | Listing detail |
| `/about`, `/contact` | Static marketing pages |
| `/login`, `/register`, `/forgot-password`, `/reset-password` | Auth |
| `/account` | Profile + saved listings |
| `/add-listing` | Authenticated submission form |
| `/admin`, `/admin/users`, `/admin/listings`, `/admin/categories` | CMS |
| `/sitemap.xml` | Sitemap |

### 6.3 Core UI composition

- `DirectoryView` — hero, category grid, listing grid, services carousel; browse vs results modes
- `HeroSearch` — q / city / directory type / sort → listings URL
- `CategoryGrid` — group chips + tiles with counts
- `ListingGrid` / `ListingDetails` — cards and detail page
- `ServicesForYou` — horizontal scroll by `serviceOrder`
- `PageShell` + `SiteHeader` / `SiteFooter` — layout, country switcher, auth links

### 6.4 Design tokens (high level)

- Font: Poppins  
- Primary `#005584`, brand `#ff1711`, gold `#f99c1c`  
- Max width ~ `72rem` / `max-w-6xl`  
- Header ~ 76px  

### 6.5 Static media

| Path | Use |
| --- | --- |
| `public/images/` | Listing photos, About assets, some category art |
| `public/assets/services/` | Services For You imagery + pattern background |

---

## 7. Domain rules (business logic)

From `src/lib/directory-content.ts` and listing server code:

- **Directory types:** Business, Classified, General, Hotels, Place, Restaurant  
- **Sort options:** featured, name-asc, name-desc, newest, oldest  
- **User submissions:** always `pending` until admin publishes  
- **Phone href:** UK `tel:+44…`, India `tel:+91…`  
- **Featured listings** sort first on country homes  
- **Saved listings** stored as listing `id` strings on the user document  

Sample seeded businesses (empty DB):

- India: Shree Sai Survey (Automotive, featured)  
- UK: Arun Parmar (Handy Man), J.Y. School of Motoring (Driving School), VM IT Solution (IT Services)  

---

## 8. Environment configuration

| Variable | Purpose | Default (dev) |
| --- | --- | --- |
| `MONGODB_URI` | Connection string | `mongodb://127.0.0.1:27017` |
| `MONGODB_DB` | DB name | `rohitsamaj` |
| `SESSION_SECRET` | Cookie/token hashing | `dev-session-secret` |
| `ADMIN_EMAIL` | Seeded admin | `admin@rohitsamaj.com` |
| `ADMIN_PASSWORD` | Seeded admin | `admin` |
| `ADMIN_NAME` | Seeded admin | `Admin` |
| `APP_URL` | Reset links | `http://localhost:8080` |
| `SMTP_*` | Optional mail | empty → reset URL returned/logged in dev |

---

## 9. Local development

```sh
npm i
# create .env with variables above
npm run dev          # http://localhost:8080
npm test
npm run build
```

**Prerequisites:** Node.js, npm, local MongoDB.  
**Test admin (local only):** `admin@rohitsamaj.com` / `admin` → `/admin`

---

## 10. Testing & deployment

- **Vitest** + Testing Library (`directory-content`, routing tests)
- Lovable-connected Git repo (avoid force-push rewriting published history — `AGENTS.md`)
- Vite config: `@lovable.dev/vite-tanstack-config`; Vercel uses Nitro `vercel` preset
- SSR errors normalized to HTML via `src/server.ts`

---

## 11. Related: WordPress port (out of band)

A separate **WordPress + theme `SujalPatel`** prototype under XAMPP (`C:\xampp\htdocs\RohitSamaj`) ports the public UI with WP Admin instead of React `/admin`. That stack is **MySQL + PHP**, not this MongoDB app. Keep reviews of this document focused on **TanStack Start + MongoDB** unless comparing ports.

---

## 12. Suggested ChatGPT review prompts

Paste this whole file and ask:

1. Critique TanStack Start server functions vs Express REST for this product.  
2. Evaluate MongoDB schema (string category names vs ObjectId refs; `savedListingIds` on user).  
3. Security review: sessions, CSRF, password reset, image upload size, rate limiting.  
4. Propose OpenAPI / versioning if a mobile client is added later.  
5. Indexing / query changes for 100k+ listings per country.  
6. SSR + Mongo fallback: resilience vs consistency.  
7. Moderation workflow (pending → published) and audit logging improvements.  
8. Migration cost/benefits of redesigning as classic MERN (Express).  

---

## 13. Key source files

| Concern | Path |
| --- | --- |
| Types / docs | `src/api/types.server.ts` |
| DB connection / indexes | `src/api/db.server.ts` |
| Auth core | `src/api/auth.server.ts` |
| Auth API | `src/api/auth.ts`, `src/api/auth-actions.ts` |
| Listings | `src/api/listings.ts`, `src/api/listings.server.ts` |
| Categories | `src/api/categories.ts`, `src/api/categories.server.ts` |
| Users / dashboard | `src/api/users.ts`, `src/api/users.server.ts` |
| Seed data | `src/api/seed.server.ts`, `src/lib/directory-content.ts` |
| CSRF / middleware | `src/start.ts` |
| SSR entry | `src/server.ts` |
| Directory UI | `src/components/site/directory-view.tsx` |

---

*Generated from the repository for external architecture review. Prefer verifying against the listed source files if the code has changed.*
