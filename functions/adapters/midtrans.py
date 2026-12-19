"""Midtrans Snap API adapter. Falls back to mock responses when
MIDTRANS_SERVER_KEY is unset. Real-call shapes match
https://docs.midtrans.com/reference/snap-api-overview.
"""
import base64
import hashlib
import hmac

import requests

from shared.config import MIDTRANS_IS_PRODUCTION, MIDTRANS_SERVER_KEY

SNAP_URL = (
    'https://app.midtrans.com/snap/v1/transactions'
    if MIDTRANS_IS_PRODUCTION
    else 'https://app.sandbox.midtrans.com/snap/v1/transactions'
)
IS_MOCK = not MIDTRANS_SERVER_KEY


def _auth_header() -> dict:
    token = base64.b64encode(f'{MIDTRANS_SERVER_KEY}:'.encode()).decode()
    return {'Authorization': f'Basic {token}', 'Content-Type': 'application/json'}


def create_snap_transaction(order_id: str, gross_amount: int, item_details: list[dict], customer_details: dict) -> dict:
    if IS_MOCK:
        return {
            'token': f'MOCK-SNAP-{order_id}',
            'redirect_url': f'https://mock.midtrans.local/snap/{order_id}',
        }

    payload = {
        'transaction_details': {'order_id': order_id, 'gross_amount': gross_amount},
        'item_details': item_details,
        'customer_details': customer_details,
    }
    resp = requests.post(SNAP_URL, headers=_auth_header(), json=payload, timeout=10)
    resp.raise_for_status()
    return resp.json()


def verify_signature(order_id: str, status_code: str, gross_amount: str, signature_key: str) -> bool:
    if IS_MOCK:
        return True

    expected = hashlib.sha512(
        f'{order_id}{status_code}{gross_amount}{MIDTRANS_SERVER_KEY}'.encode()
    ).hexdigest()
    # Constant-time comparison: `==` on strings short-circuits at the first
    # differing byte, leaking how much of the expected signature matched via
    # response timing. hmac.compare_digest is timing-safe.
    return hmac.compare_digest(expected, signature_key)


def transaction_status(transaction_id: str) -> dict:
    host = 'api.midtrans.com' if MIDTRANS_IS_PRODUCTION else 'api.sandbox.midtrans.com'
    resp = requests.get(f'https://{host}/v2/{transaction_id}/status', headers=_auth_header(), timeout=10)
    resp.raise_for_status()
    return resp.json()
