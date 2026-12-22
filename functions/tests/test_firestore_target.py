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
    trigger_names = {'on_document_created', 'on_document_updated', 'on_document_deleted', 'on_document_written',
                     'on_document_created_with_auth_context', 'on_document_updated_with_auth_context',
                     'on_document_deleted_with_auth_context', 'on_document_written_with_auth_context'}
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

    assert set(triggers) == {'on_order_paid_aggregate', 'on_order_notify_buyer', 'on_broadcast_created', 'on_order_customer_summary', 'on_product_audit', 'on_product_cost_audit', 'on_voucher_audit', 'on_storefront_audit', 'on_campaign_audit', 'on_product_stock_history', 'on_order_message_created', 'on_shop_message_created', 'on_review_created', 'on_order_notify_staff', 'on_product_buyer_alerts', 'on_stock_settings', 'on_order_loyalty'}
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
        "secrets": sorted(s["key"] for s in (endpoint.secretEnvironmentVariables or []) if isinstance(s, dict)),
    }
print(json.dumps(endpoints))
'''

STAGING_RUNTIME_SERVICE_ACCOUNT = 'zarqa-staging-functions@zarqa-erp-system.iam.gserviceaccount.com'
STAGING_PROVIDER_SECRETS = [
    'ZARQA_STAGING_BITESHIP_API_KEY',
    'ZARQA_STAGING_BITESHIP_WEBHOOK_SECRET',
    'ZARQA_STAGING_MIDTRANS_SERVER_KEY',
    'ZARQA_STAGING_MIDTRANS_SIGNATURE_SECRET_KEY',
]
PROVIDER_ENV = ('MIDTRANS_SERVER_KEY', 'MIDTRANS_SIGNATURE_SECRET_KEY', 'MIDTRANS_IS_PRODUCTION', 'BITESHIP_API_KEY', 'BITESHIP_WEBHOOK_SECRET',
                *STAGING_PROVIDER_SECRETS)


def clean_env(project):
    env = os.environ.copy()
    for key in ('GOOGLE_APPLICATION_CREDENTIALS', 'ZARQA_APP_ENVIRONMENT', 'ZARQA_FIRESTORE_DATABASE',
                'BITESHIP_ORIGIN_DISTRICT_ID', 'BITESHIP_ORIGIN_CONTACT_NAME', 'BITESHIP_ORIGIN_CONTACT_PHONE',
                'BITESHIP_ORIGIN_ADDRESS', 'K_SERVICE', *PROVIDER_ENV):
        env.pop(key, None)
    env.update({
        'GCLOUD_PROJECT': project,
        'FIREBASE_CONFIG': json.dumps({'projectId': project}),
        'FIRESTORE_EMULATOR_HOST': '127.0.0.1:8080',
        'METADATA_SERVER_DETECTION': 'none',
        'PYTHON_DOTENV_DISABLED': '1',
    })
    return env


def discover(project, environment=None, database=None):
    env = clean_env(project)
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
    assert events == {'on_order_paid_aggregate': 'zarqa-staging', 'on_order_notify_buyer': 'zarqa-staging', 'on_broadcast_created': 'zarqa-staging', 'on_order_customer_summary': 'zarqa-staging', 'on_product_audit': 'zarqa-staging', 'on_product_cost_audit': 'zarqa-staging', 'on_voucher_audit': 'zarqa-staging', 'on_storefront_audit': 'zarqa-staging', 'on_campaign_audit': 'zarqa-staging', 'on_product_stock_history': 'zarqa-staging', 'on_order_message_created': 'zarqa-staging', 'on_shop_message_created': 'zarqa-staging', 'on_order_notify_staff': 'zarqa-staging', 'on_product_buyer_alerts': 'zarqa-staging', 'on_stock_settings': 'zarqa-staging', 'on_order_loyalty': 'zarqa-staging',
                      'on_review_created': 'zarqa-staging'}


def test_default_discovery_keeps_default_database_and_runtime_identity():
    endpoints = discover('demo-zarqa')
    assert 'set_user_role' in endpoints
    assert all(not e['serviceAccount'] for e in endpoints.values())
    events = {name: e['database'] for name, e in endpoints.items() if e['event']}
    assert events == {'on_order_paid_aggregate': '(default)', 'on_order_notify_buyer': '(default)', 'on_broadcast_created': '(default)', 'on_order_customer_summary': '(default)', 'on_product_audit': '(default)', 'on_product_cost_audit': '(default)', 'on_voucher_audit': '(default)', 'on_storefront_audit': '(default)', 'on_campaign_audit': '(default)', 'on_product_stock_history': '(default)', 'on_order_message_created': '(default)', 'on_shop_message_created': '(default)', 'on_order_notify_staff': '(default)', 'on_product_buyer_alerts': '(default)', 'on_stock_settings': '(default)', 'on_order_loyalty': '(default)',
                      'on_review_created': '(default)'}


def test_staging_discovery_binds_only_staging_provider_secrets():
    endpoints = discover('zarqa-erp-system', 'staging', 'zarqa-staging')
    assert {tuple(e['secrets']) for e in endpoints.values()} == {tuple(STAGING_PROVIDER_SECRETS)}


def test_default_discovery_binds_no_secrets():
    endpoints = discover('demo-zarqa')
    assert all(e['secrets'] == [] for e in endpoints.values())


CONFIG_PROBE = '''
import os
if os.getenv("ZARQA_TEST_DLL_DIR"):
    os.add_dll_directory(os.environ["ZARQA_TEST_DLL_DIR"])
