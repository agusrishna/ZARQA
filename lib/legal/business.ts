/** Who runs the shop, shown on the legal pages. */
export const BUSINESS = {
  name: 'ZARQA',
  address: 'Kp. Margamukti RT 002 RW 001, Desa Sukawening, Kec. Ciwidey, Kab. Bandung',
  whatsapp: '+62 838-6354-2013',
  email: 'zarqafashionid@gmail.com',
};

/** True until the owner has approved the text; the pages then show a draft notice. */
export const LEGAL_DRAFT = true;
export const LEGAL_UPDATED = '23 Desember 2026';

export function whatsappLink(phone = BUSINESS.whatsapp) {
  return `https://wa.me/${phone.replace(/\D/g, '')}`;
}
