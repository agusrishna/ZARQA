"""Automatic refunds against the Firestore emulator; Midtrans is replaced, never called."""
import os
import time
import uuid

import pytest

if os.getenv('FIRESTORE_EMULATOR_HOST') != '127.0.0.1:8080' or os.getenv('GCLOUD_PROJECT') != 'demo-zarqa':
    pytest.skip('requires demo-zarqa Firestore emulator', allow_module_level=True)
os.environ.update(MIDTRANS_SERVER_KEY='', BITESHIP_API_KEY='', FIREBASE_CONFIG='{"projectId":"demo-zarqa"}')
import requests

from adapters import midtrans
from services import order_automation, refunds
from services.payment_status import apply_verified
from services.returns_service import (
    ReturnError, advance_return, clean_claim, refund_amount, request_return, resolve_return, review_return,
)
from shared.firestore_client import db

assert db.project == 'demo-zarqa'
DAY = 86400
SETTINGS = {'days': 7, 'autoApproveDays': 2, 'autoRefund': True}


class Gateway:
    """Midtrans as far as refunds go: one transaction that remembers its refund keys."""

    def __init__(self, order_id, total, payment_type='gopay', status='settlement'):
        self.order_id, self.total, self.type, self.status = order_id, total, payment_type, status
        self.refunds, self.calls, self.answer, self.lose_answer = [], 0, None, False

    def transaction_status(self, transaction_id):
        return {'transaction_id': transaction_id, 'order_id': self.order_id, 'gross_amount': f'{self.total}.00',
                'payment_type': self.type, 'transaction_status': self.status,
                **({'refunds': self.refunds, 'refund_amount': f'{sum(r["amount"] for r in self.refunds)}.00'}
                   if self.refunds else {})}

    def refund(self, transaction_id, key, amount, reason):
        self.calls += 1
        if self.answer:
            return {'status_code': self.answer, 'messages': ['no']}
        if any(r['refund_key'] == key for r in self.refunds):
            return {'status_code': '406', 'messages': ['Duplicate refund ID']}
        self.refunds.append({'refund_key': key, 'amount': amount})
        self.status = 'refund' if amount == self.total else 'partial_refund'
        if self.lose_answer:
            raise requests.Timeout('lost')
        return {'status_code': '200', 'transaction_status': self.status}


@pytest.fixture
def order(monkeypatch):
    def make(payment_type='gopay', status='settlement', **overrides):
        ref = db.collection('orders').document(f'REFUND-{uuid.uuid4().hex[:10]}')
        ref.set({
            'userId': 'buyer', 'status': 'shipped',
            'payment': {'status': 'paid', 'transaction_id': f'trx-{ref.id}'},
            'items': [{'productId': 'p', 'sku': 'A', 'quantity': 2, 'price_at_purchase': 100000},
                      {'productId': 'p', 'sku': 'B', 'quantity': 1, 'price_at_purchase': 50000}],
            'financials': {'subtotal': 250000, 'discount': 50000, 'shipping_fee': 10000, 'total': 210000},
            'shipping': {'status': 'delivered', 'delivered_at': time.time() - DAY}, **overrides,
        })
        gateway = Gateway(ref.id, 210000, payment_type, status)
        monkeypatch.setattr(midtrans, 'IS_MOCK', False)
        monkeypatch.setattr(midtrans, 'transaction_status', gateway.transaction_status)
        monkeypatch.setattr(midtrans, 'refund', gateway.refund)
        return ref, gateway
    yield make
    db.collection('zarqa_settings').document('returns').delete()


def claim(ref, code='size', items=None, photos=None):
    return clean_claim('buyer', ref.id, code, items or [{'index': 0, 'quantity': 1}], photos)


def photo(ref):
    return f'return_photos/buyer/{ref.id}/{"a" * 20}.jpg'


def queue(ref, amount=210000):
    ref.update({'refund': refunds.new_refund(ref.id, ref.get().to_dict(), amount, 'shipment', 'owner', time.time())})


