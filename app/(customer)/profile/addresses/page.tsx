'use client';

import { useState } from 'react';
import { Plus, Trash2, Pencil } from 'lucide-react';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useAddresses, type Address } from '@/lib/data/useAddresses';
import { AddressForm } from '@/components/customer/AddressForm';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';

export default function AddressesPage() {
  const { user, loading: authLoading } = useAuth();
  const { addresses, loading, upsert, remove, setDefault } = useAddresses();
  const [editing, setEditing] = useState<Address | 'new' | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);

  if (!authLoading && !user) {
    return (
      <p className="p-6 text-center text-sm text-neutral-500">
        <a href="/login" className="font-semibold text-neutral-900 underline">Masuk</a> untuk mengelola alamat Anda.
      </p>
    );
  }

  async function handleSave(address: Address) {
    setSaving(true);
    setSaveError(false);
    try {
      await upsert(address);
      setEditing(null);
    } catch {
      setSaveError(true);
    } finally {
      setSaving(false);
    }
  }

  if (editing) {
    return (
      <div className="p-4">
        <h1 className="mb-3 text-lg font-semibold text-neutral-900">
          {editing === 'new' ? 'Tambah Alamat' : 'Ubah Alamat'}
        </h1>
        <AddressForm
          initial={editing === 'new' ? undefined : editing}
          onSave={handleSave}
          onCancel={() => { setSaveError(false); setEditing(null); }}
          saving={saving}
        />
        {saveError && <p role="alert" className="mt-2 text-sm text-red-600">Alamat belum tersimpan. Coba lagi.</p>}
      </div>
    );
  }

  return (
    <div className="p-4">
      <div className="mb-3 flex items-center justify-between">
        <h1 className="text-lg font-semibold text-neutral-900">Alamat Saya</h1>
        <Button size="sm" onClick={() => setEditing('new')}>
          <Plus size={14} /> Tambah
        </Button>
      </div>

      {!loading && addresses.length === 0 && (
        <p className="py-6 text-center text-sm text-neutral-500">Belum ada alamat tersimpan.</p>
      )}

      <div className="space-y-3">
        {addresses.map((address) => (
          <div key={address.id} className="rounded-lg border border-neutral-200 p-3">
            <div className="mb-1 flex items-center gap-2">
              <p className="text-sm font-semibold text-neutral-900">{address.label}</p>
              {address.isDefault && <Badge>Utama</Badge>}
            </div>
            <p className="text-sm text-neutral-700">{address.recipientName} · {address.phone}</p>
            <p className="text-xs text-neutral-500">
              {address.detail}, {address.district}, {address.city}, {address.province} {address.postalCode}
            </p>
            <div className="mt-2 flex items-center gap-3 text-xs">
              <button onClick={() => setEditing(address)} className="flex items-center gap-1 text-neutral-600">
                <Pencil size={12} /> Ubah
              </button>
              {!address.isDefault && (
                <button onClick={() => setDefault(address.id)} className="text-neutral-600">
                  Jadikan Utama
                </button>
              )}
              <button onClick={() => remove(address.id)} className="flex items-center gap-1 text-accent">
                <Trash2 size={12} /> Hapus
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
