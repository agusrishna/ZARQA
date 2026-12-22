## Parity: 64.1 / 100

Penilaian inventaris kode terhadap [matriks fitur](features.csv) dan [screenshot referensi](screenshot-map.md), bukan kesiapan produksi atau klaim kesetaraan dengan Shopee. `partial` tetap memerlukan pengujian alur, izin, keadaan gagal, dan perangkat nyata.

features 64.1  (52 counted, must-haves 4 of 28 done)

Not shippable yet: 24 must-have features are not done.

## By area, weakest first
- buyer product                 50.0  (3 features)
- buyer orders                  50.0  (2 features)
- buyer aftersales              50.0  (2 features)
- buyer support                 50.0  (2 features)
- seller orders                 50.0  (2 features)
- seller logistics              50.0  (2 features)
- seller aftersales             50.0  (1 features)
- seller catalog                57.1  (5 features)
- buyer checkout                66.7  (6 features)
- seller settings               66.7  (3 features)
- seller finance                68.8  (3 features)
- buyer discovery               70.0  (6 features)
- seller customers              70.0  (3 features)
- seller promotion              72.2  (4 features)
- buyer retention               75.0  (3 features)
- seller dashboard              81.2  (3 features)
- seller analytics             100.0  (2 features)

## Missing, in build order
- [must] buyer aftersales: Cancel and return request, partial  (Return routes exist; refund execution manual)
- [must] buyer checkout: Address book and area picker, partial  (Local and optional provider area lookup exist)
- [must] buyer checkout: Idempotent payment recovery, partial  (Checkout and reconciliation exist; staging unverified)
- [must] buyer checkout: Shipping quote and delivery estimate, partial  (Mock flow works; provider validation pending)
- [must] buyer checkout: Voucher application and clear savings, partial  (Voucher exists; campaign stacking rules pending)
- [must] buyer discovery: Browse categories, partial  (Two-pane category browser and category pages with sort tabs and a filter sheet; no nested categories and the whole active catalog is read per visit)
- [must] buyer discovery: Browse home and campaigns, partial  (Marketplace-style home with a swipeable banner built from the live campaign flash sale and discounts plus points and voucher bar icon menu flash sale strip with countdown category row and product feed tabs; campaign images and landing pages remain open)
- [must] buyer discovery: Search and sort products, partial  (Ranked multi-word search across name category variants and description with typo tolerance six sorts and URL pages; whole active catalog is read per visit and needs a search index before the catalog grows past a few hundred products)
- [must] buyer orders: Order list and status tabs, partial  (Bounded cursor pages now separate preparing from shipped and keep URL tabs; staging browser validation remains open)
- [must] buyer orders: Shipment tracking timeline, partial  (History and status display merged; live provider validation pending)
- [must] buyer product: Product media and variant selection, partial  (Gallery with photos and video specifications and SKU selection; real media on staging pending)
- [must] seller aftersales: Return and refund review, partial  (Return review exists; money movement manual)
- [must] seller catalog: Inventory availability and reservation, partial  (Checkout reservations and seller edits use transactions; per-SKU stock history with actor and a low-stock dashboard card exist; warehouse managers record stock counts that set stock with an audited history entry; multi-warehouse remains open)
- [must] seller catalog: Pre-order products, partial  (Days to ship from 3 to 30 set per product shown to buyers before payment stored on the order and used for the late-order count; staging validation pending)
- [must] seller catalog: Product CRUD with SKU matrix, partial  (Phone-first product list and form with colour and size matrix batch edit category attributes size chart weight per size purchase limits and archive; scheduled publishing condition and package dimensions remain open)
- [must] seller catalog: Product media management, partial  (Up to nine photos uploaded from the phone with reordering plus one video under 10 MB; production verification pending)
- [must] seller dashboard: Seller task dashboard, partial  (Phone-first seller home with to-do counts icon menu today versus yesterday advice cards shop news and guides; staging acceptance remains open)
- [must] seller finance: Revenue fees and refunds ledger, partial  (Owner period summary of paid orders with shipping discount and paid-then-cancelled totals traced to orders; Midtrans fees courier cost return refunds and settlement pending)
- [must] seller logistics: Bulk shipment and label print, partial  (Bulk pickup and label selection have separate eligibility counts and partial response feedback; live provider recovery remains open)
- [must] seller logistics: Shipment exception handling, partial  (Staff reship or cancel for refund a failed or returned parcel with buyer notices and record which returned units go back to stock; actual refund transfer stays manual)
- [must] seller orders: Seller order detail and fulfillment, partial  (Pickup and labels exist; live provider unverified)
- [must] seller orders: Seller order queue and filters, partial  (Order tabs by stage with sub-filters sort sheet deadline notes order cards on phones and a table on desktop plus ID and waybill search; needs seven new Firestore indexes on staging)
- [must] seller promotion: Store vouchers, partial  (Bounded admin pages atomic payment-aware quota and an owner margin guard warn about products a voucher could sell below HPP; promotion stacking rules remain open)
- [must] seller settings: Staff roles and audit, partial  (Owner assigns multiple roles and audit log records staff writes and actions; owners cannot be demoted from the staff page and a dry-run owner transfer tool exists; removing a role ends the staff member's sessions at once; live transfer verification remains a release gate)
- [should] buyer aftersales: Verified postpurchase review, partial  (Review flow exists; end to end validation pending)
- [should] buyer product: Ratings and verified reviews, partial  (Review flow exists but production validation pending)
- [should] buyer product: Size guide and care details, partial  (Size guide display and seller editing merged; production validation pending)
- [should] buyer support: Buyer notifications, partial  (In-app order notices with unread badge and preferences plus restock requests per size and favourite price drops; push and email remain open)
- [should] buyer support: Buyer seller messaging, partial  (Asynchronous order messages staff inbox and reply templates that learn from staff habits exist with a buyer limit of 10 messages per order per hour; general realtime chat and attachments remain open)
- [should] seller customers: Buyer chat inbox, partial  (Chat list with unanswered marker filters reply templates a room per order and private photos; photo rules not yet on staging)
- [should] seller finance: Seller settlement and transaction history, partial  (Order income (in progress and completed) and transaction history views exist; payouts are recorded by hand; automatic provider settlement absent)
- [should] seller promotion: Bundles and flash sales, partial  (Owner bundles of 2-4 products and per-product flash sales exist with an optional per-order unit cap checked at checkout; flash sale units do not earn bundle savings and vouchers cannot take goods below HPP)
- [could] buyer retention: Newsletter opt in, no  (Requires consent record unsubscribe and delivery provider)
- [could] seller customers: Opt in broadcast, partial  (Owner in-app broadcasts reach buyers who opted in (consent change timestamped and reversible) at most once per 24 hours with internal links only; email and WhatsApp delivery absent)
- [could] seller settings: Seller assistant, partial  (Written guide assistant with topic tabs search and shortcuts to the right page; no generative AI until the owner adds an API)

## Left out on purpose (not scored)
- Shopee advertising network: Shopee owned ad inventory is unavailable to ZARQA
- Shopee wallet and seller balance: Shopee financial account cannot be reproduced
- Shopee buyer seller network: Single ZARQA store by owner decision
