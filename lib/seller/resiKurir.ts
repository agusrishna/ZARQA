// Jasa kirim, logo, kepala label dan QR "Z" untuk resi ZARQA. Dipindah dari ZARQA List Order
// (src/utils/kurir.ts + src/utils/kurirPrint.ts) supaya resi Seller Center sama dengan Order List.

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Daftar jasa kirim Indonesia — satu sumber untuk: nama baku, deteksi dari teks resi, logo (public/kurir/*.png,
// hitam murni berlatar transparan untuk printer thermal) (kepala label resi converter & manual).
// Murni (tanpa DOM) — dites di src/utils/__tests__/kurir.test.ts.

export interface KurirInfo {
  id: string;
  /** Nama baku huruf besar — ditulis di label & dipakai sebagai kosakata AI / pilihan nama. */
  nama: string;
  /** Penanda nama kurir di teks (nama, domain, layanan khas). Harus cukup spesifik — dipakai juga untuk deteksi. */
  match: RegExp;
  /** Berkas logo di public/kurir (tanpa ekstensi); kosong = wordmark teks. */
  logo?: string;
}

// Urutan penting: yang lebih spesifik dulu (J&T CARGO sebelum J&T EXPRESS, JNE TRUCKING sebelum JNE).
export const KURIR_LIST: KurirInfo[] = [
  { id: 'jtcargo', nama: 'J&T CARGO', match: /\bJ\s?&\s?T\s*CARGO\b|\bJTCARGO\b|jtcargo\.(?:co\.)?id/i },
  { id: 'jnt', nama: 'J&T EXPRESS', match: /\bJ\s?&\s?T\b(?!\s*CARGO)|\bJ\s?&\s?T\s*EXPRESS\b|jet\.co\.id/i, logo: 'jnt' },
  { id: 'jnetrucking', nama: 'JNE TRUCKING', match: /\bJNE\s*TRUCKING\b|\bJTR\d{2,}/i, logo: 'jne' },
  { id: 'jne', nama: 'JNE', match: /\bJNE\b|jne\.co\.id/i, logo: 'jne' },
  { id: 'spx', nama: 'SPX EXPRESS', match: /\bSPX\b|\bSHOPEE\s*EXPRESS\b|spx\.co\.id/i, logo: 'spx' },
  { id: 'sicepat', nama: 'SICEPAT', match: /\bSI\s?CEPAT\b|sicepat\.com|\bHALU\b.*\bSICEPAT\b/i, logo: 'sicepat' },
  { id: 'anteraja', nama: 'ANTERAJA', match: /\bANTER\s?AJA\b|anteraja\.id/i, logo: 'anteraja' },
  { id: 'ninja', nama: 'NINJA XPRESS', match: /\bNINJA\s*(?:XPRESS|EXPRESS|VAN)\b|ninjaxpress\.co/i, logo: 'ninja' },
  { id: 'idexpress', nama: 'ID EXPRESS', match: /\bID\s?EXPRESS\b|idexpress\.com/i, logo: 'idexpress' },
  { id: 'lion', nama: 'LION PARCEL', match: /\bLION\s*PARCEL\b|lionparcel\.com/i, logo: 'lion' },
  { id: 'pos', nama: 'POS INDONESIA', match: /\bPOS\s*(?:INDONESIA|AJA|KILAT)\b|posindonesia\.co\.id/i },
  { id: 'tiki', nama: 'TIKI', match: /\bTIKI\b|tiki\.id/i, logo: 'tiki' },
  { id: 'wahana', nama: 'WAHANA', match: /\bWAHANA\b|wahana\.com/i, logo: 'wahana' },
  { id: 'sap', nama: 'SAP EXPRESS', match: /\bSAP\s*(?:EXPRESS|X)\b|\bSAPX\b|sapx\.id/i, logo: 'sap' },
  { id: 'paxel', nama: 'PAXEL', match: /\bPAXEL\b|paxel\.co/i, logo: 'paxel' },
  { id: 'gosend', nama: 'GOSEND', match: /\bGO[\s-]?SEND\b|\bGOJEK\b/i, logo: 'gojek' },
  { id: 'grab', nama: 'GRABEXPRESS', match: /\bGRAB\s?EXPRESS\b|\bGRAB\s*(?:INSTANT|SAME\s?DAY)\b/i, logo: 'grab' },
  { id: 'lalamove', nama: 'LALAMOVE', match: /\bLALAMOVE\b/i, logo: 'lalamove' },
  { id: 'borzo', nama: 'BORZO', match: /\bBORZO\b/i },
  { id: 'lex', nama: 'LAZADA LOGISTICS', match: /\bLAZADA\s*(?:LOGISTICS|EXPRESS)\b|\bLEX\s?ID\b/i },
  { id: 'rpx', nama: 'RPX', match: /\bRPX\b/i },
  { id: 'sentral', nama: 'SENTRAL CARGO', match: /\bSENTRAL\s*CARGO\b/i },
  { id: 'indah', nama: 'INDAH CARGO', match: /\bINDAH\s*(?:CARGO|LOGISTIK)\b/i },
  { id: 'dakota', nama: 'DAKOTA CARGO', match: /\bDAKOTA\s*(?:CARGO|GROUP)\b/i },
];

