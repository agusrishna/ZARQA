import os

from dotenv import load_dotenv

# Loaded for local emulator runs; in deployed environments these come from
# Cloud Functions secrets/env config instead of a .env file.
load_dotenv(os.path.join(os.path.dirname(__file__), '..', '.env.local'))

ENVIRONMENT = os.environ.get('ZARQA_APP_ENVIRONMENT') or None
if ENVIRONMENT not in (None, 'staging', 'production'):
    raise RuntimeError('ZARQA_APP_ENVIRONMENT must be staging or production.')
IS_STAGING = ENVIRONMENT == 'staging'
IS_PRODUCTION = ENVIRONMENT == 'production'
IS_EMULATOR = os.environ.get('FUNCTIONS_EMULATOR', '').lower() == 'true'

# Staging shares the Firebase project, so its provider credentials live in
# Secret Manager under their own names. They are bound to the staging codebase
# only and reach the runtime as environment variables of the same name.
STAGING_PROVIDER_SECRETS = (
    'ZARQA_STAGING_MIDTRANS_SERVER_KEY',
    'ZARQA_STAGING_MIDTRANS_SIGNATURE_SECRET_KEY',
    'ZARQA_STAGING_BITESHIP_API_KEY',
    'ZARQA_STAGING_BITESHIP_WEBHOOK_SECRET',
)

# Production has its own Firebase project, so its secrets keep the plain names.
PRODUCTION_PROVIDER_SECRETS = (
    'MIDTRANS_SERVER_KEY',
    'MIDTRANS_SIGNATURE_SECRET_KEY',
    'BITESHIP_API_KEY',
    'BITESHIP_WEBHOOK_SECRET',
)


def _provider_value(name: str) -> str | None:
    # Local emulators must never create paid shipping quotes or real payments,
    # even when a developer has provider keys in functions/.env.local.
    if IS_EMULATOR:
        return None
    return os.environ.get(f'ZARQA_STAGING_{name}' if IS_STAGING else name) or None


MIDTRANS_SERVER_KEY = _provider_value('MIDTRANS_SERVER_KEY')
MIDTRANS_SIGNATURE_SECRET_KEY = _provider_value('MIDTRANS_SIGNATURE_SECRET_KEY')
MIDTRANS_IS_PRODUCTION = not IS_EMULATOR and os.environ.get('MIDTRANS_IS_PRODUCTION', 'false').lower() == 'true'

BITESHIP_API_KEY = _provider_value('BITESHIP_API_KEY')
def _webhook_secret() -> str | None:
    # Our own shared secret for incoming Biteship calls, not a provider
    # credential: nothing is charged or booked with it. The emulator may use
    # one, so the release check can prove a wrong secret gets 401 and the
    # right one is accepted, instead of every call getting 503.
    if IS_EMULATOR:
        return os.environ.get('BITESHIP_WEBHOOK_SECRET') or None
    return _provider_value('BITESHIP_WEBHOOK_SECRET')


BITESHIP_WEBHOOK_SECRET = _webhook_secret()

if IS_STAGING:
    # Fail closed rather than let staging charge real money or book real couriers.
    if MIDTRANS_IS_PRODUCTION:
        raise RuntimeError('Staging must use the Midtrans sandbox.')
    if MIDTRANS_SERVER_KEY and not MIDTRANS_SERVER_KEY.startswith('SB-Mid-server-'):
        raise RuntimeError('Staging Midtrans key must be a sandbox server key.')
    if MIDTRANS_SERVER_KEY and not MIDTRANS_SIGNATURE_SECRET_KEY:
        raise RuntimeError('Staging Midtrans signature secret key is required.')
    if BITESHIP_API_KEY and not BITESHIP_API_KEY.startswith('biteship_test.'):
        raise RuntimeError('Staging Biteship key must be a testing key.')

# Origin warehouse location used for all shipping rate calculations. Deployed
# environments have no built-in fallback, so real rates always quote from the
# configured warehouse.
BITESHIP_ORIGIN_DISTRICT_ID = (
    os.environ.get('BITESHIP_ORIGIN_DISTRICT_ID') or None if ENVIRONMENT
    else os.environ.get('BITESHIP_ORIGIN_DISTRICT_ID', 'IDNP6IDNC135IDND654')
)

if IS_PRODUCTION:
    # A wrong value never starts. Secrets are only present in the running
    # service (K_SERVICE), so what is missing is checked there and not while the
    # Firebase CLI reads this code before a deploy.
    if IS_EMULATOR:
        raise RuntimeError('Production cannot run in the emulator.')
    if MIDTRANS_SERVER_KEY and not MIDTRANS_SERVER_KEY.startswith('Mid-server-'):
        raise RuntimeError('Production Midtrans key must be a live server key.')
    if BITESHIP_API_KEY and not BITESHIP_API_KEY.startswith('biteship_live.'):
        raise RuntimeError('Production Biteship key must be a live key.')
    if os.environ.get('K_SERVICE'):
        if not MIDTRANS_IS_PRODUCTION:
            raise RuntimeError('Production must use live Midtrans.')
        absent = [name for name in (
            *PRODUCTION_PROVIDER_SECRETS, 'BITESHIP_ORIGIN_CONTACT_NAME', 'BITESHIP_ORIGIN_CONTACT_PHONE',
            'BITESHIP_ORIGIN_ADDRESS', 'BITESHIP_ORIGIN_DISTRICT_ID') if not (os.environ.get(name) or '').strip()]
        if absent:
            raise RuntimeError('Production is missing ' + ', '.join(absent) + '.')

RESERVATION_TTL_HOURS = 24
