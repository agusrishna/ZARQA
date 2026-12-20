from firebase_functions import https_fn
import os

from shared.role_claim import role_claim_for_environment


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
    role = req.auth.token.get(role_claim_for_environment(os.getenv('ZARQA_APP_ENVIRONMENT')))
    if role not in allowed_roles:
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.PERMISSION_DENIED,
            message='You do not have permission to perform this action.',
        )
    return role
