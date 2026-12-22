"""Only run against a disposable local demo project. No external provider calls."""
import os
import time
from inspect import unwrap
import uuid
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import Mock

import pytest

if os.getenv('FIRESTORE_EMULATOR_HOST') != '127.0.0.1:8080' or os.getenv('GCLOUD_PROJECT') != 'demo-zarqa':
    pytest.skip('requires demo-zarqa Firestore emulator', allow_module_level=True)
os.environ.update(MIDTRANS_SERVER_KEY='', BITESHIP_API_KEY='', FIREBASE_CONFIG='{"projectId":"demo-zarqa"}')
from services import checkout_service as checkout, webhook_ledger as ledger
from services.stock_service import InsufficientStockError
from services.stats_service import apply_paid_order_stats
from shared.firestore_client import db

original_rates = checkout.biteship.get_rates
assert db.project == 'demo-zarqa'
rate = {'courier_code':'jne','courier_service_code':'reg','price':15000}
shipping = {'customer_name':'Demo','phone':'0812','address':{'district_id':'A'}}


@pytest.fixture
def shop(monkeypatch):
    ref = db.collection('products').document()
    ref.set({'isActive':True,'name':'Baju','price':100000,'weight_grams':600,'variants':[
        {'sku':sku,'size':sku,'color':'blue','stock':1,'reserved':0} for sku in 'SM']})
    rates = Mock(return_value=[rate])
    monkeypatch.setattr(checkout.biteship,'get_rates',rates)
    def buy(skus='SM', **kwargs):
        items = [{'productId':ref.id,'quantity':1,'sku':s} for s in skus]
        return checkout.run_checkout('u',items,shipping,rate,'A',**kwargs)
    return ref, buy, rates


def stock(ref):
    return [(v['stock'],v['reserved']) for v in ref.get().get('variants')]


def test_weight_and_total(shop):
    ref,buy,rates=shop
    code=uuid.uuid4().hex.upper()
    db.collection('vouchers').document(code).set({'isActive':True,'discountType':'percentage',
        'discountValue':10,'expiresAt':4102444800000})
    result=buy(voucher_code=code)
    assert result['total']==195000
    rates.assert_called_once_with('A',[{'name':'Baju','value':100000,'weight':600,'quantity':1}]*2)
    assert sum(i['price']*i['quantity'] for i in checkout.snap_items(result))==195000


def test_parcel_size_is_kept_on_the_order(shop):
    ref, buy, _ = shop
    size = {'length': 30, 'width': 20, 'height': 5}
    ref.update({'dimensions_cm': size})
    order = db.collection('orders').document(buy()['order_id']).get().to_dict()
    assert all(item['dimensions_cm'] == size for item in order['items'])


def _voucher(**fields):
    code = uuid.uuid4().hex.upper()
    ref = db.collection('vouchers').document(code)
    ref.set({'isActive': True, 'discountType': 'percentage', 'discountValue': 10, 'expiresAt': 4102444800000,
             'usageLimit': 1, 'reservedCount': 0, 'redeemedCount': 0, **fields})
    return code, ref


@pytest.mark.parametrize('status,redeemed', [('expire', 0), ('settlement', 1)])
def test_shipping_voucher_stacks_with_goods_voucher(shop, status, redeemed):
    ref, buy, _ = shop
    goods, goods_ref = _voucher()
    shipping_code, shipping_ref = _voucher(kind='shipping', discountValue=100, maxDiscount=10000)
    result = buy(voucher_code=goods, shipping_voucher_code=shipping_code, expected_total=200000 - 20000 + 15000 - 10000)
    assert (result['discount'], result['shipping_discount'], result['total']) == (20000, 10000, 185000)
    assert sum(i['price'] * i['quantity'] for i in checkout.snap_items(result)) == 185000
    order = db.collection('orders').document(result['order_id']).get().to_dict()
    assert (order['voucherCode'], order['shippingVoucherCode']) == (goods, shipping_code)
    assert checkout.snap_items(checkout.order_result(order)) == checkout.snap_items(result)
    from services.loyalty import goods_paid
    assert goods_paid(order) == 180000
    assert [r.get().get('reservedCount') for r in (goods_ref, shipping_ref)] == [1, 1]
    ledger.apply_webhook(result['order_id'], result['order_id'], status, result['total'])
    for r in (goods_ref, shipping_ref):
        assert (r.get().get('reservedCount'), r.get().get('redeemedCount')) == (0, redeemed)


def test_voucher_kinds_cannot_swap_slots(shop):
    ref, buy, _ = shop
    goods, _ = _voucher()
    shipping_code, _ = _voucher(kind='shipping')
    for kwargs in ({'voucher_code': shipping_code}, {'shipping_voucher_code': goods}):
        with pytest.raises(checkout.CheckoutError, match='Jenis voucher'):
            buy(**kwargs)
    low, _ = _voucher(kind='shipping', minSpend=200001)
    with pytest.raises(checkout.CheckoutError, match='minimum'):
        buy(shipping_voucher_code=low)
    big, _ = _voucher(kind='shipping', discountType='fixed', discountValue=50000)
    assert buy(shipping_voucher_code=big)['total'] == 200000
    assert stock(ref) == [(1, 1), (1, 1)]


