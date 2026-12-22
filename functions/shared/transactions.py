"""Retry only definite Firestore aborts. Callbacks must have no external effects."""
import random
import time

from google.api_core.exceptions import Aborted
from google.cloud import firestore

from shared.firestore_client import db


def transact(callback, *args, attempts=5):
    for attempt in range(attempts):
        try:
            return firestore.transactional(callback)(db.transaction(max_attempts=1), *args)
        except (Aborted, ValueError) as exc:
            abort = exc if isinstance(exc, Aborted) else exc.__cause__
            if not isinstance(abort, Aborted):
                raise
            if attempt == attempts - 1:
                raise abort
            # Everyone who read the document blocks everyone else's write until
            # the lock times out, and a retry at once joins the same knot. Let go
            # and come back at a widely spread moment, so someone gets through alone.
            time.sleep(random.uniform(0.05, min(5, 2 ** attempt)))
