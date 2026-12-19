import json
import os
import subprocess
import sys
from pathlib import Path


FUNCTIONS_DIR = Path(__file__).resolve().parents[1]
CLIENT_PROBE = '''
import os
if os.getenv("ZARQA_TEST_DLL_DIR"):
    os.add_dll_directory(os.environ["ZARQA_TEST_DLL_DIR"])
from shared.firestore_client import db
print(db._database_string)
'''


def probe(project, environment=None, database=None):
    env = os.environ.copy()
    env.pop('GOOGLE_APPLICATION_CREDENTIALS', None)
    env.pop('ZARQA_APP_ENVIRONMENT', None)
    env.pop('ZARQA_FIRESTORE_DATABASE', None)
    env.update({
        'GCLOUD_PROJECT': project,
        'FIREBASE_CONFIG': json.dumps({'projectId': project}),
        'FIRESTORE_EMULATOR_HOST': '127.0.0.1:8080',
        'METADATA_SERVER_DETECTION': 'none',
    })
    if environment:
        env['ZARQA_APP_ENVIRONMENT'] = environment
    if database:
        env['ZARQA_FIRESTORE_DATABASE'] = database
    return subprocess.run(
        [sys.executable, '-c', CLIENT_PROBE], cwd=FUNCTIONS_DIR, env=env,
        text=True, capture_output=True, check=False, timeout=30,
    )


def test_emulator_uses_default_database():
    result = probe('demo-zarqa')
    assert result.returncode == 0, result.stderr
    assert result.stdout.strip() == 'projects/demo-zarqa/databases/(default)'


def test_staging_uses_only_named_database():
    result = probe('zarqa-erp-system', 'staging', 'zarqa-staging')
    assert result.returncode == 0, result.stderr
    assert result.stdout.strip() == 'projects/zarqa-erp-system/databases/zarqa-staging'


def test_staging_rejects_default_database():
    result = probe('zarqa-erp-system', 'staging', '(default)')
    assert result.returncode != 0
    assert 'Staging Functions must use the zarqa-staging Firestore database.' in result.stderr


def test_named_database_requires_staging_environment():
    result = probe('demo-zarqa', database='zarqa-staging')
    assert result.returncode != 0
    assert 'A named Firestore database requires the staging environment.' in result.stderr
