"""Recomputes a product's denormalized rating aggregate whenever a review is
created, mirroring the daily_stats aggregation pattern in stats_service.py.

The read-modify-write runs inside a Firestore transaction so two reviews
created concurrently cannot both read the same ratingCount and clobber each
other's contribution to the running average.
"""
from google.cloud import firestore

from shared.firestore_client import db


@firestore.transactional
def _apply_review_created(transaction, product_ref, rating: int) -> None:
    product_snap = product_ref.get(transaction=transaction)
    if not product_snap.exists:
        return

    data = product_snap.to_dict()
    prev_count = data.get('ratingCount', 0)
    prev_avg = data.get('ratingAvg', 0)

    next_count = prev_count + 1
    next_avg = ((prev_avg * prev_count) + rating) / next_count

    transaction.update(product_ref, {'ratingAvg': next_avg, 'ratingCount': next_count})


def apply_review_created(product_id: str, rating: int) -> None:
    product_ref = db.collection('products').document(product_id)
    _apply_review_created(db.transaction(), product_ref, rating)
