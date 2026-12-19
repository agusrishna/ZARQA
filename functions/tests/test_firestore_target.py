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


def test_firestore_triggers_bind_database_id_and_role_mutation_is_guarded():
    import ast

    source = (FUNCTIONS_DIR / 'main.py').read_text(encoding='utf-8')
    tree = ast.parse(source)
    trigger_names = {'on_document_created', 'on_document_updated', 'on_document_deleted', 'on_document_written'}
    triggers = []
    role_fn_guarded = False

    def has_not_is_staging(test_node):
        return (
            isinstance(test_node, ast.UnaryOp)
            and isinstance(test_node.op, ast.Not)
            and isinstance(test_node.operand, ast.Name)
            and test_node.operand.id == 'is_staging'
        )

    for node in ast.walk(tree):
        if isinstance(node, ast.FunctionDef):
            for dec in node.decorator_list:
                if (
                    isinstance(dec, ast.Call)
                    and isinstance(dec.func, ast.Attribute)
                    and dec.func.attr in trigger_names
                ):
                    db_kw = [kw for kw in dec.keywords if kw.arg == 'database']
                    assert len(db_kw) == 1, f'Trigger {node.name} must pass database=database_id'
                    assert isinstance(db_kw[0].value, ast.Name) and db_kw[0].value.id == 'database_id'
                    triggers.append(node.name)
        if isinstance(node, ast.If) and has_not_is_staging(node.test):
            for stmt in node.body:
                if isinstance(stmt, ast.FunctionDef) and stmt.name == 'set_user_role':
                    role_fn_guarded = True

    assert set(triggers) == {'on_order_paid_aggregate', 'on_review_created'}
    assert role_fn_guarded, 'set_user_role must not be exposed when is_staging is True'


DISCOVERY_PROBE = '''
import json, os
if os.getenv("ZARQA_TEST_DLL_DIR"):
    os.add_dll_directory(os.environ["ZARQA_TEST_DLL_DIR"])
from firebase_functions.private import serving
endpoints = {}
for name, fn in serving.get_functions().items():
    endpoint = fn.__firebase_endpoint__
    trigger = endpoint.eventTrigger or {}
    endpoints[name] = {
        "serviceAccount": endpoint.serviceAccountEmail if isinstance(endpoint.serviceAccountEmail, str) else None,
        "database": (trigger.get("eventFilters") or {}).get("database"),
        "event": bool(trigger),
    }
print(json.dumps(endpoints))
'''

STAGING_RUNTIME_SERVICE_ACCOUNT = 'zarqa-staging-functions@zarqa-erp-system.iam.gserviceaccount.com'


def discover(project, environment=None, database=None):
    env = os.environ.copy()
    for key in ('GOOGLE_APPLICATION_CREDENTIALS', 'ZARQA_APP_ENVIRONMENT', 'ZARQA_FIRESTORE_DATABASE',
                'MIDTRANS_SERVER_KEY', 'BITESHIP_API_KEY'):
        env.pop(key, None)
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
    result = subprocess.run(
        [sys.executable, '-c', DISCOVERY_PROBE], cwd=FUNCTIONS_DIR, env=env,
        text=True, capture_output=True, check=False, timeout=60,
    )
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout.strip().splitlines()[-1])


def test_staging_discovery_binds_named_database_and_dedicated_runtime_identity():
    endpoints = discover('zarqa-erp-system', 'staging', 'zarqa-staging')
    assert endpoints, 'Discovery must find staging Functions'
    assert 'set_user_role' not in endpoints
    assert {e['serviceAccount'] for e in endpoints.values()} == {STAGING_RUNTIME_SERVICE_ACCOUNT}
    events = {name: e['database'] for name, e in endpoints.items() if e['event']}
    assert events == {'on_order_paid_aggregate': 'zarqa-staging', 'on_review_created': 'zarqa-staging'}


def test_default_discovery_keeps_default_database_and_runtime_identity():
    endpoints = discover('demo-zarqa')
    assert 'set_user_role' in endpoints
    assert all(not e['serviceAccount'] for e in endpoints.values())
    events = {name: e['database'] for name, e in endpoints.items() if e['event']}
    assert events == {'on_order_paid_aggregate': '(default)', 'on_review_created': '(default)'}
