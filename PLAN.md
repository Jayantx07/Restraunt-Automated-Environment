# Smart Dining OS — Staged Implementation Plan

## Stages (One Stage at a Time)
1. **Stage 1: Project Scaffold & Pure Domain Logic (+ Unit Tests)** *(Current)*
   - Next.js (App Router) + TypeScript (`strict: true`) + Tailwind CSS + ESLint + Vitest + Zod + PWA manifest.
   - Pure domain modules with zero DB/framework coupling:
     - `src/domain/money.ts` (integer paise, Indian Rupee grouping `12,34,567`)
     - `src/domain/table-state.ts` (state machine, actor permissions, guest status mapping, post-print removal reason rule)
     - `src/domain/offers.ts` (v1 offers: `free_item_when_buy_x` and `percent_off_item_or_category`)
     - `src/domain/alerts.ts` (alert claiming, manager escalation, scan expiry)
     - `src/domain/schemas.ts` (Zod validation schemas for all inputs)
     - `src/i18n/` (EN & HI dictionaries with key-parity tests)
2. **Stage 2: Database Schema, RLS, Auth/PIN Hashing, Rate Limiting & Seed Data**
   - Postgres schema (`snake_case`, `restaurant_id` on every tenant row, RLS policies, `audit_log`, `print_jobs`, `pin_hash`, random `qr_token`).
   - Realistic Jaipur demo seed (25 veg-heavy Indian dishes, 6 categories, Hindi names, 6 tables, 4 waiters with demo PINs, 1 admin, 2 v1 offers).
   - Server-side API routes & rate limiter.
3. **Stage 3: Guest Surface (`/t/[restaurantSlug]/[tableToken]`)**
   - Mobile-first (360px) PWA guest menu, EN/HI toggle, Veg-only toggle, shared live cart (Realtime), status banner (`Waiting for waiter` / `In kitchen` / `Served`), Call Waiter, Request Bill, neutral Rating + Google Review link.
4. **Stage 4: Waiter Surface (`/staff`) & Realtime Alerts**
   - 4-digit PIN login, live table grid, real-time alert feed (`I am going` claim + manager escalation badge), table detail sheet (Seat confirm, edit/confirm order with mandatory removal reason after print, Mark Served, Mark Paid, Clear Table).
5. **Stage 5: Admin Surface (`/admin`) & Counter Print Station (`/station`)**
   - Email login for `/admin` (live board, menu/offers CRUD, QR token management & regeneration, settings).
   - `/station` counter thermal KOT print queue (`@media print`).
6. **Stage 6: End-to-End Verification (Playwright) & Slow-4G Polish**
   - Playwright E2E suite for full table lifecycle, multi-tenant isolation, veg filter, offers, and KOT creation.

## Explicit Assumptions
1. **Paise formatting**: Whole rupee amounts (where `paise % 100 === 0`) display without `.00` (e.g., `123456700` paise -> `₹12,34,567`). Non-zero paise display with 2 decimals (e.g., `12550` -> `₹125.50`).
2. **Walk-in seating**: A waiter/admin may transition `empty -> seated` directly for walk-in guests who did not scan the QR first.
3. **Direct bill payment**: A waiter/admin may transition `served -> paid` directly (in addition to `bill_requested -> paid`) if the guest walks up to the counter without tapping "Request bill".
4. **Bill request while round in kitchen**: Both `served -> bill_requested` and `in_kitchen -> bill_requested` are permitted so guests can request the bill once all desired items are ordered.
5. **Free item offer (`free_item_when_buy_x`)**: Applies to `freeMenuItemId` items already present in the cart (`Math.floor(qualifyingQty / buyQty) * freeQty`, capped at the quantity of `freeMenuItemId` in the cart).
6. **Stacking offers**: In v1, each active offer is evaluated against eligible items without double-discounting the same free unit; total discount is capped at cart subtotal so total never goes below `0` paise.
7. **Post-print removal reason**: A reason is mandatory whenever a waiter removes or reduces an item in an `order_round` whose status is `confirmed` or `served` (i.e. already sent to kitchen / printed).
8. **Guest status**: Never exposes timers, ETAs, or countdowns. Maps `order_pending` -> `Waiting for waiter`, `in_kitchen` -> `In kitchen`, `served` -> `Served`.
