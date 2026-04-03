# Plan: ClassBuddy — After-School Class Manager

> Source PRD: ClassBuddy PRD (conversation, 2026-03-30)

## Architectural Decisions

Durable decisions that apply across all phases:

- **Framework**: Next.js 15 (App Router) — single repo for API routes + frontend, Vercel-native deployment
- **Package manager**: pnpm
- **Language**: TypeScript (strict mode)
- **Styling**: Tailwind CSS v4 (CSS-based config via `@import 'tailwindcss'` and `@theme` blocks)
- **Database**: Supabase (PostgreSQL) + Drizzle ORM
- **Auth**: NextAuth.js v5 with Google provider; admin access controlled by email whitelist in environment config
- **WhatsApp**: Twilio WhatsApp API — individual messages sent to admin, spouse, and nanny phone numbers
- **Scheduling**: Vercel Cron Jobs — one cron every minute handles all reminder types; Sunday 6pm SGT check triggers weekly summary
- **Address lookup**: OneMap API (Singapore Land Authority) — resolves 6-digit postal codes to addresses
- **Travel time**: Google Maps Distance Matrix API — driving time between home and class postal codes; results cached in DB

**Key models**:
- `Class` — definition of a recurring class (subject, teacher, location type, address, postal code, recurrence rule, materials, notes, fees)
- `ClassOccurrence` — a specific dated instance (links to Class, stores override fields, status: active / cancelled / rescheduled, per-occurrence notes)
- `ScheduledReminder` — a reminder to fire (links to ClassOccurrence, type: prep / leave / pickup / weekly_summary, fire_at timestamp, status: pending / sent / skipped)
- `TravelTimeCache` — cached travel time per route (origin_postal, dest_postal, minutes, last_updated)
- `ConversationState` — WhatsApp bot in-progress conversation state (phone_number, current_step, accumulated_data, updated_at)

**Route structure**:
- `/` — web admin calendar view (protected, redirects to `/auth/signin` if unauthenticated)
- `/classes` — list view / bulk edit
- `/api/auth/[...nextauth]` — NextAuth.js handler
- `/api/classes` — GET (list), POST (create)
- `/api/classes/[id]` — GET, PATCH, DELETE
- `/api/occurrences/[id]` — PATCH (override / cancel / reschedule single occurrence)
- `/api/webhook/whatsapp` — Twilio WhatsApp webhook (POST)
- `/api/cron/reminders` — Vercel cron endpoint (GET, secured by CRON_SECRET)
- `/api/location/lookup` — OneMap postal code lookup (GET ?postal=123456)

**Timezone**: All stored timestamps in UTC; all display, scheduling logic, and cron checks operate in Asia/Singapore (GMT+8).

---

## Phase 1: Project Scaffold + Auth + Schema

**User stories**: #22, #23, #30

### What to build

A deployable Next.js 15 app with Google Sign-In protecting the admin routes. An empty dashboard renders after login. All database tables are created and migrated in Supabase via Drizzle. Environment variable structure is documented.

### Acceptance criteria

- [ ] `pnpm dev` starts the app without errors
- [ ] Visiting `/` while unauthenticated redirects to Google sign-in
- [ ] Signing in with an authorised Google account lands on the dashboard
- [ ] Signing in with an unauthorised email is rejected
- [ ] Drizzle schema files exist for all five key models (Class, ClassOccurrence, ScheduledReminder, TravelTimeCache, ConversationState)
- [ ] `pnpm db:push` applies the schema to Supabase without errors
- [ ] All environment variables are listed in `.env.example` with descriptions

---

## Phase 2: Class Management via Web Admin

**User stories**: #1–#10, #22–#28

### What to build

Full class CRUD through the web interface. The admin can create a class with all fields (subject, teacher, class type, address, postal code, recurrence pattern, start/end time, materials, fees, notes). The RecurrenceEngine generates occurrences for a rolling 4-week window when a class is created or edited. The primary view is a weekly calendar (color-coded by subject); a secondary list/table tab supports bulk viewing. Clicking any class opens a slide-out detail panel with all stored information. Per-occurrence notes can be added from the detail panel. Class type (online / in-condo / outside) is selectable; travel time fields adjust accordingly.

