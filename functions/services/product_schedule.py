"""Shows products whose scheduled time has come."""
import datetime

from google.cloud import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

PRODUCTS_PER_RUN = 100


def publish_due_products(db, now=None):
    now = now or datetime.datetime.now(datetime.timezone.utc)
    due = db.collection('products').where(filter=FieldFilter('publishAt', '<=', now)).limit(PRODUCTS_PER_RUN).stream()

    @firestore.transactional
    def publish(transaction, ref):
        # Read again: the seller may have moved or removed the schedule meanwhile.
        product = ref.get(transaction=transaction).to_dict() or {}
        at = product.get('publishAt')
        if not isinstance(at, datetime.datetime) or at > now:
            return False
        transaction.update(ref, {'isActive': True, 'publishAt': firestore.DELETE_FIELD,
                                 'updatedAt': firestore.SERVER_TIMESTAMP})
        return True

    return sum(publish(db.transaction(), snapshot.reference) for snapshot in due)