@pytest.mark.parametrize('invalid', [
    {'discountType': 'percentage', 'discountValue': 101},
    {'discountType': 'percentage', 'discountValue': 0},
    {'discountType': 'fixed', 'discountValue': -1},
    {'discountType': 'fixed', 'discountValue': True},
    {'discountType': 'unknown', 'discountValue': 1000},
    {'discountType': 'fixed', 'discountValue': 1000, 'minSpend': -1},
    {'discountType': 'percentage', 'discountValue': 10, 'maxDiscount': -1},
])


def test_invalid_voucher_cannot_reserve_stock(shop, invalid):
    ref, buy, _ = shop
    code = uuid.uuid4().hex.upper()
    db.collection('vouchers').document(code).set({
        'isActive': True, 'expiresAt': 4102444800000, **invalid,
    })
    with pytest.raises(checkout.CheckoutError, match='Nilai voucher tidak valid'):
        buy(voucher_code=code)
    assert stock(ref) == [(1, 0), (1, 0)]


def test_expired_voucher_cannot_reserve_stock(shop, monkeypatch):
    ref, buy, _ = shop
    code = uuid.uuid4().hex.upper()
    db.collection('vouchers').document(code).set({
        'isActive': True, 'expiresAt': 2000000000000,
        'discountType': 'percentage', 'discountValue': 10,
    })
    monkeypatch.setattr(checkout.time, 'time', lambda: 2000000000)
    with pytest.raises(checkout.CheckoutError, match='kedaluwarsa'):
        buy(voucher_code=code)
    assert stock(ref) == [(1, 0), (1, 0)]


def test_voucher_quota_released_on_expiry_and_consumed_on_payment(shop):
    ref, buy, _ = shop
    ref.update({'variants': [
        {'sku': sku, 'size': sku, 'color': 'blue', 'stock': 3, 'reserved': 0}
        for sku in 'SM'
    ]})
    code = uuid.uuid4().hex.upper()
    voucher_ref = db.collection('vouchers').document(code)
    voucher_ref.set({'isActive': True, 'discountType': 'percentage',
                     'discountValue': 10, 'expiresAt': 4102444800000,
                     'usageLimit': 1, 'reservedCount': 0, 'redeemedCount': 0})

    first = buy('S', voucher_code=code)
    assert voucher_ref.get().get('reservedCount') == 1
    with pytest.raises(checkout.CheckoutError, match='Kuota voucher habis'):
        buy('S', voucher_code=code)
    ledger.apply_webhook(first['order_id'], first['order_id'], 'expire', first['total'])
    assert voucher_ref.get().get('reservedCount') == 0

    second = buy('S', voucher_code=code)
    ledger.apply_webhook(second['order_id'], second['order_id'], 'settlement', second['total'])
    ledger.apply_webhook(second['order_id'], second['order_id'], 'settlement', second['total'])
    final = voucher_ref.get().to_dict()
    assert (final['reservedCount'], final['redeemedCount']) == (0, 1)
    with pytest.raises(checkout.CheckoutError, match='Kuota voucher habis'):
        buy('S', voucher_code=code)


def test_voucher_quota_allows_one_concurrent_checkout(shop):
    ref, buy, _ = shop
    ref.update({'variants': [
        {'sku': sku, 'size': sku, 'color': 'blue', 'stock': 3, 'reserved': 0}
        for sku in 'SM'
    ]})
    code = uuid.uuid4().hex.upper()
    voucher_ref = db.collection('vouchers').document(code)
    voucher_ref.set({'isActive': True, 'discountType': 'fixed',
                     'discountValue': 1000, 'expiresAt': 4102444800000,
                     'usageLimit': 1, 'reservedCount': 0, 'redeemedCount': 0})

    def attempt(_):
        try:
            return buy('S', voucher_code=code)
        except checkout.CheckoutError:
            return None

    with ThreadPoolExecutor(2) as pool:
        results = list(pool.map(attempt, range(2)))
    assert sum(result is not None for result in results) == 1
    assert voucher_ref.get().get('reservedCount') == 1
    assert stock(ref)[0] == (3, 1)


@pytest.mark.parametrize('quota', [0, -1, True, 1.5])
def test_invalid_voucher_quota_cannot_reserve_stock(shop, quota):
    ref, buy, _ = shop
    code = uuid.uuid4().hex.upper()
    db.collection('vouchers').document(code).set({
        'isActive': True, 'discountType': 'fixed', 'discountValue': 1000,
        'expiresAt': 4102444800000, 'usageLimit': quota,
    })
    with pytest.raises(checkout.CheckoutError, match='Kuota voucher tidak valid'):
        buy(voucher_code=code)
    assert stock(ref) == [(1, 0), (1, 0)]


def test_preorder_days_are_kept_on_the_order(shop):
    ref,buy,_=shop
    ready=db.collection('orders').document(buy('S')['order_id']).get().to_dict()
    assert 'preorder' not in ready and 'preorder_days' not in ready['items'][0]
    ref.update({'preorderDays':14})
    order=db.collection('orders').document(buy('M')['order_id']).get().to_dict()
    assert (order['preorder'],order['preorder_days'],order['items'][0]['preorder_days'])==(True,14,14)


