'use client';

import { useState } from 'react';
import type { Address } from '@/lib/data/useAddresses';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { Button } from '@/components/ui/Button';

const empty: Omit<Address, 'id'> = {
  label: '',
  recipientName: '',
  phone: '',
  province: '',
  city: '',
  district: '',
  district_id: '',
  postalCode: '',
  detail: '',
  isDefault: false,
};

export function AddressForm({
  initial,
  onSave,
  onCancel,
  saving,
}: {
  initial?: Address;
  onSave: (address: Address) => void;
  onCancel?: () => void;
  saving?: boolean;
}) {
  const [form, setForm] = useState<Omit<Address, 'id'>>(initial ?? empty);

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onSave({ id: initial?.id ?? crypto.randomUUID(), ...form });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-2">
      <Input placeholder="Label (mis. Rumah, Kantor)" value={form.label} onChange={(e) => set('label', e.target.value)} required />
      <Input placeholder="Nama Penerima" value={form.recipientName} onChange={(e) => set('recipientName', e.target.value)} required />
      <Input placeholder="No. Telepon" value={form.phone} onChange={(e) => set('phone', e.target.value)} required />
      <div className="grid grid-cols-2 gap-2">
        <Input placeholder="Provinsi" value={form.province} onChange={(e) => set('province', e.target.value)} />
        <Input placeholder="Kota" value={form.city} onChange={(e) => set('city', e.target.value)} />
        <Input placeholder="Kecamatan" value={form.district} onChange={(e) => set('district', e.target.value)} />
        <Input placeholder="Kode Pos" value={form.postalCode} onChange={(e) => set('postalCode', e.target.value)} />
      </div>
      <Input
        placeholder="Kode Distrik Biteship (district_id)"
        value={form.district_id}
        onChange={(e) => set('district_id', e.target.value)}
        required
      />
      <Textarea placeholder="Detail alamat (jalan, no. rumah, patokan)" value={form.detail} onChange={(e) => set('detail', e.target.value)} required />
      <label className="flex items-center gap-2 text-sm text-neutral-700">
        <input type="checkbox" checked={form.isDefault} onChange={(e) => set('isDefault', e.target.checked)} />
        Jadikan alamat utama
      </label>
      <div className="flex gap-2 pt-1">
        {onCancel && (
          <Button type="button" variant="secondary" onClick={onCancel} className="flex-1">
            Batal
          </Button>
        )}
        <Button type="submit" disabled={saving} className="flex-1">
          {saving ? 'Menyimpan...' : 'Simpan Alamat'}
        </Button>
      </div>
    </form>
  );
}
