"""Cash on delivery against the Firestore emulator. No external provider calls."""
import os
import time
import uuid
from unittest.mock import Mock

import pytest

if os.getenv('FIRESTORE_EMULATOR_HOST') != '127.0.0.1:8080' or os.getenv('GCLOUD_PROJECT') != 'demo-zarqa':
    pytest.skip('requires demo-zarqa Firestore emulator', allow_module_level=True)
os.environ.update(MIDTRANS_SERVER_KEY='', BITESHIP_API_KEY='', FIREBASE_CONFIG='{"projectId":"demo-zarqa"}')
from adapters import biteship
from services import checkout_service as checkout, cod
from services.buyer_notifications import order_notices
from services.parcel_return import ParcelError, record_parcel_stock
from services.payment_attempts import PaymentActionError, cancel_order, change_method
from services.pickup_service import request_order_pickup
from services.refunds import process_refund
from services.returns_service import refund_amount
from services.shipment_followup import resolve_returned_shipment
from services.shipment_sync import _apply, _tracking_fields
from services.staff_notifications import order_staff_notices
from services.stats_service import apply_paid_order_stats
from shared.firestore_client import db
from shared.transactions import transact

assert db.project == 'demo-zarqa'
RATE = {'courier_code': 'jne', 'courier_service_code': 'reg', 'price': 15000, 'available_for_cash_on_delivery': True}
SHIPPING = {'customer_name': 'Demo', 'phone': '0812', 'address': {'district_id': 'A', 'detail': 'Jalan Uji'}}
RULES = {'enabled': True, 'maxTotal': 1_000_000, 'feePermille': 0, 'blockAfter': 2, 'blockDays': 60}


def rules(**changes):
    db.collection('zarqa_settings').document('cod').set({**RULES, **changes})


class Shop:
    def __init__(self):
        self.uid = 'cod-' + uuid.uuid4().hex[:10]
        self.product = db.collection('products').document()
        self.product.set({'isActive': True, 'name': 'Baju', 'price': 100000, 'weight_grams': 600, 'soldCount': 0,
                          'variants': [{'sku': 'S', 'size': 'S', 'color': 'biru', 'stock': 5, 'reserved': 0}]})

    def checkout(self, rate=RATE, request_id=None, **kwargs):
        return checkout.run_checkout(self.uid, [{'productId': self.product.id, 'quantity': 2, 'sku': 'S'}], SHIPPING,
                                     rate, 'A', cod=True, request_id=request_id or uuid.uuid4().hex, **kwargs)

    def order(self, **kwargs):
        ref = db.collection('orders').document(self.checkout(**kwargs)['order_id'])
        cod.confirm_cod(ref.id)
        return ref

    def stock(self):
        data = self.product.get().to_dict()
        return data['variants'][0]['stock'], data['variants'][0]['reserved'], data['soldCount']


@pytest.fixture
def shop(monkeypatch):
    rules()
    monkeypatch.setattr(checkout.biteship, 'get_rates', Mock(side_effect=lambda *_: [shop_rate[0]]))
    shop_rate[0] = RATE
    return Shop()


shop_rate = [RATE]


def carrier(ref, status):
    transact(_apply, ref, _tracking_fields(ref.get().to_dict()), status, 'RESI-1')


def test_cod_order_is_placed_without_payment(shop):
    result = shop.checkout()
    ref = db.collection('orders').document(result['order_id'])
    cod.confirm_cod(ref.id)
    cod.confirm_cod(ref.id)
    order = ref.get().to_dict()
    assert result['total'] == 215000 and result.get('snap_token') is None
    assert (order['status'], order['payment']['status'], order['payment']['method']) == ('paid', 'cod', 'cod')
    assert 'paid_at' not in order['payment'] and order['payment']['confirmed_at']
    # The scheduler that cancels unpaid orders looks for this field.
    assert 'reservation_expires_at' not in order
    assert shop.stock() == (3, 0, 2)
    assert not db.collection('payment_reconciliation').document('cod-' + ref.id).get().exists