from shared import config
print(config.MIDTRANS_SERVER_KEY, config.MIDTRANS_SIGNATURE_SECRET_KEY, config.BITESHIP_API_KEY, config.BITESHIP_WEBHOOK_SECRET)
'''


def load_config(environment=None, **values):
    env = clean_env('zarqa-erp-system')
    if environment:
        env['ZARQA_APP_ENVIRONMENT'] = environment
    env.update(values)
    return subprocess.run(
        [sys.executable, '-c', CONFIG_PROBE], cwd=FUNCTIONS_DIR, env=env,
        text=True, capture_output=True, check=False, timeout=30,
    )


def test_staging_reads_provider_values_only_from_staging_secret_names():
    result = load_config(
        'staging',
        MIDTRANS_SERVER_KEY='Mid-server-shared', MIDTRANS_SIGNATURE_SECRET_KEY='shared-signature', BITESHIP_API_KEY='biteship_live.shared',
        BITESHIP_WEBHOOK_SECRET='shared',
        ZARQA_STAGING_MIDTRANS_SERVER_KEY='SB-Mid-server-test',
        ZARQA_STAGING_MIDTRANS_SIGNATURE_SECRET_KEY='staging-signature',
        ZARQA_STAGING_BITESHIP_API_KEY='biteship_test.test',
        ZARQA_STAGING_BITESHIP_WEBHOOK_SECRET='staging-hook',
    )
    assert result.returncode == 0, result.stderr
    assert result.stdout.split() == ['SB-Mid-server-test', 'staging-signature', 'biteship_test.test', 'staging-hook']


def test_staging_without_secrets_stays_mock():
    result = load_config('staging', MIDTRANS_SERVER_KEY='Mid-server-shared')
    assert result.returncode == 0, result.stderr
    assert result.stdout.split() == ['None', 'None', 'None', 'None']


def test_default_environment_keeps_existing_provider_names():
    result = load_config(MIDTRANS_SERVER_KEY='SB-Mid-server-local', ZARQA_STAGING_MIDTRANS_SERVER_KEY='ignored')
    assert result.returncode == 0, result.stderr
    assert result.stdout.split()[0] == 'SB-Mid-server-local'


def test_emulator_always_uses_mock_providers_even_with_local_keys():
    result = load_config(
        FUNCTIONS_EMULATOR='true', MIDTRANS_SERVER_KEY='SB-Mid-server-local',
        MIDTRANS_IS_PRODUCTION='true', BITESHIP_API_KEY='biteship_test.local',
    )
    assert result.returncode == 0, result.stderr
    assert result.stdout.split() == ['None', 'None', 'None', 'None']


def test_emulator_accepts_a_webhook_secret_but_no_provider_keys():
    result = load_config(
        FUNCTIONS_EMULATOR='true', MIDTRANS_SERVER_KEY='SB-Mid-server-local',
        BITESHIP_API_KEY='biteship_test.local', BITESHIP_WEBHOOK_SECRET='demo-zarqa-biteship-secret',
    )
    assert result.returncode == 0, result.stderr
    assert result.stdout.split() == ['None', 'None', 'None', 'demo-zarqa-biteship-secret']


def test_staging_rejects_production_provider_settings():
    for values, message in (
        ({'ZARQA_STAGING_MIDTRANS_SERVER_KEY': 'Mid-server-live'}, 'sandbox server key'),
        ({'ZARQA_STAGING_MIDTRANS_SERVER_KEY': 'SB-Mid-server-test'}, 'signature secret key'),
        ({'ZARQA_STAGING_BITESHIP_API_KEY': 'biteship_live.key'}, 'testing key'),
        ({'MIDTRANS_IS_PRODUCTION': 'true'}, 'Midtrans sandbox'),
    ):
        result = load_config('staging', **values)
        assert result.returncode != 0
        assert message in result.stderr


RATES_PROBE = '''
import os
if os.getenv("ZARQA_TEST_DLL_DIR"):
    os.add_dll_directory(os.environ["ZARQA_TEST_DLL_DIR"])
from adapters import biteship
print("origin", biteship.BITESHIP_ORIGIN_DISTRICT_ID)
try:
    biteship.get_rates("IDNP6IDNC148IDND836", [])