### Acceptance criteria

- [ ] Admin can create a class with all fields; it appears on the calendar immediately
- [ ] RecurrenceEngine generates correct occurrences for daily, specific-weekday, and once-a-week patterns
- [ ] Weekly calendar view renders all occurrences color-coded by subject
- [ ] List/table view tab shows all classes with sortable columns
- [ ] Clicking a class opens a slide-out panel showing all stored details
- [ ] Admin can edit any class field from the detail panel; changes persist
- [ ] Editing a recurrence pattern prompts: "Change this occurrence only" vs "Change all future occurrences"
- [ ] Admin can delete a class; all future occurrences and pending reminders are removed
- [ ] Admin can cancel a single occurrence; it is marked cancelled on the calendar
- [ ] Admin can add/edit a note on a specific occurrence
- [ ] Online class occurrences show a visual indicator distinguishing them from in-person classes

---

## Phase 3: Location & Travel Time

**User stories**: #8–#11, #28

### What to build

Postal code auto-resolution and travel time calculation wired into the class creation/edit flow. When the admin types a 6-digit Singapore postal code, the LocationService calls OneMap and auto-fills the address field. When the class is saved, TravelTimeService calls Google Maps Distance Matrix, stores the result in TravelTimeCache, and attaches the travel time to the class. On Maps API failure, TravelTimeService falls back to the most recent cached value for that route. Online classes get travel time 0; in-condo classes get a fixed 10 minutes; outside classes get the Maps result.

### Acceptance criteria

- [ ] Entering a valid postal code auto-fills the address field within 1 second
- [ ] Invalid postal code shows an inline error
- [ ] Travel time is fetched and stored when a class with type "outside" is saved
- [ ] Travel time is displayed in the class detail panel
- [ ] Editing a class postal code triggers a fresh Maps lookup and updates the cache
- [ ] If Google Maps returns an error, the last cached value is used and a warning is shown in the admin UI
- [ ] Online classes show travel time as 0 with no "time to leave" reminder scheduled
- [ ] In-condo classes show travel time as 10 minutes fixed

---

## Phase 4: Reminders & Notifications

**User stories**: #12–#17, #29

### What to build

ReminderScheduler computes three reminder fire times for every active occurrence and stores them as `ScheduledReminder` rows:
- **Prep**: 15 minutes before class start (skipped if occurrence is created within 15 minutes of start)
- **Leave**: `class_start - travel_time_minutes` (skipped for online classes)
- **Pickup**: `class_end - 10 minutes - travel_time_minutes` for outside classes; `class_end - 10 minutes` for in-condo; skipped for online

Vercel cron runs every minute, queries for `pending` reminders where `fire_at <= now()`, and fires them via NotificationService (Twilio). NotificationService sends individual WhatsApp messages to all three recipients. Reminder messages include class name, time, location, and full materials list. Cancellation and reschedule events trigger an immediate notification.

### Acceptance criteria

- [ ] Creating or editing a class regenerates `ScheduledReminder` rows for all future occurrences
- [ ] Prep reminder message includes: class name, start time, location, materials list
- [ ] Leave reminder message includes: class name, start time, estimated travel time
- [ ] Pickup reminder message includes: class name, end time, location
- [ ] All three recipients (admin, spouse, nanny) receive each reminder as an individual WhatsApp message
- [ ] Cancelling a class occurrence sends an immediate cancellation WhatsApp to all recipients
- [ ] Rescheduling an occurrence sends an immediate reschedule notification showing old and new times
- [ ] Reminders are not sent for cancelled occurrences
- [ ] A class added within 15 minutes of start has its prep reminder skipped; it is added for the next occurrence
- [ ] Vercel cron endpoint returns 200 within 5 seconds; failed sends are logged

---

## Phase 5: Weekly Summary & Edge Cases

**User stories**: #16, #29

### What to build

