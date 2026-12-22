from unittest.mock import Mock, patch

import pytest

from adapters import midtrans


def answer(status, body):
    return Mock(status_code=status, json=Mock(return_value=body))


def charge(response, channel='qris'):
    with patch.object(midtrans, 'IS_MOCK', False), \
            patch.object(midtrans.requests, 'post', return_value=response) as post:
        try:
            return midtrans.charge('ORD-1', channel, 1000, [], {}, midtrans.time.time() + 3600), post
        except midtrans.SnapRejected as exc:
            return exc, post


@pytest.mark.parametrize('channel', sorted(midtrans.CORE_CHANNELS))
def test_every_charge_asks_for_json(channel):
    body, post = charge(answer(201, {'status_code': '201', 'order_id': 'ORD-1'}), channel)
    assert body['order_id'] == 'ORD-1'
    assert post.call_args.kwargs['headers']['Accept'] == 'application/json'


@pytest.mark.parametrize('status, body, messages', [
    (200, {'status_code': '402', 'status_message': 'No access'}, ['No access']),
    (403, {'status_code': '403', 'status_message': 'Forbidden'}, ['Forbidden']),
    (400, {'status_message': 'Invalid', 'validation_messages': ['too long']}, ['too long', 'Invalid']),
    (400, {'error_messages': ['snap says no']}, ['snap says no']),
    (403, {'error': 'Forbidden'}, ['Forbidden']),
    (400, ['unexpected'], []),
])
def test_refusals_keep_the_reason(status, body, messages):
    error, _ = charge(answer(status, body))
    assert isinstance(error, midtrans.SnapRejected)
    assert error.messages == messages


def test_long_skus_fit_the_item_id_limit():
    from services.checkout_service import snap_items

    sku = 'GAMIS-' + 'X' * 60 + '-HITAM-L'
    lines = snap_items({'order_items': [{'sku': sku, 'price_at_purchase': 1000, 'quantity': 1, 'name': 'N' * 160}],
                        'shipping_fee': 0, 'discount': 0, 'total': 1000})
    assert len(lines[0]['id']) == 50 and lines[0]['id'].endswith('-HITAM-L')
    assert len(lines[0]['name']) == 50
