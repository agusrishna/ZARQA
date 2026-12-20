"""ZARQA's Auth claim must coexist with claims owned by other apps."""

ROLE_CLAIM = 'zarqa_role'
STAGING_ROLE_CLAIM = 'zarqa_staging_role'


def role_claim_for_environment(environment: str | None) -> str:
    return STAGING_ROLE_CLAIM if environment == 'staging' else ROLE_CLAIM


def with_zarqa_role(existing: dict | None, role: str, claim: str = ROLE_CLAIM) -> dict:
    if claim not in {ROLE_CLAIM, STAGING_ROLE_CLAIM}:
        raise ValueError('Unknown ZARQA role claim')
    claims = dict(existing or {})
    claims[claim] = role
    return claims
