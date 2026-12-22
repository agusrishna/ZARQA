export const activeReturnStatuses = [
  'submitted', 'approved', 'return_shipped', 'received', 'inspection_review', 'inspected', 'refund_drafted', 'refund_processing',
] as const;

export type ReturnStatus = typeof activeReturnStatuses[number] | 'declined' | 'closed_no_refund' | 'refunded';

export const returnLabels: Record<ReturnStatus, string> = {
  submitted: 'Retur menunggu peninjauan',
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
}

export interface StaffReturn extends ReturnSummary {
  order_id: string;
  reason: string;
  items?: Array<{ index: number; quantity: number }>;
  photos?: string[];
  // Seconds; past these the system decides for the shop.
  respond_due_at?: number;
  inspect_due_at?: number;
  stock_disposition?: 'restocked' | 'no_restock';
}
