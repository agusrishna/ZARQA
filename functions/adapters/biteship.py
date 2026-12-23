"""Biteship API adapter. Falls back to mock responses when BITESHIP_API_KEY
is unset, so the rest of the app can be built and tested before real sandbox
credentials exist. Real-call shapes match https://biteship.com/en/docs/api.
"""
import logging
import os
import re
import time
from urllib.parse import urlsplit

import requests

from shared.config import BITESHIP_API_KEY, BITESHIP_ORIGIN_DISTRICT_ID
from services.shipping_settings import ON_DEMAND, apply_choices, clean_point, offered_couriers
from shared.payment_state import can_ship

BASE_URL = 'https://api.biteship.com/v1'
IS_MOCK = not BITESHIP_API_KEY


# https://biteship.com/id/docs/api/orders/create: the most a courier collects,
# and when Biteship pays it out after delivery (its default).
MAX_COD = 15_000_000
COD_PAYOUT = '7_days'


class BiteshipError(Exception):
    """Raised when Biteship rejects a request or the order is not shippable."""


# https://biteship.com/en/docs/api/orders/error: refusals that say what is wrong
# with the request or the account, so no shipment exists. Codes that only say
# the order failed are left out: those stay a question for staff.
REFUSALS = {*range(40002001, 40002038), 40002061, 40002062, 40002070, 40002072, 42200000, 42200002}
DUPLICATE_REFERENCE = 40002060


class PickupRefused(BiteshipError):
    """Biteship said no; nothing was booked."""

    def __init__(self, code):
        super().__init__(f'Biteship refused the shipment: {code}')
        self.code = code


MOCK_COURIERS = [
    {'courier_code': 'jne', 'courier_name': 'JNE', 'courier_service_code': 'reg', 'courier_service_name': 'REG', 'price': 15000, 'duration': '2-3 hari', 'available_for_cash_on_delivery': True},
    {'courier_code': 'jnt', 'courier_name': 'J&T Express', 'courier_service_code': 'ez', 'courier_service_name': 'EZ', 'price': 13000, 'duration': '2-4 hari'},
    {'courier_code': 'sicepat', 'courier_name': 'SiCepat', 'courier_service_code': 'reg', 'courier_service_name': 'REG', 'price': 14000, 'duration': '1-3 hari', 'available_for_cash_on_delivery': True},
]
# Simulated only when the owner switched the service on.
MOCK_EXTRA = [
    {'courier_code': 'jne', 'courier_name': 'JNE', 'courier_service_code': 'yes', 'courier_service_name': 'YES', 'price': 24000, 'duration': '1 hari', 'available_for_cash_on_delivery': True},
    {'courier_code': 'gojek', 'courier_name': 'Gojek', 'courier_service_code': 'instant', 'courier_service_name': 'Instant', 'price': 32000, 'duration': '1-3 jam'},
    {'courier_code': 'grab', 'courier_name': 'Grab', 'courier_service_code': 'same_day', 'courier_service_name': 'Same Day', 'price': 22000, 'duration': '6-8 jam'},
]


def normalize_status(value) -> str:
    """Biteship documents statuses both as camelCase (inTransit) and snake_case
    (in_transit). Compare them in one form."""
    if not isinstance(value, str):
        return ''
    text = re.sub(r'(?<=[a-z0-9])(?=[A-Z])', '_', value.strip())
    return re.sub(r'[\s-]+', '_', text).lower()


def _headers() -> dict:
    return {'Authorization': BITESHIP_API_KEY, 'Content-Type': 'application/json'}


def get_rates(destination_district_id: str, items: list[dict], settings: dict | None = None,
              point: dict | None = None) -> list[dict]:
    """settings: the owner's shipping settings, if any. point: the buyer's
    coordinates, which on-demand couriers need together with the warehouse's."""
    settings = settings or {}
    point = clean_point(point)
    origin_point = settings.get('originPoint')
    with_points = bool(point and origin_point)
    couriers = offered_couriers(settings, with_points)
    if IS_MOCK:
        rates = MOCK_COURIERS + (MOCK_EXTRA if settings.get('services') else [])
        return apply_choices([rate for rate in rates if rate['courier_code'] in couriers], settings)
    if str(destination_district_id).startswith('LOCAL-'):
        raise BiteshipError('Alamat simulasi hanya dapat digunakan dengan ongkir simulasi.')
    origin_area = settings.get('originAreaId') or BITESHIP_ORIGIN_DISTRICT_ID
    if not origin_area:
        raise BiteshipError('Area gudang belum dikonfigurasi untuk ongkir.')
    if origin_area.startswith('LOCAL-'):
        raise BiteshipError('Area gudang masih memakai area simulasi.')
    if not couriers:
        return []

    resp = requests.post(
        f'{BASE_URL}/rates/couriers',
        headers=_headers(),
        json={
            'origin_area_id': origin_area,
            'destination_area_id': destination_district_id,
            'couriers': ','.join(couriers),
            'items': items,
            **({'origin_latitude': origin_point['latitude'], 'origin_longitude': origin_point['longitude'],
                'destination_latitude': point['latitude'], 'destination_longitude': point['longitude']}
               if any(code in ON_DEMAND for code in couriers) else {}),
        },
        timeout=10,
    )
    resp.raise_for_status()
    return apply_choices(resp.json().get('pricing', []), settings)


