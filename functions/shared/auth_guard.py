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
    if token_revoked(req.auth.uid, req.auth.token):
        raise https_fn.HttpsError(
            code=https_fn.FunctionsErrorCode.PERMISSION_DENIED,
            message='Akses Anda baru diubah. Silakan masuk lagi.',
        )
    return req.auth.uid


def token_revoked(uid: str, token: dict, db=None) -> bool:
    """True when the owner changed this user's roles after the token was issued."""
    from shared.role_claim import REVOCATIONS
    if db is None:
        from shared.firestore_client import db
    snapshot = db.collection(REVOCATIONS).document(uid).get()
    if not snapshot.exists:
        return False
    cutoff = (snapshot.to_dict() or {}).get('validAfter')
    issued = token.get('iat')
    return not isinstance(issued, (int, float)) or not isinstance(cutoff, (int, float)) or issued <= cutoff