def test_a_lost_answer_does_not_place_a_second_order(shop):
    request = uuid.uuid4().hex
    first = shop.checkout(request_id=request)
    # The confirmation never ran: the retry finishes the same order.
    again = shop.checkout(request_id=request)
    cod.confirm_cod(again['order_id'])
    assert shop.checkout(request_id=request) == {'order_id': first['order_id'], 'snap_token': None, 'replayed': True}
    assert shop.stock() == (3, 0, 2)


def test_handling_fee_is_part_of_the_total_and_never_of_the_goods(shop):
    rules(feePermille=25)
    result = shop.checkout(expected_total=215000 + 5375)
    order = db.collection('orders').document(result['order_id']).get().to_dict()
    assert order['financials']['cod_fee'] == 5375 and order['financials']['total'] == 220375
    everything = [{'index': 0, 'quantity': 2}]
    assert refund_amount(order, {'reason_code': 'changed_mind', 'items': everything}) == 200000
    assert refund_amount(order, {'reason_code': 'damaged', 'items': everything}) == 220375


@pytest.mark.parametrize('change,rate,message', [
    ({'enabled': False}, RATE, 'tidak tersedia'),
    ({'maxTotal': 200_000}, RATE, 'sampai Rp200.000'),
    ({}, {**RATE, 'available_for_cash_on_delivery': False}, 'tidak melayani COD'),
])
def test_cod_is_refused_with_a_reason(shop, change, rate, message):
    rules(**change)
    shop_rate[0] = rate
    with pytest.raises(checkout.CheckoutError, match=message):
        shop.checkout(rate=rate)
    assert shop.stock() == (5, 0, 0)


def test_preorder_cannot_be_cod(shop):
    shop.product.update({'preorderDays': 7})
    with pytest.raises(checkout.CheckoutError, match='Pre-Order'):
        shop.checkout()


def test_missing_settings_keep_cod_off():
    assert cod.clean_settings(None)['enabled'] is False
    assert cod.clean_settings({'enabled': 1, 'maxTotal': 99_000_000, 'feePermille': -1}) == cod.DEFAULTS


def test_courier_is_asked_to_collect_the_total(shop):
    ref = shop.order()
    order = ref.get().to_dict()
    payload = biteship.prepare_pickup(ref.id, order)
    assert payload['destination_cash_on_delivery'] == 215000
    assert payload['destination_cash_on_delivery_type'] == '7_days'
    order['payment']['status'] = 'paid'
    assert 'destination_cash_on_delivery' not in biteship.prepare_pickup(ref.id, order)


def test_delivery_pays_the_order_and_refund_goes_by_transfer(shop):
    ref = shop.order()
    assert request_order_pickup(ref.id)[0]['created'] is True
    before = ref.get().to_dict()
    assert before['status'] == 'processing' and before['payment']['status'] == 'cod'
    carrier(ref, 'in_transit')
    assert ref.get().get('payment.status') == 'cod'
    carrier(ref, 'delivered')
    order = ref.get().to_dict()
    assert (order['status'], order['payment']['status']) == ('shipped', 'paid')
    assert order['payment']['paid_at'] and order['shipping']['auto_complete_at']
    apply_paid_order_stats(ref.id)
    assert ref.get().get('stats_applied') is True
    assert shop.stock() == (3, 0, 2)
    # Money the courier collected cannot go back through Midtrans.
    now = time.time()
    ref.update({'refund': {'status': 'queued', 'amount': 1000, 'source': 'return', 'requested_at': now,
                           'key': 'k', 'round': 1, 'attempts': 0, 'due_at': now - 1}})
    process_refund(ref.id)
    assert ref.get().get('refund.status') == 'manual' and ref.get().get('refund.manual_reason') == 'unsupported'


def voucher():
    code = uuid.uuid4().hex.upper()
    ref = db.collection('vouchers').document(code)
    ref.set({'isActive': True, 'discountType': 'fixed', 'discountValue': 5000, 'expiresAt': 4102444800000,
             'usageLimit': 1, 'reservedCount': 0, 'redeemedCount': 0})
    return code, ref


