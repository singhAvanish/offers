# SquadUp build overview

This document describes the SquadUp application implemented in this repository: a native Android sports-event organizer backed by a Node.js API and PostgreSQL. The app follows the supplied dark sports visual direction, uses emerald accents, and displays all event and payment prices in Indian rupees (INR).

## What is included

### Android app

The Android client is written in Kotlin with Jetpack Compose and contains:

- **Explore:** API-loaded events, text search, sport filters, and Today/Tomorrow/Weekend date filters, with roster capacity and entry fees.
- **Event details:** host verification status, venue and address, house rules, player roster, and registration controls.
- **Tournament registration:** solo, partial-squad, or full-team registration with team availability and seat counts.
- **Create event:** publish pickup games, drills, leagues, and tournaments with sport, schedule, venue, player capacity, skill requirements, fees, and house rules.
- **Squad lobby:** event chat, game countdown, live messages, and player assignment to balanced light/dark teams.
- **Player profiles:** edit personal details, sports, skill level, and availability; view athlete profiles, match history, trust ratings, endorsements, and achievements.
- **Invites:** share registration invite codes with Android apps and accept a code from a signed-in account.
- **Payments:** launch Razorpay Checkout for paid registrations; free registrations bypass checkout.

The API session token is encrypted using Android Keystore-backed AES-GCM storage. Event, profile, team, and chat data are requested from the API rather than seeded in the native UI.

### API and background work

The Node.js API uses PostgreSQL for persistent application data and exposes:

| Method | Route | Purpose |
|---|---|---|
| `GET` | `/api/health`, `/health` | API and database readiness |
| `GET` | `/api/sports` | List supported sports |
| `POST` | `/api/auth/signup`, `/api/auth/login` | Email/password authentication |
| `GET` | `/api/events` | Search and filter published upcoming events |
| `GET` | `/api/events/:id` | Event details, rules, announcements, teams, and roster |
| `POST` | `/api/events` | Create an event |
| `POST` | `/api/events/:id/registrations` | Reserve seats or register for a free event |
| `POST` | `/api/payments/registrations/:id/order` | Create or reuse a Razorpay order |
| `POST` | `/api/payments/verify` | Verify checkout signature and provider payment status |
| `POST` | `/api/payments/webhook` | Process signed Razorpay payment webhooks |
| `POST` | `/api/registrations/:id/cancel` | Cancel a registration and request an eligible refund |
| `GET`, `PATCH` | `/api/profile/me` | Read or update the signed-in user's profile |
| `GET` | `/api/profiles/:id` | Read a public athlete profile |
| `POST` | `/api/invites/accept` | Accept a teammate invite |
| `GET`, `POST` | `/api/events/:id/messages` | Load or send lobby messages |
| `GET` (WebSocket) | `/api/events/:id/chat` | Receive authenticated live chat updates |
| `PUT` | `/api/events/:id/teams` | Assign the signed-in player to a lobby team |
| `POST` | `/api/events/:id/results` | Host submits a result and attendance |
| `POST` | `/api/events/:id/reviews` | Submit an eligible player review and skill endorsements |

A server worker expires 15-minute payment reservations, expires invites, cancels events that miss their quorum deadline, and retries queued refunds. Passwords are hashed with Node.js `scrypt`; API sessions use signed bearer tokens.

### PostgreSQL data model

`database/schema.sql` defines the production schema and INR constraints. Main tables:

- **Accounts and preferences:** `users`, `sports`, `user_sports`, `user_availability`
- **Events and registration:** `venues`, `events`, `event_rules`, `event_teams`, `event_registrations`, `registration_invites`
- **Payments and communication:** `payments`, `event_announcements`, `event_messages`
- **Results and player reputation:** `team_assignments`, `match_results`, `player_reviews`, `skill_endorsements`, `user_skill_ratings`, `achievements`, `user_achievements`

Prices are integer paise (`100 paise = ₹1`) and persisted with currency `INR`. For example, ₹800 is stored as `80000` paise. `database/seed.sql` optionally inserts preview events and roster data; its `.local` users are not usable login accounts.

## Technology

- Android: Kotlin, Jetpack Compose, Android SDK 35, min SDK 26, Razorpay Checkout, OkHttp
- Backend: Node.js 20+, PostgreSQL 14+, `pg`, `ws`
- Local database option: Docker Compose with PostgreSQL 16
- Build tooling: Gradle wrapper, Android Gradle Plugin 8.7.3

## Run locally

### 1. Start PostgreSQL and load the schema

From the repository root, with Docker and `psql` installed:

```sh
docker compose up -d db
psql "postgres://squadup:squadup@localhost:5432/squadup" -f database/schema.sql
psql "postgres://squadup:squadup@localhost:5432/squadup" -f database/seed.sql
```

The seed file is optional. For a fresh, empty database, apply the schema before the seed.

### 2. Configure and run the API

```sh
cd backend
npm install
cp .env.example .env
```

Set `DATABASE_URL`, a unique `JWT_SECRET` of at least 32 characters, and Razorpay test credentials in `backend/.env`, then start the server:

```sh
npm start
```

For local paid-checkout testing, configure Razorpay webhooks to reach `POST /api/payments/webhook` for `payment.captured` and `payment.failed`. Do not put Razorpay secrets in the Android app.

### 3. Build or run Android

Open the repository in Android Studio and run the `android:app` debug configuration, or build the APK from the repository root:

```sh
./gradlew :android:app:assembleDebug
```

The emulator's default API URL is `http://10.0.2.2:3000/api`. For a physical device on the same network, set a reachable host URL:

```sh
./gradlew :android:app:assembleDebug -PSQUADUP_API_BASE_URL=http://192.168.1.10:3000/api
```

The debug manifest permits cleartext HTTP for local development. Use HTTPS for a deployed API and release builds.

## Payments and refund behavior

The backend creates INR Razorpay orders in paise and the Android app opens Razorpay Checkout. A payment is not treated as successful based only on the client callback: the API verifies the checkout signature and checks the order, amount, currency, and captured status with Razorpay before confirming the registration. Signed webhooks provide an additional provider notification path.

Eligible cancellations are queued for refund processing, with retries performed by the API worker. A normal Razorpay Checkout integration is **not escrow**; custody of funds, split payments, or marketplace payouts require the appropriate Razorpay product and merchant agreements.

## Implemented boundaries

- Sign-in is email/password. Apple/Google sign-in and phone OTP are not configured.
- Venues are entered as event form data. Venue discovery, maps/directions, SMS delivery, and push notifications require additional provider integrations.
- Razorpay payment processing requires merchant credentials and webhook configuration; it cannot be fully exercised without them.
- `index.html`, `styles.css`, and `app.js` are the earlier browser prototype. They are separate from the native Android app and PostgreSQL-backed API.
- This repository contains a debug app configuration; production signing, deployment, provider credentials, and operational infrastructure must be configured for release.

## Verification performed

- `./gradlew :android:app:assembleDebug` completed successfully; the APK is generated at `android/app/build/outputs/apk/debug/app-debug.apk`.
- `npm --prefix backend run check` completed successfully.
- The database schema and optional seed data were loaded into a temporary PostgreSQL-compatible test database.
- An API smoke test covered signup, event creation, zero-cost registration, and confirmation of the free registration in the event roster.
