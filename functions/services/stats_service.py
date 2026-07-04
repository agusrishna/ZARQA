"""Distributed aggregation: rolls a newly-paid order into daily_stats /
daily_stats_financials instead of ever running a mass query over `orders`.
"""
import datetime

from google.cloud import firestore

from shared.firestore_client import db


def _date_id(order_data: dict) -> str:
    created_at = order_data.get('createdAt')
    if hasattr(created_at, 'date'):
        return created_at.date().isoformat()
    return datetime.datetime.now(datetime.timezone.utc).date().isoformat()


def apply_paid_order_stats(order_id: str, order_data: dict) -> None:
    date_id = _date_id(order_data)
    items_qty = sum(item['quantity'] for item in order_data.get('items', []))
    total = order_data.get('financials', {}).get('total', 0)

    db.collection('daily_stats').document(date_id).set({
        'date': date_id,
        'gmv': firestore.Increment(total),
        'orders_count': firestore.Increment(1),
        'items_sold': firestore.Increment(items_qty),
        'updatedAt': firestore.SERVER_TIMESTAMP,
    }, merge=True)

    internal_snap = db.collection('orders').document(order_id).collection('internal').document('financials').get()
    if internal_snap.exists:
        internal = internal_snap.to_dict()
        db.collection('daily_stats_financials').document(date_id).set({
            'date': date_id,
            'net_profit': firestore.Increment(internal.get('net_profit', 0)),
            'total_hpp': firestore.Increment(internal.get('hpp_at_purchase_total', 0)),
            'updatedAt': firestore.SERVER_TIMESTAMP,
        }, merge=True)
