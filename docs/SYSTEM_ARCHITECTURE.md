# HACKSYRA High-Scale & Global Payment System Architecture

Designed to sustain **100,000+ concurrent logins, registrations, and worldwide payments** with zero single-point contention, horizontal Edge load balancing, and decoupled microservice boundaries.

## 1. Global Edge Load Balancing & Caching Layer
- **Anycast Edge Routing:** Deployed on Vercel Global Edge Network (`middleware.ts` runs at PoPs closest to each user across Americas, Europe, MENA, APAC, and India).
- **Stateless Auth at Edge & API:**
  - `src/middleware.ts` verifies `__session` JWT signatures directly via WebCrypto at the Edge without database lookups.
  - `src/lib/server/api.ts` verifies ID tokens and session cookies locally in-memory (`checkRevoked = false`) in `<1ms`, eliminating outbound Google Auth REST bottlenecks during 100K login/checkout bursts.
- **CDN Read Offloading:**
  - `/api/leaderboard` emits `Cache-Control: public, s-maxage=30, stale-while-revalidate=120`.
  - `/logos/*`, `/prizes/*`, `/images/*` emit immutable 1-year `Cache-Control` headers via `next.config.js`.
  - `/api/health` provides a stateless load-balancer health and subsystem readiness probe (`Cache-Control: no-store`).

## 2. Worldwide Multi-Currency Payment Gateway (`src/lib/payments/`)
- **Live Credentials:** Secured in `.env.local` (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `NEXT_PUBLIC_RAZORPAY_KEY_ID`) and excluded from Git via `.gitignore`.
- **Supported Global Currencies (`src/lib/payments/currencies.ts`):** `INR`, `USD`, `EUR`, `GBP`, `SGD`, `AED`, `AUD`, `CAD`, and `JPY` (zero-decimal handling preserved via ISO-4217 rules).
- **Resilient FX & Checkout (`src/lib/payments/razorpay.ts`):**
  - 30-minute in-memory FX rate cache with 2s timeout + static fallback rates so international FX conversion never adds checkout tail latency.
  - Automatic INR fallback if any merchant foreign currency settlement permission is pending activation.
  - Automatic retry & 10-minute checkout timeout matching 15-minute seat reservations (`src/lib/payments/checkout.ts`).

## 3. Decoupled Microservice Domains (`src/lib/server/`)
| Service Module | Responsibility | Isolation & Scale Pattern |
|---|---|---|
| **Auth & RBAC Service** (`auth/server.ts`, `server/users.ts`) | Session cookies, role enforcement (`student`, `organizer`, `judge`, `admin`, `super_admin`) | Edge JWT verification + stateless Bearer verification |
| **Seat & Registration Engine** (`server/registrations.ts`) | Seat reservation, capacity checks, ticket + QR issuance | Per-tier/user ACID transaction; non-blocking probabilistic expired-seat sweep (`shouldRunProbabilisticSweep`) |
| **Checkout & Ledger Service** (`server/payments.ts`) | Razorpay orders, signature verification, invoice & organizer payout tracking | Minimal ACID transaction + async `Promise.allSettled` fan-out for notifications, emails & audit logs |
| **Sharded Counter Microservice** (`server/sharded-counters.ts`) | High-frequency counters & lock-free invoice numbers | 32 independent `_shards/shard_0..31` sub-documents per hot doc (`stats/platformStats`, `hackathons/{id}`); cryptographic base36 invoice IDs |
| **Webhook Reconciler Service** (`api/webhooks/razorpay/route.ts`) | Handles `payment.captured`, `order.paid`, `payment.failed`, `refund.processed` | Transaction-backed idempotency via `webhookEvents/{eventId}` (`maxDuration = 60`) |
| **Distributed Rate Limiter** (`server/ratelimit.ts`) | Abuse & burst protection | Upstash Redis sliding-window across serverless PoPs + bounded LRU fallback + `429 Retry-After` |
| **Scheduled Worker / Sweeper** (`api/cron/tick/route.ts`) | Reservation expiry, sharded counter rollup, event status transitions, email reminders | Runs via `vercel.json` cron outside user request critical paths |
