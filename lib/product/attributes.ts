/** Product details staff can fill in; buyers see the filled ones as specifications. */
export interface AttributeField { id: string; label: string; options?: string[]; placeholder?: string }

const YES_NO = ['Ya', 'Tidak'];

export const ATTRIBUTES: AttributeField[] = [
  { id: 'brand', label: 'Merek', placeholder: 'ZARQA' },
  { id: 'material', label: 'Bahan', placeholder: 'Sabrina anti UV' },
  { id: 'origin', label: 'Asal produk', placeholder: 'Indonesia' },
  { id: 'pattern', label: 'Motif', options: ['Polos', 'Dua warna', 'Bunga', 'Garis', 'Kotak-kotak', 'Abstrak', 'Lainnya'] },
  { id: 'plusSize', label: 'Ukuran besar', options: YES_NO },
  { id: 'custom', label: 'Bisa pesan khusus', options: YES_NO },
  { id: 'halal', label: 'Sertifikat halal', options: ['Bersertifikat', 'Belum bersertifikat'] },
  { id: 'halalNumber', label: 'No. sertifikat halal', placeholder: 'Nomor sertifikat' },
  { id: 'nonHalal', label: 'Bahan nonhalal', options: ['Tidak mengandung', 'Mengandung'] },
  { id: 'care', label: 'Cara perawatan', placeholder: 'Cuci dengan air dingin' },
  { id: 'fit', label: 'Potongan', options: ['Longgar', 'Reguler', 'Pas badan'] },
  { id: 'sleeve', label: 'Tipe lengan', options: ['Panjang', 'Tujuh per delapan', 'Pendek', 'Tanpa lengan', 'Kelelawar', 'Balon'] },
  { id: 'embellishment', label: 'Hiasan', options: ['Tanpa hiasan', 'List', 'Bordir', 'Renda', 'Manik-manik', 'Kancing', 'Lainnya'] },
  { id: 'license', label: 'Izin atau sertifikat lain', placeholder: 'Nomor izin' },
  { id: 'neckline', label: 'Bentuk leher', options: ['Bulat', 'V', 'Tegak', 'Kerah kemeja', 'Lainnya'] },
  { id: 'length', label: 'Panjang pakaian', options: ['Sepinggang', 'Selutut', 'Semata kaki', 'Lainnya'] },
  { id: 'thickness', label: 'Ketebalan bahan', options: ['Tipis', 'Sedang', 'Tebal'] },
  { id: 'lining', label: 'Furing', options: YES_NO },
  { id: 'nursing', label: 'Ramah ibu menyusui', options: YES_NO },
  { id: 'pocket', label: 'Saku', options: YES_NO },
  { id: 'hijab', label: 'Termasuk hijab', options: ['Ya', 'Tidak', 'Tergantung variasi'] },
];
export const ATTRIBUTE_MAX_LENGTH = 100;

/** Known fields with text in them; anything else in the document is dropped. */
export function cleanAttributes(value: unknown): Record<string, string> {
  const data = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const clean: Record<string, string> = {};
  for (const { id } of ATTRIBUTES) {
    const text = typeof data[id] === 'string' ? (data[id] as string).trim().slice(0, ATTRIBUTE_MAX_LENGTH) : '';
    if (text) clean[id] = text;
  }
  return clean;
}

export function attributeRows(value: unknown) {
  const clean = cleanAttributes(value);
  return ATTRIBUTES.filter(({ id }) => clean[id]).map(({ id, label }) => ({ label, value: clean[id] }));
}
