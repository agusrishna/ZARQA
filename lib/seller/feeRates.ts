/** Midtrans fees per payment type, entered by the owner. percent is kept in hundredths (0,7% = 70), as finance_auto.py reads it. */
export const FEE_TYPES = [
  { id: 'bank_transfer', label: 'Virtual account' },
  { id: 'echannel', label: 'Mandiri Bill' },
  { id: 'qris', label: 'QRIS' },
  { id: 'gopay', label: 'GoPay' },
  { id: 'shopeepay', label: 'ShopeePay' },
  { id: 'cstore', label: 'Alfamart / Indomaret' },
  { id: 'cod', label: 'COD' },
] as const;

export type FeeType = (typeof FEE_TYPES)[number]['id'];
export type FeeRates = Partial<Record<FeeType, { flat: number; percent: number }>>;
export type FeeForm = Record<FeeType, { flat: string; percent: string }>;

export function feeForm(rates: FeeRates): FeeForm {
  return Object.fromEntries(FEE_TYPES.map(({ id }) => {
    const rate = rates[id];
    return [id, { flat: rate?.flat ? String(rate.flat) : '', percent: rate?.percent ? String(rate.percent / 100).replace('.', ',') : '' }];
  })) as FeeForm;
}

export function parseFees(form: FeeForm): { rates: FeeRates } | { error: string } {
  const rates: FeeRates = {};
  for (const { id, label } of FEE_TYPES) {
    const flatText = form[id].flat.trim().replace(/\./g, '');
    const percentText = form[id].percent.trim().replace(',', '.');
    if (!/^\d{0,6}$/.test(flatText)) return { error: `${label}: isi biaya tetap dalam rupiah.` };
    if (!/^(\d{1,2}(\.\d{1,2})?)?$/.test(percentText)) return { error: `${label}: isi persen di bawah 100, paling banyak dua angka di belakang koma.` };
    const flat = Number(flatText);
    const percent = Math.round(Number(percentText) * 100);
    if (flat || percent) rates[id] = { flat, percent };
  }
  return { rates };
}
