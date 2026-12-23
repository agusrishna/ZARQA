from unittest.mock import MagicMock

import pytest

from services.finance_auto import gateway_fee, on_order_change, record_courier_cost

RATES = {'rates': {'bank_transfer': {'flat': 4000}, 'qris': {'percent': 70}, 'bad': {'flat': -1}}}


@pytest.mark.parametrize('kind,total,fee', [('bank_transfer', 100000, 4000), ('qris', 100000, 700), ('qris', 100001, 701),
                                            ('gopay', 100000, 0), ('bad', 100000, 0), ('bank_transfer', 3000, 3000), ('qris', None, 0)])
def test_fees_come_only_from_the_owner_rates(kind, total, fee):
    assert gateway_fee(RATES, kind, total) == fee
    assert gateway_fee(None, kind, total) == 0


def fake_db():
    db = MagicMock()
    db.collection.return_value.document.return_value.get.return_value.to_dict.return_value = RATES
    return db


def created(db):
    return [call.args[0] for call in db.collection.return_value.document.return_value.create.call_args_list]


def test_a_payment_records_its_fee_once_it_turns_paid():
    db = fake_db()
    order = {'payment': {'status': 'paid', 'method': 'midtrans', 'payment_type': 'qris'}, 'financials': {'total': 200000}}
    on_order_change(db, 'o1', {'payment': {'status': 'pending'}}, order)
    on_order_change(db, 'o1', order, order)
    assert [(e['kind'], e['amount'], e['auto']) for e in created(db)] == [('gateway_fee', 1400, True)]


def test_courier_price_is_recorded_only_when_biteship_sends_one():
    db = fake_db()
    assert not record_courier_cost(db, 'o1', {'biteship_order_id': 'b1'})
    assert record_courier_cost(db, 'o1', {'biteship_order_id': 'b1', 'price': 15000})
    assert created(db)[0]['amount'] == 15000