def test_duplicate(shop):
    ref,buy,_=shop
    with pytest.raises(InsufficientStockError):
        buy('SS')
    assert stock(ref)==[(1,0),(1,0)]


@pytest.mark.parametrize('status',['settlement','expire'])
def test_terminal(shop,status):
    ref,buy,_=shop
    result=buy()
    assert stock(ref)==[(1,1),(1,1)]
    oid=result['order_id']
    for _ in range(2):
        ledger.apply_webhook(oid,oid,status,215000)
    assert stock(ref)==[(0 if status=='settlement' else 1,0)]*2
    assert ref.get().to_dict().get('soldCount',0)==(2 if status=='settlement' else 0)


@pytest.mark.parametrize("iteration", range(3))
def test_race(shop,iteration):
    ref,buy,_=shop
    def attempt(_):
        try:
            buy('S')
            return True
        except InsufficientStockError:
            return False
    with ThreadPoolExecutor(2) as pool:
        assert sum(pool.map(attempt,range(2)))==1
    assert stock(ref)==[(1,1),(1,0)]


@pytest.mark.parametrize('qty',[0, -1, True, 1.5, '1'])
def test_invalid_qty(qty):
    with pytest.raises(checkout.CheckoutError):
        checkout.normalize([{'productId':'p', 'sku':'s', 'quantity':qty}])


def test_quote_guards(shop):
    ref,buy,rates=shop
    items=[{'productId':ref.id, 'sku':'S', 'quantity':1}]
    for district,price in [('B',15000),('A',1)]:
        with pytest.raises(checkout.CheckoutError):
            checkout.run_checkout('u',items,shipping,{**rate,'price':price},district)
    ref.update({'isActive':False})
    with pytest.raises(checkout.CheckoutError):
        buy()
    assert stock(ref)==[(1,0),(1,0)]


def test_repeat_request(shop):
    ref,buy,rates=shop
    key=uuid.uuid4().hex
    order=buy(request_id=key)
    with pytest.raises(checkout.CheckoutError):
        buy(request_id=key)
    db.collection('orders').document(order['order_id']).update({'payment.snap_token':'abc'})
    assert buy(request_id=key)['snap_token']=='abc'
    with pytest.raises(checkout.CheckoutError):
        buy('S',request_id=key)
    assert rates.call_count==1


def test_expiry_and_late_payment(shop):
    ref,buy,_=shop
    oid=buy()['order_id']
    ledger.expire_order(oid)
    assert stock(ref)==[(1,1),(1,1)]
    db.collection('orders').document(oid).update({'reservation_expires_at':1})
    ledger.expire_order(oid)
    ledger.expire_order(oid)
    ledger.apply_webhook(oid,oid,'settlement','215000.00')
    assert db.collection('payment_reconciliation').document(oid).get().exists
    assert stock(ref)==[(1,0),(1,0)]


def test_amount_and_stats(shop):
    ref,buy,_=shop
    oid=buy()['order_id']
    order=db.collection('orders').document(oid)
    with pytest.raises(ledger.PaymentMismatch):
        ledger.apply_webhook(oid,oid,'settlement',1)
    assert stock(ref)==[(1,1),(1,1)]
    ledger.apply_webhook(oid,oid,'pending',215000)
    ledger.apply_webhook(oid,oid,'settlement',215000)
    data=order.get().to_dict()
    stats=db.collection('daily_stats').document(data['createdAt'].date().isoformat())
    before=stats.get().to_dict() or {}
    for _ in range(2):
        apply_paid_order_stats(oid)
    assert stats.get().get('gmv')==before.get('gmv',0)+215000
    assert stats.get().get('orders_count')==before.get('orders_count',0)+1


def test_handlers(shop, monkeypatch):
    import main
    from types import SimpleNamespace
    monkeypatch.setenv('FUNCTIONS_EMULATOR','true')
    ref,_,rates=shop
    payload={'items':[{'productId':ref.id,'sku':s,'quantity':1} for s in 'SM'],
             'requestId':uuid.uuid4().hex,'destination_district_id':'A',
             'shipping':shipping,'courier':rate}
    req=SimpleNamespace(auth=SimpleNamespace(uid='customer'),data=payload)
    assert unwrap(main.calculate_shipping)(req)['couriers']==[rate]
    order=unwrap(main.checkout_payment)(req)
    assert unwrap(main.checkout_payment)(req)==order
    oid=order['orderId']
    assert order['snap_token']=='MOCK-SNAP-'+oid
    assert all(sum(i['weight']*i['quantity'] for i in c.args[1])==1200 for c in rates.call_args_list)
    body={'order_id':oid,'transaction_id':uuid.uuid4().hex,'gross_amount':'215000.00',
          'transaction_status':'capture','fraud_status':'challenge'}
    event=Mock()
    event.get_json.return_value=body
    webhook=unwrap(main.midtrans_webhook)
    assert webhook(event).status_code==409
    assert stock(ref)==[(1,1)]*2
    body['fraud_status']='accept'
    with monkeypatch.context() as m:
        m.setattr(main,'apply_verified',Mock(side_effect=RuntimeError('offline')))
        assert webhook(event).status_code==503
    assert webhook(event).status_code==200
    assert webhook(event).status_code==200
    assert stock(ref)==[(0,0)]*2
    monkeypatch.delenv('FUNCTIONS_EMULATOR')
    assert webhook(event).status_code==503


