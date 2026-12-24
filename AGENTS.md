<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Smart Dining OS — Core Hard Rules

1. **No in-app payments**: Guests browse, order, and request the bill; final payment is settled at the counter/table and marked `paid` by waiter/admin.
2. **Honest status & opt-in Queue ETA**: By default (`kitchen_queue_eta_enabled = false`), guest order status maps strictly to `Waiting for waiter` (`order_pending`) -> `In kitchen` (`in_kitchen`) -> `Served` (`served`) with zero countdown timers, ETAs, or estimated prep durations. When Admin explicitly enables the Queue & Prep Time toggle (`kitchen_queue_eta_enabled = true`), guests in `in_kitchen` also see a live deduplicated batch queue ETA computed from each dish's `prep_time_minutes`.
3. **Service mode (Waiter vs Cafe direct-to-kitchen)**: In default `waiter` mode, QR scans enter `scanned` and guest orders enter `order_pending`, requiring waiter confirmation (`confirmed`) before queuing KOT jobs (`kot` or `void`). When Admin enables Cafe / Direct-to-Kitchen mode (`service_mode = 'cafe_direct'`), QR scans auto-seat (`seated`) and guest orders confirm straight to `in_kitchen` (`confirmed`), updating `/kitchen` and `/admin` immediately. Removing or reducing items from `confirmed` or `served` rounds always requires a mandatory removal reason.
4. **Shared live table cart**: Guests at the same table share the active session's draft round in real time via signed-token SSE (`/events`) and server-validated API routes.
5. **Multi-tenant RLS & isolation**: Every restaurant row carries `restaurant_id`. Never allow `anon` or non-staff accounts to read/write restaurant, staff, table, or order rows; all guest operations run through server routes validating `tableToken` + `restaurant_id`.
6. **Veg / Non-Veg required & Integer Paise**: Every dish requires `veg: boolean`. All currency values, discounts, and totals are stored and computed in integer paise (`₹` Indian formatting).
7. **Audit log & neutral ratings**: Key actions are recorded in `audit_log`. Post-payment star ratings and Google review links must stay completely neutral and never gated on star ratings, coupons, or rewards.

## Stage 7 — Guest Cooking Animation & Games Arcade Rules

- **Cooking animation gating**: The kitchen cooking animation appears **ONLY** while `guestStatus === "in_kitchen"` and stops/unmounts immediately on `served` (and `paid` / `empty`).
- **Games Arcade availability**: The lazy-loaded Games Arcade (`next/dynamic(..., { ssr: false })`) stays accessible throughout the active table session (`seated`, `order_pending`, `in_kitchen`, `served`, `bill_requested`) and locks/closes automatically when the session ends (`paid` / `empty`) or before seat confirmation (`scanned`).
- **No-login ordering & isolated Gamer Accounts**: Ordering food remains 100% login-free. An optional Gamer Account (Supabase Auth backed by `player_profiles` and `player_game_progress` with strict `auth.uid()` RLS) is permitted strictly inside the Arcade for saving game XP, levels, and boss progress. It is never tied to food coupons, discounts, or restaurant rewards, and has zero access to restaurant/staff/admin tables.
- **Scoped table multiplayer**: Live 1v1 table multiplayer uses Supabase Realtime Broadcast + Presence scoped to `game:session:{session_id}` **only while the Arcade modal is open** (unsubscribing immediately on close, with zero database writes per game move).
