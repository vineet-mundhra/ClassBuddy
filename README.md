# ClassBuddy

ClassBuddy is a family operations dashboard for managing a child's recurring enrichment classes.

It replaces a fridge schedule and ad-hoc WhatsApp coordination with a single system that tracks classes, generated session occurrences, attendance, notes, fee payments, travel time, and reminder delivery.

---

## Why This Project Exists

After-school schedules are operationally messy:

- recurring classes need a calendar view
- single sessions get cancelled or rescheduled
- different adults need different reminders
- travel time changes what "on time" actually means
- monthly fees and session notes get lost quickly

ClassBuddy turns that into a small, opinionated workflow:

1. define the recurring class once
2. generate actual occurrences ahead of time
3. let individual occurrences be overridden safely
4. send the right WhatsApp reminders to the right people

---

## At A Glance

| Area | What it does |
| --- | --- |
| Dashboard | Weekly calendar, all-classes list, detail drawer, session history |
| Scheduling | Recurring classes generate dated occurrences for the next 28 days |
| Overrides | Cancel, reschedule, add notes, and record attendance per occurrence |
| Travel | Singapore postal lookup with OneMap and drive-time calculation via Google Maps |
| Reminders | Prep, leave, pickup, and weekly summary messages via Twilio WhatsApp |
| Payments | Track monthly fee payments per class |
| Access | Google sign-in, limited to whitelisted admin emails |

---

## Core Capabilities

### Developer-facing feature map

| Capability | Notes |
| --- | --- |
| Recurring class CRUD | Supports daily, weekly, and specific weekday recurrence |
| Weekly planning UI | Color-coded calendar and per-class list view |
| Occurrence detail panel | Attendance, notes, location, fee status, and history |
| Make-up and reschedule flow | One-off occurrence updates without mutating the whole rule |
| Postal code auto-fill | Resolves 6-digit Singapore postal codes to an address |
| Travel-time-aware reminders | Leave and pickup timing depends on travel time and class type |
| Sunday weekly summary | Sent at 6:00 PM Singapore time to admin and spouse |

### Current reminder routing

| Reminder type | Recipients |
| --- | --- |
| `prep` | Admin, spouse |
| `leave` | Admin |
| `pickup` | Admin, nanny |
| `weekly summary` | Admin, spouse |

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Framework | Next.js 16, App Router |
| Language | TypeScript, strict mode |
| UI | React 19 |
| Styling | Tailwind CSS v4 |
| Auth | NextAuth.js v5 beta with Google provider |
| Database | PostgreSQL on Supabase |
| ORM | Drizzle ORM |
| Data fetching | TanStack React Query |
| Validation | Zod |
| Testing | Vitest |
| Notifications | Twilio WhatsApp API |
| Address lookup | Singapore OneMap API |
| Travel time | Google Maps Distance Matrix API |
| Deployment | Vercel + Vercel Cron |
| Package manager | pnpm |

---

## Quick Start

### 1. Install dependencies

```bash
pnpm install
```

### 2. Create `.env.local`

Use the variables below as your local template:

```env
DATABASE_URL=postgresql://postgres:[password]@[project-ref].supabase.co:5432/postgres

AUTH_SECRET=replace-me
AUTH_GOOGLE_ID=replace-me
AUTH_GOOGLE_SECRET=replace-me
ADMIN_EMAILS=you@example.com,partner@example.com

HOME_POSTAL_CODE=123456
GOOGLE_MAPS_API_KEY=replace-me

TWILIO_ACCOUNT_SID=ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
TWILIO_AUTH_TOKEN=replace-me
TWILIO_WHATSAPP_FROM=whatsapp:+14155238886

ADMIN_PHONE=+6591234567
SPOUSE_PHONE=+6598765432
NANNY_PHONE=+6581234567

CRON_SECRET=replace-me
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

### 3. Push the schema

```bash
pnpm db:push
```

### 4. Start the app

```bash
pnpm dev
```

Open `http://localhost:3000` and sign in with a Google account listed in `ADMIN_EMAILS`.

---

## Environment Variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection string used by Drizzle and the app |
| `AUTH_SECRET` | Yes | Auth.js session secret |
| `AUTH_GOOGLE_ID` | Yes | Google OAuth client ID |
| `AUTH_GOOGLE_SECRET` | Yes | Google OAuth client secret |
| `ADMIN_EMAILS` | Yes | Comma-separated allowlist for app access |
| `HOME_POSTAL_CODE` | For travel time | Origin postal code for travel-time calculations |
| `GOOGLE_MAPS_API_KEY` | For travel time | Distance Matrix lookup |
| `TWILIO_ACCOUNT_SID` | For reminders | Twilio account ID |
| `TWILIO_AUTH_TOKEN` | For reminders | Twilio auth token |
| `TWILIO_WHATSAPP_FROM` | For reminders | WhatsApp sender number |
| `ADMIN_PHONE` | For reminders | Admin recipient |
| `SPOUSE_PHONE` | Optional | Spouse recipient |
| `NANNY_PHONE` | Optional | Nanny recipient |
| `CRON_SECRET` | Yes in deployed environments | Protects the cron endpoint |
| `NEXT_PUBLIC_APP_URL` | Recommended | Base URL for local and deployed auth flows |

---

## First Five Minutes In The Codebase

If you are new to the repo, start here:

1. `src/app/(admin)/page.tsx` for the authenticated dashboard entry point
2. `src/components/dashboard-tabs.tsx` for the main UI shell
3. `src/lib/class-repository.ts` for class and occurrence persistence
4. `src/lib/recurrence-engine.ts` for schedule generation logic
5. `src/lib/reminder-scheduler.ts` for reminder creation
6. `src/app/api/cron/reminders/route.ts` for reminder dispatch and weekly summary delivery

