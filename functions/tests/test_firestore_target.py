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
