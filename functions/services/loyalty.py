"""Loyalty points: earned on completed orders, spent as a checkout discount.

zarqa_settings/loyalty holds the owner's rules; the feature is off until the
owner turns it on. zarqa_loyalty/{uid} keeps the balance and
zarqa_loyalty/{uid}/ledger/{id} every change, with fixed ids per order so a
retry changes nothing twice.

- Spend: checkout validates the points inside its transaction and takes them
  off the balance; a cancelled or expired order gives them back.
- Earn: when an order becomes completed, floor(goods paid / earnPer) points,
  where goods paid excludes shipping and every discount.
- Expire: a balance with no earning or spending for expiryMonths is cleared.
"""
import datetime

from google.cloud import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

DEFAULTS = {'enabled': False, 'earnPer': 1000, 'pointValue': 1, 'maxRedeemPercent': 50, 'expiryMonths': 12}
LIMITS = {'earnPer': (100, 1_000_000), 'pointValue': (1, 10_000), 'maxRedeemPercent': (1, 100), 'expiryMonths': (1, 60)}


class LoyaltyError(ValueError):
    pass


def clean_settings(data):
    out = dict(DEFAULTS)
    if isinstance(data, dict):
        if isinstance(data.get('enabled'), bool):
            out['enabled'] = data['enabled']
        for key, (low, high) in LIMITS.items():
            value = data.get(key)
            if type(value) is int and low <= value <= high:
                out[key] = value
    return out


def settings_ref(db):
    return db.collection('zarqa_settings').document('loyalty')


def account_ref(db, uid):
    return db.collection('zarqa_loyalty').document(uid)


def points_value(points, settings):
    return points * settings['pointValue']