def test_scheduler(shop):
    import main
    ref,buy,_=shop
    oid=buy()['order_id']
    db.collection('orders').document(oid).update({'reservation_expires_at':1})
    unwrap(main.release_expired_reservations)(None)
    assert stock(ref)==[(1,0)]*2


def test_scheduler_asks_provider_before_release(shop,monkeypatch):
    import main
    from services import payment_recovery
    ref,buy,_=shop
    paid,pending=(buy(s)['order_id'] for s in 'SM')
    for oid in (paid,pending):
        db.collection('orders').document(oid).update({'reservation_expires_at':1})
    answers={paid:{'order_id':paid,'transaction_id':'trx-'+paid,'transaction_status':'settlement',
                   'gross_amount':'115000.00'},
             pending:{'order_id':pending,'transaction_id':'trx-'+pending,'transaction_status':'pending',
                      'gross_amount':'115000.00'}}
    monkeypatch.setattr(payment_recovery.midtrans,'IS_MOCK',False)
    monkeypatch.setattr(payment_recovery.midtrans,'order_payment_status',lambda oid:answers.get(oid))
    unwrap(main.release_expired_reservations)(None)
    # The missed payment is applied, and the open payment keeps its stock.
    assert db.collection('orders').document(paid).get().get('payment.status')=='paid'
    held=db.collection('orders').document(pending).get()
    assert held.get('payment.status')=='pending'
    assert held.get('reservation_expires_at')>time.time()
    assert db.collection('payment_reconciliation').document(pending).get().get('reason')=='payment_pending'
    assert stock(ref)==[(0,0),(1,1)]

    answers[pending]=None
    db.collection('orders').document(pending).update({'reservation_expires_at':1})
    unwrap(main.release_expired_reservations)(None)
    assert db.collection('orders').document(pending).get().get('payment.status')=='expired'
    assert stock(ref)==[(0,0),(1,0)]


def test_timeout(shop,monkeypatch):
    import main
    from types import SimpleNamespace
    monkeypatch.setenv('FUNCTIONS_EMULATOR','true')
    ref,_,_=shop
    payload={'items':[{'productId':ref.id,'sku':'M','quantity':1}],
             'requestId':uuid.uuid4().hex,'destination_district_id':'A',
             'shipping':shipping,'courier':rate}
    req=SimpleNamespace(auth=SimpleNamespace(uid='customer'),data=payload)
    create=Mock(side_effect=TimeoutError())
    monkeypatch.setattr(main.midtrans,'create_snap_transaction',create)
    for _ in range(2):
        with pytest.raises(main.https_fn.HttpsError):
            unwrap(main.checkout_payment)(req)
    create.assert_called_once()
    oid=create.call_args.kwargs['order_id']
    assert db.collection('payment_reconciliation').document(oid).get().exists
    assert stock(ref)==[(1,0),(1,1)]


def test_rejected_snap_retries_same_order(shop,monkeypatch):
    import main
    from types import SimpleNamespace
    monkeypatch.setenv('FUNCTIONS_EMULATOR','true')
    ref,_,_=shop
    payload={'items':[{'productId':ref.id,'sku':'M','quantity':1}],
             'requestId':uuid.uuid4().hex,'destination_district_id':'A',
             'shipping':shipping,'courier':rate,'paymentChannel':'bca_va'}
    req=SimpleNamespace(auth=SimpleNamespace(uid='customer'),data=payload)
    rejected=Mock(side_effect=main.midtrans.SnapRejected(400,['Payment channel is not activated']))
    monkeypatch.setattr(main.midtrans,'charge',rejected)
    with pytest.raises(main.https_fn.HttpsError) as error:
        unwrap(main.checkout_payment)(req)
    assert error.value.details['reason']=='PAYMENT_CHANNEL_REJECTED'
    oid=rejected.call_args.args[0]
    order=db.collection('orders').document(oid)
    assert order.get().get('payment.snap_rejected') is True
    assert not db.collection('payment_reconciliation').document(oid).get().exists

    # Another channel pays for the same order and the same reserved stock.
    created=Mock(return_value={'transaction_id':'trx-1','order_id':oid,'payment_type':'bank_transfer',
                               'va_numbers':[{'bank':'bni','va_number':'8881234'}]})
    monkeypatch.setattr(main.midtrans,'charge',created)
    req.data={**payload,'paymentChannel':'bni_va'}
    expected={'orderId':oid,'snap_token':None,'channel':'bni_va'}
    assert unwrap(main.checkout_payment)(req)==expected
    assert created.call_args.args[:3]==(oid,'bni_va',order.get().get('financials.total'))
    data=order.get().to_dict()['payment']
    assert data['instructions']['va_number']=='8881234' and data['channel']=='bni_va'
    assert 'snap_rejected' not in data and 'snap_token' not in data
    assert stock(ref)==[(1,0),(1,1)]
    assert unwrap(main.checkout_payment)(req)==expected
    created.assert_called_once()


