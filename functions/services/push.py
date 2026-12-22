"""Push notices to phones and browsers that asked for them.

A device registers itself at zarqa_push_devices/{sha256 of its token}-{buyer or
staff} {uid, token, staff, updatedAt}. A push repeats an in-app notice that was
just written, so a failed push loses nothing and never fails the caller.
"""
import logging
import os

from google.cloud.firestore_v1.base_query import FieldFilter

DEVICES = 'zarqa_push_devices'
MAX_STAFF_DEVICES = 200
UIDS_PER_QUERY = 30  # Firestore's limit for "in"
MESSAGES_PER_CALL = 500  # Firebase Cloud Messaging's limit
KEEP_SECONDS = 24 * 60 * 60


def _fcm(messages):
    from firebase_admin import messaging

    if os.getenv('FUNCTIONS_EMULATOR') == 'true' or os.getenv('FIRESTORE_EMULATOR_HOST'):
        return [None] * len(messages)
    result = messaging.send_each([messaging.Message(
        token=message['token'], data=message['data'],
        webpush=messaging.WebpushConfig(headers={'TTL': str(KEEP_SECONDS), 'Urgency': 'high'}),
    ) for message in messages])
    return [response.exception for response in result.responses]


def _gone(error):
    from firebase_admin import messaging
    return isinstance(error, (messaging.UnregisteredError, messaging.SenderIdMismatchError))


def _push(devices, notices, transport):
    """notices is [(notice_id, fields)]; every device gets each of them."""
    pairs = [(device, {'token': device.get('token'), 'data': {
        'id': notice_id, 'title': fields['title'], 'body': fields['body'], 'link': fields['link']}})
        for device in devices for notice_id, fields in notices]
    sent, stale = 0, {}
    for start in range(0, len(pairs), MESSAGES_PER_CALL):
        chunk = pairs[start:start + MESSAGES_PER_CALL]
        for (device, _), error in zip(chunk, transport([message for _, message in chunk])):
            if error is None:
                sent += 1
            elif _gone(error):
                stale[device.id] = device.reference
            else:
                logging.warning('A push was not accepted: %s', type(error).__name__)
    for reference in stale.values():
        reference.delete()
    return sent


def push_to_buyers(db, uids, notices, transport=_fcm):
    if not notices:
        return 0
    sent = 0
    try:
        uids = list(dict.fromkeys(uids))
        for start in range(0, len(uids), UIDS_PER_QUERY):
            devices = (db.collection(DEVICES).where(filter=FieldFilter('uid', 'in', uids[start:start + UIDS_PER_QUERY]))
                       .where(filter=FieldFilter('staff', '==', False)).get())
            sent += _push(devices, notices, transport)
    except Exception:
        logging.exception('Push to buyers failed; the in-app notice is there')
    return sent


def push_to_staff(db, notices, transport=_fcm):
    if not notices:
        return 0
    try:
        devices = db.collection(DEVICES).where(filter=FieldFilter('staff', '==', True)).limit(MAX_STAFF_DEVICES).get()
        return _push(devices, notices, transport)
    except Exception:
        logging.exception('Push to staff failed; the in-app notice is there')
        return 0


def forget_devices(db, uid):
    """Removing staff access or an account also ends its pushes."""
    devices = db.collection(DEVICES).where(filter=FieldFilter('uid', '==', uid)).get()
    for device in devices:
        device.reference.delete()
    return len(devices)
