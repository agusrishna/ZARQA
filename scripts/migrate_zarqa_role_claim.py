"""Migrate one verified ZARQA profile to the namespaced Firebase Auth claim.

Read-only by default. Requires an explicit UID, email, profile role, project,
and Firestore database so the shared Firebase project is never scanned.
"""

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'functions'))
from shared.role_claim import ROLE_CLAIM, STAGING_ROLE_CLAIM, with_zarqa_role


VALID_ROLES = {'customer', 'warehouse_manager', 'owner'}
PROJECT_ID = 'zarqa-erp-system'


def validated_claims(user, profile: dict | None, expected_email: str, expected_role: str,
                     database_id: str = '(default)') -> dict:
    if user.disabled or not user.email or user.email.casefold() != expected_email.casefold():
        raise ValueError('Auth user is disabled or email does not match.')
    if not profile or profile.get('uid') != user.uid:
        raise ValueError('ZARQA profile is missing or UID does not match.')
    if str(profile.get('email', '')).casefold() != expected_email.casefold():
        raise ValueError('ZARQA profile email does not match.')
    if expected_role not in VALID_ROLES or profile.get('role') != expected_role:
        raise ValueError('ZARQA profile role does not match the expected role.')
    if database_id not in {'(default)', 'zarqa-staging'}:
        raise ValueError('Unknown ZARQA database.')
    role_claim = STAGING_ROLE_CLAIM if database_id == 'zarqa-staging' else ROLE_CLAIM
    old_claims = user.custom_claims or {}
    if role_claim in old_claims and old_claims[role_claim] != expected_role:
        raise ValueError('Existing ZARQA claim conflicts with the expected role.')
    return with_zarqa_role(old_claims, expected_role, role_claim)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--project-id', required=True)
    parser.add_argument('--database-id', required=True, choices=['(default)', 'zarqa-staging'])
    parser.add_argument('--uid', required=True)
    parser.add_argument('--email', required=True)
    parser.add_argument('--expected-role', required=True, choices=sorted(VALID_ROLES))
    parser.add_argument('--apply', action='store_true', help='Write the claim after all identity checks pass')
    args = parser.parse_args()
    if args.project_id != PROJECT_ID:
        parser.error(f'project must be {PROJECT_ID}')
    if not args.uid.strip() or not args.email.strip():
        parser.error('UID and email are required')

    import firebase_admin
    from firebase_admin import auth, firestore

    app = firebase_admin.initialize_app(options={'projectId': args.project_id})
    db = firestore.client(app=app, database_id=args.database_id)
    user = auth.get_user(args.uid, app=app)
    profile_snapshot = db.collection('users').document(args.uid).get()
    profile = profile_snapshot.to_dict() if profile_snapshot.exists else None
    claims = validated_claims(user, profile, args.email, args.expected_role, args.database_id)
    role_claim = STAGING_ROLE_CLAIM if args.database_id == 'zarqa-staging' else ROLE_CLAIM
    already_set = (user.custom_claims or {}).get(role_claim) == args.expected_role

    print(f'Target: {args.project_id}/{args.database_id}/users/{args.uid}')
    print(f'Identity: {args.email} | expected ZARQA role: {args.expected_role}')
    if already_set:
        print('Already migrated; no write needed.')
    elif not args.apply:
        print('Dry run passed; no write performed. Add --apply to set the claim.')
    else:
        auth.set_custom_user_claims(args.uid, claims, app=app)
        print('ZARQA role claim set. Refresh the user ID token before checking access.')


if __name__ == '__main__':
    main()