# Fictional areas for emulator and demo runs. Their LOCAL- IDs only work with
# simulated rates and are refused once a real Biteship key is configured.
MOCK_AREAS = [
    {'id': 'LOCAL-01234-taman', 'name': 'Taman, Kota Contoh, Provinsi Contoh. 01234',
     'province': 'Provinsi Contoh', 'city': 'Kota Contoh', 'district': 'Taman', 'postal_code': '01234'},
    {'id': 'LOCAL-56789-kebun', 'name': 'Kebun, Kota Contoh, Provinsi Contoh. 56789',
     'province': 'Provinsi Contoh', 'city': 'Kota Contoh', 'district': 'Kebun', 'postal_code': '56789'},
    {'id': 'LOCAL-11111-pantai', 'name': 'Pantai, Kabupaten Contoh, Provinsi Contoh. 11111',
     'province': 'Provinsi Contoh', 'city': 'Kabupaten Contoh', 'district': 'Pantai', 'postal_code': '11111'},
]
AREA_QUERY = re.compile(r"^[\w .,'()/-]{3,60}$")
MAX_AREAS = 10
# Live Maps calls count against the monthly quota, so repeat searches for the
# same text are served from memory within one instance.
_AREA_CACHE: dict[str, tuple[float, list[dict]]] = {}
AREA_CACHE_TTL_SECONDS = 6 * 3600
AREA_CACHE_SIZE = 256


def normalize_area_query(query) -> str:
    text = ' '.join(str(query or '').split())
    if not AREA_QUERY.fullmatch(text) or (text.replace(' ', '').isdigit() and len(text) < 5):
        raise BiteshipError('Ketik minimal 3 huruf nama kecamatan atau kota, atau 5 angka kode pos.')
    return text


def _area(raw: dict) -> dict | None:
    area_id = raw.get('id')
    if not isinstance(area_id, str) or not area_id:
        return None
    postal = raw.get('postal_code')
    return {
        'id': area_id,
        'name': str(raw.get('name') or ''),
        'province': str(raw.get('administrative_division_level_1_name') or ''),
        'city': str(raw.get('administrative_division_level_2_name') or ''),
        'district': str(raw.get('administrative_division_level_3_name') or ''),
        'postal_code': '' if postal is None else str(postal),
    }


def search_areas(query, now: float | None = None) -> list[dict]:
    text = normalize_area_query(query)
    key = text.casefold()
    if IS_MOCK:
        terms = key.split()
        return [area for area in MOCK_AREAS
                if all(term in f"{area['name']} {area['postal_code']}".casefold() for term in terms)][:MAX_AREAS]

    now = time.time() if now is None else now
    cached = _AREA_CACHE.get(key)
    if cached and now - cached[0] < AREA_CACHE_TTL_SECONDS:
        return cached[1]
    resp = requests.get(
        f'{BASE_URL}/maps/areas',
        headers=_headers(),
        params={'countries': 'ID', 'input': text, 'type': 'single'},
        timeout=8,
        allow_redirects=False,
    )
    resp.raise_for_status()
    areas = [area for area in map(_area, resp.json().get('areas') or []) if area][:MAX_AREAS]
    if len(_AREA_CACHE) >= AREA_CACHE_SIZE:
        _AREA_CACHE.pop(next(iter(_AREA_CACHE)))
    _AREA_CACHE[key] = (now, areas)
    return areas


def _required_text(value, label):
    if not isinstance(value, str) or not value.strip():
        raise BiteshipError(f'{label} belum tersedia untuk pickup.')
    return value.strip()


