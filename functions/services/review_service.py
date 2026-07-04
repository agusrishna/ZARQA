"""Recomputes a product's denormalized rating aggregate whenever a review is
created, mirroring the daily_stats aggregation pattern in stats_service.py.
"""
from shared.firestore_client import db


def apply_review_created(product_id: str, rating: int) -> None:
    product_ref = db.collection('products').document(product_id)
    product_snap = product_ref.get()
    if not product_snap.exists:
        return

    data = product_snap.to_dict()
    prev_count = data.get('ratingCount', 0)
    prev_avg = data.get('ratingAvg', 0)

    next_count = prev_count + 1
    next_avg = ((prev_avg * prev_count) + rating) / next_count

    product_ref.update({'ratingAvg': next_avg, 'ratingCount': next_count})
