// Mirrors functions/services/shipping_settings.py and the Firestore rules.
export const COURIERS: { code: string; name: string }[] = [
  { code: 'jne', name: 'JNE' },
  { code: 'jnt', name: 'J&T Express' },
  { code: 'sicepat', name: 'SiCepat' },
  { code: 'anteraja', name: 'AnterAja' },
  { code: 'pos', name: 'Pos Indonesia' },
  { code: 'tiki', name: 'TIKI' },
  { code: 'ninja', name: 'Ninja Xpress' },
  { code: 'lion', name: 'Lion Parcel' },
  { code: 'idexpress', name: 'ID Express' },
  { code: 'sap', name: 'SAP Express' },
  { code: 'jntcargo', name: 'J&T Cargo' },
  { code: 'gojek', name: 'GoSend' },
  { code: 'grab', name: 'GrabExpress' },
  { code: 'lalamove', name: 'Lalamove' },
  { code: 'borzo', name: 'Borzo' },
];
export const DEFAULT_COURIERS = ['jne', 'jnt', 'sicepat'];

export interface ShippingSettingsDraft {
  originName: string;
  originPhone: string;
  originAddress: string;
  originAreaId: string;
  originAreaLabel: string;
  couriers: string[];
}

export function validateShippingSettings(d: ShippingSettingsDraft): string | null {
  if (!d.originName.trim() || d.originName.trim().length > 80) return 'Isi nama kontak gudang (maksimal 80 karakter).';
  if (!/^\+?\d[\d\s-]{6,18}$/.test(d.originPhone.trim())) return 'Isi nomor telepon gudang yang valid.';
  if (!d.originAddress.trim() || d.originAddress.trim().length > 300) return 'Isi alamat gudang (maksimal 300 karakter).';
  if (!d.originAreaId) return 'Pilih area gudang.';
  if (d.couriers.length === 0) return 'Aktifkan paling sedikit satu kurir.';
  if (d.couriers.some((c) => !COURIERS.some((k) => k.code === c))) return 'Ada kurir yang tidak dikenal.';
  return null;
}

// Saved in the order of the list above, so the stored value is stable.
export function orderedCouriers(codes: string[]) {
  return COURIERS.map((c) => c.code).filter((code) => codes.includes(code));
}
