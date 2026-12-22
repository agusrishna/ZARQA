'use client';

import { useEffect, useState } from 'react';
import { EmailAuthProvider, reauthenticateWithCredential, type User } from 'firebase/auth';
import { deleteDoc, doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase/client';

export type DeletionStatus = 'pending' | 'processing' | 'photos' | 'blocked' | 'done';
export interface DeletionRequest { status: DeletionStatus; reason?: string }

const request = (uid: string) => doc(db, 'zarqa_account_deletions', uid);

export const BLOCK_REASONS: Record<string, string> = {
  order: 'Masih ada pesanan yang berjalan. Selesaikan atau batalkan dulu, lalu ajukan lagi.',
  return: 'Masih ada retur yang berjalan. Ajukan lagi setelah retur selesai.',
  refund: 'Masih ada refund yang belum dikirim. Ajukan lagi setelah dananya kamu terima.',
  return_window: 'Masa pengajuan retur pesanan terakhirmu belum lewat. Ajukan lagi setelah batas waktunya habis.',
  payment: 'Ada pembayaran yang masih kami periksa. Ajukan lagi setelah pemeriksaannya selesai.',
  cod: 'COD di akun ini sedang ditutup sementara karena ada paket yang tidak diterima. Ajukan lagi setelah masa itu lewat.',
  staff: 'Akun ini punya akses staf. Minta pemilik toko mencabut aksesnya dulu.',
};

/** undefined while loading, null when nothing was asked. */
export function useDeletionRequest(uid?: string) {
  const [state, setState] = useState<{ uid: string; value: DeletionRequest | null }>();
  useEffect(() => {
    if (!uid) return;
    return onSnapshot(request(uid),
      (snapshot) => setState({ uid, value: (snapshot.data() as DeletionRequest | undefined) ?? null }),
      () => setState({ uid, value: null }));
  }, [uid]);
  return state?.uid === uid ? state?.value : undefined;
}

export async function requestDeletion(user: User, password: string) {
  await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email ?? '', password));
  // The database checks how recent the sign-in is, so it needs the new token.
  await user.getIdToken(true);
  await setDoc(request(user.uid), { status: 'pending', updatedAt: serverTimestamp() });
}

export const withdrawDeletion = (uid: string) => deleteDoc(request(uid));