def test_buyer_cancels_before_shipping_and_everything_goes_back(shop):
    db.collection('zarqa_settings').document('loyalty').set({'enabled': True, 'pointValue': 1})
    db.collection('zarqa_loyalty').document(shop.uid).set({'balance': 500})
    code, voucher_ref = voucher()
    ref = shop.order(voucher_code=code, points=500)
    assert voucher_ref.get().get('redeemedCount') == 1
    assert db.collection('zarqa_loyalty').document(shop.uid).get().get('balance') == 0
    with pytest.raises(PaymentActionError):
        change_method(shop.uid, ref.id, 'qris')
    assert cancel_order(shop.uid, ref.id, 'not_needed') == 'cancelled'
    assert cod.cancel_cod(ref.id, 'buyer', 'not_needed', shop.uid) == 'cancelled'
    order = ref.get().to_dict()
    assert (order['status'], order['payment']['status']) == ('cancelled', 'failed')
    assert shop.stock() == (5, 0, 0)
    assert (voucher_ref.get().get('redeemedCount'), voucher_ref.get().get('reservedCount')) == (0, 0)
    assert db.collection('zarqa_loyalty').document(shop.uid).get().get('balance') == 500
    assert request_order_pickup(ref.id)[0] is None


def test_cancel_stops_once_a_courier_is_booked_and_for_strangers(shop):
    ref = shop.order()
    with pytest.raises(cod.CodError):
        cod.cancel_cod(ref.id, 'buyer', 'other', 'orang-lain')
    request_order_pickup(ref.id)
    with pytest.raises(PaymentActionError, match='sebelum pengirimannya diatur'):
        cancel_order(shop.uid, ref.id, 'other')
    with pytest.raises(cod.CodError):
        cod.cancel_cod(ref.id, 'seller', 'Alamat tidak jelas')
    assert shop.stock() == (3, 0, 2)


def refuse(shop):
    ref = shop.order()
    request_order_pickup(ref.id)
    for status in ('in_transit', 'return_in_transit', 'returned'):
        carrier(ref, status)
    return ref


def test_refused_parcel_owes_nothing_and_stock_waits_for_the_goods(shop):
    ref = refuse(shop)
    order = ref.get().to_dict()
    assert order['cod_failed_at'] and order['payment']['status'] == 'cod'
    assert resolve_returned_shipment(ref.id, 'owner', 'refund', 'Pembeli menolak.') == 'refund'
    assert resolve_returned_shipment(ref.id, 'owner', 'refund', 'Pembeli menolak.') == 'refund'
    order = ref.get().to_dict()
    assert (order['status'], order['payment']['status']) == ('cancelled', 'failed') and 'refund' not in order
    assert shop.stock() == (3, 0, 0)
    assert record_parcel_stock(ref.id, 'gudang', 'restock', [{'index': 0, 'quantity': 2}], 'Utuh') == 'restocked'
    assert shop.stock() == (5, 0, 0)
    with pytest.raises(ParcelError):
        record_parcel_stock(ref.id, 'gudang', 'no_restock', [], 'Lagi')


def test_cancelled_before_shipping_has_no_parcel_to_restock(shop):
    ref = shop.order()
    cod.cancel_cod(ref.id, 'seller', 'Pembeli tidak bisa dihubungi')
    with pytest.raises(ParcelError):
        record_parcel_stock(ref.id, 'gudang', 'restock', [{'index': 0, 'quantity': 2}], 'Coba')
    assert shop.stock() == (5, 0, 0)


def test_reshipped_cod_is_still_collected(shop):
    ref = refuse(shop)
    assert resolve_returned_shipment(ref.id, 'owner', 'reship', 'Pembeli minta kirim lagi.') == 'reship'
    order = ref.get().to_dict()
    assert order['payment']['status'] == 'cod'
    assert biteship.prepare_pickup(ref.id, order)['destination_cash_on_delivery'] == 215000
    request_order_pickup(ref.id)
    carrier(ref, 'delivered')
    order = ref.get().to_dict()
    assert order['payment']['status'] == 'paid' and 'cod_failed_at' not in order


