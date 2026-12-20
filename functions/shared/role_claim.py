"""ZARQA's Auth claim must coexist with claims owned by other apps."""

ROLE_CLAIM = 'zarqa_role'


def with_zarqa_role(existing: dict | None, role: str) -> dict:
    claims = dict(existing or {})
    claims[ROLE_CLAIM] = role
    return claims
