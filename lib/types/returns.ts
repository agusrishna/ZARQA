export const activeReturnStatuses = [
  'submitted', 'offered', 'appealed', 'approved', 'return_shipped', 'received', 'inspection_review', 'inspected', 'refund_drafted', 'refund_processing',
] as const;

export type ReturnStatus = typeof activeReturnStatuses[number] | 'declined' | 'closed_no_refund' | 'refunded';

export const returnLabels: Record<ReturnStatus, string> = {
  submitted: 'Retur menunggu peninjauan',
  offered: 'Menunggu jawaban atas tawaran refund',
  appealed: 'Banding sedang ditinjau',
  approved: 'Pengajuan retur disetujui',
  declined: 'Pengajuan retur ditolak',
  return_shipped: 'Resi pengembalian tercatat',
  received: 'Paket retur diterima',
  inspection_review: 'Pemeriksaan retur perlu peninjauan',
  inspected: 'Pemeriksaan retur selesai',
  refund_drafted: 'Rencana refund sedang ditinjau',
  refund_processing: 'Refund sedang diproses',
  refunded: 'Refund sudah dikirim',
  closed_no_refund: 'Retur ditutup tanpa refund',
};

export interface ReturnSummary {
  status: ReturnStatus;
  decision_note?: string;
  return_shipping?: { courier: string; waybill: string };
  inspection_note?: string;
  resolution_note?: string;
  reason_code?: string;
  refund_amount?: number;
  offer?: { amount: number; note: string; accepted?: boolean; declined?: boolean };
  appeal?: { note: string; from: ReturnStatus; result?: 'granted' | 'rejected'; answer?: string };
}

export interface StaffReturn extends ReturnSummary {
  order_id: string;
  reason: string;
  items?: Array<{ index: number; quantity: number }>;
  photos?: string[];
  // Seconds; past these the system decides for the shop.
  respond_due_at?: number;
  inspect_due_at?: number;
  offer_due_at?: number;
  appeal_photos?: string[];
  stock_disposition?: 'restocked' | 'no_restock';
}