def prepare_pickup(order_id: str, order: dict, settings: dict | None = None) -> dict:
    if not can_ship(order):
        raise BiteshipError('Pesanan belum dibayar.')
    shipping = order.get('shipping') or {}
    previous = shipping.get('previous_shipments')
    previous = previous if isinstance(previous, list) else []
    address = shipping.get('address') or {}
    destination_area = _required_text(address.get('district_id'), 'Area tujuan')
    if not IS_MOCK and destination_area.startswith('LOCAL-'):
        raise BiteshipError('Alamat simulasi tidak dapat digunakan untuk pengiriman nyata.')

    methods = shipping.get('available_collection_method')
    if isinstance(methods, list) and 'pickup' not in methods:
        raise BiteshipError('Layanan pengiriman ini tidak menyediakan pickup.')

    origin_fields = {
        'origin_contact_name': ('BITESHIP_ORIGIN_CONTACT_NAME', 'Gudang Demo'),
        'origin_contact_phone': ('BITESHIP_ORIGIN_CONTACT_PHONE', '081234567890'),
        'origin_address': ('BITESHIP_ORIGIN_ADDRESS', 'Alamat demo'),
        'origin_area_id': ('BITESHIP_ORIGIN_DISTRICT_ID', 'DEMO-AREA'),
    }
    # The owner's saved settings win over the environment.
    saved = {'origin_contact_name': 'originName', 'origin_contact_phone': 'originPhone',
             'origin_address': 'originAddress', 'origin_area_id': 'originAreaId'}
    origin = {
        field: _required_text((settings or {}).get(saved[field]) or (example if IS_MOCK else os.getenv(env)), env)
        for field, (env, example) in origin_fields.items()
    }
    if not IS_MOCK and origin['origin_area_id'].startswith('LOCAL-'):
        raise BiteshipError('Konfigurasi gudang masih memakai area simulasi.')

    items = order.get('items')
    if not isinstance(items, list) or not items:
        raise BiteshipError('Paket pesanan belum tersedia.')
    packages = []
    for item in items:
        if not isinstance(item, dict):
            raise BiteshipError('Data paket tidak valid.')
        package = {
            'name': _required_text(item.get('name'), 'Nama produk'),
            'sku': _required_text(item.get('sku'), 'SKU produk'),
            'value': item.get('price_at_purchase'),
            'weight': item.get('weight_grams'),
            'quantity': item.get('quantity'),
        }
        if any(type(package[k]) is not int or package[k] <= 0 for k in ('value', 'weight', 'quantity')):
            raise BiteshipError('Nilai, berat, atau jumlah paket belum valid.')
        size = item.get('dimensions_cm')
        if isinstance(size, dict):
            package.update({k: size[k] for k in ('length', 'width', 'height') if type(size.get(k)) is int and size[k] > 0})
        packages.append(package)

    address_parts = [
        _required_text(address.get('detail'), 'Alamat tujuan'),
        address.get('district'), address.get('city'), address.get('province'), address.get('postalCode'),
    ]
    points = {}
    if shipping.get('courier') in ON_DEMAND:
        origin_point, point = (settings or {}).get('originPoint'), clean_point(address)
        if not origin_point or not point:
            raise BiteshipError('Kurir instan butuh titik lokasi gudang dan pembeli.')
        points = {'origin_coordinate': origin_point, 'destination_coordinate': point}
    cod = {}
    if order['payment']['status'] == 'cod':
        total = (order.get('financials') or {}).get('total')
        if type(total) is not int or not 0 < total <= MAX_COD:
            raise BiteshipError('Nominal COD tidak valid.')
        cod = {'destination_cash_on_delivery': total, 'destination_cash_on_delivery_type': COD_PAYOUT}
    return {
        **origin,
        **points,
        **cod,
        'origin_collection_method': 'pickup',
        'destination_contact_name': _required_text(shipping.get('customer_name'), 'Nama penerima'),
        'destination_contact_phone': _required_text(shipping.get('phone'), 'Nomor penerima'),
        'destination_address': ', '.join(part.strip() for part in address_parts
                                         if isinstance(part, str) and part.strip()),
        'destination_area_id': destination_area,
        'courier_company': _required_text(shipping.get('courier'), 'Kode kurir'),
        'courier_type': _required_text(shipping.get('courier_service'), 'Layanan kurir'),
        'delivery_type': 'now',
        # A reshipment needs its own carrier reference; the first keeps the order ID.
        'reference_id': order_id + (f'-R{len(previous)}' if previous else ''),
        'items': packages,
    }