def test_rejected_snap_not_retried_near_expiry(shop):
    ref,buy,_=shop
    key=uuid.uuid4().hex
    oid=buy(request_id=key)['order_id']
    db.collection('orders').document(oid).update({'payment.snap_rejected':True,
                                                  'reservation_expires_at':time.time()+60})
    with pytest.raises(checkout.CheckoutError):
        buy(request_id=key)


@pytest.mark.parametrize("iteration", range(3))
def test_payment_expiry_race(shop,iteration):
    ref,buy,_=shop
    oid=buy()['order_id']
    order=db.collection('orders').document(oid)
    order.update({'reservation_expires_at':1})
    with ThreadPoolExecutor(2) as pool:
        release=pool.submit(ledger.expire_order,oid)
        payment=pool.submit(ledger.apply_webhook,oid,oid,'settlement',215000)
        release.result()
        payment.result()
    if order.get().get('payment.status')=='paid':
        assert stock(ref)==[(0,0)]*2
    else:
        assert order.get().get('payment.status')=='expired'
        assert stock(ref)==[(1,0)]*2
        assert db.collection('payment_reconciliation').document(oid).get().exists


def test_changed_total(shop):
    ref,buy,_=shop
    with pytest.raises(checkout.CheckoutError,match='Total berubah'):
        buy(expected_total=210000)
    assert stock(ref)==[(1,0)]*2


def test_biteship_contract(shop,monkeypatch):
    ref,buy,_=shop
    from adapters import biteship
    # Exercise the real serializer while blocking transport.
    items=checkout.shipment_items([{'productId':ref.id,'sku':'S','quantity':2}])
    post=Mock()
    post.return_value.json.return_value={'pricing':[rate]}
    monkeypatch.setattr(biteship.requests,'post',post)
    monkeypatch.setattr(biteship,'IS_MOCK',False)
    assert original_rates('AREA',items)==[rate]
    payload=post.call_args.kwargs['json']
    assert payload['origin_area_id'] and payload['destination_area_id']=='AREA'
    assert payload['items']==[{'name':'Baju','value':100000,'weight':600,'quantity':2}]


def test_paid_order_attribution_counts_once(shop):
    from services.attribution import record_order_attribution
    _, buy, _ = shop
    oid = buy()['order_id']
    order = db.collection('orders').document(oid)
    now_ms = int(time.time() * 1000)
    touch = {'utmSource': 'instagram', 'utmCampaign': 'Tes Atribusi', 'at': now_ms - 1000}
    assert record_order_attribution(db, oid, touch, now_ms)['campaign'] == 'tes-atribusi'
    # A retry of the same checkout keeps the first touch.
    assert record_order_attribution(db, oid, {**touch, 'utmCampaign': 'lain'}, now_ms) is None
    ledger.apply_webhook(oid, oid, 'settlement', 215000)
    day = db.collection('zarqa_attribution_daily').document(order.get().to_dict()['createdAt'].date().isoformat())
    before = day.get().to_dict() or {}
    for _ in range(2):
        apply_paid_order_stats(oid)
    after = day.get().to_dict()
    assert after['campaigns']['tes-atribusi']['orders'] == before.get('campaigns', {}).get('tes-atribusi', {}).get('orders', 0) + 1
    assert after['channels']['social']['revenue'] == before.get('channels', {}).get('social', {}).get('revenue', 0) + 215000
def test_visit_events_count_once_per_session_day():
    from services import visit_analytics as va
    now = 1_900_000_000
    date = va.utc_date(now)
    day = db.collection('zarqa_traffic_daily').document(date)
    session = 'visit-test-session-0001'
    body = {'session': session, 'referrer': 'www.google.com',
            'events': [{'type': 'visit'}, {'type': 'product_view', 'productId': 'PV1'}]}
    try:
        assert va.record_events(db, body, now=now) > 0
        assert va.record_events(db, body, now=now + 5) == 0
        va.record_events(db, {'session': 'visit-test-session-0002', 'events': [{'type': 'visit'}]}, now=now)
        data = day.get().to_dict()
        assert data['sessions'] == 2 and data['product_views'] == 1
        assert data['sources'] == {'search': 1, 'direct': 1}
        assert day.collection('products').document('PV1').get().to_dict()['views'] == 1
    finally:
        day.collection('products').document('PV1').delete()
        day.delete()
        for s in (session, 'visit-test-session-0002'):
            db.collection('zarqa_visit_sessions').document(f'{date}_{s}').delete()


def test_flash_sale_price_claims_and_returns_quota(shop):
    import datetime
    ref, buy, _ = shop
    now = datetime.datetime.now(datetime.timezone.utc)
    ref.update({'variants': [{'sku': sku, 'size': sku, 'color': 'blue', 'stock': 5, 'reserved': 0} for sku in 'SM'],
                'flashSale': {'id': 'fs-test-1', 'price': 80000, 'startsAt': now - datetime.timedelta(hours=1),
                              'endsAt': now + datetime.timedelta(hours=1), 'quota': 2, 'sold': 0}})
    # Two units fit the quota at the flash price.
    first = buy('SM')
    assert first['total'] == 2 * 80000 + 15000
    order = db.collection('orders').document(first['order_id']).get().to_dict()
    assert [i.get('flash_sale_id') for i in order['items']] == ['fs-test-1', 'fs-test-1']
    assert order['items'][0]['regular_price'] == 100000
    assert ref.get().get('flashSale')['sold'] == 2
    # Quota used up: the regular price applies.
    second = buy('S')
    assert second['total'] == 100000 + 15000
    # An expired order gives its flash quota back; a paid one keeps it.
    ledger.apply_webhook(first['order_id'], first['order_id'], 'expire', first['total'])
    assert ref.get().get('flashSale')['sold'] == 0
    ledger.apply_webhook(second['order_id'], second['order_id'], 'expire', second['total'])
    assert ref.get().get('flashSale')['sold'] == 0
    third = buy('S')
    assert third['total'] == 80000 + 15000
    ledger.apply_webhook(third['order_id'], third['order_id'], 'settlement', third['total'])
    assert ref.get().get('flashSale')['sold'] == 1


