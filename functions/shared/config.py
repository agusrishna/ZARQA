import os

from dotenv import load_dotenv

# Loaded for local emulator runs; in deployed environments these come from
# Cloud Functions secrets/env config instead of a .env file.
load_dotenv(os.path.join(os.path.dirname(__file__), '..', '.env.local'))

MIDTRANS_SERVER_KEY = os.environ.get('MIDTRANS_SERVER_KEY')
MIDTRANS_IS_PRODUCTION = os.environ.get('MIDTRANS_IS_PRODUCTION', 'false').lower() == 'true'

BITESHIP_API_KEY = os.environ.get('BITESHIP_API_KEY')

# Origin warehouse location used for all shipping rate calculations.
BITESHIP_ORIGIN_DISTRICT_ID = os.environ.get('BITESHIP_ORIGIN_DISTRICT_ID', 'IDNP6IDNC135IDND654')

RESERVATION_TTL_HOURS = 24
