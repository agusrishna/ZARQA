// Desain resi ZARQA, dipindah dari aplikasi ZARQA List Order (src/utils/resiConverterPrint.ts) supaya label
// Seller Center sama dengan label Order List. Bagian pembaca PDF marketplace tidak ikut: di sini label dibuat
// dari pesanan ZARQA (lihat lib/seller/orderResiLabel.ts).
import { KURIR_HEADER_CSS, Z_QR_CSS, escapeHtml, kurirHeaderHtml, loadKurirLogos, zQrHtml } from '@/lib/seller/resiKurir';

export { escapeHtml };
// Satu fungsi render (renderResiDocument) dipakai PREVIEW (iframe srcDoc) dan CETAK (jendela baru) supaya
// hasil cetak = preview. Monokrom untuk printer thermal 203 dpi; barcode & QR dibuat sebagai SVG vektor.

/** Satu baris isi paket. */
export interface ResiLabelItem {
  namaBarang: string;
  warna: string;
  size: string;
  qty: number;
}

/** Watermark opsional (tidak dipakai Seller Center, tetap ada supaya desainnya sama). */
export interface WatermarkConfig {
  enabled: boolean;
  text: string;
  color: string;
  opacity: number;
  fontSize: number;
  rotation: number;
  logoEnabled: boolean;
  logoOpacity: number;
}

