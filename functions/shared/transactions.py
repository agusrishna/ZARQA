"""Retry only definite Firestore aborts. Callbacks must have no external effects."""
import random
import time

from google.api_core.exceptions import Aborted
from google.cloud import firestore

from shared.firestore_client import db


def transact(callback, *args, attempts=3):
    for attempt in range(attempts):
        try:
            return firestore.transactional(callback)(db.transaction(max_attempts=2), *args)
        except (Aborted, ValueError) as exc:
            abort = exc if isinstance(exc, Aborted) else exc.__cause__
            if not isinstance(abort, Aborted):
                raise
            if attempt == attempts - 1:
                raise abort
            # Stagger competing readers after an aborted lock upgrade.
            time.sleep(random.uniform(0.05, 0.4) * (attempt + 1))
