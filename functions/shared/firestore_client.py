import os

import firebase_admin
from firebase_admin import firestore

if not firebase_admin._apps:
    firebase_admin.initialize_app()

database_id = os.getenv('ZARQA_FIRESTORE_DATABASE') or '(default)'
is_staging = os.getenv('ZARQA_APP_ENVIRONMENT') == 'staging'
if is_staging:
    if database_id != 'zarqa-staging' or firebase_admin.get_app().project_id != 'zarqa-erp-system':
        raise RuntimeError('Staging Functions must use the zarqa-staging Firestore database.')
elif database_id != '(default)':
    raise RuntimeError('A named Firestore database requires the staging environment.')

# The production project and the production settings only ever go together, so
# live keys cannot reach another project and the shop cannot run without them.
is_production = os.getenv('ZARQA_APP_ENVIRONMENT') == 'production'
if is_production != (firebase_admin.get_app().project_id == 'zarqa-webshop'):
    raise RuntimeError('The production environment and the zarqa-webshop project must be used together.')

if os.getenv('FIRESTORE_EMULATOR_HOST'):
    from google.auth.credentials import AnonymousCredentials
    from google.cloud.firestore import Client
    db = Client(project=firebase_admin.get_app().project_id, credentials=AnonymousCredentials(), database=database_id)
else:
    db = firestore.client(database_id=database_id)