const qrValue = (value: string): string =>
  value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[|\r\n\t]/g, ' ')
    .replace(/[^\x20-\x7E]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** Isi QR "SCAN ISI PAKET": satu baris MODEL|WARNA|SIZE|QTY per varian, sama dengan Order List. */
export function buildItemQrPayload(items: ResiLabelItem[]): string {
  return items
    .map(it => ({ ...it, namaBarang: qrValue(it.namaBarang), qty: Math.trunc(it.qty ?? 0) }))
    .filter(it => it.namaBarang && it.qty >= 1)
    .map(it => `${it.namaBarang}|${qrValue(it.warna)}|${qrValue(it.size)}|${it.qty}`)
    .join('\n');
}

// ─── Pengaturan desain (disinkron per user lewat useSyncedSetting) ────────────

export type ResiTemplate = 'modern' | 'bold' | 'ringkas';

// Datar (tanpa objek bersarang) — useSyncedSetting hanya me-merge level teratas dengan DEFAULT.
export interface ResiDesign {
  template: ResiTemplate;
  fontScale: number;            // persen, 90–120
  posisiIsi: 'atas' | 'bawah';  // blok Isi Paket di atas / di bawah blok Penerima
  showPengirim: boolean;
  showJudulAsli: boolean;       // judul produk asli marketplace di bawah tiap item
  showQrIsi: boolean;
  showWatermark: boolean;       // pakai pengaturan Watermark di tab Label Manual
  showCatatan: boolean;
  showMetaTanggal: boolean;
  ukuran: ResiPaperSize;
  customW: number;              // mm, dipakai kalau ukuran = 'custom'
  customH: number;
}

export type ResiPaperSize = '100x150' | '100x100' | '100x75' | 'a6' | '80x100' | 'custom';

export const RESI_PAPER_SIZES: { id: ResiPaperSize; label: string; w: number; h: number }[] = [
  { id: '100x150', label: '100×150', w: 100, h: 150 },
  { id: '100x100', label: '100×100', w: 100, h: 100 },
  { id: '100x75', label: '100×75', w: 100, h: 75 },
  { id: 'a6', label: 'A6 105×148', w: 105, h: 148 },
  { id: '80x100', label: '80×100', w: 80, h: 100 },
  { id: 'custom', label: 'Custom', w: 100, h: 150 },
];

export const PAPER_LIMITS = { minW: 50, maxW: 150, minH: 50, maxH: 200 } as const;

const clampMm = (v: number, min: number, max: number, fallback: number): number =>
  Number.isFinite(v) && v > 0 ? Math.min(max, Math.max(min, Math.round(v))) : fallback;

/** Ukuran kertas (mm) dari desain; custom dijepit ke PAPER_LIMITS. */
export function paperMm(design: Pick<ResiDesign, 'ukuran' | 'customW' | 'customH'>): { w: number; h: number } {
  if (design.ukuran === 'custom') {
    return {
      w: clampMm(design.customW, PAPER_LIMITS.minW, PAPER_LIMITS.maxW, 100),
      h: clampMm(design.customH, PAPER_LIMITS.minH, PAPER_LIMITS.maxH, 150),
    };
  }
  const p = RESI_PAPER_SIZES.find(x => x.id === design.ukuran) ?? RESI_PAPER_SIZES[0];
  return { w: p.w, h: p.h };
}

/** Label pendek (100×100, 80×100, 100×75) memakai tata letak ringkas supaya pesanan biasa tetap satu lembar. */
export const isCompact = (design: Pick<ResiDesign, 'ukuran' | 'customW' | 'customH'>): boolean => paperMm(design).h < 110;
/** Label sangat pendek (100×75): QR isi paket dan footer tidak dicetak. */
export const isMini = (design: Pick<ResiDesign, 'ukuran' | 'customW' | 'customH'>): boolean => paperMm(design).h < 90;

export const paperLabel = (design: Pick<ResiDesign, 'ukuran' | 'customW' | 'customH'>): string => {
  const { w, h } = paperMm(design);
  return `${w}×${h} mm`;
};

export const DEFAULT_RESI_DESIGN: ResiDesign = {
  template: 'modern',
  fontScale: 100,
  posisiIsi: 'bawah',
  showPengirim: true,
  showJudulAsli: false,
  showQrIsi: true,
  showWatermark: false,
  showCatatan: true,
  showMetaTanggal: true,
  ukuran: '100x150',
  customW: 100,
  customH: 150,
};

export const RESI_TEMPLATES: { id: ResiTemplate; label: string; hint: string }[] = [
  { id: 'modern', label: 'Modern', hint: 'Desain standar ZARQA' },
  { id: 'bold', label: 'Bold', hint: 'Kontras maksimal, penerima ekstra besar' },
  { id: 'ringkas', label: 'Ringkas', hint: 'Untuk resi dengan banyak item' },
];

export type ResiDesignToggle = { [K in keyof ResiDesign]: ResiDesign[K] extends boolean ? K : never }[keyof ResiDesign];

export const RESI_DESIGN_TOGGLES: { key: ResiDesignToggle; label: string }[] = [
  { key: 'showPengirim', label: 'Baris pengirim' },
  { key: 'showJudulAsli', label: 'Judul produk asli marketplace' },
  { key: 'showQrIsi', label: 'QR isi paket' },
  { key: 'showWatermark', label: 'Watermark / logo (pengaturan tab Label Manual)' },
  { key: 'showCatatan', label: 'Catatan pembeli' },
  { key: 'showMetaTanggal', label: 'Tanggal kirim / batas kirim' },
];


// ─── View model label (murni) ─────────────────────────────────────────────────

export interface ResiLabelLine extends ResiLabelItem {
  qty: number;
  judul?: string;
}

export interface ResiMeta {
  label: string;
  value: string;
  tanggal?: boolean;
}

export interface ResiLabelView {
  key: string;
  platformLabel: string;
  kurirNama: string;
  layanan: string;
  cod: boolean | null;
  codNote: string;
  sortLabel: string;
  sortCode: string;
  sortSide: string[];
  noResi: string;
  tnc?: string;
  penerima: { nama: string; telp: string; alamat: string; wilayah: string[]; tag?: string };
  pengirim: { nama: string; detail: string[] };
  meta: ResiMeta[];
  orderLabel: string;
  orderId: string;
  items: ResiLabelLine[];   // sudah digabung per varian
  totalQty: number;
  itemQr: string;           // payload MODEL|WARNA|SIZE|QTY (semua item)
  catatan?: string;
  kodePojok?: string;
  /** List Pengambilan yang dipilih saat upload, mis. "Minggu 2 · Selasa · ZARQA TEAM" — hanya dicetak. */
  listRef?: string;
}

const tidy = (s: string): string => s.replace(/\s+/g, ' ').trim();

export function formatBerat(raw: string): string {
  const m = /([\d.,]+)\s*(kg|gr|g)\b/i.exec(raw);
  if (!m) return tidy(raw);
  const n = Number(m[1].replace(',', '.'));
  if (!Number.isFinite(n)) return tidy(raw);
  const kg = /kg/i.test(m[2]) ? n : n / 1000;
  return `${String(Math.round(kg * 100) / 100).replace('.', ',')} kg`;
}

// "20/11/2026 23:59" → "20/11 23:59"
export const formatInTransit = (raw: string): string => /^(\d{2}\/\d{2})\/\d{4}\s+(\d{1,2}:\d{2})/.exec(raw)?.slice(1).join(' ') ?? tidy(raw);

/** Item hasil konversi digabung per varian (namaBarang+warna+size), urutan kemunculan pertama. */
export function groupLabelItems(items: ResiLabelLine[]): ResiLabelLine[] {
  const map = new Map<string, ResiLabelLine>();
  for (const it of items) {
    const key = [it.namaBarang, it.warna, it.size].map(v => tidy(v).toUpperCase()).join('|');
    const prev = map.get(key);
    if (prev) prev.qty += it.qty;
    else map.set(key, { ...it });
  }
  return [...map.values()];
}

// ─── Barcode & QR (SVG vektor, ukuran mm eksplisit) ───────────────────────────

export interface ResiCodes {
  awbBarcode: string;
  awbQr: string;
  orderBarcode: string;
  itemQr: string;
  /** Sisi QR isi paket (mm) — membesar mengikuti jumlah varian supaya modul tetap ≥ ±0,33 mm. */
  itemQrMm?: number;
}

/** Jarak isi dari tepi kiri/kanan kertas: garis tepi (4,4 mm) + ruang dalam — No. resi tegak di luar garis. */
export const SIDE_MM = 6;
export const AWB_BARCODE_MAX_MM = 88; // 100 − 2×6 tepi: barcode resi selebar label
export const ORDER_BARCODE_MAX_MM = 52;
/** QR nomor pesanan, dipakai kalau barcode garisnya tidak muat di dalam garis tepi. */
export const ORDER_QR_MM = 14;
/** Kertas pendek (< 110 mm) → QR resi diperkecil supaya bagian atas label tetap muat. */
export const awbQrMm = (design: ResiDesign): number => (paperMm(design).h < 110 ? 16 : AWB_QR_MM);
/** Lebar maksimal barcode mengikuti lebar kertas (100 mm → 88 selebar label / 52). */
export function barcodeMaxMm(design: ResiDesign): { awb: number; order: number } {
  const { w } = paperMm(design);
  return {
    awb: w - 2 * SIDE_MM,
    order: Math.min(ORDER_BARCODE_MAX_MM, w - 2 * SIDE_MM - 20),
  };
}
export const AWB_BARCODE_H_MM = 14;
export const ORDER_BARCODE_H_MM = 12;   // aturan: bar Code 128 ≥ 12 mm
export const QUIET_MM = 3;
export const AWB_QR_MM = 21;
export const itemQrMm = (design: ResiDesign): number => (isCompact(design) ? 16 : design.template === 'ringkas' ? 18 : 21);
export const ITEM_QR_MAX_MM = 30;
const QR_TARGET_MODULE_MM = 0.33; // ±2,6 dot di 203 dpi — masih terbaca kamera HP & scanner 2D
// Lebar modul = kelipatan dot printer 203 dpi (0,125 mm): 4 / 3 / 2 dot. Diambil yang terbesar yang muat.
const MODULE_MM = [0.5, 0.375, 0.25];

type ToSvg = (opts: Record<string, unknown>) => string;

function svgParts(svg: string): { w: number; h: number; inner: string } {
  const vb = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
  const inner = svg.slice(svg.indexOf('>') + 1, svg.lastIndexOf('</svg>'));
  return { w: Number(vb?.[1] ?? 0), h: Number(vb?.[2] ?? 0), inner };
}

/** Lebar Code 128 (mm) pada modul terkecil yang masih terbaca di printer 203 dpi. */
function code128MinMm(toSVG: ToSvg, text: string): number {
  const x = MODULE_MM[MODULE_MM.length - 1];
  const { w } = svgParts(toSVG({ bcid: 'code128', text, scale: 1, height: 10, paddingwidth: 0, paddingheight: 0 }));
  return (w + 2 * Math.ceil(QUIET_MM / x)) * x;
}

/** Nomor pesanan: barcode garis selama muat, selain itu QR (nomor ZARQA 36 karakter butuh ±113 mm). */
function orderCode(toSVG: ToSvg, text: string, maxWidthMm: number): string {
  if (!text) return '';
  return code128MinMm(toSVG, text) <= maxWidthMm
    ? code128Svg(toSVG, text, maxWidthMm, ORDER_BARCODE_H_MM)
    : qrSvg(toSVG, text, ORDER_QR_MM).svg;
}

/** Code 128: 1 unit viewBox = 1 modul. Lebar total = (modul + 2×quiet) × X mm; quiet zone putih di dalam SVG. */
export function code128Svg(toSVG: ToSvg, text: string, maxWidthMm: number, heightMm: number): string {
  if (!text) return '';
  const { w, h, inner } = svgParts(toSVG({ bcid: 'code128', text, scale: 1, height: 10, paddingwidth: 0, paddingheight: 0 }));
  const x = MODULE_MM.find(m => (w + 2 * Math.ceil(QUIET_MM / m)) * m <= maxWidthMm) ?? MODULE_MM[MODULE_MM.length - 1];
  const q = Math.ceil(QUIET_MM / x);
  const total = w + 2 * q;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-q} 0 ${total} ${h}" width="${(total * x).toFixed(3)}mm" height="${heightMm}mm" preserveAspectRatio="none" shape-rendering="crispEdges" data-module-mm="${x}"><rect x="${-q}" y="0" width="${total}" height="${h}" fill="#fff"/>${inner}</svg>`;
}

/**
 * QR ECC M: bwip menggambar 2 unit per modul; quiet zone 4 modul putih di dalam SVG. Sisi = minMm, membesar
 * (maks. maxMm) kalau isinya padat supaya modul tidak lebih kecil dari ±0,33 mm.
 */
