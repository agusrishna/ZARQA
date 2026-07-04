# ZARQA Fashion — Architecture Notes

This mirrors the plan the scaffold was built from, updated where implementation
diverged from the original design.

## Two spec issues fixed during design (not followed literally)

1. **Firestore rules can't do field-level read redaction.** Sensitive fields
   live in owner-only subcollections instead of on the parent document:
   `products/{id}/costs/current` (holds `base_hpp`) and
   `orders/{id}/internal/financials` (holds `net_profit`, hpp snapshots).
   Same split for aggregates: `daily_stats/{date}` (staff-readable) vs
   `daily_stats_financials/{date}` (owner-only).
2. **Clients never write `orders` directly.** All order creation/mutation
   goes through Cloud Functions using the Admin SDK, which bypasses rules
   entirely. The Firestore rule for `orders` is `create/update/delete: false`
   unconditionally.

## Routing note (diverges from the original plan)

The plan originally sketched seller pages as an `app/(seller)/...` route
*group*. Route groups don't add a URL segment, so `(customer)/orders/[id]`
and `(seller)/orders/[id]` would both resolve to the same `/orders/[id]` path
and collide. The seller section is instead a real path prefix:
`app/seller/...` → `/seller/dashboard`, `/seller/orders`, `/seller/products`,
`/seller/users`. `middleware.ts` matches on `/seller/:path*`.

## Auth/session flow

1. Client signs in with the Firebase client SDK.
2. `AuthProvider` (`lib/auth/AuthProvider.tsx`) POSTs the ID token to
   `app/api/session/route.ts`, which verifies it with the Admin SDK and mints
   an HttpOnly `__session` cookie via `createSessionCookie`.
3. `middleware.ts` reads that cookie on every `/seller/*` request, verifies
   it server-side, and redirects non-staff away before any seller HTML is
   sent.
4. `app/seller/layout.tsx` does a second, client-side role check
   (`useRole()`) as defense in depth.

## Firestore data model

- `users/{uid}` — profile + a `role` field that **mirrors** the JWT custom
  claim for display only. Authorization always checks the claim, never this
  field; the Firestore rule forbids a client from setting `role` on itself.
- `products/{id}` — public read, staff write. `variants[]` carries
  `stock`/`reserved` per SKU.
  - `products/{id}/costs/current` — `base_hpp`, owner-only.
- `orders/{id}` — immutable item snapshots (`price_at_purchase`), functions-only
  writes.
  - `orders/{id}/internal/financials` — `net_profit`, hpp snapshots, owner-only.
- `daily_stats/{date}` / `daily_stats_financials/{date}` — distributed
  aggregation targets, incremented by `on_order_paid_aggregate`, never by a
  mass query over `orders`.
- `processed_webhooks/{transactionId}` — Midtrans webhook idempotency ledger.

## Cloud Functions (`functions/main.py`)

| Function | Type | Purpose |
|---|---|---|
| `calculate_shipping` | callable | Server-computed weight → Biteship rates |
| `checkout_payment` | callable, auth required | Reserves stock + recomputes price in one Firestore transaction, then creates a Midtrans Snap transaction |
| `midtrans_webhook` | HTTPS request | Verifies signature, applies settlement/failure idempotently (ledger + status check) |
| `on_order_paid_aggregate` | Firestore trigger | Rolls a `paid` order into `daily_stats`/`daily_stats_financials`, guarded by a status-transition check + `stats_applied` flag |
| `release_expired_reservations` | scheduled (every 15 min) | Releases stock held by abandoned/expired checkouts |
| `biteship_request_pickup` | callable, staff-only, bulk | Requests pickup + waybill for one or more paid orders |
| `set_user_role` | callable, owner-only | Sets the Auth custom claim + mirrors it onto `users/{uid}` |

`functions/adapters/{midtrans,biteship}.py` return real-shaped mock responses
whenever their API key env var is absent, so the rest of the app works
end-to-end before real sandbox credentials exist.

## Verification performed

Every function and rule above was exercised against the Firebase Emulator
Suite while building (not just type-checked): checkout with a tampered
client-side price, a replayed webhook to confirm idempotency, a role-based
rules test suite (`scripts/test_rules.ts`), and middleware redirect checks
for logged-out / customer / staff sessions.
