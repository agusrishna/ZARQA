import { activeReturnStatuses, type ReturnStatus } from '@/lib/types/returns';

export interface ReturnGroup { id: string; label: string; statuses: ReturnStatus[] }

// Queues by who has to act next and on what.
export const RETURN_GROUPS: ReturnGroup[] = [
  { id: 'active', label: 'Semua aktif', statuses: [...activeReturnStatuses] },
  { id: 'review', label: 'Perlu ditinjau', statuses: ['submitted', 'appealed'] },
  { id: 'buyer', label: 'Menunggu kiriman pembeli', statuses: ['offered', 'approved'] },
  { id: 'parcel', label: 'Periksa barang', statuses: ['return_shipped', 'received'] },
  { id: 'refund', label: 'Putuskan refund', statuses: ['inspected', 'inspection_review', 'refund_drafted'] },
  { id: 'refunding', label: 'Refund diproses', statuses: ['refund_processing'] },
  { id: 'done', label: 'Selesai', statuses: ['refunded', 'declined', 'closed_no_refund'] },
];

export const RETURN_ACTION: Record<ReturnStatus, { action: string; urgent: boolean }> = {
  submitted: { action: 'Tinjau Pengajuan', urgent: true },
  offered: { action: 'Lihat Tawaran', urgent: false },
  appealed: { action: 'Putuskan Banding', urgent: true },
  approved: { action: 'Lihat Rincian', urgent: false },
  return_shipped: { action: 'Catat Penerimaan', urgent: true },
  received: { action: 'Periksa Barang', urgent: true },
  inspection_review: { action: 'Putuskan', urgent: true },
  inspected: { action: 'Putuskan', urgent: true },
  refund_drafted: { action: 'Tinjau Draf Refund', urgent: true },
  refund_processing: { action: 'Lihat Refund', urgent: false },
  refunded: { action: 'Lihat Rincian', urgent: false },
  declined: { action: 'Lihat Rincian', urgent: false },
  closed_no_refund: { action: 'Lihat Rincian', urgent: false },
};

export const returnGroup = (id: string | null) => RETURN_GROUPS.find((group) => group.id === id) ?? RETURN_GROUPS[0];
