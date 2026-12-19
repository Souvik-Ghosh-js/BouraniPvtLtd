'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Factory, Plus, Search, Pencil, Phone } from 'lucide-react';
import { startProgress } from '@/components/TopProgress';
import { FilterBar, Refreshing, staleCls } from '@/components/insights/common';
import RoleGate from '@/components/RoleGate';
import VendorFormModal from '@/components/admin/VendorFormModal';
import { Badge, Button, Card, EmptyState, ErrorBox, Input, PageHeader, Table, TableSkeleton, TBody, Td, Th, THead, Toggle, Tr } from '@/components/ui';
import { useApi } from '@/lib/hooks';
import { num } from '@/lib/format';
import type { Vendor } from '@/lib/types';

type VendorRow = Vendor & { in_stock: number; total_purchased: number };

export default function VendorsPage() {
  return (
    <RoleGate roles={['ADMIN', 'WAREHOUSE']}>
      <VendorsInner />
    </RoleGate>
  );
}

function VendorsInner() {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  const [inactive, setInactive] = useState(false);
  const [modal, setModal] = useState<{ open: boolean; vendor: Vendor | null }>({ open: false, vendor: null });

  useEffect(() => {
    const t = setTimeout(() => setDq(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  const { data, error, isLoading, isValidating, mutate } = useApi<VendorRow[]>('/vendors', { q: dq || undefined, include_inactive: inactive ? 1 : undefined });

  const totalStock = (data ?? []).reduce((a, v) => a + Number(v.in_stock || 0), 0);
  const stale = isLoading && !!data;
  const openVendor = (id: number) => {
    startProgress();
    router.push(`/vendors/${id}`);
  };

  return (
    <div>
      <PageHeader
        title="Vendors"
        subtitle="Suppliers, their exchange windows and the stock still on hand from each"
        actions={
          <Button icon={<Plus className="h-4 w-4" />} onClick={() => setModal({ open: true, vendor: null })}>
            New vendor
          </Button>
        }
      />

      <FilterBar actions={<Toggle checked={inactive} onChange={setInactive} label="Include inactive" />}>
        <div className="relative w-full max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, code, phone, GSTIN…" className="pl-9" />
        </div>
      </FilterBar>

      <Card padded={false}>
        {data && data.length > 0 && (
          <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-3 text-[13px] text-slate-500">
            <span>
              <b className="font-semibold text-slate-900">{data.length}</b> vendors · <b className="font-semibold text-slate-900">{num(totalStock)}</b> pieces in stock
            </span>
            <Refreshing show={isValidating} />
          </div>
        )}

        {error && !data ? (
          <div className="p-5">
            <ErrorBox error={error} onRetry={() => mutate()} />
          </div>
        ) : !data ? (
          <TableSkeleton rows={8} cols={8} />
        ) : !data.length ? (
          <EmptyState
            icon={<Factory className="h-6 w-6" />}
            title={dq ? 'No vendors match your search' : 'No vendors yet'}
            description="Add the suppliers you buy sarees and churidars from."
            action={
              !dq && (
                <Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setModal({ open: true, vendor: null })}>
                  Add vendor
                </Button>
              )
            }
          />
        ) : (
          <Table className={staleCls(stale)}>
            <THead>
              <tr>
                <Th>Code</Th>
                <Th>Vendor</Th>
                <Th>Contact</Th>
                <Th>GSTIN</Th>
                <Th align="right">Exchange window</Th>
                <Th align="right">In stock</Th>
                <Th align="right">Total purchased</Th>
                <Th>Status</Th>
                <Th />
              </tr>
            </THead>
            <TBody>
              {data.map((v) => (
                <Tr key={v.id} onClick={() => openVendor(v.id)} className={!v.is_active ? 'opacity-60' : undefined}>
                  <Td className="font-mono text-xs text-slate-500">{v.code}</Td>
                  <Td>
                    <div className="font-semibold text-slate-900">{v.name}</div>
                    {v.city && <div className="text-xs text-slate-500">{v.city}</div>}
                  </Td>
                  <Td>
                    {v.contact_person && <div className="text-slate-700">{v.contact_person}</div>}
                    {v.phone ? (
                      <a href={`tel:${v.phone}`} onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-1 text-xs text-brand-700 hover:underline">
                        <Phone className="h-3 w-3" /> {v.phone}
                      </a>
                    ) : (
                      !v.contact_person && <span className="text-slate-400">—</span>
                    )}
                  </Td>
                  <Td className="font-mono text-xs">{v.gstin || <span className="text-slate-400">—</span>}</Td>
                  <Td align="right">{v.exchange_window_days} days</Td>
                  <Td align="right" className="font-semibold text-slate-900">
                    {num(v.in_stock)}
                  </Td>
                  <Td align="right">{num(v.total_purchased)}</Td>
                  <Td>{v.is_active ? <Badge tone="green">Active</Badge> : <Badge>Inactive</Badge>}</Td>
                  <Td align="right">
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<Pencil className="h-3.5 w-3.5" />}
                      onClick={(e) => {
                        e.stopPropagation();
                        setModal({ open: true, vendor: v });
                      }}
                    >
                      Edit
                    </Button>
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        )}
      </Card>

      <VendorFormModal open={modal.open} vendor={modal.vendor} onClose={() => setModal({ open: false, vendor: null })} onSaved={() => mutate()} />
    </div>
  );
}
