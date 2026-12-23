import { formatRupiah } from '@/lib/format';
import { isCod } from '@/lib/payment/cod';
import type { Order } from '@/lib/types/order';
import { COURIERS } from '@/lib/seller/shippingSettings';
import { kurirFromNama } from '@/lib/seller/resiKurir';
import {
  DEFAULT_RESI_DESIGN, PAPER_LIMITS, RESI_PAPER_SIZES, RESI_TEMPLATES, buildItemQrPayload, groupLabelItems,
  type ResiDesign, type ResiLabelView, type WatermarkConfig,
} from '@/lib/seller/resiLabel';

/** ZARQA labels print the packed items above the recipient, with a faint ZARQA watermark. */
export const ZARQA_RESI_DESIGN: ResiDesign = { ...DEFAULT_RESI_DESIGN, posisiIsi: 'atas', showWatermark: true };

export const ZARQA_WATERMARK: WatermarkConfig = {
  enabled: true, text: 'ZARQA', color: '#000000', opacity: 0.12, fontSize: 56, rotation: -30,
  logoEnabled: false, logoOpacity: 0,
};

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
  const courierName = COURIERS.find(c => c.code === shipping.courier)?.name ?? tidy(shipping.courier);
  // The Order List name ("J&T EXPRESS", "SICEPAT") picks the courier logo.
  const courier = kurirFromNama(courierName)?.nama ?? courierName.toUpperCase();
  return {
    key: order.id,
    platformLabel: 'ZARQA',
    kurirNama: courier || 'KURIR',
    layanan: tidy(shipping.courier_service).toUpperCase(),
    // Prepaid orders carry no badge; COD ones show the courier what to collect.
    cod: isCod(order) ? true : null,
    codNote: isCod(order) ? formatRupiah(order.financials.total) : '',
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
      nama: tidy((shipping.origin ?? sender)?.originName) || 'ZARQA',
      detail: [(shipping.origin ?? sender)?.originPhone, (shipping.origin ?? sender)?.originAreaLabel].map(tidy).filter(Boolean),
    },
    meta: [
      { label: 'Kurir', value: [courierName, tidy(shipping.courier_service).toUpperCase()].filter(Boolean).join(' ') },
      { label: 'Jumlah', value: `${totalQty} pcs` },
    ],
    orderLabel: 'No. Pesanan',
    orderId: order.id,
    items,
    totalQty,
    itemQr: buildItemQrPayload(items),
  };
}

/** Made-up order for the label settings preview. */
export const SAMPLE_LABEL_ORDER = {
  id: 'ORD-00000000000000000000000000CONTOH',
  items: [{ productId: 'contoh', sku: 'CONTOH', name: 'Contoh Abaya', color: 'Hitam', size: 'L', quantity: 1, price_at_purchase: 0, image: '' }],
  shipping: {
    courier: 'sicepat', courier_service: 'reg', waybill_number: 'CONTOH-000000001', customer_name: 'Nama Penerima', phone: '081200000000',
    address: { detail: 'Jl. Contoh No. 1 RT 01 RW 02', district: 'Coblong', city: 'Bandung', province: 'Jawa Barat', postalCode: '40131' },
  },
} as unknown as Order;

const DESIGN_KEY = 'zarqa:resi-design';

/** The seller's label design on this device; unknown or broken values fall back to the default. */
export function loadResiDesign(storage: Pick<Storage, 'getItem'> | undefined): ResiDesign {
  try {
    const saved = JSON.parse(storage?.getItem(DESIGN_KEY) ?? 'null') as Partial<ResiDesign> | null;
    if (!saved || typeof saved !== 'object') return ZARQA_RESI_DESIGN;
    const design = { ...ZARQA_RESI_DESIGN };
    if (RESI_TEMPLATES.some(t => t.id === saved.template)) design.template = saved.template!;
    if (saved.posisiIsi === 'atas' || saved.posisiIsi === 'bawah') design.posisiIsi = saved.posisiIsi;
    if (RESI_PAPER_SIZES.some(p => p.id === saved.ukuran)) design.ukuran = saved.ukuran!;
    const within = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && v >= min && v <= max;
    if (within(saved.customW, PAPER_LIMITS.minW, PAPER_LIMITS.maxW)) design.customW = saved.customW;
    if (within(saved.customH, PAPER_LIMITS.minH, PAPER_LIMITS.maxH)) design.customH = saved.customH;
    if (typeof saved.fontScale === 'number' && saved.fontScale >= 90 && saved.fontScale <= 120) design.fontScale = saved.fontScale;
    if (typeof saved.showWatermark === 'boolean') design.showWatermark = saved.showWatermark;
    return design;
  } catch {
    return ZARQA_RESI_DESIGN;
  }
}

export function saveResiDesign(storage: Pick<Storage, 'setItem'> | undefined, design: ResiDesign) {
  try {
    storage?.setItem(DESIGN_KEY, JSON.stringify(design));
  } catch {
    // Private mode: the default design is used next time.
  }
}
