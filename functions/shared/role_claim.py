"""ZARQA's Auth claim must coexist with claims owned by other apps."""

ROLE_CLAIM = 'zarqa_role'
STAGING_ROLE_CLAIM = 'zarqa_staging_role'


def role_claim_for_environment(environment: str | None) -> str:
    return STAGING_ROLE_CLAIM if environment == 'staging' else ROLE_CLAIM


def matches_zarqa_profile(user, profile: dict | None) -> bool:
    """Only a matching ZARQA profile can receive a ZARQA Auth role."""
    return bool(
        not user.disabled
        and isinstance(user.email, str)
        and user.email
        and isinstance(profile, dict)
        and profile.get('uid') == user.uid
        and isinstance(profile.get('email'), str)
        and profile['email'].casefold() == user.email.casefold()
    )


def with_zarqa_role(existing: dict | None, role: str, claim: str = ROLE_CLAIM) -> dict:
    if claim not in {ROLE_CLAIM, STAGING_ROLE_CLAIM}:
        raise ValueError('Unknown ZARQA role claim')
    claims = dict(existing or {})
    claims[claim] = role
    return claims


def assign_zarqa_role(auth_client, db, uid: str, role: str, updated_at) -> None:
    """Refuse Auth writes for UIDs without a matching ZARQA profile."""
    user = auth_client.get_user(uid)
    profile_ref = db.collection('users').document(uid)
    snapshot = profile_ref.get()
    profile = snapshot.to_dict() if snapshot.exists else None
    if not matches_zarqa_profile(user, profile):
        raise ValueError('The target must have a matching ZARQA profile.')
    current_claim = (user.custom_claims or {}).get(ROLE_CLAIM)
    if role != 'owner' and (current_claim == 'owner' or profile.get('role') == 'owner'):
        raise ValueError('Role owner tidak dapat diturunkan di halaman staf.')
    auth_client.set_custom_user_claims(uid, with_zarqa_role(user.custom_claims, role))
    profile_ref.update({'role': role, 'updatedAt': updated_at})