def test_return_is_refunded_after_inspection_and_only_once(order):
    ref, gateway = order()
    request = db.collection('return_requests').document(ref.id)
    assert request_return(ref.id, 'buyer', 'Kebesaran', claim(ref), SETTINGS) == 'submitted'
    assert review_return(ref.id, 'staff', 'approved', 'Silakan kirim.') == 'approved'
    assert request.get().to_dict()['refund_amount'] == 80000  # 100rb of 250rb goods, for which 200rb was paid
    assert 'refund' not in ref.get().to_dict()
    advance_return(ref.id, 'buyer', 'ship', {'courier': 'JNE', 'waybill': 'R1'})
    advance_return(ref.id, 'staff', 'receive', {})
    checked = {'result': 'checked', 'note': 'Sesuai.'}
    assert advance_return(ref.id, 'staff', 'inspect', checked) == 'refund_processing'
    assert refunds.try_refund(ref.id) == 'sent'
    data = ref.get().to_dict()
    assert data['refund']['status'] == 'sent' and 'due_at' not in data['refund']
    assert data['return_request']['status'] == request.get().to_dict()['status'] == 'refunded'
    entry = db.collection('zarqa_finance_entries').document(f'refund-{ref.id}').get().to_dict()
    assert (entry['kind'], entry['amount']) == ('refund', 80000)
    assert advance_return(ref.id, 'staff', 'inspect', checked) == 'refunded'
    assert refunds.process_refund(ref.id) == 'not_due'
    assert gateway.calls == 1


def test_lost_answer_never_pays_twice(order):
    ref, gateway = order()
    queue(ref)
    gateway.lose_answer = True
    assert refunds.process_refund(ref.id) == 'retry'
    assert refunds.process_refund(ref.id) == 'not_due'
    assert refunds.process_refund(ref.id, now=time.time() + 2 * 3600) == 'sent'
    assert gateway.calls == 1 and len(gateway.refunds) == 1


def test_bank_payment_waits_for_a_transfer_and_forgets_the_account(order):
    ref, gateway = order('bank_transfer')
    queue(ref)
    assert refunds.process_refund(ref.id) == 'manual:unsupported'
    assert gateway.calls == 0
    account = ref.collection('refund_account').document('account')
    account.set({'bank': 'BCA', 'number': '123', 'name': 'Contoh'})
    refunds.confirm_manual(ref.id, 'staff', 'TRF-1')
    assert ref.get().to_dict()['refund']['method'] == 'transfer'
    assert not account.get().exists


def test_refusals_retry_and_then_reach_staff(order):
    ref, gateway = order()
    queue(ref)
    gateway.answer = '412'
    assert refunds.process_refund(ref.id) == 'retry'
    with pytest.raises(refunds.RefundError):
        refunds.confirm_manual(ref.id, 'staff', 'TRF-1')  # still running at Midtrans
    assert refunds.process_refund(ref.id, now=time.time() + 4 * DAY) == 'manual:rejected'
    gateway.answer = None
    assert refunds.retry_refund(ref.id) == 'sent'


def test_wrong_amount_is_not_retried(order):
    ref, gateway = order()
    queue(ref)
    gateway.answer = '414'
    assert refunds.process_refund(ref.id) == 'manual:rejected'


def test_unsettled_card_waits_for_settlement(order):
    ref, gateway = order('credit_card', 'capture')
    queue(ref)
    assert refunds.process_refund(ref.id) == 'retry'
    gateway.status = 'settlement'
    assert refunds.process_refund(ref.id, now=time.time() + DAY) == 'sent'


def test_mismatched_transaction_is_never_refunded(order):
    ref, gateway = order()
    queue(ref)
    gateway.total = 999
    assert refunds.process_refund(ref.id) == 'manual:mismatch' and gateway.calls == 0


def test_owner_can_turn_it_off_and_send_one_by_hand(order):
    ref, gateway = order()
    db.collection('zarqa_settings').document('returns').set({'autoRefund': False})
    queue(ref)
    assert refunds.process_refund(ref.id) == 'manual:disabled' and gateway.calls == 0
    assert refunds.retry_refund(ref.id) == 'sent'


def test_refund_made_in_the_midtrans_dashboard_closes_the_record(order):
    ref, gateway = order()
    queue(ref)
    gateway.answer = '414'
    refunds.process_refund(ref.id)
    gateway.refunds, gateway.status = [{'refund_key': 'dashboard', 'amount': 210000}], 'refund'
    body = gateway.transaction_status(f'trx-{ref.id}')
    assert apply_verified(ref.id, f'trx-{ref.id}', body) == 'refund'
    data = ref.get().to_dict()
    assert data['refund']['status'] == 'sent' and data['payment']['status'] == 'paid'


def test_no_second_or_oversized_refund(order):
    ref, _ = order()
    queue(ref)
    for bad in (ref.get().to_dict(), {**ref.get().to_dict(), 'refund': None, 'payment': {'status': 'pending'}}):
        with pytest.raises(refunds.RefundError):
            refunds.new_refund(ref.id, bad, 1000, 'return', 'x', 0)
    with pytest.raises(refunds.RefundError):
        refunds.new_refund(ref.id, {**ref.get().to_dict(), 'refund': None}, 210001, 'return', 'x', 0)


