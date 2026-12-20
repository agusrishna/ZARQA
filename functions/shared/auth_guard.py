from firebase_functions import https_fn
import os

from shared.role_claim import effective_roles


def require_role(req: https_fn.CallableRequest, allowed_roles: set[str]) -> str:
    """Raises PERMISSION_DENIED unless the verified caller's role claim is
    in allowed_roles. Client-supplied role claims are already verified by
    Firebase Auth's token check before req.auth is populated — this just
    enforces the authorization decision explicitly in code."""
    if req.auth is None:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.UNAUTHENTICATED,
            message='Login is required.',
        )
    roles = effective_roles(req.auth.token, os.getenv('ZARQA_APP_ENVIRONMENT'))
    if 'owner' not in roles and not roles.intersection(allowed_roles):
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.PERMISSION_DENIED,
            message='You do not have permission to perform this action.',
        )
    return req.auth.uid
