// Titles and parents for the phone header of every seller page that is not a bottom tab.
export const SELLER_TABS = ['/seller/dashboard', '/seller/messages', '/seller/assistant', '/seller/marketing', '/seller/menu'];

const PAGES: Array<[pattern: RegExp, title: string, parent: string]> = [
  [/^\/seller\/orders\/search$/, 'Cari pesanan', '/seller/orders'],
  [/^\/seller\/orders\/bulk-print$/, 'Cetak massal', '/seller/orders'],
  [/^\/seller\/orders\/print-awb$/, 'Cetak resi', '/seller/orders'],
  [/^\/seller\/orders\/[^/]+$/, 'Rincian pesanan', '/seller/orders'],
  [/^\/seller\/orders$/, 'Pesanan', '/seller/dashboard'],
  [/^\/seller\/returns\/[^/]+$/, 'Rincian retur', '/seller/returns'],
  [/^\/seller\/returns$/, 'Pesanan', '/seller/dashboard'],
  [/^\/seller\/messages\/settings$/, 'Pengaturan chat', '/seller/messages'],
  [/^\/seller\/messages\/templates$/, 'Template balasan', '/seller/messages'],
  [/^\/seller\/messages\/[^/]+$/, 'Chat pembeli', '/seller/messages'],
  [/^\/seller\/notifications$/, 'Notifikasi', '/seller/dashboard'],
  [/^\/seller\/performance$/, 'Performa', '/seller/dashboard'],
  [/^\/seller\/finance\/balance$/, 'Saldo toko', '/seller/finance'],
  [/^\/seller\/finance\/income$/, 'Penghasilan', '/seller/finance'],
  [/^\/seller\/finance\/transactions$/, 'Riwayat transaksi', '/seller/finance'],
  [/^\/seller\/finance\/costs$/, 'Refund dan biaya', '/seller/finance'],
  [/^\/seller\/finance\/payouts$/, 'Pencairan dana', '/seller/finance'],
  [/^\/seller\/finance$/, 'Keuangan', '/seller/menu'],
  [/^\/seller\/payments$/, 'Rekonsiliasi pembayaran', '/seller/finance'],
  [/^\/seller\/products\/import$/, 'Impor dan ekspor', '/seller/products'],
  [/^\/seller\/products\/new$/, 'Tambah produk', '/seller/products'],
  [/^\/seller\/products\/.+$/, 'Ubah produk', '/seller/products'],
  [/^\/seller\/products$/, 'Produk Saya', '/seller/dashboard'],
  [/^\/seller\/storefront$/, 'Dekorasi toko', '/seller/menu'],
  [/^\/seller\/vouchers$/, 'Voucher', '/seller/marketing'],
  [/^\/seller\/bundles$/, 'Paket dan kombo hemat', '/seller/marketing'],
  [/^\/seller\/flash-sale$/, 'Flash sale', '/seller/marketing'],
  [/^\/seller\/discounts$/, 'Diskon toko', '/seller/marketing'],
  [/^\/seller\/broadcasts$/, 'Siaran', '/seller/marketing'],
  [/^\/seller\/articles$/, 'Artikel', '/seller/marketing'],
  [/^\/seller\/attribution$/, 'Atribusi promosi', '/seller/marketing'],
  [/^\/seller\/settings\/loyalty$/, 'Poin ZARQA', '/seller/marketing'],
  [/^\/seller\/settings\/cod$/, 'Bayar di Tempat (COD)', '/seller/menu'],
  [/^\/seller\/settings\/returns$/, 'Retur dan refund', '/seller/menu'],
  [/^\/seller\/settings\/label$/, 'Pengaturan cetak label', '/seller/menu'],
  [/^\/seller\/settings\/shipping$/, 'Jasa kirim', '/seller/menu'],
  [/^\/seller\/settings\/warehouse$/, 'Alamat gudang', '/seller/settings/shipping'],
  [/^\/seller\/customers\/.+$/, 'Profil pelanggan', '/seller/customers'],
  [/^\/seller\/customers$/, 'Pelanggan', '/seller/menu'],
  [/^\/seller\/stock-counts$/, 'Riwayat stock opname', '/seller/menu'],
  [/^\/seller\/stock$/, 'Stok menipis', '/seller/menu'],
  [/^\/seller\/dead-stock$/, 'Stok mati', '/seller/menu'],
  [/^\/seller\/users$/, 'Akses staf', '/seller/menu'],
  [/^\/seller\/audit$/, 'Log audit', '/seller/menu'],
];

export function sellerPage(pathname: string) {
  const page = PAGES.find(([pattern]) => pattern.test(pathname));
  return page ? { title: page[1], parent: page[2] } : { title: 'Seller Center', parent: '/seller/dashboard' };
}