export function qrSvg(
  toSVG: ToSvg, text: string, minMm: number, maxMm = minMm, eclevel: 'M' | 'H' = 'M',
): { svg: string; sizeMm: number } {
  if (!text) return { svg: '', sizeMm: 0 };
  const { w, inner } = svgParts(toSVG({ bcid: 'qrcode', text, scale: 1, eclevel, paddingwidth: 0, paddingheight: 0 }));
  const unit = (w / 2 - 21) % 4 === 0 ? 2 : 1;
  const q = 4 * unit;
  const total = w + 2 * q;
  const sizeMm = Math.round(Math.min(maxMm, Math.max(minMm, (total / unit) * QR_TARGET_MODULE_MM)) * 10) / 10;
  return {
    sizeMm,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-q} ${-q} ${total} ${total}" width="${sizeMm}mm" height="${sizeMm}mm" shape-rendering="crispEdges" data-modules="${w / unit}"><rect x="${-q}" y="${-q}" width="${total}" height="${total}" fill="#fff"/>${inner}</svg>`,
  };
}

export async function buildResiCodes(view: ResiLabelView, design: ResiDesign): Promise<ResiCodes> {
  const bwipjs = await import('bwip-js/browser');
  const toSVG = bwipjs.toSVG as unknown as ToSvg;
  // QR isi paket berlencana "Z" di tengah → koreksi galat H supaya bagian yang tertutup tetap terbaca.
  const itemQr = qrSvg(toSVG, view.itemQr, itemQrMm(design), ITEM_QR_MAX_MM, 'H');
  const max = barcodeMaxMm(design);
  return {
    awbBarcode: code128Svg(toSVG, view.noResi, max.awb, AWB_BARCODE_H_MM),
    awbQr: qrSvg(toSVG, view.noResi, awbQrMm(design)).svg,
    orderBarcode: orderCode(toSVG, view.orderId, max.order),
    itemQr: itemQr.svg,
    itemQrMm: itemQr.sizeMm,
  };
}

// ─── HTML ─────────────────────────────────────────────────────────────────────