const BY_NAMA = new Map(KURIR_LIST.map(k => [k.nama, k]));

/** Kurir dari nama yang diketik/diberikan AI ("SiCepat Ekspres", "jnt", "J&T Express EZ" …); undefined kalau tak dikenal. */
export function kurirFromNama(nama: string | undefined | null): KurirInfo | undefined {
  const n = (nama ?? '').trim();
  if (!n) return undefined;
  const exact = BY_NAMA.get(n.toUpperCase());
  if (exact) return exact;
  if (/^J\s?N\s?T$/i.test(n)) return BY_NAMA.get('J&T EXPRESS');
  return KURIR_LIST.find(k => k.match.test(n));
}

/** Nama baku untuk nama bebas (tidak dikenal → huruf besar apa adanya). */
export const normalizeKurirNama = (nama: string): string => kurirFromNama(nama)?.nama ?? nama.trim().toUpperCase();

// Kata yang menyerupai nama kurir tapi bukan (nama marketplace / umum) — tidak dihitung saat deteksi teks.
const NOISE = /\b(?:SHOPEE|TOKOPEDIA|TIKTOK|LAZADA|BUKALAPAK|BLIBLI)\b(?!\s*(?:EXPRESS|LOGISTICS))/gi;

/**
 * Deteksi kurir dari teks halaman resi: hitung kemunculan penanda tiap kurir; pemenang harus unggul jelas
 * (bukan seri). Sinyal cadangan setelah logo — undefined kalau tidak yakin.
 */
export function detectKurirFromText(texts: string[]): KurirInfo | undefined {
  const scores = new Map<KurirInfo, number>();
  for (const raw of texts) {
    const s = raw.replace(NOISE, ' ');
    if (!s.trim()) continue;
    // Satu potongan teks = satu suara untuk kurir PERTAMA yang cocok (daftar urut spesifik → umum).
    const hit = KURIR_LIST.find(k => k.match.test(s));
    if (hit) scores.set(hit, (scores.get(hit) ?? 0) + 1);
  }
  const ranked = [...scores].sort((a, b) => b[1] - a[1]);
  if (ranked.length === 0) return undefined;
  if (ranked.length > 1 && ranked[1][1] === ranked[0][1]) return undefined;
  return ranked[0][0];
}

/** URL logo (relatif ke root aplikasi) atau '' kalau kurir tidak punya logo. */
export const kurirLogoPath = (k: KurirInfo | undefined): string => (k?.logo ? `/kurir/${k.logo}.png` : '');

/** "JNE REG" → { kurir: JNE, layanan: 'REG' }; "SiCepat Halu" → { SICEPAT, 'HALU' }. Tak dikenal → layanan ''. */
export function splitKurirLayanan(raw: string): { kurir: KurirInfo | undefined; nama: string; layanan: string } {
  const text = raw.trim();
  const kurir = kurirFromNama(text);
  if (!kurir) return { kurir, nama: text.toUpperCase(), layanan: '' };
  const m = kurir.match.exec(text);
  const rest = m ? (text.slice(0, m.index) + ' ' + text.slice(m.index + m[0].length)) : '';
  const layanan = rest.replace(/\b(?:EXPRESS|EKSPRES|XPRESS|INDONESIA|CARGO|PARCEL)\b/gi, ' ').replace(/[^\p{L}\p{N}+ ]/gu, ' ').replace(/\s+/g, ' ').trim().toUpperCase();
  return { kurir, nama: kurir.nama, layanan };
}

// Kepala label per jasa kirim + QR "Z" — dipakai resi Label Converter (resiConverterPrint.ts) DAN resi manual
// (zarqaConverter.ts printResiLabels). Desain monokrom untuk printer thermal 203 dpi: logo asli kurir sudah
// dikonversi hitam murni (public/kurir/*.png).
const e = escapeHtml;

// ─── Logo (data URL, di-cache per sesi) ───────────────────────────────────────

const logoCache = new Map<string, Promise<string>>();