def test_repeated_refusals_pause_cod_for_that_buyer_only(shop):
    refuse(shop)
    last = refuse(shop)
    shop.product.update({'variants': [{'sku': 'S', 'size': 'S', 'color': 'biru', 'stock': 5, 'reserved': 0}]})
    with pytest.raises(checkout.CheckoutError, match='belum bisa dipakai'):
        shop.checkout()
    rules(blockAfter=0)
    shop.checkout()
    rules()
    last.update({'cod_failed_at': time.time() - 61 * cod.DAY})
    shop.checkout()
    other = Shop()
    other.checkout()


def test_notices_say_what_to_do():
    base = {'payment': {'method': 'cod', 'status': 'pending'}, 'financials': {'total': 215000}, 'shipping': {}}
    placed = {**base, 'payment': {'method': 'cod', 'status': 'cod'}}
    paid = {**base, 'payment': {'method': 'cod', 'status': 'paid'}}
    dropped = {**base, 'payment': {'method': 'cod', 'status': 'failed'}, 'cancellation': {'by': 'seller'}}

    def titles(notices):
        return [fields['title'] for _, fields in notices]
    assert 'Rp215.000' in order_notices('O', base, placed)[0][1]['body']
    assert titles(order_notices('O', placed, paid)) == ['Pembayaran COD diterima']
    assert 'dibatalkan toko' in order_notices('O', placed, dropped)[0][1]['body']
    assert titles(order_staff_notices('O', base, placed)) == ['Pesanan COD baru']
    assert order_staff_notices('O', placed, paid) == []
    assert titles(order_staff_notices('O', placed, {**dropped, 'cancellation': {'by': 'buyer'}})) == ['Pesanan COD dibatalkan pembeli']
    failed = {**base, 'payment': {'method': 'cod', 'status': 'failed'}, 'shipping': {'followup': {'action': 'refund'}}}
    bodies = [fields['body'] for _, fields in order_notices('O', placed, failed)]
    assert len(bodies) == 1 and 'tidak perlu membayar' in bodies[0]


def test_checkout_scheduler_and_staff_cancel_through_the_functions(shop, monkeypatch):
    from inspect import unwrap
    from types import SimpleNamespace

    import main
    monkeypatch.setenv('FUNCTIONS_EMULATOR', 'true')
    monkeypatch.setattr(main, 'require_role', lambda *_: 'owner')
    payment = Mock()
    monkeypatch.setattr(main, 'start_payment', payment)
    data = {'items': [{'productId': shop.product.id, 'sku': 'S', 'quantity': 2}], 'requestId': uuid.uuid4().hex,
            'destination_district_id': 'A', 'shipping': SHIPPING, 'courier': RATE, 'paymentChannel': 'cod',
            'expectedTotal': 215000}
    req = SimpleNamespace(auth=SimpleNamespace(uid=shop.uid), data=data)
    answer = unwrap(main.checkout_payment)(req)
    assert unwrap(main.checkout_payment)(req) == answer and answer['snap_token'] is None
    payment.assert_not_called()
    unwrap(main.release_expired_reservations)(None)
    ref = db.collection('orders').document(answer['orderId'])
    assert ref.get().get('payment.status') == 'cod' and shop.stock() == (3, 0, 2)
    cancel = SimpleNamespace(auth=None, data={'orderId': ref.id, 'action': 'cancel_cod', 'note': 'Alamat tidak lengkap'})
    assert unwrap(main.resolve_shipment_followup)(cancel) == {'result': 'cancelled'}
    assert ref.get().get('cancellation.by') == 'seller' and shop.stock() == (5, 0, 0)
    # The same answer lost on the way: the cancelled order is not placed again.
    with pytest.raises(main.https_fn.HttpsError):
        unwrap(main.checkout_payment)(req)
    assert shop.stock() == (5, 0, 0)