def _refusal(response, reference_id):
    """Raise for a clear refusal. Returns the shipment an earlier request already made, if any."""
    try:
        data = response.json()
    except ValueError:
        data = None
    if not isinstance(data, dict) or data.get('success') is not False:
        return None
    code = data.get('code')
    code = int(code) if isinstance(code, str) and code.isdecimal() else code
    # The message may repeat buyer data, so only the code is logged.
    logging.warning('Biteship refused %s: HTTP %s, code %s', reference_id, response.status_code,
                    code if type(code) is int else 'none')
    if type(code) is int and code in REFUSALS:
        raise PickupRefused(code)
    details = data.get('details')
    if code == DUPLICATE_REFERENCE and isinstance(details, dict) and details.get('reference_id') == reference_id:
        return details.get('order_id')
    return None


def create_pickup(payload: dict) -> dict:
    """Create the carrier order and request immediate pickup in one operation."""
    if IS_MOCK:
        provider_id = f'MOCK-BTS-{payload["reference_id"]}'
        return {
            'biteship_order_id': provider_id,
            'status': 'confirmed',
            'waybill_number': f'MOCKAWB{provider_id[-6:].upper()}',
        }

    response = requests.post(
        f'{BASE_URL}/orders',
        headers=_headers(),
        json=payload,
        timeout=10,
        allow_redirects=False,
    )
    if 400 <= response.status_code < 500:
        earlier = _refusal(response, payload['reference_id'])
        if earlier:
            status, waybill = retrieve_tracking_state(earlier)
            return {'biteship_order_id': earlier, 'status': status, 'waybill_number': waybill}
    response.raise_for_status()
    if not 200 <= response.status_code < 300:
        raise BiteshipError('Respons pickup dialihkan oleh penyedia.')
    data = response.json()
    if not isinstance(data, dict) or data.get('success') is not True:
        raise BiteshipError('Pembuatan kiriman belum terkonfirmasi.')
    provider_id = data.get('id')
    if not isinstance(provider_id, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,128}', provider_id):
        raise BiteshipError('ID kiriman tidak valid.')

    status = data.get('status')
    courier = data.get('courier')
    waybill = courier.get('waybill_id') if isinstance(courier, dict) else None
    price = data.get('price')
    return {
        'biteship_order_id': provider_id,
        'status': normalize_status(status),
        'waybill_number': waybill.strip() if isinstance(waybill, str) and len(waybill) <= 128 else '',
        # What the courier charges the shop, when Biteship says.
        **({'price': price} if type(price) is int and price > 0 else {}),
    }


def retrieve_tracking_state(provider_id: str) -> tuple[str, str]:
    if not isinstance(provider_id, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,128}', provider_id):
        raise BiteshipError('ID kiriman tidak valid.')
    if IS_MOCK or provider_id.startswith('MOCK-'):
        raise BiteshipError('Pengiriman asli tidak tersedia dalam mode simulasi.')
    response = requests.get(
        f'{BASE_URL}/orders/{provider_id}',
        headers=_headers(),
        timeout=8,
        allow_redirects=False,
    )
    response.raise_for_status()
    data = response.json()
    if data.get('success') is not True or data.get('id') != provider_id:
        raise BiteshipError('Respons status pengiriman tidak cocok.')
    status = data.get('status')
    waybill = (data.get('courier') or {}).get('waybill_id')
    if not isinstance(status, str) or (waybill is not None and not isinstance(waybill, str)):
        raise BiteshipError('Status atau resi pengiriman tidak valid.')
    return normalize_status(status), (waybill or '').strip()[:128]


LABEL_PAPER_SIZES = {'a4', '8x10cm', '10x15cm'}


class BiteshipLabelPlanError(BiteshipError):
    """The account does not include the Shipping Label API."""