def test_amount_follows_items_discounts_and_fault(order):
    data = order()[0].get().to_dict()
    every = [{'index': 0, 'quantity': 2}, {'index': 1, 'quantity': 1}]
    assert refund_amount(data, {'items': every, 'reason_code': 'changed_mind'}) == 200000
    assert refund_amount(data, {'items': every, 'reason_code': 'damaged'}) == 210000
    assert refund_amount(data, {'items': every[1:], 'reason_code': 'damaged'}) == 40000


def test_money_only_claim_waits_for_staff_then_refunds_on_approval(order):
    ref, _ = order()
    every = [{'index': 0, 'quantity': 2}, {'index': 1, 'quantity': 1}]
    request_return(ref.id, 'buyer', 'Tidak sampai', claim(ref, 'not_received', every), SETTINGS)
    assert 'respond_due_at' not in db.collection('return_requests').document(ref.id).get().to_dict()
    order_automation.approve_unanswered_returns(time.time() + 30 * DAY)
    assert ref.get().to_dict()['return_request']['status'] == 'submitted'
    assert review_return(ref.id, 'staff', 'approved', 'Kami kembalikan.') == 'refund_processing'
    assert ref.get().to_dict()['refund']['amount'] == 210000


def test_claims_are_checked(order):
    ref, _ = order()
    for bad in ({'code': 'unknown'}, {'code': 'damaged'}, {'photos': ['return_photos/other/x/' + 'a' * 20 + '.jpg']},
                {'items': [{'index': 0, 'quantity': 0}]}):
        with pytest.raises(ReturnError):
            claim(ref, **bad)
    assert claim(ref, 'damaged', photos=[photo(ref)])['photos'] == [photo(ref)]
    with pytest.raises(ReturnError):
        request_return(ref.id, 'buyer', 'x', claim(ref, items=[{'index': 0, 'quantity': 3}]), SETTINGS)
    ref.update({'shipping.delivered_at': time.time() - 8 * DAY})
    with pytest.raises(ReturnError, match='7 hari'):
        request_return(ref.id, 'buyer', 'x', claim(ref), SETTINGS)


def test_failed_inspection_needs_a_decision(order):
    ref, _ = order()
    request_return(ref.id, 'buyer', 'x', claim(ref), SETTINGS)
    review_return(ref.id, 'staff', 'approved', 'ok')
    advance_return(ref.id, 'buyer', 'ship', {'courier': 'JNE', 'waybill': 'R1'})
    advance_return(ref.id, 'staff', 'receive', {})
    advance_return(ref.id, 'staff', 'inspect', {'result': 'needs_review', 'note': 'Noda.'})
    assert 'refund' not in ref.get().to_dict()
    assert resolve_return(ref.id, 'staff', 'refund', {'amount': 50000, 'note': 'Sebagian.'}) == 'refund_processing'
    assert ref.get().to_dict()['refund']['amount'] == 50000


def test_silent_shop_does_not_hold_the_buyer(order):
    ref, _ = order()
    request_return(ref.id, 'buyer', 'x', claim(ref), SETTINGS)
    order_automation.approve_unanswered_returns(time.time() + DAY)
    assert ref.get().to_dict()['return_request']['status'] == 'submitted'
    order_automation.approve_unanswered_returns(time.time() + 3 * DAY)
    assert ref.get().to_dict()['return_request']['status'] == 'approved'
    advance_return(ref.id, 'buyer', 'ship', {'courier': 'JNE', 'waybill': 'R1'})
    advance_return(ref.id, 'staff', 'receive', {'inspect_days': 2})
    order_automation.finish_unchecked_returns(time.time() + 3 * DAY)
    assert ref.get().to_dict()['refund']['status'] == 'sent'


def test_delivered_order_completes_unless_a_return_is_open(order):
    ref, _ = order()
    now = time.time()
    ref.update({'shipping.auto_complete_at': now, 'return_request': {'status': 'approved'}})
    order_automation.complete_delivered_orders(now)
    assert ref.get().to_dict()['status'] == 'shipped'
    ref.update({'return_request.status': 'declined'})
    order_automation.complete_delivered_orders(now + DAY)
    data = ref.get().to_dict()
    assert data['status'] == 'completed' and 'auto_complete_at' not in data['shipping']
