# Skor inventaris awal

Angka di bawah dihitung dari penilaian awal kode pada commit `da6e73e`. Ini bukan hasil uji fungsional maupun klaim kesetaraan Shopee. PR #12–#15 belum masuk `main` saat penilaian. Status `partial` dapat berubah setelah tes alur dan observasi fitur asal.

## Parity: 46.7 / 100

features 46.7  (41 counted, must-haves 2 of 26 done)

Not shippable yet: 24 must-have features are not done.

## By area, weakest first
- buyer support                  0.0  (2 features)
- seller customers               0.0  (3 features)
- seller promotion              21.4  (3 features)
- seller catalog                40.9  (4 features)
- buyer discovery               50.0  (4 features)
- buyer product                 50.0  (3 features)
- buyer orders                  50.0  (2 features)
- buyer aftersales              50.0  (2 features)
- seller dashboard              50.0  (1 features)
- seller orders                 50.0  (2 features)
- seller logistics              50.0  (2 features)
- seller aftersales             50.0  (1 features)
- seller finance                50.0  (2 features)
- seller analytics              50.0  (1 features)
- seller settings               50.0  (2 features)
- buyer checkout                66.7  (6 features)
- buyer retention              100.0  (1 features)

## Missing, in build order
- [must] buyer aftersales: Cancel and return request, partial  (Return routes exist; refund execution manual)
- [must] buyer checkout: Address book and area picker, partial  (Local and optional provider area lookup exist)
- [must] buyer checkout: Idempotent payment recovery, partial  (Checkout and reconciliation exist; staging unverified)
- [must] buyer checkout: Shipping quote and delivery estimate, partial  (Mock flow works; provider validation pending)
- [must] buyer checkout: Voucher application and clear savings, partial  (Voucher exists; campaign stacking rules pending)
- [must] buyer discovery: Browse categories, partial  (Category routes exist; full facet coverage remains open)
- [must] buyer discovery: Browse home and campaigns, partial  (Home exists; campaign scheduling remains open)
- [must] buyer discovery: Search and sort products, partial  (Search exists; pagination and typo handling need review)
- [must] buyer orders: Order list and status tabs, partial  (Order route exists; detailed tabs incomplete)
- [must] buyer orders: Shipment tracking timeline, partial  (Open PR 14 adds history; not on main)
- [must] buyer product: Product media and variant selection, partial  (Gallery and SKU selection exist; real media pending)
- [must] seller aftersales: Return and refund review, partial  (Return review exists; money movement manual)
- [must] seller catalog: Inventory availability and reservation, partial  (Transactional stock exists; seller stock tools limited)
- [must] seller catalog: Product CRUD with SKU matrix, partial  (Product pages exist; media and validation gaps)
- [must] seller catalog: Product media management, partial  (Storage integration needs production verification)
- [must] seller dashboard: Seller task dashboard, partial  (GMV and order count exist; task queue incomplete)
- [must] seller finance: Payment reconciliation queue, partial  (Open PR 12 not on main)
- [must] seller finance: Revenue fees and refunds ledger, partial  (GMV exists; full settlement and cost ledger pending)
- [must] seller logistics: Bulk shipment and label print, partial  (Local bulk preview and PDF path exist)
- [must] seller logistics: Shipment exception handling, partial  (Open PR 15 proposes returned shipment actions)
- [must] seller orders: Seller order detail and fulfillment, partial  (Pickup and labels exist; live provider unverified)
- [must] seller orders: Seller order queue and filters, partial  (Order list exists; SLA and saved filters incomplete)
- [must] seller promotion: Store vouchers, partial  (Basic voucher page exists; quotas and margin guard absent)
- [must] seller settings: Staff roles and audit, partial  (Roles exist; detailed audit and last owner guard pending)
- [should] buyer support: Buyer notifications, no  (No notification center)
- [should] buyer support: Buyer seller messaging, no  (No conversation data model or UI)
- [should] seller catalog: Bulk product import export, no  (No preview and per row result flow)
- [should] seller customers: Buyer chat inbox, no  (No inbox)
- [should] seller customers: Customer detail and segments, no  (No seller CRM view)
- [should] seller promotion: Bundles and flash sales, no  (No campaign engine)
- [should] seller promotion: Internal promotion attribution, no  (No campaign attribution)
- [should] buyer aftersales: Verified postpurchase review, partial  (Review flow exists; end to end validation pending)
- [should] buyer discovery: Filter by size color price and stock, partial  (Some filters exist)
- [should] buyer product: Ratings and verified reviews, partial  (Review flow exists but production validation pending)
- [should] buyer product: Size guide and care details, partial  (Size guide display exists; seller editing in open PR 13)
- [should] seller analytics: Sales traffic and conversion analytics, partial  (Daily sales metric exists; traffic funnel absent)
- [should] seller settings: Warehouse and courier settings, partial  (Single origin config exists; settings UI absent)
- [could] seller customers: Opt in broadcast, no  (Requires consent and delivery controls)

## Left out on purpose (not scored)
- Shopee advertising network: Shopee owned ad inventory is unavailable to ZARQA
- Shopee wallet and seller balance: Shopee financial account cannot be reproduced
- Shopee buyer seller network: Single ZARQA store by owner decision
