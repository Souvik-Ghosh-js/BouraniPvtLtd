'use client';

import { useState } from 'react';
import { mutate as globalMutate } from 'swr';
import { toast } from 'sonner';
import { Store, Plus, Pencil } from 'lucide-react';
import RoleGate from '@/components/RoleGate';
import LocationTypeBadge from '@/components/admin/LocationTypeBadge';
import { Badge, Button, Card, EmptyState, ErrorBox, Field, Input, Modal, PageHeader, Select, StatCell, StatStrip, Table, TableSkeleton, TBody, Td, Textarea, Th, THead, Toggle, Tr } from '@/components/ui';
import { StatStripSkeleton, TitleWithSpinner } from '@/components/insights/common';
import { useApi } from '@/lib/hooks';
import { api, errMsg } from '@/lib/api';
import { LOCATION_TYPE_LABEL, num } from '@/lib/format';
import type { Location, LocationType } from '@/lib/types';

const TYPES: LocationType[] = ['WAREHOUSE', 'COMPANY_STORE', 'FRANCHISE', 'WHOLESALE'];

export default function LocationsPage() {
  return (
    <RoleGate roles={['ADMIN']}>
      <LocationsInner />
    </RoleGate>
  );
}

function LocationsInner() {
  const [modal, setModal] = useState<{ open: boolean; loc: Location | null }>({ open: false, loc: null });
  const { data, error, isValidating, mutate } = useApi<Location[]>('/locations', { include_inactive: 1 });

  const counts = TYPES.map((t) => ({ t, n: (data ?? []).filter((l) => l.type === t && l.is_active).length }));

  return (
    <div>
      <PageHeader
        title="Locations"
        subtitle="Warehouse, company stores, franchises and wholesale buyers"
        actions={
          <Button icon={<Plus className="h-4 w-4" />} onClick={() => setModal({ open: true, loc: null })}>
            New location
          </Button>
        }
      />

      {data ? (
        <StatStrip>
          {counts.map(({ t, n }) => (
            <StatCell key={t} label={LOCATION_TYPE_LABEL[t] ?? t} value={num(n)} sub="active" />
          ))}
        </StatStrip>
      ) : !error ? (
        <StatStripSkeleton cells={4} />
      ) : null}

      <Card padded={false}>
        {data && data.length > 0 && (
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-5 py-3 text-[13px] text-slate-500">
            <TitleWithSpinner refreshing={isValidating}>
              <span>
                <b className="font-semibold text-slate-900">{data.length}</b> locations · {data.filter((l) => !l.is_active).length} inactive
              </span>
            </TitleWithSpinner>
          </div>
        )}
        {error && !data ? (
          <div className="p-5">
            <ErrorBox error={error} onRetry={() => mutate()} />
          </div>
        ) : !data ? (
          <TableSkeleton rows={6} cols={7} />
        ) : !data.length ? (
          <EmptyState icon={<Store className="h-6 w-6" />} title="No locations" description="Create the warehouse and each store/franchise." />
        ) : (
          <Table>
            <THead>
              <tr>
                <Th>Code</Th>
                <Th>Name</Th>
                <Th>Type</Th>
                <Th>Owner / contact</Th>
                <Th>City</Th>
                <Th>GSTIN</Th>
                <Th>Status</Th>
                <Th />
              </tr>
            </THead>
            <TBody>
              {data.map((l) => (
                <Tr key={l.id} className={!l.is_active ? 'opacity-60' : undefined}>
                  <Td className="font-mono text-xs font-semibold text-slate-600">{l.code}</Td>
                  <Td className="font-semibold text-slate-900">{l.name}</Td>
                  <Td>
                    <LocationTypeBadge type={l.type} />
                  </Td>
                  <Td>
                    <div>{l.owner_name || <span className="text-slate-400">—</span>}</div>
                    {(l.phone || l.email) && <div className="text-xs text-slate-500">{[l.phone, l.email].filter(Boolean).join(' · ')}</div>}
                  </Td>
                  <Td>{l.city || <span className="text-slate-400">—</span>}</Td>
                  <Td className="font-mono text-xs">{l.gstin || <span className="text-slate-400">—</span>}</Td>
                  <Td>{l.is_active ? <Badge tone="green">Active</Badge> : <Badge>Inactive</Badge>}</Td>
                  <Td align="right">
                    <Button size="sm" variant="ghost" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => setModal({ open: true, loc: l })}>
                      Edit
                    </Button>
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        )}
      </Card>

      {modal.open && (
        <LocationModal
          loc={modal.loc}
          onClose={() => setModal({ open: false, loc: null })}
          onSaved={() => {
            mutate();
            globalMutate('/meta');
          }}
        />
      )}
    </div>
  );
}

function LocationModal({ loc, onClose, onSaved }: { loc: Location | null; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({
    code: loc?.code ?? '',
    name: loc?.name ?? '',
    type: (loc?.type ?? 'FRANCHISE') as LocationType,
    owner_name: loc?.owner_name ?? '',
    phone: loc?.phone ?? '',
    email: loc?.email ?? '',
    gstin: loc?.gstin ?? '',
    address: loc?.address ?? '',
    city: loc?.city ?? '',
    is_active: loc?.is_active ?? true,
  });
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));

  const save = async () => {
    if (!f.code.trim()) return toast.error('Code is required');
    if (!f.name.trim()) return toast.error('Name is required');
    const body = {
      code: f.code.trim().toUpperCase(),
      name: f.name.trim(),
      type: f.type,
      owner_name: f.owner_name.trim() || null,
      phone: f.phone.trim() || null,
      email: f.email.trim() || null,
      gstin: f.gstin.trim().toUpperCase() || null,
      address: f.address.trim() || null,
      city: f.city.trim() || null,
      is_active: f.is_active,
    };
    setSaving(true);
    try {
      if (loc) await api.put<Location>(`/locations/${loc.id}`, body);
      else await api.post<Location>('/locations', body);
      toast.success(loc ? 'Location updated' : 'Location created');
      onSaved();
      onClose();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={loc ? `Edit location — ${loc.name}` : 'New location'}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} loading={saving}>
            {loc ? 'Save changes' : 'Create location'}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Code" required hint="Short code used on invoice numbers, e.g. FR01">
          <Input value={f.code} onChange={(e) => set('code', e.target.value.toUpperCase())} maxLength={10} className="font-mono" autoFocus />
        </Field>
        <Field label="Name" required>
          <Input value={f.name} onChange={(e) => set('name', e.target.value)} />
        </Field>
        <Field label="Type" required>
          <Select value={f.type} onChange={(e) => set('type', e.target.value as LocationType)}>
            {TYPES.map((t) => (
              <option key={t} value={t}>
                {LOCATION_TYPE_LABEL[t]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Owner name">
          <Input value={f.owner_name} onChange={(e) => set('owner_name', e.target.value)} />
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
        <Field label="Address" className="sm:col-span-2">
          <Textarea rows={2} value={f.address} onChange={(e) => set('address', e.target.value)} />
        </Field>
        <div className="sm:col-span-2">
          <Toggle checked={f.is_active} onChange={(v) => set('is_active', v)} label="Active (inactive locations are hidden from selectors)" />
        </div>
      </div>
    </Modal>
  );
}
