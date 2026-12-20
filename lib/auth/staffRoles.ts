import type { UserRole } from '@/lib/types/stats';

export const STAFF_ROLE_OPTIONS: { id: UserRole; label: string; description: string }[] = [
  { id: 'owner', label: 'Owner', description: 'Semua akses, termasuk mengatur akun staf.' },
  { id: 'operations', label: 'Operasional', description: 'Pesanan, pengiriman, dan tindak lanjut pelanggan.' },
  { id: 'warehouse_manager', label: 'Kepala gudang', description: 'Pengelolaan gudang, produk, dan pengiriman.' },
  { id: 'warehouse_staff', label: 'Staf gudang', description: 'Menyiapkan pesanan dan pengiriman.' },
  { id: 'customer_support', label: 'Admin chat', description: 'Percakapan dan bantuan pesanan pelanggan.' },
  { id: 'catalog_manager', label: 'Admin katalog', description: 'Produk, foto, dan tampilan katalog.' },
  { id: 'marketing', label: 'Marketing', description: 'Voucher, promosi, dan performa kampanye.' },
  { id: 'finance', label: 'Keuangan', description: 'Ringkasan keuangan dan rekonsiliasi pembayaran.' },
  { id: 'returns_manager', label: 'Admin retur', description: 'Memproses permintaan retur dan tindak lanjutnya.' },
];
