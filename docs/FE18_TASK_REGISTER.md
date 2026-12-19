# FE16 / FE18 frontend task register: buyer site and seller portal

Backend baseline: tsforcetech/STOCKOUT main `fdb3043a` (docs `5459a6b9`). Handoffs: STOCKOUT-FE18-FE16-FRONTEND-HANDOFF-2026-12-19 and STOCKOUT-TECH-DELTA-2026-12-19.
Frontend start: `fa57c9f`. Commits: `6240960`, `6bebcd9`.

Statuses: NOT_STARTED, IMPLEMENTED, TESTED_PASS, TESTED_FAIL, BLOCKED_RUNTIME, NOT_APPLICABLE. Nothing is marked TESTED_PASS without live evidence; "IMPLEMENTED" means wired to the real route/DTO with unit tests.

| ID | Screen | Route | Status | Notes |
|---|---|---|---|---|
| AE01–AE06 | Register / verify / reset | existing auth routes | IMPLEMENTED | 503 `EMAIL_DELIVERY_UNAVAILABLE` → "account saved, sign in or resend"; raw server text never shown. Runtime email arrival not tested. |
| LC01–LC04 | Seller listings bulk bar | `POST /marketplace/sellers/{id}/listings/bulk-actions` | IMPLEMENTED | Dry run → confirm (skipped rows listed) → run with previewToken + `X-Idempotency-Key`. Max 1000 per request. |
| LC05–LC06 | Seller bulk import | `.../bulk-imports/{jobId}/confirm` | IMPLEMENTED | `submitForReview` option; drafts vs sent-for-review counts and submission errors shown. |
| BC01–BC02 | Saved page "Add all to cart" | `POST /buyer/cart/items/batch` | IMPLEMENTED | Per-item failures kept on screen; cart from server snapshot. |
| SR01 | Category counts | `GET /search/category-stats` | BLOCKED_RUNTIME | Live returns 500 `MARKETPLACE_SEARCH_INTERNAL_ERROR` (19 Dec). Falls back to the search facet. |
| SR03 | Home "Recommended for you" | `GET /search/recommendations` | BLOCKED_RUNTIME | Live returns 500 (19 Dec). Falls back to the newest-100 mix. |
| NT01–NT02 | Notification centre | `/notifications` | IMPLEMENTED | `itemCount` badge, `updatedAtUtc` for groups; `navigationTarget` routing unchanged (relative paths only). |
| TX01–TX02 | All VAT labels | `GET /platform/tax-settings` | IMPLEMENTED | Live: `vatEnabled=false`, rate 5. VAT hidden; any VAT the API actually returns is still shown. |
| PY01 / PY11 | Bank/cheque payment panel | `GET /buyer/orders/{id}/payment` | IMPLEMENTED | Held while `awaitingSellerConfirmation` or any seller is pending. |
| PY06–PY07 | Payment method switch | `POST /buyer/orders/{id}/payment-method` | IMPLEMENTED | Only `allowedMethodChanges`; one key per choice; 409 shown and reloaded, never retried. |
| PY02 / PY08 | Seller confirm (partial) | `POST /seller/orders/{id}/confirm` with `lines[]` | IMPLEMENTED | Rev02 unpaid only; reason required; whole-lot / minimum / over-quantity checked; server codes mapped. Order lines show "Seller accepted X of Y". |
| DF03–DF04 | Seller invoice upload | `POST /seller/orders/{id}/seller-invoice` | IMPLEMENTED | Private `SELLER_DOCUMENT` upload; only after payment cleared and Confirmed/InFulfillment/Delivered. Never shown to buyers. |
| KY01–KY08 | Seller KYC while suspended | existing seller routes | NOT_STARTED | Needs a suspended test seller to check behaviour. |
| PY04–PY05, PY09–PY12, DF01–DF02, DF05–DF10 | Card Rev02 / documents / delivery | existing | NOT_STARTED | Needs flag `EnableConfirmBeforePaymentWorkflow` state and Stripe test mode; no live money actions. |

No live order, payment, listing or cart mutations were made for this work.
