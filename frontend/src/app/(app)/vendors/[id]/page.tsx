'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { ArrowLeft, Factory, Pencil, Package, PackageCheck, ShoppingBag, Undo2, IndianRupee, Phone, Mail, PackagePlus } from 'lucide-react';
import RoleGate from '@/components/RoleGate';
import VendorFormModal from '@/components/admin/VendorFormModal';
import { KV } from '@/components/insights/common';
import { Badge, Button, Card, CardHeader, EmptyState, ErrorBox, LoadingBlock, PageHeader, StatCard, Table, TBody, Td, Th, THead, Tr } from '@/components/ui';
import { useApi } from '@/lib/hooks';
import { useAuth } from '@/lib/auth';
import { fmtDate, inr, num } from '@/lib/format';
import type { Vendor } from '@/lib/types';

interface VendorDetail extends Vendor {
  stats: { total_purchased: number; in_stock: number; sold: number; returned: number; stock_cost_value: number };
  purchases: { id: number; purchase_no: string; vendor_invoice_no?: string | null; total_qty: number; total_cost: number; created_at: string }[];
}

export default function VendorDetailPage() {
  return (
    <RoleGate roles={['ADMIN', 'WAREHOUSE']}>
      <VendorDetailInner />
    </RoleGate>
  );
}

function VendorDetailInner() {
  const { id } = useParams<{ id: string }>();
  const { hasRole } = useAuth();
  const [editOpen, setEditOpen] = useState(false);
  const { data: v, error, isLoading, mutate } = useApi<VendorDetail>(id ? `/vendors/${id}` : null);

  if (error) return <ErrorBox error={error} onRetry={() => mutate()} />;
  if (isLoading || !v) return <LoadingBlock />;

  const s = v.stats ?? { total_purchased: 0, in_stock: 0, sold: 0, returned: 0, stock_cost_value: 0 };

  return (
    <div>
      <Link href="/vendors" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="h-4 w-4" /> All vendors
      </Link>
      <PageHeader
        icon={<Factory className="h-5 w-5" />}
        title={
          <span className="flex flex-wrap items-center gap-2">
            {v.name}
            <span className="font-mono text-sm font-normal text-slate-400">{v.code}</span>
            {!v.is_active && <Badge>Inactive</Badge>}
          </span>
        }
        subtitle={`Exchange window: ${v.exchange_window_days} days from stock-in`}
        actions={
          <>
            {hasRole('ADMIN', 'WAREHOUSE') && (
              <Link href="/purchases/new">
                <Button variant="outline" icon={<PackagePlus className="h-4 w-4" />}>
                  New stock-in
                </Button>
              </Link>
            )}
            <Button icon={<Pencil className="h-4 w-4" />} onClick={() => setEditOpen(true)}>
              Edit vendor
            </Button>
          </>
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatCard label="Total purchased" value={num(s.total_purchased)} sub="pieces received" icon={<Package className="h-5 w-5" />} tone="slate" />
        <StatCard label="In stock" value={num(s.in_stock)} sub="unsold, across network" icon={<PackageCheck className="h-5 w-5" />} tone="brand" />
        <StatCard label="Sold" value={num(s.sold)} sub={s.total_purchased ? `${Math.round((s.sold / s.total_purchased) * 100)}% sell-through` : undefined} icon={<ShoppingBag className="h-5 w-5" />} tone="green" />
        <StatCard label="Returned to vendor" value={num(s.returned)} icon={<Undo2 className="h-5 w-5" />} tone="blue" />
        <StatCard label="Stock cost value" value={inr(s.stock_cost_value)} icon={<IndianRupee className="h-5 w-5" />} tone="gold" />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader title="Vendor details" />
          <div className="divide-y divide-slate-100">
            <KV label="Contact person">{v.contact_person || '—'}</KV>
            <KV label="Phone">
              {v.phone ? (
                <a href={`tel:${v.phone}`} className="inline-flex items-center gap-1 text-brand-700 hover:underline">
                  <Phone className="h-3.5 w-3.5" /> {v.phone}
                </a>
              ) : (
                '—'
              )}
            </KV>
            <KV label="Email">
              {v.email ? (
                <a href={`mailto:${v.email}`} className="inline-flex items-center gap-1 text-brand-700 hover:underline">
                  <Mail className="h-3.5 w-3.5" /> {v.email}
                </a>
              ) : (
                '—'
              )}
            </KV>
            <KV label="GSTIN">
              <span className="font-mono">{v.gstin || '—'}</span>
            </KV>
            <KV label="City">{v.city || '—'}</KV>
            <KV label="Address">
              <span className="whitespace-pre-line">{v.address || '—'}</span>
            </KV>
            <KV label="Exchange window">{v.exchange_window_days} days</KV>
            {v.notes && (
              <div className="pt-2 text-sm">
                <div className="mb-1 text-slate-500">Notes</div>
                <p className="whitespace-pre-line text-slate-800">{v.notes}</p>
              </div>
            )}
          </div>
        </Card>

        <Card padded={false} className="lg:col-span-2">
          <div className="px-5 pt-5">
            <CardHeader title="Recent purchases" subtitle="Last 20 stock-in entries from this vendor" />
          </div>
          {!v.purchases?.length ? (
            <EmptyState title="No purchases yet" description="Stock-in entries from this vendor will appear here." />
          ) : (
            <Table>
              <THead>
                <tr>
                  <Th>Purchase no</Th>
                  <Th>Vendor invoice</Th>
                  <Th>Date</Th>
                  <Th align="right">Qty</Th>
                  <Th align="right">Cost</Th>
                </tr>
              </THead>
              <TBody>
                {v.purchases.map((p) => (
                  <Tr key={p.id}>
                    <Td>
                      <Link href={`/purchases/${p.id}`} className="font-medium text-brand-700 hover:underline">
                        {p.purchase_no}
                      </Link>
                    </Td>
                    <Td>{p.vendor_invoice_no || <span className="text-slate-400">—</span>}</Td>
                    <Td>{fmtDate(p.created_at)}</Td>
                    <Td align="right">{num(p.total_qty)}</Td>
                    <Td align="right" className="font-medium text-slate-900">
                      {inr(p.total_cost)}
                    </Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          )}
        </Card>
      </div>

      <VendorFormModal open={editOpen} vendor={v} onClose={() => setEditOpen(false)} onSaved={() => mutate()} />
    </div>
  );
}
