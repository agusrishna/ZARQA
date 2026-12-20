"""ZARQA's Auth claim must coexist with claims owned by other apps."""

ROLE_CLAIM = 'zarqa_role'
STAGING_ROLE_CLAIM = 'zarqa_staging_role'
ROLES_CLAIM = 'zarqa_roles'
STAGING_ROLES_CLAIM = 'zarqa_staging_roles'
STAFF_ROLES = frozenset({
    'owner', 'operations', 'warehouse_manager', 'warehouse_staff', 'customer_support',
    'catalog_manager', 'marketing', 'finance', 'returns_manager',
})


def role_claim_for_environment(environment: str | None) -> str:
    return STAGING_ROLE_CLAIM if environment == 'staging' else ROLE_CLAIM


def roles_claim_for_environment(environment: str | None) -> str:
    return STAGING_ROLES_CLAIM if environment == 'staging' else ROLES_CLAIM


def effective_roles(claims: dict, environment: str | None = None) -> set[str]:
    """Prefer scoped multi-role claims; retain legacy single-role tokens."""
    value = claims.get(roles_claim_for_environment(environment))
    if isinstance(value, list):
        return set(value) & STAFF_ROLES
    legacy = claims.get(role_claim_for_environment(environment))
    return {legacy} if legacy in STAFF_ROLES else set()


def validate_roles(roles: list[str]) -> list[str]:
    if not isinstance(roles, list) or any(not isinstance(role, str) for role in roles) \
            or len(roles) > len(STAFF_ROLES) or len(roles) != len(set(roles)):
        raise ValueError('Provide distinct ZARQA roles.')
    if any(role not in STAFF_ROLES for role in roles):
        raise ValueError('Unknown ZARQA role.')
    if 'owner' in roles and len(roles) != 1:
        raise ValueError('Owner already has every permission; choose owner alone.')
    return sorted(roles)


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


REVOCATIONS = 'zarqa_access_revocations'
# Firebase ID tokens live an hour; the marker outlives the last old token a little.
REVOCATION_TTL_SECONDS = 65 * 60


def revoke_old_sessions(auth_client, db, uid: str, now=None) -> int:
    """End the user's sessions and mark tokens issued before now as stale.

    Refresh tokens and session cookies stop working at once. ID tokens already
    issued stay valid for up to an hour, so Rules and callables also compare a
    token's issue time with this marker. Returns the cutoff in seconds.
    """
    import datetime
    auth_client.revoke_refresh_tokens(uid)
    after_ms = getattr(auth_client.get_user(uid), 'tokens_valid_after_timestamp', None)
    now = now or datetime.datetime.now(datetime.timezone.utc)
    cutoff = int(after_ms // 1000) if isinstance(after_ms, (int, float)) and after_ms else int(now.timestamp())
    db.collection(REVOCATIONS).document(uid).set({
        'uid': uid, 'validAfter': cutoff,
        'expiresAt': now + datetime.timedelta(seconds=REVOCATION_TTL_SECONDS),
    })
    return cutoff


def assign_zarqa_roles(auth_client, db, uid: str, roles: list[str], updated_at,
                       environment: str | None = None) -> None:
    """Change only ZARQA-scoped claims after checking the matching profile.

    Removing any role also ends the user's current sessions, so the old
    access does not outlive the change by up to an hour.
    """
    roles = validate_roles(roles)
    user = auth_client.get_user(uid)
    profile_ref = db.collection('users').document(uid)
    snapshot = profile_ref.get()
    profile = snapshot.to_dict() if snapshot.exists else None
    if not matches_zarqa_profile(user, profile):
        raise ValueError('The target must have a matching ZARQA profile.')
    was_owner = ('owner' in effective_roles(user.custom_claims or {}, environment)
                 or profile.get('role') == 'owner' or 'owner' in (profile.get('roles') or []))
    if was_owner and 'owner' not in roles:
        raise ValueError('Role owner tidak dapat diturunkan di halaman staf.')
    previous = effective_roles(user.custom_claims or {}, environment)
    claims = dict(user.custom_claims or {})
    claims[roles_claim_for_environment(environment)] = roles
    # Remove only this environment's legacy claim; other apps and the other
    # ZARQA environment retain their claims.
    claims.pop(role_claim_for_environment(environment), None)
    auth_client.set_custom_user_claims(uid, claims)
    profile_ref.update({'roles': roles, 'role': roles[0] if roles else 'customer', 'updatedAt': updated_at})
    if previous - set(roles):
        revoke_old_sessions(auth_client, db, uid)
