# ZARQA Fashion — E-Commerce Scaffold

Full-stack fashion e-commerce app: Next.js (customer storefront + Seller
Center) on Firebase (Firestore, Auth, Storage, Cloud Functions for Firebase
in Python), Midtrans (payment) and Biteship (shipping) — both mocked until
real sandbox API keys are added.

Architecture, data model, and security-rule rationale are in
[`docs/architecture.md`](docs/architecture.md) (mirrors the implementation plan this
was built from).

## Prerequisites

- Node.js 20+
- Python 3.12 specifically (`py -3.12` on Windows) — Cloud Functions for
  Firebase does not yet support newer Python runtimes. Verify with `py -0p`.
- Firebase CLI (`npm i -g firebase-tools`)

## First-time setup

```bash
npm install

cd functions
py -3.12 -m venv venv
venv\Scripts\pip install -r requirements-dev.txt   # Windows
cd ..
```

Copy the env templates and fill in real values only if you have them —
everything works out of the box in mock/emulator mode:

```bash
cp .env.local.example .env.local              # already pre-filled for this project
cp functions/.env.local.example functions/.env.local
```

## Running locally (emulators — never touches the real Firebase project)

```bash
npm run dev:all       # Next.js dev server + full Firebase Emulator Suite
npm run seed          # seeds 3 role accounts + 10 sample products (run once, emulators must be up)
```

- App: http://localhost:3000
- Seller Center: http://localhost:3000/seller/dashboard
- Emulator UI (Firestore/Auth/Functions inspector): http://localhost:4000

On Windows, `dev:all` selects an installed JDK if the `java` shim in PATH is
broken. It runs Next.js dev with Webpack for local stability. If this repo was
moved after creating `functions/venv`, recreate its activation scripts with
`py -3.12 -m venv functions/venv` and reinstall `functions-framework` in that
venv. The Functions emulator forces mock Midtrans and Biteship adapters even
when local provider keys are present, so local shipping checks remain free.

Seed accounts (password `password123` for all):

| Email | Role |
|---|---|
| customer@zarqa.test | customer |
| gudang@zarqa.test | warehouse_manager |
| owner@zarqa.test | owner |

## Verifying the security rules

```bash
npm run test:rules    # emulators must already be running
```

## Adding real Midtrans / Biteship keys

Set `MIDTRANS_SERVER_KEY` / `BITESHIP_API_KEY` in `functions/.env.local` (local)
or via `firebase functions:secrets:set` (deployed). The adapters in
`functions/adapters/` automatically switch from mock to real API calls once a
key is present — no other code changes needed.

## Bootstrapping the first Owner account (real project only)

`set_user_role` requires an existing owner to call it, so the very first
owner has no one to promote them. Run once, directly with Admin SDK
credentials for the target project:

```bash
python scripts/bootstrap_owner.py owner@yourdomain.com
```

It refuses to run if an owner already exists — every promotion after the
first goes through the `/seller/users` page instead.
The script sets `zarqa_role=owner` while preserving other Firebase custom
claims. Existing ZARQA owners need the claim migrated before the namespaced
role rules are deployed; see [release gate](docs/RELEASE_STATUS.md#gate-sebelum-deploy-transaksi-dan-web).

After bootstrap, the owner can create staff accounts and assign multiple roles
in `/seller/users`. Available roles are operations, warehouse manager,
warehouse staff, customer support, catalog manager, marketing, finance, and
returns manager. The owner role includes every permission. A new staff account
gets a one-time password setup link; hand it to the intended person privately.
An email already registered in the shared Firebase Auth project is never
reused automatically. Search an existing ZARQA profile by email to change its
roles. Legacy `zarqa_role` claims remain accepted until accounts are migrated.
Changed roles may take effect only after the staff member signs in again;
active Firebase ID tokens can remain valid until expiry.

## Deploying

GitHub Actions runs the release checks on pull requests and pushes to the main
branch. The manual [staging workflow](.github/workflows/deploy-staging.yml)
deploys indexes only to the named Firestore database `zarqa-staging` in the
existing Firebase project. The dedicated Storage bucket is
`zarqa-erp-system-staging`. The separate manual
[Rules workflow](.github/workflows/deploy-staging-rules.yml) targets only that
bucket and the `zarqa-staging` Firestore database.
It does not deploy Functions or the web app. Those deployments need their own
isolated function names, data clients, triggers, and provider configuration
before staging can handle transactions. See the
[staging setup](docs/GRANDPLAN.md#produk-serupa-dan-deploy-backend-staging).
Lihat juga [runbook staging](docs/STAGING_RUNBOOK.md) dan
[status gate rilis](docs/RELEASE_STATUS.md) sebelum menjalankan CI deploy.