/** Logo kurir sebagai data URL (disematkan ke dokumen cetak/preview). '' kalau tidak ada / gagal dimuat. */
export function loadKurirLogo(k: KurirInfo | undefined): Promise<string> {
  const path = kurirLogoPath(k);
  if (!path) return Promise.resolve('');
  let p = logoCache.get(path);
  if (!p) {
    p = fetch(path)
      .then(r => (r.ok ? r.blob() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(blob => new Promise<string>((resolve, reject) => {
        const fr = new FileReader();
        fr.onload = () => resolve(String(fr.result));
        fr.onerror = () => reject(fr.error);
        fr.readAsDataURL(blob);
      }))
      .catch(err => { console.warn('[Resi] Logo kurir gagal dimuat:', path, err); logoCache.delete(path); return ''; });
    logoCache.set(path, p);
  }
  return p;
}

/** Logo untuk sekumpulan nama kurir → { [id kurir]: dataUrl }. */
export async function loadKurirLogos(namaList: string[]): Promise<Record<string, string>> {
  const kurirs = [...new Map(namaList.map(n => kurirFromNama(n)).filter((k): k is KurirInfo => !!k).map(k => [k.id, k])).values()];
  const urls = await Promise.all(kurirs.map(loadKurirLogo));
  return Object.fromEntries(kurirs.map((k, i) => [k.id, urls[i]]).filter(([, u]) => u));
}

// ─── Kepala label ─────────────────────────────────────────────────────────────

export const KURIR_HEADER_CSS = `
.kh{display:grid;grid-template-columns:minmax(0,auto) minmax(0,1fr) auto;align-items:center;column-gap:2mm;min-width:0;color:#000}
.kh-mark{display:flex;flex-direction:column;gap:.6mm;min-width:0}
.kh-logo{display:block;height:3.8mm;width:auto;max-width:22mm;object-fit:contain;object-position:left center}
.kh-word{font-family:'Plus Jakarta Sans Variable',sans-serif;font-weight:900;font-size:9pt;letter-spacing:-.02em;line-height:1;white-space:nowrap}
.kh-sub{font-size:5pt;font-weight:700;letter-spacing:.12em;text-transform:uppercase;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1}
.kh-sub b{font-weight:900}
.kh-svc{justify-self:center;font-family:'Plus Jakarta Sans Variable',sans-serif;font-weight:800;font-size:17pt;letter-spacing:.01em;line-height:1;white-space:nowrap}
`;

/**
 * Kepala label gaya resi marketplace: logo kurir kecil (atau nama) di kiri + platform kecil di bawahnya,
 * kode layanan (REG/EZ/ECO/…) besar di tengah; `extra` (HTML tepercaya, mis. badge COD) di kanannya.
 */
export function kurirHeaderHtml(opts: { nama: string; layanan?: string; via?: string; logos?: Record<string, string>; extra?: string }): string {
  const k = kurirFromNama(opts.nama);
  const nama = k?.nama ?? (opts.nama.trim().toUpperCase() || 'KURIR');
  const logo = k ? opts.logos?.[k.id] : '';
  const sub = opts.via ? `via <b>${e(opts.via)}</b>` : '';
  return `<div class="kh" data-kurir="${e(k?.id ?? 'lainnya')}">
    <div class="kh-mark">${logo ? `<img class="kh-logo" src="${e(logo)}" alt="${e(nama)}">` : `<span class="kh-word">${e(nama)}</span>`}${sub ? `<div class="kh-sub">${sub}</div>` : ''}</div>
    <span class="kh-svc">${e(opts.layanan ?? '')}</span>${opts.extra ?? ''}
  </div>`;
}

// ─── QR dengan "Z" di tengah ──────────────────────────────────────────────────

// Z geometris + garis tengah (Ƶ) — vektor, tanpa bergantung font.
const Z_SVG = '<svg viewBox="0 0 20 20" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><rect width="20" height="20" rx="4.6" fill="#000"/><path d="M5.2 4.9h9.6v2.3l-6.6 7.6h6.8v2.3H5V14.8l6.6-7.6H5.2z" fill="#fff"/><rect x="6.2" y="9.05" width="7.6" height="1.9" rx=".4" fill="#fff"/></svg>';

export const Z_QR_CSS = `
.zqr{position:relative;display:inline-block;line-height:0}
.zqr>svg,.zqr>img{display:block}
.zqr-z{position:absolute;left:50%;top:50%;width:21%;transform:translate(-50%,-50%);padding:1.6%;background:#fff;border-radius:28%;line-height:0}
.zqr-z svg{display:block;width:100%;height:auto}
`;

/**
 * Bungkus QR (SVG atau <img>) dengan lencana Z di tengah. Lencana menutup ±9% modul — QR WAJIB dibuat dengan
 * koreksi galat level H (±30%) supaya tetap terbaca.
 */
export const zQrHtml = (qr: string): string => (qr ? `<span class="zqr">${qr}<span class="zqr-z">${Z_SVG}</span></span>` : '');
