'use client';

import Link from 'next/link';
import { Search, TicketPercent, ScanSearch } from 'lucide-react';
import { useEffect, useState } from 'react';
import LocationSelect from '@/components/LocationSelect';
import { Button, Card, CardHeader, cn, EmptyState, Input, PageHeader, Pagination, Select, StatusBadge, Table, TBody, Td, Th, THead, Tr } from '@/components/ui';
import { AsyncList, CopyButton, FilterBar, InfoRow } from '@/components/ops/shared';
import { useDebounced } from '@/components/ops/utils';
import { api, errMsg } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/hooks';
import { fmtDate, fmtDateTime, inr } from '@/lib/format';
import type { CreditNote, Paginated } from '@/lib/types';

export default function CreditNotesPage() {
  const { user } = useAuth();
  const isStore = user?.role === 'STORE';
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [loc, setLoc] = useState<number | ''>('');
  const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  useEffect(() => setPage(1), [dq, status, loc]);

  const { data, error, isLoading, isValidating, mutate } = useApi<Paginated<CreditNote>>('/credit-notes', { q: dq.trim(), status, location_id: isStore ? undefined : loc, page, pageSize: 25 });

  return (
    <div>
      <PageHeader title="Credit Notes" subtitle="Issued on customer returns · redeemable at POS" />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0">
          <FilterBar loading={isValidating && !!data}>
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Code or customer phone" className="pl-9" />
            </div>
            <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-40">
              <option value="">All status</option>
              <option value="ACTIVE">Active</option>
              <option value="REDEEMED">Redeemed</option>
              <option value="EXPIRED">Expired</option>
              <option value="CANCELLED">Cancelled</option>
            </Select>
            {!isStore && <LocationSelect value={loc} onChange={setLoc} allLabel="All locations" types={['COMPANY_STORE', 'FRANCHISE', 'WHOLESALE']} className="w-52" />}
          </FilterBar>

          <Card padded={false}>
            <AsyncList
              data={data}
              error={error}
              refreshing={isLoading && !!data}
              cols={isStore ? 7 : 8}
              onRetry={() => mutate()}
              isEmpty={(d) => !d.data.length}
              empty={<EmptyState icon={<TicketPercent className="h-6 w-6" />} title="No credit notes" description="Credit notes are created when items are returned from an invoice." />}
            >
              {(data) => (
                <>
                  <Table>
                    <THead>
                      <tr>
                        <Th>Code</Th>
                        <Th>Customer</Th>
                        {!isStore && <Th>Location</Th>}
                        {!isStore && <Th>Honoured at</Th>}
                        <Th>Invoice</Th>
                        <Th align="right">Amount</Th>
                        <Th align="right">Balance</Th>
                        <Th>Expires</Th>
                        <Th>Status</Th>
                      </tr>
                    </THead>
                    <TBody>
                      {data.data.map((cn_) => (
                        <Tr key={cn_.id}>
                          <Td className="font-mono font-semibold text-violet-800">{cn_.code}</Td>
                          <Td>
                            <div className="font-medium text-slate-900">{cn_.customer_name || '—'}</div>
                            {cn_.customer_phone && <div className="font-mono text-xs text-slate-500">{cn_.customer_phone}</div>}
                          </Td>
                          {!isStore && <Td>{cn_.location_name}</Td>}
                          {!isStore && <Td className="text-slate-600">{cn_.redeemed_location_name || '—'}</Td>}
                          <Td className="font-mono text-xs">{cn_.sale_invoice_no || '—'}</Td>
                          <Td align="right">{inr(cn_.amount)}</Td>
                          <Td align="right" className={cn('font-semibold', Number(cn_.balance) > 0 ? 'text-slate-900' : 'text-slate-400')}>{inr(cn_.balance)}</Td>
                          <Td className="text-slate-500">{fmtDate(cn_.expires_at)}</Td>
                          <Td><StatusBadge status={cn_.status} /></Td>
                        </Tr>
                      ))}
                    </TBody>
                  </Table>
                  <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
                </>
              )}
            </AsyncList>
          </Card>
        </div>

        <CheckCode />
      </div>
    </div>
  );
}

function CheckCode() {
  const { hasRole } = useAuth();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<CreditNote | null>(null);
  const [err, setErr] = useState('');

  const check = async () => {
    const c = code.trim().toUpperCase();
    if (!c || busy) return;
    setBusy(true);
    setErr('');
    setRes(null);
    try {
      setRes(await api.get<CreditNote>(`/credit-notes/${encodeURIComponent(c)}`));
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="h-fit xl:sticky xl:top-20">
      <CardHeader title={<span className="flex items-center gap-2"><ScanSearch className="h-4 w-4 text-brand-700" />Check a code</span>} subtitle="Verify balance & validity before redeeming" />
      <div className="flex gap-2">
        <Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} onKeyDown={(e) => e.key === 'Enter' && check()} placeholder="CN261219…" className="font-mono uppercase" />
        <Button onClick={check} loading={busy} disabled={!code.trim()}>Check</Button>
      </div>
      {err && <p className="mt-3 animate-fade rounded-lg border border-red-200/70 bg-red-50 px-3 py-2 text-[13px] text-red-700">{err}</p>}
      {res && (
        <div className={cn('mt-4 animate-scale rounded-xl border p-4', res.status === 'ACTIVE' ? 'border-emerald-200 bg-emerald-50/40' : 'border-slate-200 bg-slate-50')}>
          <div className="flex items-center justify-between">
            <span className="font-mono text-base font-bold tracking-wider text-slate-900">{res.code}</span>
            <StatusBadge status={res.status} />
          </div>
          <div className="mt-3 text-center">
            <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">Available balance</div>
            <div className={cn('mt-1 text-[2.25rem] font-extrabold leading-none tracking-[-0.02em] tabular-nums', res.status === 'ACTIVE' ? 'text-emerald-700' : 'text-slate-400')}>{inr(res.balance, true)}</div>
          </div>
          <div className="mt-3 divide-y divide-slate-200/70">
            {res.amount !== undefined && <InfoRow label="Original amount">{inr(res.amount, true)}</InfoRow>}
            {(res.customer_name || res.customer_phone) && (
              <InfoRow label="Customer">{[res.customer_name, res.customer_phone].filter(Boolean).join(' · ')}</InfoRow>
            )}
            {res.location_name && <InfoRow label="Issued at">{res.location_name}</InfoRow>}
            {res.redeemed_location_name && <InfoRow label="Honoured at">{res.redeemed_location_name}</InfoRow>}
            {res.created_at && <InfoRow label="Issued on">{fmtDateTime(res.created_at)}</InfoRow>}
            <InfoRow label="Valid till">{fmtDate(res.expires_at)}</InfoRow>
            {res.sale_invoice_no && <InfoRow label="Against invoice">{res.sale_invoice_no}</InfoRow>}
            {res.customer_verification_required && !res.customer_phone && (
              <InfoRow label="Verification">Customer mobile required at POS</InfoRow>
            )}
          </div>
          <div className="mt-3 flex gap-2">
            <CopyButton text={res.code} label="Copy code" />
            {res.status === 'ACTIVE' && hasRole('ADMIN', 'STORE') && (
              <Link href="/pos"><Button size="sm" variant="gold">Redeem at POS</Button></Link>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
