'use client';

import { useState } from 'react';
import type { Address } from '@/lib/data/useAddresses';
import { Input } from '@/components/ui/Input';
import { Textarea } from '@/components/ui/Textarea';
import { Button } from '@/components/ui/Button';
import { PointPicker } from '@/components/ui/PointPicker';
import { cleanPoint } from '@/lib/shipping/point';
import { AreaPicker, type SelectedArea } from '@/components/customer/AreaPicker';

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

// Firestore refuses undefined values, so a removed point is left out entirely.
function withoutPoint(address: Omit<Address, 'id'>) {
  const rest = { ...address };
  delete rest.latitude;
  delete rest.longitude;
  return rest;
}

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
  const [areaMissing, setAreaMissing] = useState(false);

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    // Shipping rates need a provider area ID, so the area must come from the list.
    if (!form.district_id) {
      setAreaMissing(true);
      return;
    }
    onSave({ id: initial?.id ?? crypto.randomUUID(), ...form });
  }

  function selectArea(area: SelectedArea) {
    // A saved point belongs to the old area.
    setForm((prev) => ({ ...withoutPoint(prev), ...area }));
    setAreaMissing(false);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-2">
      <Input placeholder="Label (mis. Rumah, Kantor)" value={form.label} onChange={(e) => set('label', e.target.value)} required />
      <Input placeholder="Nama Penerima" value={form.recipientName} onChange={(e) => set('recipientName', e.target.value)} required />
      <Input placeholder="No. Telepon" value={form.phone} onChange={(e) => set('phone', e.target.value)} required />
      <AreaPicker
        value={{
          district_id: form.district_id,
          province: form.province,
          city: form.city,
          district: form.district,
          postalCode: form.postalCode,
        }}
        onSelect={selectArea}
        invalid={areaMissing}
      />
      {areaMissing && (
        <p role="alert" className="text-xs text-red-600">Pilih kecamatan dari daftar agar ongkir bisa dihitung.</p>
      )}
      <Textarea placeholder="Detail alamat (jalan, no. rumah, patokan)" value={form.detail} onChange={(e) => set('detail', e.target.value)} required />
      <PointPicker value={cleanPoint(form)} hint="Untuk pengiriman instan. Tekan saat kamu berada di alamat ini."
        onChange={(point) => setForm((prev) => ({ ...withoutPoint(prev), ...point }))} />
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