def test_variant_flash_sale_and_shop_discount(shop):
    import datetime
    ref, buy, _ = shop
    now = datetime.datetime.now(datetime.timezone.utc)
    window = {'startsAt': now - datetime.timedelta(hours=1), 'endsAt': now + datetime.timedelta(hours=1)}
    ref.update({'variants': [{'sku': sku, 'size': sku, 'color': 'blue', 'stock': 5, 'reserved': 0} for sku in 'SML'],
                'flashSale': {'id': 'fs-var-1', 'price': 70000, **window, 'quota': 1, 'sold': 0,
                              'variantPrices': {'M': 70000}, 'variantQuotas': {'M': 1}, 'variantSold': {}},
                'promo': {'id': 'pd-var-1', 'name': 'Diskon', **window, 'prices': {'S': 90000, 'M': 95000}}})
    first = buy('SML')
    assert first['total'] == 90000 + 70000 + 100000 + 15000
    order = db.collection('orders').document(first['order_id']).get().to_dict()
    assert {i['sku']: (i.get('flash_sale_id'), i.get('promo_id'), i.get('regular_price')) for i in order['items']} == {
        'S': (None, 'pd-var-1', 100000), 'M': ('fs-var-1', None, 100000), 'L': (None, None, None)}
    assert ref.get().get('flashSale')['variantSold'] == {'M': 1}
    # This variant's quota is gone, so the shop discount takes over.
    assert buy('M')['total'] == 95000 + 15000
    ledger.apply_webhook(first['order_id'], first['order_id'], 'expire', first['total'])
    flash = ref.get().get('flashSale')
    assert (flash['sold'], flash['variantSold']) == (0, {'M': 0})
    assert buy('M')['total'] == 70000 + 15000


def test_voucher_for_one_variant(shop):
    ref, buy, _ = shop
    code, voucher = _voucher(scope=[{'productId': ref.id, 'name': 'Baju', 'skus': ['M']}], minSpend=100000)
    with pytest.raises(checkout.CheckoutError):
        buy('S', voucher_code=code)
    assert stock(ref) == [(1, 0), (1, 0)]
    assert buy('SM', voucher_code=code)['total'] == 200000 - 10000 + 15000
    voucher.delete()


def test_add_on_deal_prices(shop):
    ref, _, _ = shop
    other = db.collection('products').document()
    other.set({'isActive': True, 'name': 'Kerudung', 'price': 50000, 'weight_grams': 200,
               'variants': [{'sku': sku, 'size': 'All', 'color': sku, 'stock': 5, 'reserved': 0} for sku in 'KP']})
    deal = db.collection('zarqa_bundles').document()
    deal.set({'isActive': True, 'kind': 'addon', 'title': 'Kombo', 'productIds': [ref.id, other.id], 'maxAddons': 1,
              'addonPrices': {other.id: {'K': 30000}}})
    try:
        items = [{'productId': ref.id, 'quantity': 1, 'sku': 'S'}, {'productId': other.id, 'quantity': 2, 'sku': 'K'},
                 {'productId': other.id, 'quantity': 1, 'sku': 'P'}]
        result = checkout.run_checkout('u', items, shipping, rate, 'A')
        assert result['bundle_discount'] == 20000
        assert result['total'] == 100000 + 3 * 50000 - 20000 + 15000
        assert sum(i['price'] * i['quantity'] for i in checkout.snap_items(result)) == result['total']
    finally:
        deal.delete()


def test_flash_sale_outside_its_window_is_ignored(shop):
    import datetime
    ref, buy, _ = shop
    now = datetime.datetime.now(datetime.timezone.utc)
    ref.update({'flashSale': {'id': 'fs-later', 'price': 80000, 'startsAt': now + datetime.timedelta(hours=1),
                              'endsAt': now + datetime.timedelta(hours=2), 'quota': 5, 'sold': 0}})
    assert buy('S')['total'] == 100000 + 15000
    assert ref.get().get('flashSale')['sold'] == 0