def retrieve_shipping_label(provider_id: str, paper_size: str) -> str:
    if not re.fullmatch(r'[A-Za-z0-9_-]{1,128}', provider_id):
        raise BiteshipError('ID kiriman tidak valid.')
    if paper_size not in LABEL_PAPER_SIZES:
        raise BiteshipError('Ukuran label tidak valid.')
    if IS_MOCK or provider_id.startswith('MOCK-'):
        raise BiteshipError('Label resmi tidak tersedia untuk kiriman simulasi.')

    response = requests.get(
        f'{BASE_URL}/orders/{provider_id}/shipping_labels',
        headers=_headers(),
        params={
            'paper_size': paper_size,
            'shipping_fee_shown': 'false',
            'insurance_fee_shown': 'false',
            'items_shown': 'false',
        },
        timeout=8,
        allow_redirects=False,
    )
    if response.status_code == 422:
        error = response.json()
        if isinstance(error, dict) and str(error.get('code')) == '42200002':
            raise BiteshipLabelPlanError('Paket Biteship tidak menyediakan API label.')
    response.raise_for_status()
    if not 200 <= response.status_code < 300:
        raise BiteshipError('Respons label dialihkan oleh penyedia.')
    data = response.json()
    label = data.get('shipping_label') if isinstance(data, dict) else None
    if (not isinstance(label, dict) or data.get('success') is not True
            or label.get('order_id') != provider_id or label.get('paper_size') != paper_size):
        raise BiteshipError('Label tidak cocok dengan pesanan atau ukuran yang diminta.')
    return _label_url(label.get('file_url'))


def _label_url(url) -> str:
    if (not isinstance(url, str) or len(url) > 4096 or not url.startswith('https://')
            or any(ord(char) <= 32 or ord(char) == 127 or char == chr(92) for char in url)):
        raise BiteshipError('Tautan label tidak valid.')
    parts = urlsplit(url)
    if not parts.hostname or parts.username is not None or parts.password is not None:
        raise BiteshipError('Tautan label tidak valid.')
    # Return the provider link to staff. The server does not fetch or store the PDF.
    return url


def _bulk_response(response, expected, paper_size, job_id=None):
    if response.status_code == 422:
        data = response.json()
        if isinstance(data, dict) and str(data.get('code')) == '42200002':
            raise BiteshipLabelPlanError('Paket Biteship tidak menyediakan API label.')
    response.raise_for_status()
    if not 200 <= response.status_code < 300:
        raise BiteshipError('Respons label batch dialihkan oleh penyedia.')
    data = response.json()
    job = data.get('bulk_label') if isinstance(data, dict) else None
    if not isinstance(job, dict) or data.get('success') is not True:
        raise BiteshipError('Job label Biteship belum terkonfirmasi.')
    provider_job = job.get('id')
    ids = job.get('order_ids')
    settings = job.get('settings')
    if (
        not isinstance(provider_job, str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,128}', provider_job)
        or (job_id is not None and provider_job != job_id)
        or not isinstance(ids, list) or not all(isinstance(value, str) for value in ids)
        or sorted(ids) != sorted(expected)
        or not isinstance(settings, dict) or settings.get('paper_size') != paper_size
    ):
        raise BiteshipError('Job label tidak cocok dengan pesanan atau ukuran kertas.')
    status = job.get('status')
    if status not in ('pending', 'processing', 'completed', 'failed'):
        raise BiteshipError('Status job label tidak valid.')
    count = job.get('processed_count')
    result = {'id': provider_job, 'status': status}
    if status == 'completed':
        if type(count) is not int or not 1 <= count <= len(expected):
            raise BiteshipError('Jumlah label yang dihasilkan tidak valid.')
        result.update(url=_label_url(job.get('file_url')), count=count,
                      partial=count < len(expected) or bool(job.get('error_message')))
    return result


def create_bulk_labels(provider_ids: list[str], paper_size: str) -> dict:
    if IS_MOCK or any(not re.fullmatch(r'[A-Za-z0-9_-]{1,128}', value)
                      or value.startswith('MOCK-') for value in provider_ids):
        raise BiteshipError('PDF resmi gabungan hanya tersedia untuk kiriman live.')
    response = requests.post(
        f'{BASE_URL}/bulk_shipping_labels',
        headers=_headers(),
        json={
            'order_ids': provider_ids,
            'settings': {'paper_size': paper_size, 'items_shown': False,
                         'shipping_fee_shown': False, 'insurance_fee_shown': False},
        },
        timeout=8,
        allow_redirects=False,
    )
    return _bulk_response(response, provider_ids, paper_size)


def retrieve_bulk_labels(job_id: str, provider_ids: list[str], paper_size: str) -> dict:
    if IS_MOCK or not re.fullmatch(r'[A-Za-z0-9_-]{1,128}', job_id) or job_id.startswith('MOCK-'):
        raise BiteshipError('ID job PDF resmi tidak tersedia.')
    response = requests.get(
        f'{BASE_URL}/bulk_shipping_labels/{job_id}',
        headers=_headers(),
        timeout=8,
        allow_redirects=False,
    )
    return _bulk_response(response, provider_ids, paper_size, job_id)
