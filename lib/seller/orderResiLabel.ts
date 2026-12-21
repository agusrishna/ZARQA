import type { Order } from '@/lib/types/order';
import { COURIERS } from '@/lib/seller/shippingSettings';
import {
  DEFAULT_RESI_DESIGN, RESI_PAPER_SIZES, RESI_TEMPLATES, buildItemQrPayload, groupLabelItems,
  type ResiDesign, type ResiLabelView,
} from '@/lib/seller/resiLabel';

/** The warehouse line printed as "DARI", from zarqa_settings/shipping. */
export interface ResiSender {
  originName?: string;
  originPhone?: string;
  originAreaLabel?: string;
}

const tidy = (s: string | undefined) => (s ?? '').replace(/\s+/g, ' ').trim();

/** "ZARQA - Marina Abaya | Gamis Simple …" → "MARINA ABAYA", the short name packers read. */
export function modelName(name: string): string {
  const short = tidy(name).replace(/^ZARQA\s*[-–—:]\s*/i, '').split('|')[0];
  return tidy(short).toUpperCase() || tidy(name).toUpperCase();
}

/** A paid ZARQA order with a Biteship waybill, as the Order List label shows it. */
export function orderToResiView(order: Order, sender: ResiSender | null): ResiLabelView {
  const items = groupLabelItems(order.items.map(item => ({
    namaBarang: modelName(item.name),
    warna: tidy(item.color).toUpperCase(),
    size: tidy(item.size).toUpperCase(),
    qty: item.quantity,
    judul: tidy(item.name),
  })));
  const totalQty = items.reduce((sum, item) => sum + item.qty, 0);
  const shipping = order.shipping;
  const address = shipping.address ?? { detail: '', district: '', city: '', province: '', postalCode: '' };
  const courier = COURIERS.find(c => c.code === shipping.courier)?.name ?? tidy(shipping.courier);
  return {
    key: order.id,
    platformLabel: 'ZARQA STORE',
    kurirNama: courier.toUpperCase() || 'KURIR',
    layanan: tidy(shipping.courier_service).toUpperCase(),
    // ZARQA orders are paid before they ship.
    cod: false,
    codNote: '',
    sortLabel: 'KODE POS TUJUAN',
    sortCode: tidy(address.postalCode),
    sortSide: [address.city, address.district].map(tidy).filter(Boolean).map(s => s.toUpperCase()),
    noResi: tidy(shipping.waybill_number),
    penerima: {
      nama: tidy(shipping.customer_name),
      telp: tidy(shipping.phone),
      alamat: tidy(address.detail),
      wilayah: [address.city, address.district, address.province].map(tidy).filter(Boolean),
    },
    pengirim: {
      nama: tidy(sender?.originName) || 'ZARQA',
      detail: [sender?.originPhone, sender?.originAreaLabel].map(tidy).filter(Boolean),
    },
    meta: [
      { label: 'Kurir', value: [courier, tidy(shipping.courier_service).toUpperCase()].filter(Boolean).join(' ') },
      { label: 'Jumlah', value: `${totalQty} pcs` },
    ],
    orderLabel: 'No. Pesanan',
    orderId: order.id,
    items,
    totalQty,
    itemQr: buildItemQrPayload(items),
  };
}

const DESIGN_KEY = 'zarqa:resi-design';

/** The seller's label design on this device; unknown or broken values fall back to the default. */
export function loadResiDesign(storage: Pick<Storage, 'getItem'> | undefined): ResiDesign {
  try {
    const saved = JSON.parse(storage?.getItem(DESIGN_KEY) ?? 'null') as Partial<ResiDesign> | null;
    if (!saved || typeof saved !== 'object') return DEFAULT_RESI_DESIGN;
    const design = { ...DEFAULT_RESI_DESIGN };
    if (RESI_TEMPLATES.some(t => t.id === saved.template)) design.template = saved.template!;
    if (saved.posisiIsi === 'atas' || saved.posisiIsi === 'bawah') design.posisiIsi = saved.posisiIsi;
    if (RESI_PAPER_SIZES.some(p => p.id === saved.ukuran) && saved.ukuran !== 'custom') design.ukuran = saved.ukuran!;
    if (typeof saved.fontScale === 'number' && saved.fontScale >= 90 && saved.fontScale <= 120) design.fontScale = saved.fontScale;
    return design;
  } catch {
    return DEFAULT_RESI_DESIGN;
  }
}

export function saveResiDesign(storage: Pick<Storage, 'setItem'> | undefined, design: ResiDesign) {
  try {
    storage?.setItem(DESIGN_KEY, JSON.stringify(design));
  } catch {
    // Private mode: the default design is used next time.
  }
}