Every Sunday at 6pm SGT the cron endpoint detects the weekly summary trigger and sends a formatted WhatsApp message to all recipients listing every class for the coming week (Monday–Sunday) with subject, day, time, location, and materials. Edge cases hardened: Google Maps fallback fully tested end-to-end; online class skip logic verified; pickup reminder travel-time logic for in-condo vs outside verified.

### Acceptance criteria

- [ ] Weekly summary fires every Sunday between 18:00 and 18:02 SGT
- [ ] Summary lists all active occurrences for the coming week in chronological order
- [ ] Summary includes subject, day of week, start time, location, and materials for each class
- [ ] Summary is sent individually to admin, spouse, and nanny
- [ ] No summary is generated for weeks with zero active classes
- [ ] If Google Maps is unavailable at travel-time lookup time, the cached value is used silently; admin sees a warning in the web UI only
- [ ] Occurrence with no cached travel time and unavailable Maps shows the admin a manual-entry prompt

---

## Phase 6: WhatsApp Bot

**User stories**: #18–#21

### What to build

A Twilio webhook handler that powers a structured multi-turn WhatsApp bot. Only whitelisted phone numbers (admin + spouse, stored in environment config) can issue commands. The nanny's number receives messages but any commands from it are silently ignored. The bot presents a numbered menu; the user picks an option and the bot asks one question at a time until the flow is complete. Conversation state (current step + accumulated answers) is stored in the `ConversationState` table and expires after 30 minutes of inactivity.

**Supported commands**:
1. Add Class (full guided flow through all class fields)
2. Edit Class (pick class → pick field → enter new value)
3. Cancel Occurrence (pick class → pick date)
4. Reschedule Occurrence (pick class → pick date → enter new date/time)
5. View Today's Schedule
6. View This Week's Schedule

### Acceptance criteria

- [ ] Twilio webhook signature validation rejects unsigned requests
- [ ] Messages from non-whitelisted numbers are ignored (no reply sent)
- [ ] Admin can complete an "Add Class" flow entirely through WhatsApp; class appears in web admin
- [ ] Admin can edit a single class field via WhatsApp; change persists and affected reminders are regenerated
- [ ] Admin can cancel a single occurrence via WhatsApp; cancellation notification is sent to all recipients
- [ ] Admin can reschedule a single occurrence via WhatsApp; reschedule notification is sent
- [ ] "View Today" returns a formatted list of today's classes or "No classes today"
- [ ] "View This Week" returns the weekly schedule summary on demand
- [ ] Stale conversation state (>30 min) is cleared and the user is returned to the main menu
- [ ] Invalid input at any step shows a helpful re-prompt rather than crashing

---

## Phase 7: Tests

**Testing decisions from PRD**

### What to build

Vitest unit tests for all four deep modules, testing external behavior through each module's public interface. External services (Google Maps, Twilio, OneMap) are mocked at the HTTP boundary only.

**Modules to test**:
- **RecurrenceEngine**: daily / specific-weekday / once-a-week patterns; single-occurrence override; permanent edit regenerates future occurrences; cancellation
- **ReminderScheduler**: correct fire times for all three reminder types; skip logic for online classes; skip logic for prep reminder on recently-added classes; pickup travel-time adjustment for in-condo vs outside
- **TravelTimeService**: returns 0 for online; returns 10 for in-condo; returns Maps result for outside; falls back to cache on Maps failure; returns configurable default + logs warning when no cache exists
- **NotificationService**: each message template (prep, leave, pickup, cancellation, reschedule, weekly summary) renders correctly with all required fields present

### Acceptance criteria

- [ ] `pnpm test` runs without errors
- [ ] RecurrenceEngine: all recurrence patterns produce correct occurrence dates
- [ ] RecurrenceEngine: single-occurrence override does not affect sibling occurrences
- [ ] ReminderScheduler: prep reminder is skipped when occurrence is within 15 minutes
- [ ] ReminderScheduler: leave reminder is skipped for online classes
- [ ] TravelTimeService: returns cached value when Maps API throws
- [ ] NotificationService: prep reminder template includes subject, time, location, and materials
- [ ] All tests pass in CI (if GitHub Actions is configured)
