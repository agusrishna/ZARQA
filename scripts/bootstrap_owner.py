"""One-time manual bootstrap for the very first Owner account.

set_user_role (the normal path for role changes) requires an existing owner
to call it — so the first owner has no one to promote them. Run this once,
directly against the target project, with a service account that has Admin
SDK access (or against the emulator for local dev).

Usage:
    python scripts/bootstrap_owner.py owner@zarqa.test

Refuses to run if an owner already exists, so it can't be used to silently
create a second one later — use the /seller/users page (set_user_role) for
every promotion after the first.
"""
import sys

import firebase_admin
from firebase_admin import auth, firestore
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'functions'))
from shared.role_claim import with_zarqa_role

if len(sys.argv) != 2:
    print('Usage: python scripts/bootstrap_owner.py <email>')
    sys.exit(1)

email = sys.argv[1]

firebase_admin.initialize_app()
db = firestore.client()

existing_owners = db.collection('users').where('role', '==', 'owner').limit(1).get()
if existing_owners:
    print('An owner already exists. Use the /seller/users page (set_user_role) instead.')
    sys.exit(1)

user = auth.get_user_by_email(email)
auth.set_custom_user_claims(user.uid, with_zarqa_role(user.custom_claims, 'owner'))
db.collection('users').document(user.uid).set({
    'uid': user.uid,
    'email': email,
    'role': 'owner',
    'updatedAt': firestore.SERVER_TIMESTAMP,
}, merge=True)

print(f'{email} ({user.uid}) is now the Owner. They must sign out/in (or refresh their ID token) to pick up the new claim.')