def redeem_limit(balance, goods, settings):
    """Most points usable on goods worth `goods` (after other discounts)."""
    if not settings['enabled'] or balance <= 0 or goods <= 0:
        return 0
    cap_value = goods * settings['maxRedeemPercent'] // 100
    return min(balance, cap_value // settings['pointValue'])


def earned_points(goods_paid, settings):
    return max(0, goods_paid) // settings['earnPer'] if settings['enabled'] else 0


def read_redeem(db, transaction, uid, points, goods):
    """Read phase of checkout: (points, rupiah value) or LoyaltyError."""
    if points in (None, 0):
        return 0, 0
    if type(points) is not int or points < 0:
        raise LoyaltyError('Jumlah poin tidak valid')
    settings_snap = settings_ref(db).get(transaction=transaction)
    settings = clean_settings(settings_snap.to_dict() if settings_snap.exists else None)
    if not settings['enabled']:
        raise LoyaltyError('Poin belum dapat dipakai')
    account = account_ref(db, uid).get(transaction=transaction)
    balance = (account.to_dict() or {}).get('balance', 0) if account.exists else 0
    if type(balance) is not int or points > redeem_limit(balance, goods, settings):
        raise LoyaltyError('Poin melebihi saldo atau batas pemakaian. Periksa kembali.')
    return points, points_value(points, settings)


def points_below_cost(goods, points_value_rp, hpp_total):
    """True when points would take the goods (after bundles and the voucher) below cost.

    Products without a recorded cost (hpp_total 0) never trigger this.
    """
    return points_value_rp > 0 and hpp_total > 0 and goods - points_value_rp < hpp_total


def stage_redeem(db, transaction, uid, order_id, points, value):
    if not points:
        return
    now = firestore.SERVER_TIMESTAMP
    transaction.set(account_ref(db, uid), {'balance': firestore.Increment(-points), 'lastActivityAt': now, 'updatedAt': now}, merge=True)
    transaction.set(account_ref(db, uid).collection('ledger').document(f'redeem-{order_id}'),
                    {'delta': -points, 'value': value, 'reason': 'redeem', 'orderId': order_id, 'createdAt': now})


def stage_refund(db, transaction, order):
    """Release path of an unpaid order: give its points back."""
    loyalty = order.get('loyalty') if isinstance(order.get('loyalty'), dict) else {}
    points = loyalty.get('points')
    if type(points) is not int or points <= 0:
        return
    now = firestore.SERVER_TIMESTAMP
    ref = account_ref(db, order['userId'])
    transaction.set(ref, {'balance': firestore.Increment(points), 'updatedAt': now}, merge=True)
    transaction.set(ref.collection('ledger').document(f'refund-{order["id"]}'),
                    {'delta': points, 'reason': 'refund', 'orderId': order['id'], 'createdAt': now})


def goods_paid(order):
    f = order.get('financials') or {}
    total, shipping = f.get('total', 0), f.get('shipping_fee', 0)
    if type(shipping) is int:
        # What the buyer paid for shipping and COD handling, after a shipping voucher.
        shipping += f.get('cod_fee', 0) - f.get('shipping_discount', 0)
    return total - shipping if type(total) is int and type(shipping) is int else 0


def earn_for_order(db, order_id, before, after):
    """Credits points once when the order becomes completed."""
    if after.get('status') != 'completed' or before.get('status') == 'completed' or not after.get('userId'):
        return 0
    uid = after['userId']
    ledger = account_ref(db, uid).collection('ledger').document(f'earn-{order_id}')

    @firestore.transactional
    def run(transaction):
        if ledger.get(transaction=transaction).exists:
            return 0
        snap = settings_ref(db).get(transaction=transaction)
        settings = clean_settings(snap.to_dict() if snap.exists else None)
        refunded = (after.get('refund') or {}).get('amount', 0)
        points = earned_points(goods_paid(after) - refunded, settings)
        if not points:
            return 0
        now = firestore.SERVER_TIMESTAMP
        transaction.set(account_ref(db, uid), {'balance': firestore.Increment(points), 'lastActivityAt': now, 'updatedAt': now}, merge=True)
        transaction.set(ledger, {'delta': points, 'reason': 'earn', 'orderId': order_id, 'createdAt': now,
                                 **({'refunded': refunded} if refunded else {})})
        return points

    return run(db.transaction())


def take_back_for_refund(db, order_id, before, after):
    """Points earned on a completed order go back in proportion when it is refunded."""
    refund = after.get('refund') or {}
    if refund.get('status') != 'sent' or (before.get('refund') or {}).get('status') == 'sent' or not after.get('userId'):
        return 0
    account = account_ref(db, after['userId'])
    earned_ref = account.collection('ledger').document(f'earn-{order_id}')
    ledger = account.collection('ledger').document(f'return-{order_id}')

    @firestore.transactional
    def run(transaction):
        earned = (earned_ref.get(transaction=transaction).to_dict() or {})
        if not earned or ledger.get(transaction=transaction).exists:
            return 0
        goods = goods_paid(after)
        # Earned after the refund was decided: that amount was already left out.
        if earned.get('refunded') or goods <= 0:
            return 0
        balance = (account.get(transaction=transaction).to_dict() or {}).get('balance', 0)
        points = min(balance, earned['delta'], -(-earned['delta'] * refund['amount'] // goods))
        if points <= 0:
            return 0
        now = firestore.SERVER_TIMESTAMP
        transaction.set(account, {'balance': firestore.Increment(-points), 'updatedAt': now}, merge=True)
        transaction.set(ledger, {'delta': -points, 'reason': 'return', 'orderId': order_id, 'createdAt': now})
        return points

    return run(db.transaction())


def expire_inactive(db, now=None, max_accounts=500):
    """Clears balances with no activity for the configured months."""
    now = now or datetime.datetime.now(datetime.timezone.utc)
    snap = settings_ref(db).get()
    settings = clean_settings(snap.to_dict() if snap.exists else None)
    cutoff = now - datetime.timedelta(days=30 * settings['expiryMonths'])
    cleared = 0
    query = db.collection('zarqa_loyalty').where(filter=FieldFilter('lastActivityAt', '<', cutoff)).limit(max_accounts)
    for doc in query.stream():
        ref = doc.reference
        day = now.strftime('%Y%m%d')

        @firestore.transactional
        def run(transaction, ref=ref):
            current = ref.get(transaction=transaction).to_dict() or {}
            balance, last = current.get('balance', 0), current.get('lastActivityAt')
            if type(balance) is not int or balance <= 0 or last is None or last >= cutoff:
                return 0
            stamp = firestore.SERVER_TIMESTAMP
            transaction.update(ref, {'balance': 0, 'updatedAt': stamp})
            transaction.set(ref.collection('ledger').document(f'expire-{day}'),
                            {'delta': -balance, 'reason': 'expire', 'createdAt': stamp})
            return 1

        cleared += run(db.transaction())
    return cleared