except biteship.BiteshipError as exc:
    print("refused", exc)
'''


def probe_rates(environment=None, **values):
    env = clean_env('zarqa-erp-system')
    env.pop('BITESHIP_ORIGIN_DISTRICT_ID', None)
    if environment:
        env['ZARQA_APP_ENVIRONMENT'] = environment
    env.update(values)
    return subprocess.run(
        [sys.executable, '-c', RATES_PROBE], cwd=FUNCTIONS_DIR, env=env,
        text=True, capture_output=True, check=False, timeout=30,
    )


def test_staging_has_no_builtin_warehouse_area_and_refuses_real_rates_without_it():
    result = probe_rates('staging', ZARQA_STAGING_BITESHIP_API_KEY='biteship_test.key')
    assert result.returncode == 0, result.stderr
    assert result.stdout.splitlines() == ['origin None', 'refused Area gudang belum dikonfigurasi untuk ongkir.']


def test_staging_uses_configured_warehouse_area():
    result = probe_rates('staging', BITESHIP_ORIGIN_DISTRICT_ID='IDNP6IDNC148IDND836IDZ12410')
    assert result.returncode == 0, result.stderr
    assert result.stdout.splitlines()[0] == 'origin IDNP6IDNC148IDND836IDZ12410'


def test_default_environment_keeps_builtin_warehouse_area():
    result = probe_rates()
    assert result.returncode == 0, result.stderr
    assert result.stdout.splitlines()[0] == 'origin IDNP6IDNC135IDND654'


PRODUCTION_SECRETS = ['BITESHIP_API_KEY', 'BITESHIP_WEBHOOK_SECRET', 'MIDTRANS_SERVER_KEY', 'MIDTRANS_SIGNATURE_SECRET_KEY']
LIVE = {
    'K_SERVICE': 'healthcheck', 'MIDTRANS_IS_PRODUCTION': 'true',
    'MIDTRANS_SERVER_KEY': 'Mid-server-example', 'MIDTRANS_SIGNATURE_SECRET_KEY': 'example-signature',
    'BITESHIP_API_KEY': 'biteship_live.example', 'BITESHIP_WEBHOOK_SECRET': 'example-hook',
    'BITESHIP_ORIGIN_CONTACT_NAME': 'Gudang Contoh', 'BITESHIP_ORIGIN_CONTACT_PHONE': '081200000000',
    'BITESHIP_ORIGIN_ADDRESS': 'Jl. Contoh No. 5', 'BITESHIP_ORIGIN_DISTRICT_ID': 'IDNP6IDNC148IDND836',
}


def test_production_uses_its_own_project_and_default_database():
    result = probe('zarqa-webshop', 'production')
    assert result.returncode == 0, result.stderr
    assert result.stdout.strip() == 'projects/zarqa-webshop/databases/(default)'


def test_production_settings_and_project_only_go_together():
    for project, environment in (('zarqa-erp-system', 'production'), ('demo-zarqa', 'production'), ('zarqa-webshop', None)):
        result = probe(project, environment)
        assert result.returncode != 0
        assert 'must be used together' in result.stderr


def test_production_discovery_binds_live_secrets_and_its_own_identity():
    endpoints = discover('zarqa-webshop', 'production')
    assert {e['serviceAccount'] for e in endpoints.values()} == {'zarqa-functions@zarqa-webshop.iam.gserviceaccount.com'}
    assert {tuple(e['secrets']) for e in endpoints.values()} == {tuple(PRODUCTION_SECRETS)}
    assert {e['database'] for e in endpoints.values() if e['event']} == {'(default)'}


def test_production_starts_with_complete_live_settings():
    result = load_config('production', **LIVE)
    assert result.returncode == 0, result.stderr


def test_production_refuses_missing_settings():
    for name in LIVE:
        if name == 'K_SERVICE':
            continue
        result = load_config('production', **{**LIVE, name: ''})
        assert result.returncode != 0, name
        assert ('live Midtrans' if name == 'MIDTRANS_IS_PRODUCTION' else name) in result.stderr


def test_production_refuses_test_keys_without_printing_them():
    for name, value in (('MIDTRANS_SERVER_KEY', 'SB-Mid-server-example'), ('BITESHIP_API_KEY', 'biteship_test.example')):
        result = load_config('production', **{**LIVE, name: value})
        assert result.returncode != 0
        assert 'must be a live' in result.stderr
        assert value not in result.stderr


def test_unknown_environment_is_refused():
    result = load_config('prod')
    assert result.returncode != 0
    assert 'must be staging or production' in result.stderr


def test_production_has_no_builtin_warehouse_area():
    result = probe_rates('production', BITESHIP_API_KEY='biteship_live.example')
    assert result.returncode == 0, result.stderr
    assert result.stdout.splitlines() == ['origin None', 'refused Area gudang belum dikonfigurasi untuk ongkir.']
