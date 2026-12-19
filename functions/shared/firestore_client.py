import os

import firebase_admin
from firebase_admin import firestore

if not firebase_admin._apps:
    firebase_admin.initialize_app()

if os.getenv('FIRESTORE_EMULATOR_HOST'):
    from google.auth.credentials import AnonymousCredentials
    from google.cloud.firestore import Client
    db = Client(project=firebase_admin.get_app().project_id, credentials=AnonymousCredentials())
else:
    db = firestore.client()
