"""Biteship API adapter. Falls back to mock responses when BITESHIP_API_KEY
is unset, so the rest of the app can be built and tested before real sandbox
credentials exist. Real-call shapes match https://biteship.com/en/docs/api.
"""
import requests

from shared.config import BITESHIP_API_KEY, BITESHIP_ORIGIN_DISTRICT_ID

BASE_URL = 'https://api.biteship.com/v1'
IS_MOCK = not BITESHIP_API_KEY


class BiteshipError(Exception):
    """Raised when Biteship rejects a request or the order is not shippable."""

MOCK_COURIERS = [
    {'courier_code': 'jne', 'courier_name': 'JNE', 'courier_service_code': 'reg', 'courier_service_name': 'REG', 'price': 15000, 'duration': '2-3 hari'},
    {'courier_code': 'jnt', 'courier_name': 'J&T Express', 'courier_service_code': 'ez', 'courier_service_name': 'EZ', 'price': 13000, 'duration': '2-4 hari'},
    {'courier_code': 'sicepat', 'courier_name': 'SiCepat', 'courier_service_code': 'reg', 'courier_service_name': 'REG', 'price': 14000, 'duration': '1-3 hari'},
]


def _headers() -> dict:
    return {'Authorization': BITESHIP_API_KEY, 'Content-Type': 'application/json'}


def get_rates(destination_district_id: str, weight_grams: int) -> list[dict]:
    if IS_MOCK:
        return MOCK_COURIERS

    resp = requests.post(
        f'{BASE_URL}/rates/couriers',
        headers=_headers(),
        json={
            'origin_district_id': BITESHIP_ORIGIN_DISTRICT_ID,
            'destination_district_id': destination_district_id,
            'couriers': 'jne,jnt,sicepat',
            'items': [{'weight': weight_grams, 'quantity': 1}],
        },
        timeout=10,
    )
    resp.raise_for_status()
    return resp.json().get('pricing', [])


def create_order(order_id: str, order_data: dict) -> dict:
    status = order_data.get('payment', {}).get('status')
    if status != 'paid':
        raise BiteshipError(f'Order {order_id} belum dibayar (payment.status = {status})')
    if IS_MOCK:
        return {'biteship_order_id': f'MOCK-BTS-{order_id}'}

    # Only send the fields Biteship needs — never forward internal order
    # fields (e.g. payment) to the external API.
    api_payload = {
        'order_id': order_data.get('order_id', order_id),
        'destination_address': order_data.get('destination_address'),
        'items': order_data.get('items', []),
    }
    resp = requests.post(f'{BASE_URL}/orders', headers=_headers(), json=api_payload, timeout=10)
    resp.raise_for_status()
    body = resp.json()
    return {'biteship_order_id': body['id']}


def request_pickup(biteship_order_id: str) -> dict:
    if IS_MOCK:
        return {'waybill_number': f'MOCKAWB{biteship_order_id[-6:].upper()}'}

    resp = requests.post(
        f'{BASE_URL}/orders/{biteship_order_id}/pickup',
        headers=_headers(),
        timeout=10,
    )
    resp.raise_for_status()
    body = resp.json()
    return {'waybill_number': body.get('courier', {}).get('waybill_id', '')}