---

## How The System Thinks

### 1. Class definitions are templates

A class stores the durable rule: subject, location, recurrence, materials, fee, and default start/end time.

### 2. Occurrences are the real operating records

The app generates upcoming dated sessions into `class_occurrences` so the calendar can query real rows instead of computing schedules on every request.

### 3. Overrides happen at the occurrence level

Cancelling a session, changing its time, or updating its note does not require editing the parent class rule.

### 4. Reminders are scheduled rows, not ad-hoc jobs

Whenever a class changes, the app recalculates reminder rows for near-term occurrences. The cron route only has to deliver what is already due.

---

## Main User Flows

### Create or update a class

1. Save class metadata and recurrence rule.
2. Generate upcoming occurrences.
3. Compute travel time if needed.
4. Rebuild pending reminders for the next 14 days.

### Manage a single session

1. Open the detail panel from the calendar.
2. Update attendance, notes, or time.
3. Cancel or reschedule without rewriting the whole recurring pattern.

### Deliver reminders

1. Vercel cron calls `GET /api/cron/reminders` every minute.
2. Due reminder rows are loaded with their occurrence and class data.
3. Twilio WhatsApp messages are sent.
4. Reminder rows are marked `sent` or `skipped`.

### Send the weekly summary

At exactly Sunday 6:00 PM Singapore time, the cron route sends a week-ahead summary to the admin and spouse.

---

## Project Structure

```text
src/
  app/
    (admin)/
      layout.tsx              # authenticated shell
      page.tsx                # dashboard entry point
    api/
      auth/[...nextauth]/     # auth handler
      classes/                # class CRUD
      occurrences/            # occurrence queries and updates
      fee-payments/           # monthly fee tracking
      location/lookup/        # postal code -> address lookup
      cron/reminders/         # reminder dispatch + weekly summary
    auth/
      signin/                 # custom sign-in page
      error/                  # auth error page
  components/
    class-detail-panel.tsx    # session detail + fee + notes + history
    class-form.tsx            # add/edit class flow
    class-list.tsx            # list view of classes
    dashboard-tabs.tsx        # top-level dashboard navigation
    week-calendar.tsx         # calendar view
  db/
    schema/                   # Drizzle schema modules
  lib/
    class-repository.ts       # data access layer
    recurrence-engine.ts      # occurrence generation
    reminder-scheduler.ts     # reminder creation logic
    notification-service.ts   # Twilio WhatsApp integration
    travel-time-service.ts    # Google Maps + cache
    location-service.ts       # OneMap integration
  auth.ts                     # NextAuth configuration
```

---

## Domain Model

| Table | Responsibility |
| --- | --- |
| `classes` | Recurring class definition |
| `class_occurrences` | Actual dated sessions, including overrides |
| `fee_payments` | Monthly payment snapshots |
| `scheduled_reminders` | Pending, sent, and skipped reminders |
| `travel_time_cache` | Cached route durations by postal code pair |
| `conversation_states` | Reserved for conversational workflows |

---

## API Surface

| Route | Purpose |
| --- | --- |
| `GET /api/classes` | List active classes |
| `POST /api/classes` | Create a class and generate occurrences |
| `PATCH /api/classes/:id` | Update a class and rebuild future schedule state |
| `DELETE /api/classes/:id` | Remove a class and its related rows |
| `GET /api/occurrences?from=...&to=...` | Calendar range query |
| `GET /api/occurrences?classId=...` | Per-class history query |
| `POST /api/occurrences` | Create a one-off make-up session |
| `PATCH /api/occurrences/:id` | Update notes, status, attendance, or timing |
| `DELETE /api/occurrences/:id` | Cancel an occurrence |
| `GET /api/fee-payments?classId=...` | List payments for a class |
| `POST /api/fee-payments` | Record a payment |
| `DELETE /api/fee-payments/:id` | Remove a payment record |
| `GET /api/location/lookup?postal=XXXXXX` | Postal lookup via OneMap |
| `GET /api/cron/reminders` | Reminder dispatch and weekly summary |

---

## Scripts

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Start the local dev server |
| `pnpm build` | Create a production build |
| `pnpm start` | Run the built app |
| `pnpm lint` | Run ESLint |
| `pnpm test` | Run Vitest once |
| `pnpm test:watch` | Run Vitest in watch mode |
| `pnpm db:push` | Push schema changes to the database |
| `pnpm db:generate` | Generate a Drizzle migration |
| `pnpm db:studio` | Open Drizzle Studio |

---

## Local Testing Notes

### Trigger the cron route manually

```bash
curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/reminders
```

### Things worth verifying after backend changes

- sign-in still rejects non-whitelisted emails
- recurrence edits do not duplicate future occurrences
- cancelling an occurrence skips its pending reminders
- weekly summary still fires only at Sunday 6:00 PM Singapore time

---

## Developer Notes

- The app stores occurrence rows ahead of time instead of computing calendar results on the fly.
- Travel time for `in_condo` classes is fixed at 10 minutes.
- Travel time for `online` classes is effectively zero.
- The cron route ignores reminders older than 30 minutes to avoid replaying stale sends.
- The weekly summary is computed directly inside the cron route rather than being represented as a reminder row.

---

## Deployment Shape

The intended production deployment is:

- frontend and API routes on Vercel
- PostgreSQL on Supabase
- cron execution through Vercel Cron
- Twilio for WhatsApp delivery
- Google OAuth for login
- OneMap and Google Maps for location intelligence

This keeps the project small enough for a single-family operational app while still separating scheduling, persistence, and notification concerns cleanly.
l