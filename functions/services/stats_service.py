"""Distributed aggregation: rolls a newly-paid order into daily_stats /
daily_stats_financials instead of ever running a mass query over `orders`.
"""
import datetime

from google.cloud import firestore

from shared.firestore_client import db
from shared.transactions import transact
from services.attribution import attribution_increments


def _date_id(order_data: dict) -> str:
    created_at = order_data.get('createdAt')
    if hasattr(created_at, 'date'):
        return created_at.date().isoformat()
    return datetime.datetime.now(datetime.timezone.utc).date().isoformat()


def apply_paid_order_stats(order_id: str) -> None:
    transact(_aggregate, order_id)


def _aggregate(transaction, order_id):
    ref = db.collection('orders').document(order_id)
    order_data = ref.get(transaction=transaction).to_dict()
    if not order_data or order_data.get('stats_applied') or order_data['payment']['status'] != 'paid':
        return
    internal_snap = ref.collection('internal').document('financials').get(transaction=transaction)
    transaction.update(ref, {'stats_applied': True})
    date_id = _date_id(order_data)
    items_qty = sum(item['quantity'] for item in order_data.get('items', []))
    total = order_data.get('financials', {}).get('total', 0)

    transaction.set(db.collection('daily_stats').document(date_id), {
        'date': date_id,
        'gmv': firestore.Increment(total),
        'orders_count': firestore.Increment(1),
        'items_sold': firestore.Increment(items_qty),
        'updatedAt': firestore.SERVER_TIMESTAMP,
    }, merge=True)

    transaction.set(db.collection('zarqa_attribution_daily').document(date_id), {
        'date': date_id,
        **attribution_increments(order_data, total, firestore.Increment),
        'updatedAt': firestore.SERVER_TIMESTAMP,
    }, merge=True)

    if internal_snap.exists:
        internal = internal_snap.to_dict()
        transaction.set(db.collection('daily_stats_financials').document(date_id), {
            'date': date_id,
            'net_profit': firestore.Increment(internal.get('net_profit', 0)),
            'total_hpp': firestore.Increment(internal.get('hpp_at_purchase_total', 0)),
            'updatedAt': firestore.SERVER_TIMESTAMP,
        }, merge=True)
