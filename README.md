# SquadUp Android

SquadUp is a native Kotlin/Jetpack Compose sports organizer for pickup games and tournaments. It uses the supplied dark emerald designs and INR pricing, a PostgreSQL-backed API for dynamic app data, and server-verified Razorpay checkout.

## Features

- Explore/search/filter upcoming games and inspect live roster capacity, host, location, fees, and rules.
- Create pickup, drills, league, and multi-team tournament events.
- Register solo, as a 2–7 player squad, or buy a full tournament team; seats are held for 15 minutes during checkout.
- Share teammate invitation codes through Android's share sheet.
- Join a verified Razorpay order, confirm its signature and captured amount on the API, and request eligible cancellation refunds.
- Real-time match chat over authenticated WebSockets, persistent bib/team assignments, host result/attendance APIs, reliability and fair-play metrics, endorsements, skill ratings, and achievements.
- Store the signed-in API token encrypted with an Android Keystore AES-GCM key.

## Start the database and API

Requirements: PostgreSQL 14+, Node.js 20.6+, and the Android SDK. Docker is optional for local PostgreSQL.

```sh
docker compose up -d db
psql "postgres://squadup:squadup@localhost:5432/squadup" -f database/schema.sql
psql "postgres://squadup:squadup@localhost:5432/squadup" -f database/seed.sql
cd backend
npm install
cp .env.example .env
```

Set a unique `JWT_SECRET` (at least 32 characters) and the Razorpay test/live `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` in `backend/.env`, then run `npm start` from `backend/`. Configure Razorpay webhooks to `POST /api/payments/webhook` for `payment.captured` and `payment.failed`. Never put Razorpay secrets in the Android app.

Razorpay orders are created by the backend in INR paise. The Android client uses Razorpay Checkout, and the server verifies the signed payment and fetches the provider's captured payment before confirming seats. Refund requests are recorded and retried by the API worker. A standard Razorpay payment is not a regulated escrow account; actual custody/escrow or marketplace payouts require the appropriate Razorpay product and agreements.

The seeded events and `.local` users are for preview only. They are not login accounts; create a new account in the app.

## Build and run on Android

Open this repository in Android Studio and run the `android:app` debug configuration, or build from the repository root:

```sh
./gradlew :android:app:assembleDebug
```

The debug app defaults to `http://10.0.2.2:3000/api`, the Android emulator's route to the host machine. Override it for a device or deployed backend:

```sh
./gradlew :android:app:assembleDebug -PSQUADUP_API_BASE_URL=http://192.168.1.10:3000/api
```

Use an HTTPS API URL for release builds. Cleartext HTTP is enabled only in the Android debug manifest.

## Database and API

- `database/schema.sql` is the PostgreSQL source of truth. All prices and payment amounts use integer paise and `INR`.
- `database/seed.sql` is optional local preview data.
- `backend/src` exposes auth, sports, events, multi-team registrations, profiles/preferences, invites, chat, bib assignments, match results/reviews, Razorpay orders, payment verification, and signed webhook endpoints.
- `/api/health` and `/health` expose API/database readiness.
- The Android client loads events, sports, profiles, rules, teams, and messages from the API; no event or roster seed is hard-coded in the native UI.

Email/password auth is implemented. Apple/Google login and phone OTP require provider configuration and are not enabled yet. Venue search/maps and SMS delivery also need provider credentials; invitation codes can be shared with any Android messaging app. The web files (`index.html`, `styles.css`, `app.js`) are an earlier clickable browser prototype, not the Android persistence layer.