def test_bundle_saving_applies_per_complete_set(shop):
    ref, _, _ = shop
    other = db.collection('products').document()
    other.set({'isActive': True, 'name': 'Kerudung', 'price': 50000, 'weight_grams': 200,
               'variants': [{'sku': 'K', 'size': 'All', 'color': 'Hitam', 'stock': 5, 'reserved': 0}]})
    bundle = db.collection('zarqa_bundles').document()
    bundle.set({'isActive': True, 'title': 'Gamis + kerudung', 'productIds': [ref.id, other.id], 'discountPerSet': 20000})
    try:
        items = [{'productId': ref.id, 'quantity': 1, 'sku': 'S'}, {'productId': other.id, 'quantity': 2, 'sku': 'K'}]
        result = checkout.run_checkout('u', items, shipping, rate, 'A')
        assert result['bundle_discount'] == 20000
        assert result['total'] == 100000 + 2 * 50000 + 15000 - 20000
        lines = checkout.snap_items(result)
        assert {'id': 'Paket hemat', 'name': 'Paket hemat', 'quantity': 1, 'price': -20000} in lines
        order = db.collection('orders').document(result['order_id']).get().to_dict()
        assert order['financials']['bundle_discount'] == 20000 and order['bundles'][0]['sets'] == 1
    finally:
        bundle.delete()


def test_bundle_lowers_voucher_minimum_and_discount_base(shop):
    ref, _, _ = shop
    other = db.collection('products').document()
    other.set({'isActive': True, 'name': 'Kerudung', 'price': 50000, 'weight_grams': 200,
               'variants': [{'sku': 'K', 'size': 'All', 'color': 'Hitam', 'stock': 2, 'reserved': 0}]})
    bundle = db.collection('zarqa_bundles').document()
    bundle.set({'isActive': True, 'title': 'Paket', 'productIds': [ref.id, other.id], 'discountPerSet': 20000})
    code = uuid.uuid4().hex.upper()
    voucher = db.collection('vouchers').document(code)
    voucher.set({'isActive': True, 'discountType': 'percentage', 'discountValue': 10,
                 'minSpend': 140000, 'expiresAt': 4102444800000})
    items = [{'productId': ref.id, 'quantity': 1, 'sku': 'S'},
             {'productId': other.id, 'quantity': 1, 'sku': 'K'}]
    try:
        with pytest.raises(checkout.CheckoutError, match='minimum voucher'):
            checkout.run_checkout('u', items, shipping, rate, 'A', voucher_code=code)
        assert stock(ref) == [(1, 0), (1, 0)]
        voucher.update({'minSpend': 130000})
        result = checkout.run_checkout('u', items, shipping, rate, 'A', voucher_code=code)
        assert result['bundle_discount'] == 20000
        assert result['total'] == 132000  # (150000 - 20000) less 10%, plus 15000 shipping
    finally:
        bundle.delete()
        voucher.delete()


def test_points_redeem_refund_and_earn(shop):
    from services import loyalty
    ref, buy, _ = shop
    uid = 'u'
    settings = loyalty.settings_ref(db)
    account = loyalty.account_ref(db, uid)
    settings.set({'enabled': True})
    account.set({'balance': 60000})
    try:
        with pytest.raises(checkout.CheckoutError, match='Poin'):
            buy(points=150000)
        result = buy(points=50000)
        assert result['total'] == 200000 + 15000 - 50000
        assert {'id': 'Poin', 'name': 'Poin', 'quantity': 1, 'price': -50000} in checkout.snap_items(result)
        oid = result['order_id']
        assert account.get().to_dict()['balance'] == 10000
        db.collection('orders').document(oid).update({'reservation_expires_at': 1})
        ledger.expire_order(oid)
        ledger.expire_order(oid)
        assert account.get().to_dict()['balance'] == 60000
        order = {'userId': uid, 'status': 'completed', 'financials': {'total': 165000, 'shipping_fee': 15000}}
        assert loyalty.earn_for_order(db, 'EARN-TEST', {'status': 'delivered'}, order) == 150
        assert loyalty.earn_for_order(db, 'EARN-TEST', {'status': 'delivered'}, order) == 0
        assert account.get().to_dict()['balance'] == 60150
    finally:
        settings.delete()
        for d in account.collection('ledger').stream():
            d.reference.delete()
        account.delete()


def test_points_cannot_take_goods_below_cost(shop):
    from services import loyalty
    ref, buy, _ = shop
    settings = loyalty.settings_ref(db)
    account = loyalty.account_ref(db, 'u')
    ref.collection('costs').document('current').set({'base_hpp': 90000})
    settings.set({'enabled': True})
    account.set({'balance': 60000})
    try:
        with pytest.raises(checkout.CheckoutError, match='Kurangi poin'):
            buy('S', points=20000)
        assert account.get().to_dict()['balance'] == 60000
        assert buy('S', points=10000)['total'] == 100000 - 10000 + 15000
    finally:
        settings.delete()
        for d in account.collection('ledger').stream():
            d.reference.delete()
        account.delete()


def test_purchase_limit_counts_every_variant_of_a_product(shop):
    ref, buy, _ = shop
    ref.update({'maxPerOrder': 1, 'variants': [{'sku': sku, 'size': sku, 'color': 'blue', 'stock': 5, 'reserved': 0} for sku in 'SM']})
    with pytest.raises(checkout.CheckoutError, match='Maksimal 1 barang per pesanan untuk Baju'):
        buy('SM')
    assert stock(ref) == [(5, 0), (5, 0)]
    assert buy('S')['total'] == 100000 + 15000
    ref.update({'maxPerOrder': 'banyak'})
    assert buy('SM')['total'] == 2 * 100000 + 15000