const css = (w: number, h: number, awbQr: number): string => `
@page{size:${w}mm ${h}mm;margin:0}
*{margin:0;padding:0;box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
html,body{background:#fff}
html{-webkit-text-size-adjust:100%;text-size-adjust:100%}
body{font-family:'Plus Jakarta Sans Variable',sans-serif;color:#000}
[hidden]{display:none!important}
.label{--fs:1;width:${w}mm;height:${h}mm;overflow:hidden;page-break-after:always;break-after:page;background:#fff;position:relative}
.label:last-of-type{page-break-after:auto;break-after:auto}
.inner{position:relative;z-index:1;min-height:${h}mm;padding:3mm ${SIDE_MM}mm 4mm;display:flex;flex-direction:column}
/* Cadangan 2 mm di atas footer: ikut dihitung saat fit, lalu boleh menyusut kalau hasil cetak sedikit lebih tinggi
   dari layar (Safari iPhone), supaya footer tidak menembus garis tepi. */
.slack{flex:0 0 2mm}
[data-fit] .label:not(.cont)>.inner{height:${h}mm}
[data-fit] .inner>*{flex-shrink:0}
[data-fit] .inner>.slack{flex-shrink:1}
/* Garis tepi + No. resi tegak di luar garis (kiri & kanan) — gaya resi marketplace. */
.label::before{content:'';position:absolute;inset:1.6mm 4.4mm 2.4mm;border:.35mm solid #000;z-index:2;pointer-events:none}
.side{position:absolute;z-index:2;font-family:'JetBrains Mono Variable',monospace;font-size:6pt;font-weight:700;letter-spacing:.06em;line-height:1;white-space:nowrap}
.side-l{left:2.3mm;transform:translate(-50%,-50%) rotate(-90deg)}
.side-r{right:2.3mm;transform:translate(50%,-50%) rotate(90deg)}
.printed{position:absolute;left:3mm;right:3mm;bottom:.7mm;z-index:2;font-size:5pt;font-weight:600;letter-spacing:.04em;text-align:center;line-height:1;white-space:nowrap}
.listref{display:flex;align-items:center;gap:2mm;padding:1mm 0;border-bottom:.35mm solid #000;font-size:calc(var(--fs)*8pt);font-weight:800;line-height:1.15;overflow-wrap:anywhere}
.k{font-size:calc(var(--fs)*5.6pt);font-weight:800;letter-spacing:.16em;text-transform:uppercase;line-height:1.1}
.sort-code,.awb-no,.order-no,.to-phone,.it-qty,.sort-side span{font-family:'JetBrains Mono Variable',monospace}
.top{display:flex;flex-wrap:wrap;align-items:stretch;gap:2.5mm;padding-bottom:2mm}
.part-head{background:#000;color:#fff;border-radius:1.2mm;padding:.8mm 2mm;margin-bottom:1.2mm;font-size:calc(var(--fs)*6.4pt);font-weight:800;letter-spacing:.08em;overflow-wrap:anywhere}
${KURIR_HEADER_CSS}
${Z_QR_CSS}
.cod{margin-left:auto;min-width:27mm;border:.7mm solid #000;border-radius:2.4mm;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:1mm 2mm;text-align:center}
.cod b{font-size:calc(var(--fs)*14pt);font-weight:800;letter-spacing:.02em;line-height:1}
.cod small{font-size:calc(var(--fs)*5.6pt);font-weight:800;letter-spacing:.12em;margin-top:.6mm}
.cod.is-cod{background:#000;color:#fff}
.cod.is-cod b{font-size:calc(var(--fs)*19pt)}
.cod.is-cod small{font-size:calc(var(--fs)*7.4pt);letter-spacing:.02em}
.sort{background:#000;color:#fff;border-radius:2.4mm;padding:1.6mm 3mm 1.8mm;display:flex;align-items:center;gap:3mm}
.sort-main{min-width:0}
.sort .k{opacity:.85;font-size:calc(var(--fs)*6pt);letter-spacing:.12em}
.sort-code{font-weight:800;font-size:max(17pt,calc(var(--fs)*23pt));line-height:1.02;letter-spacing:-.02em;white-space:nowrap}
.sort-side{margin-left:auto;display:flex;flex-direction:column;gap:1mm;align-items:flex-end;min-width:0;max-width:46%}
.sort-side span{border:.4mm solid #fff;border-radius:1.2mm;padding:.4mm 2mm;font-weight:800;font-size:max(8pt,calc(var(--fs)*11pt));max-width:100%;white-space:nowrap}
.sort-side span.long{white-space:normal;overflow-wrap:anywhere;text-align:right;line-height:1.15;font-size:max(7pt,calc(var(--fs)*8.5pt))}
.awb{padding:2mm 0 1.6mm;border-bottom:.35mm solid #000}
/* QR resi kurir di pojok kanan atas, terpisah dari barcode — dipindai terpisah oleh kurir. COD di kepala, sebelah kode layanan. */
.top{display:grid;grid-template-columns:minmax(0,1fr) ${awbQr}mm;column-gap:2.5mm;row-gap:1.6mm}
/* Kepala kurir + kartu kode sortir di kolom kiri; QR resi kurir sendiri di kanan setinggi keduanya. */
.top>.kh,.top>.sort{grid-column:1}
.top>.awb-qr{grid-column:2;grid-row:1 / span 2;align-self:center}
.kh>.cod{margin:0;min-width:0;flex-direction:row;gap:1.2mm;padding:.5mm 1.6mm;border-width:.5mm;border-radius:1.4mm}
.kh>.cod b,.kh>.cod.is-cod b{font-family:'Plus Jakarta Sans Variable',sans-serif;font-size:17pt;line-height:1;white-space:nowrap}
.kh>.cod small,.kh>.cod.is-cod small{margin:0;max-width:12mm;font-size:4.8pt;letter-spacing:.04em;line-height:1.1;text-align:left}
.bc{display:flex;justify-content:center;align-items:center}
.bc svg,.qr svg{display:block;flex:none}
.awb-bc{height:${AWB_BARCODE_H_MM}mm}
/* Barcode resi direntang selebar label (gaya resi marketplace); modul tetap ≥ ukuran asal. */
.awb-bc svg{width:100%!important}
.awb-no{display:flex;align-items:baseline;justify-content:center;gap:2mm;font-weight:800;font-size:calc(var(--fs)*13.5pt);letter-spacing:.08em;margin-top:1.1mm;white-space:nowrap}
.awb-no .k{font-family:'Plus Jakarta Sans Variable',sans-serif;letter-spacing:.14em}
.tnc{font-size:calc(var(--fs)*5pt);text-align:center;margin-top:.4mm}
.to{padding:2mm 0;border-bottom:.35mm solid #000}
.row-k{display:flex;align-items:center;gap:2mm}
.tag{background:#000;color:#fff;font-size:calc(var(--fs)*6pt);font-weight:800;letter-spacing:.12em;padding:.3mm 1.6mm;border-radius:.8mm}
.to-head{display:flex;align-items:baseline;gap:2mm;margin-top:.6mm}
.to-name{font-size:calc(var(--fs)*15pt);font-weight:800;letter-spacing:-.015em;line-height:1.1;min-width:0;overflow-wrap:anywhere}
.to-phone{margin-left:auto;font-size:calc(var(--fs)*9.5pt);font-weight:700;white-space:nowrap}
.to-addr{font-size:calc(var(--fs)*9pt);font-weight:500;line-height:1.28;margin-top:.8mm;overflow-wrap:anywhere}
.chips{display:flex;flex-wrap:wrap;gap:1.2mm;margin-top:1.4mm}
.chips span{border:.35mm solid #000;border-radius:1mm;padding:.3mm 1.6mm;font-size:calc(var(--fs)*7.4pt);font-weight:800;letter-spacing:.02em}
.chips span:first-child{background:#000;color:#fff}
.note{margin-top:1.2mm;font-size:calc(var(--fs)*7.4pt);font-weight:600;border:.35mm dashed #000;border-radius:1mm;padding:.6mm 1.4mm;overflow-wrap:anywhere}
.note .k{display:inline;margin-right:1mm}
.from{font-size:calc(var(--fs)*7.4pt);padding:1.4mm 0;border-bottom:.35mm solid #000;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.from .k{display:inline;margin-right:1mm}
.meta{display:grid;border-bottom:.35mm solid #000}
.meta>div{padding:1.3mm 1.6mm;border-left:.35mm solid #000;min-width:0}
.meta>div:first-child{border-left:0;padding-left:0}
.meta .v{font-size:calc(var(--fs)*8.6pt);font-weight:800;margin-top:.3mm;white-space:nowrap}
.order{display:flex;align-items:center;gap:3mm;padding:1.2mm 0;border-bottom:.7mm solid #000}
.order-no{font-size:calc(var(--fs)*9.6pt);font-weight:800;letter-spacing:.02em;margin-top:.3mm;overflow-wrap:anywhere}
.order-text{min-width:0}
.order-bc{margin-left:auto;flex:none}
.items{display:grid;grid-template-columns:1fr;gap:2.6mm;padding-top:2mm;align-items:start}
.items.has-qr{grid-template-columns:1fr var(--qr)}
.items.at-top{padding-bottom:2mm;border-bottom:.7mm solid #000}
.items-list{min-width:0}
.items-head{display:flex;justify-content:space-between;align-items:center;background:#000;color:#fff;border-radius:1.2mm;padding:.8mm 2mm;font-size:calc(var(--fs)*6.4pt);font-weight:800;letter-spacing:.12em}
.it{display:grid;grid-template-columns:1fr auto 9mm;align-items:center;gap:1.6mm;padding:1.05mm .4mm;border-bottom:.3mm dashed #000}
.it.last{border-bottom:0}
.it-name{display:flex;flex-direction:column;min-width:0;line-height:1.12}
.it-name b{font-size:calc(var(--fs)*9.4pt);font-weight:800;letter-spacing:-.01em;overflow-wrap:anywhere}
.it-name span{font-size:calc(var(--fs)*7.4pt);font-weight:600;overflow-wrap:anywhere}
.it-name i{font-style:normal;font-size:calc(var(--fs)*5.6pt);font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:.2mm}
.it-size{border:.4mm solid #000;border-radius:1.2mm;font-weight:800;font-size:calc(var(--fs)*8.8pt);padding:.25mm 1.4mm;min-width:10mm;text-align:center;white-space:nowrap}
.it-qty{font-weight:800;font-size:calc(var(--fs)*12.5pt);text-align:right}
.it-qty.multi{background:#000;color:#fff;border-radius:1.2mm;text-align:center;padding:.2mm 0}
.items.few .it{padding:2mm .4mm;grid-template-columns:1fr auto 11mm}
.items.few .it-name b{font-size:calc(var(--fs)*12.5pt)}
.items.few .it-name span{font-size:calc(var(--fs)*9pt);margin-top:.3mm}
.items.few .it-size{font-size:calc(var(--fs)*11pt);padding:.4mm 2mm}
.items.few .it-qty{font-size:calc(var(--fs)*16pt)}
.more{margin-top:.8mm;background:#000;color:#fff;border-radius:1.2mm;padding:.6mm 1.6mm;font-size:calc(var(--fs)*7.4pt);font-weight:800;text-align:center;letter-spacing:.02em}
.cont-items{padding-top:0}
.pack-qr{text-align:center}
.pack-qr .cap{font-size:calc(var(--fs)*5.4pt);font-weight:800;letter-spacing:.06em;margin-top:.5mm;white-space:nowrap}
.foot{margin-top:auto;display:flex;align-items:center;justify-content:space-between;border-top:.35mm solid #000;padding-top:1mm}
.brand{font-family:'Instrument Serif',serif;font-size:13pt;letter-spacing:.2em;line-height:1}
.thanks{font-size:6.2pt;font-weight:600;letter-spacing:.02em}
.thanks i{font-style:normal;opacity:.7}
.wm{position:absolute;inset:0;z-index:0;pointer-events:none;overflow:hidden}
.wm-text{position:absolute;top:50%;left:50%;white-space:nowrap;font-weight:800}
.wm-logo{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);max-width:70%;max-height:70%;object-fit:contain}
/* Label pendek: jarak dan huruf dirapatkan; kurir & jumlah sudah ada di kepala dan daftar isi, jadi baris meta
   serta kode nomor pesanan tidak dicetak (nomornya tetap ada sebagai teks). */
.compact .top{row-gap:1mm;padding-bottom:1mm}
.compact .sort{padding:1mm 2.4mm;border-radius:1.8mm}
.compact .sort-side{gap:.6mm}
.compact .sort-side span{padding:.2mm 1.6mm;font-size:8.5pt}
.compact .sort-side span.long{font-size:7pt}
.compact .awb{padding:1mm 0 .8mm}
.compact .awb-bc,.compact .awb-bc svg{height:12mm}
.compact .awb-no{font-size:calc(var(--fs)*12pt);margin-top:.6mm}
.compact .to{padding:1mm 0}
.compact .to-head{margin-top:.3mm}
.compact .to-name{font-size:calc(var(--fs)*13pt)}
.compact .to-addr{font-size:calc(var(--fs)*8.4pt);margin-top:.4mm;line-height:1.22}
.compact .chips{margin-top:.8mm}
.compact .chips span{font-size:calc(var(--fs)*6.8pt);padding:.1mm 1.3mm}
.compact .from{padding:.8mm 0}
.compact .meta,.compact .order-bc{display:none}
.compact .order{padding:.8mm 0;border-bottom-width:.35mm}
.compact .order-text{display:flex;align-items:baseline;gap:2mm}
.compact .order-text .k{white-space:nowrap;letter-spacing:.06em}
.compact .items{padding-top:1mm;gap:2mm}
.compact .items.at-top{padding-bottom:1mm;border-bottom-width:.35mm}
.compact .items.few .it{padding:1mm .4mm}
.compact .items.few .it-name b{font-size:calc(var(--fs)*10.5pt)}
.compact .items.few .it-name span{font-size:calc(var(--fs)*8pt);margin-top:0}
.compact .items.few .it-size{font-size:calc(var(--fs)*9pt);padding:.25mm 1.4mm}
.compact .items.few .it-qty{font-size:calc(var(--fs)*13pt)}
.compact .pack-qr .cap{margin-top:0;font-size:4.6pt;letter-spacing:0}
.compact .foot{padding-top:.5mm}
.compact .brand{font-size:9pt}
.compact .thanks{font-size:5.6pt}
.mini .foot,.mini .items-head{display:none}
.mini .inner{padding-top:2.4mm}
.mini .sort-side{flex-direction:row;max-width:none}
.mini .awb-no{font-size:calc(var(--fs)*11pt);margin-top:.4mm}
.mini .items.few .it{padding:.5mm .4mm}
.mini .it-name{flex-direction:row;flex-wrap:wrap;align-items:baseline;gap:0 1.6mm}
.mini .row-k{float:left;margin:1.6mm 2mm 0 0}
.mini .chips{gap:0 1.6mm;margin-top:.3mm}
.mini .chips span,.mini .chips span:first-child{border:0;padding:0;background:none;color:#000}
/* Template Bold: kontras maksimal, penerima ekstra besar */
.tpl-bold .to-name{font-size:calc(var(--fs)*20pt);font-weight:900}
.tpl-bold .to-addr{font-size:calc(var(--fs)*10.5pt);font-weight:700}
.tpl-bold .to-phone{font-size:calc(var(--fs)*11pt);font-weight:800}
.tpl-bold .chips span{font-size:calc(var(--fs)*8.6pt);border-width:.5mm}
.tpl-bold .to,.tpl-bold .awb,.tpl-bold .meta,.tpl-bold .from{border-bottom-width:.6mm}
.tpl-bold .it-name b{font-weight:900}
.tpl-bold .it{border-bottom-style:solid}
/* Template Ringkas: banyak item */
.tpl-ringkas .it{padding:.55mm .4mm}
.tpl-ringkas .it-name{flex-direction:row;gap:1.2mm;align-items:baseline;flex-wrap:wrap}
.tpl-ringkas .it-name b{font-size:calc(var(--fs)*8.2pt)}
.tpl-ringkas .it-name span{font-size:calc(var(--fs)*7pt)}
.tpl-ringkas .it-size{font-size:calc(var(--fs)*7.6pt);min-width:9mm}
.tpl-ringkas .it-qty{font-size:calc(var(--fs)*10pt)}
.tpl-ringkas .to-addr{font-size:calc(var(--fs)*8pt)}
.tpl-ringkas .to-name{font-size:calc(var(--fs)*13pt)}
${w < 90 ? `/* Kertas sempit: meta 2 kolom, label "NO. RESI" di atas nomornya */
${w < 75 ? '.items.has-qr{grid-template-columns:1fr}' : ''}
.kh-svc,.kh>.cod b,.kh>.cod.is-cod b{font-size:11pt}
.kh>.cod small{display:none}
.awb-left{min-width:0}
.awb-no{flex-wrap:wrap;row-gap:0}
.meta{grid-template-columns:repeat(2,1fr)!important}
.meta>div:nth-child(odd){border-left:0;padding-left:0}
.meta>div:nth-child(n+3){border-top:.35mm solid #000}
` : ''}`;

// Dijalankan di dokumen hasil (preview & cetak): tunggu font, lalu usahakan tiap resi muat 1 lembar selama masih
// terbaca jelas. SEMUA item selalu tercetak — tidak pernah diringkas jadi "+X item lainnya".
//  A. Coba 1 lembar: --fs turun bertahap sampai 0,75 (barcode/QR berukuran mm tetap, kode sortir punya batas
//     bawah) → sembunyikan pelengkap (judul produk asli, S&K kurir) → font alamat sampai 6,5 pt (alamat tidak
//     pernah dipotong) → sembunyikan baris pengirim.
//  B. Tetap tidak muat → kembali ke ukuran normal, lalu baris item terakhir pindah ke lembar lanjutan (HANYA isi
//     paket yang tidak muat, "ISI PAKET (LANJUTAN) · LEMBAR 2/2") sebanyak yang perlu. Lembar 1 tetap terbaca
//     jelas; QR isi paket di lembar 1 berisi semua item. Kalau masih luber, langkah A diulang di lembar 1.
//  C. Kertas pendek/kecil (bagian tetap — kurir, AWB, penerima, meta, order — saja sudah tidak muat walau font
//     minimum): font kembali normal; kurir/sortir/AWB/LIST tetap di lembar 1, bagian lain (penerima, pengirim,
//     meta, order, isi paket) mengisi lembar 1 lalu lembar 2, 3, … berurutan dan UTUH; hanya daftar item yang
//     boleh dipecah per baris. Tiap lembar lanjutan berkepala "LANJUTAN · NO. RESI … · LEMBAR n/N".
/** Diekspor untuk tes CSP: hash kedua variannya wajib ada di script-src firebase.json (jendela cetak/preview mewarisi CSP app). */
export const fitScript = (autoPrint: boolean): string => `
(function(){
  function over(a){var inner=a.querySelector('.inner');return inner.scrollHeight-a.clientHeight>0.5;}
  function overflowOf(a){var inner=a.querySelector('.inner');return Math.round((inner.scrollHeight-a.clientHeight)*10)/10;}
  function fit(){
    var report=[];
    [].slice.call(document.querySelectorAll('.label:not(.cont)')).forEach(function(l){
      var fs0=parseFloat(l.style.getPropertyValue('--fs'))||1;var fs=fs0;var dropped=[];
      var addr=l.querySelector('.to-addr');
      function setFs(v){fs=v;l.style.setProperty('--fs',String(v));}
      function hide(sel){if(!over(l))return;var els=l.querySelectorAll(sel);if(!els.length)return;
        els.forEach(function(el){el.hidden=true;});dropped.push(sel);}
      function shrink(){
        while(over(l)&&fs>0.75)setFs(Math.max(0.75,Math.round((fs-0.025)*1000)/1000));
        hide('.it-name i');hide('.tnc');
        var afs=addr?parseFloat(getComputedStyle(addr).fontSize)*0.75:0;
        while(addr&&over(l)&&afs>6.5){afs=Math.max(6.5,afs-0.25);addr.style.fontSize=afs+'pt';}
        hide('.from');
      }
      shrink();
      var more=l.querySelector('.more');var rows=[].slice.call(l.querySelectorAll('.items-list > .it'));var moved=[];
      var parts=[];
      if(over(l)){
        // Minimal satu baris item harus ikut muat; kalau tidak, bagian lain yang pindah lembar, bukan isinya saja.
        rows.forEach(function(r,i){r.hidden=i>0;});var fixedOver=over(l);rows.forEach(function(r){r.hidden=false;});
        if(fixedOver){
          setFs(fs0);if(addr)addr.style.fontSize='';
          dropped.forEach(function(sel){l.querySelectorAll(sel).forEach(function(el){el.hidden=false;});});dropped=[];
          var ptpl=l.querySelector('template.cont-tpl');
          var newPart=function(){var s=ptpl.content.firstElementChild.cloneNode(true);s.style.setProperty('--fs',String(fs0));
            var pin=s.querySelector('.inner');pin.textContent='';var h=document.createElement('div');h.className='part-head';h.textContent='LANJUTAN · NO. RESI '+(l.getAttribute('data-awb')||'')+' · LEMBAR 00/00';pin.appendChild(h);
            var prev=parts.length?parts[parts.length-1]:l;prev.parentNode.insertBefore(s,prev.nextSibling);parts.push(s);return s;};
          var inner=l.querySelector('.inner');var foot=l.querySelector('.foot');
          var kids=[].slice.call(inner.children).filter(function(c){return !/^(top|sort|awb|listref|slack|foot)$/.test(c.classList[0]);});
          kids.forEach(function(c){inner.removeChild(c);});
          var ki=0;
          var fill=function(){for(;ki<kids.length;ki++){inner.insertBefore(kids[ki],foot);if(over(l)){inner.removeChild(kids[ki]);break;}}};
          fill();
          // Penerima diusahakan tetap di lembar 1 (yang ditempel di paket), walau font perlu diperkecil.
          if(ki<kids.length&&kids[ki].classList.contains('to')){inner.insertBefore(kids[ki],foot);shrink();
            if(over(l)){inner.removeChild(kids[ki]);setFs(fs0);if(addr)addr.style.fontSize='';
              dropped.forEach(function(sel){l.querySelectorAll(sel).forEach(function(el){el.hidden=false;});});dropped=[];}
            else{ki++;fill();}}
          var cur=null;
          for(;ki<kids.length;ki++){var c=kids[ki];if(!cur)cur=newPart();var pin=cur.querySelector('.inner');pin.appendChild(c);
            if(over(cur)&&pin.children.length>2){pin.removeChild(c);cur=newPart();cur.querySelector('.inner').appendChild(c);}
            if(c.classList.contains('items')&&over(cur)){
              var rs=[].slice.call(c.querySelectorAll('.items-list > .it'));var mv=[];
              while(over(cur)&&rs.length-mv.length>1){var rr=rs[rs.length-1-mv.length];rr.parentNode.removeChild(rr);mv.unshift(rr);}
              while(mv.length){cur=newPart();var lst=document.createElement('div');lst.className='items-list';cur.querySelector('.inner').appendChild(lst);
                while(mv.length){lst.appendChild(mv[0]);if(over(cur)&&lst.children.length>1){lst.removeChild(mv[0]);break;}mv.shift();}}
            }
          }
          // Pilihan terakhir kertas sangat kecil: footer disembunyikan, lalu baris LIST pindah ke awal lembar 2.
          if(over(l))shrink();
          if(over(l)&&foot&&!foot.hidden){foot.hidden=true;dropped.push('.foot');}
          var lr=inner.querySelector(':scope > .listref');
          if(over(l)&&lr){var tg=parts.length?parts[0]:newPart();var ti=tg.querySelector('.inner');ti.insertBefore(lr,ti.children[1]||null);}
          // Alamat yang sangat panjang di lembar lanjutan label kecil: huruf lembar itu saja yang dikecilkan.
          parts.forEach(function(s){var pf=fs0;while(over(s)&&pf>0.7){pf=Math.max(0.7,Math.round((pf-0.025)*1000)/1000);s.style.setProperty('--fs',String(pf));}});
          parts.forEach(function(s,j){s.setAttribute('data-id',l.getAttribute('data-id')+'#'+(j+2));
            s.querySelector('.part-head').textContent='LANJUTAN · NO. RESI '+(l.getAttribute('data-awb')||'')+' · LEMBAR '+(j+2)+'/'+(parts.length+1);});
          if(over(l))shrink();
          if(parts.length)dropped.push('bagian → lembar 2–'+(parts.length+1));
          more=null;rows=[];
        }
      }
      if(more&&over(l)&&rows.length){
        setFs(fs0);if(addr)addr.style.fontSize='';
        dropped.forEach(function(sel){l.querySelectorAll(sel).forEach(function(el){el.hidden=false;});});dropped=[];
      }
      while(more&&over(l)&&moved.length<rows.length){
        var before=overflowOf(l);var r=rows[rows.length-1-moved.length];var parent=r.parentNode;var next=r.nextSibling;
        var wasHidden=more.hidden;var oldText=more.textContent;
        parent.removeChild(r);more.hidden=false;more.textContent='Lanjut di lembar 2 — '+(moved.length+1)+' item lagi';
        // Baris hanya dipindah kalau memang mengurangi luberan (kolom QR bisa lebih tinggi dari daftar item).
        if(overflowOf(l)>=before-0.5){parent.insertBefore(r,next);more.hidden=wasHidden;more.textContent=oldText;break;}
        moved.unshift(r);
      }
      if(over(l))shrink();
      // Setelah font diperkecil, ruang yang lowong diisi lagi dengan baris yang tadi dipindah (urut).
      while(moved.length&&!over(l)){var back=moved[0];more.parentNode.insertBefore(back,more);
        if(over(l)){back.parentNode.removeChild(back);break;}moved.shift();}
      if(!moved.length&&more){more.hidden=true;more.textContent='';}
      // QR isi paket yang membesar karena banyak varian dikecilkan lagi (min. 21 mm) kalau masih luber.
      var pq=l.querySelector('.pack-qr svg');var sec=l.querySelector('.items.has-qr');
      if(pq&&sec&&over(l)){var qmm=parseFloat(pq.getAttribute('width'));var q0=qmm;
        while(over(l)&&qmm>21){qmm=Math.max(21,qmm-1);pq.setAttribute('width',qmm+'mm');pq.setAttribute('height',qmm+'mm');sec.style.setProperty('--qr',qmm+'mm');}
        if(qmm<q0)dropped.push('qr '+qmm+'mm');}
      var sheets=[];
      if(moved.length){
        var tpl=l.querySelector('template.cont-tpl');var after=l;
        var addSheet=function(){var s=tpl.content.firstElementChild.cloneNode(true);s.style.setProperty('--fs',String(fs));
          after.parentNode.insertBefore(s,after.nextSibling);after=s;sheets.push(s);return s.querySelector('.items-list');};
        var target=addSheet();
        moved.forEach(function(r){target.appendChild(r);
          if(over(after)&&target.querySelectorAll('.it').length>1){target.removeChild(r);target=addSheet();target.appendChild(r);}});
        var total=sheets.length+1;var idx=rows.length-moved.length;
        sheets.forEach(function(s,i){var n=s.querySelectorAll('.it').length;
          s.setAttribute('data-id',l.getAttribute('data-id')+'#'+(i+2));
          s.querySelector('.cont-sheet').textContent='· LEMBAR '+(i+2)+'/'+total;
          s.querySelector('.cont-range').textContent='item '+(idx+1)+(n>1?'–'+(idx+n):'')+' dari '+rows.length;idx+=n;});
        more.textContent='Lanjut di lembar '+(total>2?'2–'+total:'2')+' — '+moved.length+' item lagi';
      }
      [l].concat(parts,sheets).forEach(function(a){var its=a.querySelectorAll('.items-list > .it');
        its.forEach(function(r,i){r.classList.toggle('last',i===its.length-1&&(a!==l||!more||more.hidden));});});
      var foot=l.querySelector('.foot');if(foot&&over(l)){foot.hidden=true;dropped.push('.foot');}
      report.push({id:l.getAttribute('data-id'),fs:fs,dropped:dropped,sheets:sheets.length+1+parts.length,
        overflow:Math.max.apply(null,[l].concat(parts,sheets).map(overflowOf))});
    });
    window.__resiFit=report;document.documentElement.setAttribute('data-fit','1');
    ${autoPrint ? 'setTimeout(function(){window.focus();window.print();},50);' : ''}
  }
  // Safari menganggap font siap sebelum mulai memuatnya: minta tiap font dulu, baru ukur.
  var ready=document.fonts&&document.fonts.load
    ?Promise.all(['500 12px "Plus Jakarta Sans Variable"','700 12px "JetBrains Mono Variable"','400 12px "Instrument Serif"'].map(function(f){return document.fonts.load(f);})).then(function(){return document.fonts.ready;})
    :Promise.resolve();
  ready.then(fit,fit);
})();`;

export interface RenderOptions {
  fontCss?: string;
  watermark?: WatermarkConfig | null;
  logoDataUrl?: string;
  autoPrint?: boolean;
  title?: string;
  /** Waktu cetak — ditulis kecil di ujung bawah setiap lembar. */
  printedAt?: Date;
  /** Logo kurir (data URL) per id kurir — dari loadKurirLogos. */
  kurirLogos?: Record<string, string>;
}

/** "Dicetak 14/12/2026 10:42" */
export function formatPrintedAt(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `Dicetak ${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

const e = escapeHtml;

// Semua item selalu dirender; kalau tidak muat, script fit memindahkan baris ke lembar lanjutan.
function renderItems(view: ResiLabelView, codes: ResiCodes, design: ResiDesign): string {
  const showQr = design.showQrIsi && !isMini(design) && !!codes.itemQr;
  const few = view.items.length <= 2 && design.template !== 'ringkas';
  const rows = view.items.map((it, i) => `
      <div class="it${i === view.items.length - 1 ? ' last' : ''}">
        <div class="it-name"><b>${e(it.namaBarang)}</b><span>${e(it.warna)}</span>${design.showJudulAsli && it.judul ? `<i>${e(it.judul)}</i>` : ''}</div>
        <span class="it-size">${e(it.size)}</span>
        <span class="it-qty${it.qty > 1 ? ' multi' : ''}">×${e(it.qty)}</span>
      </div>`).join('');
  const cls = ['items', few ? 'few' : '', showQr ? 'has-qr' : '', design.posisiIsi === 'atas' ? 'at-top' : ''].filter(Boolean).join(' ');
  return `
  <section class="${cls}" style="--qr:${codes.itemQrMm || itemQrMm(design)}mm">
    <div class="items-list">
      <div class="items-head"><span>ISI PAKET</span><span>${view.items.length} varian · ${view.totalQty} pcs</span></div>${rows}
      <div class="more" hidden></div>
    </div>
    ${showQr ? `<div class="pack-qr"><div class="qr">${zQrHtml(codes.itemQr)}</div><div class="cap">SCAN ISI PAKET</div></div>` : ''}
  </section>`;
}

function renderLabel(view: ResiLabelView, codes: ResiCodes, design: ResiDesign, opts: RenderOptions): string {
  const cod = view.cod === true
    ? `<div class="cod is-cod"><b>COD</b><small>${e(view.codNote)}</small></div>`
    : view.cod === false ? '<div class="cod"><b>NON-COD</b></div>' : '';
  // Teks panjang (mis. patokan kotak hitam Shopee) dibungkus, tidak dipotong — isinya untuk kurir.
  const cardMm = paperMm(design).w - 2 * SIDE_MM - awbQrMm(design) - 2.5 - 6;
  const sideLen = Math.max(1, ...view.sortSide.filter(s => s.length <= 12).map(s => s.length));
  // 100×75: kedua kotak wilayah berjajar di samping kode pos, bukan bertumpuk.
  const sideMm = isMini(design) ? (cardMm - 24) / Math.max(1, view.sortSide.length) - 0.6 : cardMm * 0.46;
  const sideFitPt = Math.max(6, Math.floor((sideMm - 4.8) / (sideLen * 0.62) * 28.35) / 10);
  const sidePt = `min(${isCompact(design) ? '8.5pt' : 'max(8pt,calc(var(--fs)*11pt))'},${sideFitPt}pt)`;
  const sortSide = view.sortSide.length
    ? `<div class="sort-side">${view.sortSide.map(s => `<span${s.length > 12 ? ' class="long"' : ` style="font-size:${sidePt}"`}>${e(s)}</span>`).join('')}</div>`
    : '';
  // Kode sortir sebaris penuh: huruf dikecilkan sesuai panjangnya supaya muat di kartu (kolom kiri, sebelah QR).
  // Lebar kartu = kertas − tepi − kolom QR − gap − padding; huruf mono ±0,62 em per karakter.
  const sortLen = Math.max(1, (view.sortCode || '—').length);
  const sortAvailMm = cardMm * (sortSide ? 0.52 : 1);
  const sortFitPt = Math.floor((sortAvailMm / (sortLen * 0.62)) * 2.835 * 10) / 10;
  // Nomor pesanan sebaris di samping kodenya: huruf mengikuti panjang nomor (min. 6 pt, lalu membungkus).
  const codeMm = isCompact(design) ? 17 : Number(/ width="([\d.]+)mm"/.exec(codes.orderBarcode)?.[1] ?? 0);
  const orderFitPt = Math.max(6, Math.floor(
    (paperMm(design).w - 2 * SIDE_MM - codeMm - 3.5) / (Math.max(1, view.orderId.length) * 0.625) * 28.35) / 10);
  const p = view.penerima;
  const meta = view.meta.filter(m => design.showMetaTanggal || !m.tanggal);
  const items = renderItems(view, codes, design);
  const penerima = `
  <section class="to">
    <div class="row-k"><span class="k">PENERIMA</span>${p.tag ? `<span class="tag">${e(p.tag)}</span>` : ''}</div>
    <div class="to-head"><span class="to-name">${e(p.nama)}</span>${p.telp ? `<span class="to-phone">${e(p.telp)}</span>` : ''}</div>
    <div class="to-addr">${e(p.alamat)}</div>
    ${p.wilayah.length ? `<div class="chips">${p.wilayah.map(w => `<span>${e(w)}</span>`).join('')}</div>` : ''}
    ${design.showCatatan && view.catatan ? `<div class="note"><span class="k">CATATAN</span>${e(view.catatan)}</div>` : ''}
  </section>`;
  const wm = opts.watermark;
  const watermark = design.showWatermark && wm ? `
  <div class="wm">
    ${wm.enabled && wm.text ? `<div class="wm-text" style="color:${e(wm.color)};opacity:${e(wm.opacity)};font-size:${e(wm.fontSize)}px;transform:translate(-50%,-50%) rotate(${e(wm.rotation)}deg)">${e(wm.text)}</div>` : ''}
    ${wm.logoEnabled && opts.logoDataUrl ? `<img class="wm-logo" src="${e(opts.logoDataUrl)}" style="opacity:${e(wm.logoOpacity)}" alt="">` : ''}
  </div>` : '';

  // Barcode AWB lebih lebar dari ruang di samping QR (kertas sempit + resi panjang) → QR pindah ke bawah barcode.
  const printed = opts.printedAt ? `<div class="printed">${e(formatPrintedAt(opts.printedAt))}</div>` : '';
  const listRef = view.listRef ? `<section class="listref"><span class="tag">LIST</span><span>${e(view.listRef)}</span></section>` : '';
  // Lembar lanjutan = HANYA baris isi paket yang tidak muat di lembar 1 (dikloning script fit bila perlu).
  const sides = view.noResi
    ? ['l', 'r'].flatMap(s => [30, 72].map(t => `<span class="side side-${s}" style="top:${t}%" aria-hidden="true">${e(view.noResi)}</span>`)).join('')
    : '';
  const contTemplate = `<template class="cont-tpl"><article class="label cont" data-id="${e(view.key)}#2">${printed}${sides}
 <div class="inner">
  ${listRef}
  <section class="items cont-items">
    <div class="items-list"><div class="items-head"><span>ISI PAKET (LANJUTAN) <span class="cont-sheet"></span></span><span class="cont-range"></span></div></div>
  </section>
 </div>
</article></template>`;

  return `
<article class="label" data-id="${e(view.key)}" data-awb="${e(view.noResi)}" style="--fs:${(design.fontScale / 100).toFixed(3)}">${watermark}${printed}${sides}
 <div class="inner">
  <header class="top">
    ${kurirHeaderHtml({ nama: view.kurirNama, layanan: view.layanan, via: view.platformLabel, logos: opts.kurirLogos, extra: cod })}
    <div class="qr awb-qr">${codes.awbQr}</div>
    <section class="sort">
      <div class="sort-main"><div class="k">${e(view.sortLabel)}</div><div class="sort-code" style="font-size:min(max(17pt,calc(var(--fs)*${isCompact(design) ? 19 : 23}pt)),${sortFitPt}pt)">${e(view.sortCode || '—')}</div></div>
      ${sortSide}
    </section>
  </header>
  <section class="awb">
    <div class="awb-left">
      <div class="bc awb-bc">${codes.awbBarcode}</div>
      <div class="awb-no"><span class="k">NO. RESI</span>${e(view.noResi)}</div>
      ${view.tnc ? `<div class="tnc">${e(view.tnc)}</div>` : ''}
    </div>
  </section>
  ${design.posisiIsi === 'atas' ? items : ''}
  ${penerima}
  ${design.showPengirim ? `<section class="from"><span class="k">DARI</span> <b>${e(view.pengirim.nama)}</b>${view.pengirim.detail.map(d => ` · ${e(d)}`).join('')}</section>` : ''}
  ${meta.length ? `<section class="meta" style="grid-template-columns:repeat(${meta.length},1fr)">${meta.map(m => `<div><div class="k">${e(m.label)}</div><div class="v">${e(m.value)}</div></div>`).join('')}</section>` : ''}
  <section class="order">
    <div class="order-text"><div class="k">${e(view.orderLabel)}</div><div class="order-no" style="font-size:min(calc(var(--fs)*9.6pt),${orderFitPt}pt)">${e(view.orderId)}</div></div>
    <div class="bc order-bc">${codes.orderBarcode}</div>
  </section>
  ${listRef}
  ${design.posisiIsi === 'atas' ? '' : items}
  <div class="slack"></div>
  <footer class="foot">
    <span class="brand">ZARQA</span>
    <span class="thanks">Terima kasih sudah belanja di ZARQA${view.kodePojok ? ` <i>· ${e(view.kodePojok)}</i>` : ''}</span>
  </footer>
 </div>
 ${contTemplate}
</article>`;
}

/** Dokumen HTML lengkap untuk satu/banyak label — dipakai preview DAN cetak. */
export function renderResiDocument(
  labels: { view: ResiLabelView; codes: ResiCodes }[],
  design: ResiDesign,
  opts: RenderOptions = {},
): string {
  return `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(opts.title ?? 'Resi ZARQA')}</title>
<style>${opts.fontCss ?? ''}
${css(paperMm(design).w, paperMm(design).h, awbQrMm(design))}</style></head><body class="tpl-${e(design.template)}${isCompact(design) ? ' compact' : ''}${isMini(design) ? ' mini' : ''}">${labels.map(l => renderLabel(l.view, l.codes, design, opts)).join('')}
<script>${fitScript(!!opts.autoPrint)}</script></body></html>`;
}

const FONT_LATIN =
  'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
const FONT_LATIN_EXT =
  'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF';

/** Font label (OFL, public/fonts/resi). Alamat absolut karena preview iframe srcDoc tidak punya alamat dasar. */
export function resiFontCss(origin: string): string {
  const face = (family: string, file: string, weight: string, range: string): string =>
    `@font-face{font-family:'${family}';src:url(${origin}/fonts/resi/${file}) format('woff2');font-weight:${weight};font-style:normal;font-display:block;unicode-range:${range}}`;
  return [
    face('Plus Jakarta Sans Variable', 'plus-jakarta-sans-latin-wght-normal.woff2', '200 800', FONT_LATIN),
    face('Plus Jakarta Sans Variable', 'plus-jakarta-sans-latin-ext-wght-normal.woff2', '200 800', FONT_LATIN_EXT),
    face('JetBrains Mono Variable', 'jetbrains-mono-latin-wght-normal.woff2', '100 800', FONT_LATIN),
    face('Instrument Serif', 'instrument-serif-latin-400-normal.woff2', '400', FONT_LATIN),
  ].join('\n');
}

/** Siapkan barcode/QR dan logo kurir lalu render. */
export async function buildResiDocument(
  views: ResiLabelView[],
  design: ResiDesign,
  opts: Omit<RenderOptions, 'fontCss' | 'kurirLogos'> & { origin: string },
): Promise<string> {
  const [codes, kurirLogos] = await Promise.all([
    Promise.all(views.map(v => buildResiCodes(v, design))),
    loadKurirLogos(views.map(v => v.kurirNama)),
  ]);
  return renderResiDocument(views.map((view, i) => ({ view, codes: codes[i] })), design,
    { ...opts, fontCss: resiFontCss(opts.origin), kurirLogos });
}

/** Buka jendela cetak di dalam handler klik supaya tidak diblokir popup blocker. null = diblokir. */
export function openResiPrintWindow(): Window | null {
  const w = window.open('', '_blank', 'width=480,height=760');
  if (w) w.document.write('<p style="font-family:sans-serif;padding:16px">Menyiapkan label…</p>');
  return w;
}

export function writeResiPrintWindow(w: Window, html: string): void {
  w.document.open();
  w.document.write(html);
  w.document.close();
}
