'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { api, errMsg } from '@/lib/api';
import type { Vendor } from '@/lib/types';
import { Button, Field, Input, Modal, Textarea, Toggle } from '@/components/ui';

type Form = {
  code: string;
  name: string;
  contact_person: string;
  phone: string;
  email: string;
  gstin: string;
  address: string;
  city: string;
  exchange_window_days: string;
  notes: string;
  is_active: boolean;
};

const empty: Form = {
  code: '',
  name: '',
  contact_person: '',
  phone: '',
  email: '',
  gstin: '',
  address: '',
  city: '',
  exchange_window_days: '90',
  notes: '',
  is_active: true,
};

export default function VendorFormModal({
  open,
  vendor,
  onClose,
  onSaved,
}: {
  open: boolean;
  vendor?: Vendor | null;
  onClose: () => void;
  onSaved: (v: Vendor) => void;
}) {
  const [f, setF] = useState<Form>(empty);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setF(
      vendor
        ? {
            code: vendor.code ?? '',
            name: vendor.name ?? '',
            contact_person: vendor.contact_person ?? '',
            phone: vendor.phone ?? '',
            email: vendor.email ?? '',
            gstin: vendor.gstin ?? '',
            address: vendor.address ?? '',
            city: vendor.city ?? '',
            exchange_window_days: String(vendor.exchange_window_days ?? 90),
            notes: vendor.notes ?? '',
            is_active: vendor.is_active,
          }
        : empty,
    );
  }, [open, vendor]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }));

  const save = async () => {
    if (!f.name.trim()) return toast.error('Vendor name is required');
    const days = Number(f.exchange_window_days);
    if (!Number.isFinite(days) || days < 0) return toast.error('Exchange window must be 0 or more days');
    const body = {
      code: f.code.trim() || undefined,
      name: f.name.trim(),
      contact_person: f.contact_person.trim() || null,
      phone: f.phone.trim() || null,
      email: f.email.trim() || null,
      gstin: f.gstin.trim().toUpperCase() || null,
      address: f.address.trim() || null,
      city: f.city.trim() || null,
      exchange_window_days: Math.round(days),
      notes: f.notes.trim() || null,
      is_active: f.is_active,
    };
    setSaving(true);
    try {
      const v = vendor ? await api.put<Vendor>(`/vendors/${vendor.id}`, body) : await api.post<Vendor>('/vendors', body);
      toast.success(vendor ? 'Vendor updated' : 'Vendor created');
      onSaved(v);
      onClose();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={vendor ? `Edit vendor — ${vendor.name}` : 'New vendor'}
      size="lg"
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} loading={saving}>
            {vendor ? 'Save changes' : 'Create vendor'}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Vendor name" required>
          <Input value={f.name} onChange={(e) => set('name', e.target.value)} autoFocus />
        </Field>
        <Field label="Code" hint={vendor ? undefined : 'Leave blank to auto-generate (V0001…)'}>
          <Input value={f.code} onChange={(e) => set('code', e.target.value.toUpperCase())} placeholder="Auto" />
        </Field>
        <Field label="Contact person">
          <Input value={f.contact_person} onChange={(e) => set('contact_person', e.target.value)} />
        </Field>
        <Field label="Phone">
          <Input value={f.phone} onChange={(e) => set('phone', e.target.value)} inputMode="tel" />
        </Field>
        <Field label="Email">
          <Input type="email" value={f.email} onChange={(e) => set('email', e.target.value)} />
        </Field>
        <Field label="GSTIN">
          <Input value={f.gstin} onChange={(e) => set('gstin', e.target.value.toUpperCase())} maxLength={15} className="font-mono" />
        </Field>
        <Field label="City">
          <Input value={f.city} onChange={(e) => set('city', e.target.value)} />
        </Field>
        <Field label="Exchange window (days)" required hint="Days after stock-in during which unsold pieces can be exchanged with this vendor">
          <Input type="number" min={0} value={f.exchange_window_days} onChange={(e) => set('exchange_window_days', e.target.value)} />
        </Field>
        <Field label="Address" className="sm:col-span-2">
          <Textarea rows={2} value={f.address} onChange={(e) => set('address', e.target.value)} />
        </Field>
        <Field label="Notes" className="sm:col-span-2">
          <Textarea rows={2} value={f.notes} onChange={(e) => set('notes', e.target.value)} />
        </Field>
        <div className="sm:col-span-2">
          <Toggle checked={f.is_active} onChange={(v) => set('is_active', v)} label="Active vendor" />
        </div>
      </div>
    </Modal>
  );
}
