"""Safely retire one ZARQA owner after a replacement owner is active.

Read-only by default. This operates on exactly two explicit UIDs in one
database and preserves every custom claim outside the selected ZARQA role.
"""

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'functions'))
from shared.role_claim import (ROLE_CLAIM, STAGING_ROLE_CLAIM, matches_zarqa_profile,
                               with_zarqa_role)


PROJECT_ID = 'zarqa-erp-system'


def validated_transfer_claims(old_user, old_profile, old_email: str,
                              replacement_user, replacement_profile, replacement_email: str,
                              database_id: str) -> dict:
    if database_id not in {'(default)', 'zarqa-staging'}:
        raise ValueError('Unknown ZARQA database.')
    if old_user.uid == replacement_user.uid or old_email.casefold() == replacement_email.casefold():
        raise ValueError('Old and replacement owner must be distinct accounts.')
    role_claim = STAGING_ROLE_CLAIM if database_id == 'zarqa-staging' else ROLE_CLAIM
    for user, profile, expected_email in (
        (old_user, old_profile, old_email),
        (replacement_user, replacement_profile, replacement_email),
    ):
        if not matches_zarqa_profile(user, profile):
            raise ValueError('Auth user and ZARQA profile do not match.')
        if user.email.casefold() != expected_email.casefold():
            raise ValueError('Expected email does not match the Auth user.')
        if (user.custom_claims or {}).get(role_claim) != 'owner' or profile.get('role') != 'owner':
            raise ValueError('Both accounts must already be active ZARQA owners.')
    return with_zarqa_role(old_user.custom_claims, 'customer', role_claim)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--project-id', required=True)
    parser.add_argument('--database-id', required=True, choices=['(default)', 'zarqa-staging'])
    parser.add_argument('--old-uid', required=True)
    parser.add_argument('--old-email', required=True)
    parser.add_argument('--replacement-uid', required=True)
    parser.add_argument('--replacement-email', required=True)
    parser.add_argument('--apply', action='store_true', help='Demote old owner after all checks')
    args = parser.parse_args()
    if args.project_id != PROJECT_ID:
        parser.error(f'project must be {PROJECT_ID}')
    if not all(value.strip() for value in (args.old_uid, args.old_email,
                                           args.replacement_uid, args.replacement_email)):
        parser.error('UIDs and emails must not be empty')

    import firebase_admin
    from firebase_admin import auth, firestore

    app = firebase_admin.initialize_app(options={'projectId': args.project_id})
    db = firestore.client(app=app, database_id=args.database_id)
    old_user = auth.get_user(args.old_uid, app=app)
    replacement_user = auth.get_user(args.replacement_uid, app=app)
    old_snapshot = db.collection('users').document(args.old_uid).get()
    replacement_snapshot = db.collection('users').document(args.replacement_uid).get()
    old_profile = old_snapshot.to_dict() if old_snapshot.exists else None
    replacement_profile = replacement_snapshot.to_dict() if replacement_snapshot.exists else None
    claims = validated_transfer_claims(
        old_user, old_profile, args.old_email,
        replacement_user, replacement_profile, args.replacement_email,
        args.database_id,
    )

    print(f'Target: {args.project_id}/{args.database_id}')
    print(f'Old owner: {args.old_email} ({args.old_uid})')
    print(f'Replacement owner: {args.replacement_email} ({args.replacement_uid})')
    if not args.apply:
        print('Dry run passed; no write performed. Add --apply to retire the old owner.')
        return

    auth.set_custom_user_claims(args.old_uid, claims, app=app)
    role_claim = STAGING_ROLE_CLAIM if args.database_id == 'zarqa-staging' else ROLE_CLAIM
    confirmed = auth.get_user(args.old_uid, app=app)
    if (confirmed.custom_claims or {}).get(role_claim) != 'customer':
        raise RuntimeError('Auth role could not be confirmed; profile was not changed.')
    db.collection('users').document(args.old_uid).update({
        'role': 'customer', 'updatedAt': firestore.SERVER_TIMESTAMP,
    })
    print('Old owner retired. Refresh both ID tokens and verify Seller Center access.')


if __name__ == '__main__':
    main()