def test_buyer_limit_counts_earlier_orders_until_cancelled(shop):
    ref, buy, _ = shop
    ref.update({'maxPerBuyer': 2, 'variants': [{'sku': sku, 'size': sku, 'color': 'blue', 'stock': 5, 'reserved': 0} for sku in 'SM']})
    first = buy('S')
    with pytest.raises(checkout.CheckoutError, match='Anda masih bisa membeli 1'):
        buy('SM')
    second = buy('M')
    with pytest.raises(checkout.CheckoutError, match='sudah mencapai batas 2 barang per pembeli untuk Baju'):
        buy('S')
    assert stock(ref) == [(5, 1), (5, 1)]
    # A cancelled order frees its units for the buyer.
    db.collection('orders').document(first['order_id']).update({'status': 'cancelled'})
    assert buy('S')['order_id'] not in (first['order_id'], second['order_id'])


def test_flash_sale_units_do_not_count_toward_bundles(shop):
    import datetime
    ref, _, _ = shop
    now = datetime.datetime.now(datetime.timezone.utc)
    ref.update({'flashSale': {'id': 'fs-bundle', 'price': 80000, 'startsAt': now - datetime.timedelta(hours=1),
                              'endsAt': now + datetime.timedelta(hours=1), 'quota': 5, 'sold': 0}})
    other = db.collection('products').document()
    other.set({'isActive': True, 'name': 'Kerudung', 'price': 50000, 'weight_grams': 200,
               'variants': [{'sku': 'K', 'size': 'All', 'color': 'Hitam', 'stock': 5, 'reserved': 0}]})
    bundle = db.collection('zarqa_bundles').document()
    bundle.set({'isActive': True, 'title': 'Paket', 'productIds': [ref.id, other.id], 'discountPerSet': 20000})
    try:
        items = [{'productId': ref.id, 'quantity': 1, 'sku': 'S'}, {'productId': other.id, 'quantity': 1, 'sku': 'K'}]
        result = checkout.run_checkout('u', items, shipping, rate, 'A')
        assert result['bundle_discount'] == 0
        assert result['total'] == 80000 + 50000 + 15000
    finally:
        bundle.delete()


def test_voucher_cannot_take_goods_below_cost(shop):
    ref, buy, _ = shop
    ref.collection('costs').document('current').set({'base_hpp': 90000})
    code = uuid.uuid4().hex.upper()
    voucher = db.collection('vouchers').document(code)
    voucher.set({'isActive': True, 'discountType': 'percentage', 'discountValue': 20, 'expiresAt': 4102444800000})
    try:
        with pytest.raises(checkout.CheckoutError, match='Hapus voucher'):
            buy('S', voucher_code=code)
        assert stock(ref) == [(1, 0), (1, 0)]
        voucher.update({'discountValue': 10})  # 100000 - 10000 still covers the 90000 cost
        assert buy('S', voucher_code=code)['total'] == 90000 + 15000
    finally:
        voucher.delete()
        ref.collection('costs').document('current').delete()


def test_variant_price_sets_the_line_price_and_package_value(shop):
    ref, buy, rates = shop
    variants = ref.get().get('variants')
    variants[1]['price'] = 120000
    ref.update({'variants': variants})
    result = buy('SM')
    prices = {item['sku']: item['price_at_purchase'] for item in result['order_items']}
    assert prices == {'S': 100000, 'M': 120000}
    assert result['total'] == 100000 + 120000 + 15000
    assert sorted(p['value'] for p in rates.call_args.args[1]) == [100000, 120000]
    assert sum(i['price'] * i['quantity'] for i in checkout.snap_items(result)) == result['total']


def test_closed_earlier_attempt_cannot_cancel_but_can_pay(shop):
    ref,buy,_=shop
    oid=buy()['order_id']
    order=db.collection('orders').document(oid)
    order.update({'payment.provider_order_id':oid+'-2','payment.previous_provider_order_ids':[oid]})
    # Closing the first bill sends Midtrans's expiry notice: the order stays open.
    ledger.apply_webhook(oid,'trx-old-'+oid,'expire','215000.00',oid)
    assert order.get().get('payment.status')=='pending'
    assert stock(ref)==[(1,1),(1,1)]
    with pytest.raises(ledger.PaymentMismatch):
        ledger.apply_webhook(oid,'trx-x-'+oid,'settlement','215000.00',oid+'-9')
    # Money that still reached the first bill pays the order.
    ledger.apply_webhook(oid,'trx-old-paid-'+oid,'settlement','215000.00',oid)
    assert order.get().get('payment.status')=='paid'
    assert stock(ref)==[(0,0),(0,0)]


def test_buyer_cancel_releases_and_keeps_the_reason(shop):
    ref,buy,_=shop
    oid=buy()['order_id']
    ledger.cancel_by_buyer(oid,'change_address')
    ledger.cancel_by_buyer(oid,'change_address')
    saved=db.collection('orders').document(oid).get().to_dict()
    assert saved['status']=='cancelled' and saved['cancellation']['reason']=='change_address'
    assert stock(ref)==[(1,0),(1,0)]
    ledger.apply_webhook(oid,'trx-late','settlement','215000.00')
    assert db.collection('payment_reconciliation').document('trx-late').get().exists
