'use client';

import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Users, Plus, Pencil, UserCheck, UserX, Search, ShieldCheck, Warehouse, Store } from 'lucide-react';
import RoleGate from '@/components/RoleGate';
import LocationTypeBadge from '@/components/admin/LocationTypeBadge';
import { Badge, Button, Card, EmptyState, ErrorBox, Field, Input, Modal, PageHeader, Select, StatCell, StatStrip, Table, TableSkeleton, TBody, Td, Th, THead, Toggle, Tr, cn } from '@/components/ui';
import { FilterBar, Refreshing, StatStripSkeleton } from '@/components/insights/common';
import { useApi, useMeta } from '@/lib/hooks';
import { useAuth } from '@/lib/auth';
import { api, errMsg } from '@/lib/api';
import { fmtDateTime, ROLE_LABEL } from '@/lib/format';
import type { LocationType, Role, User } from '@/lib/types';

const ROLES: Role[] = ['ADMIN', 'WAREHOUSE', 'STORE'];
const ROLE_TONE: Record<Role, 'brand' | 'blue' | 'gold'> = { ADMIN: 'brand', WAREHOUSE: 'blue', STORE: 'gold' };
const ROLE_ICON: Record<Role, typeof Users> = { ADMIN: ShieldCheck, WAREHOUSE: Warehouse, STORE: Store };
const LOC_TYPES_FOR_ROLE: Record<Role, LocationType[] | null> = {
  ADMIN: null,
  WAREHOUSE: ['WAREHOUSE'],
  STORE: ['COMPANY_STORE', 'FRANCHISE'],
};

function RoleBadge({ role }: { role: Role }) {
  const Icon = ROLE_ICON[role] ?? Users;
  return (
    <Badge tone={ROLE_TONE[role] ?? 'gray'}>
      <Icon className="h-3 w-3" />
      {ROLE_LABEL[role] ?? role}
    </Badge>
  );
}

export default function UsersPage() {
  return (
    <RoleGate roles={['ADMIN']}>
      <UsersInner />
    </RoleGate>
  );
}

function UsersInner() {
  const { user: me } = useAuth();
  const [modal, setModal] = useState<{ open: boolean; user: User | null }>({ open: false, user: null });
  const [q, setQ] = useState('');
  const [roleFilter, setRoleFilter] = useState<Role | ''>('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const { data, error, isValidating, mutate } = useApi<User[]>('/users');
  const activeBy = (r?: Role) => (data ?? []).filter((u) => u.is_active && (!r || u.role === r)).length;

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (data ?? []).filter(
      (u) =>
        (!roleFilter || u.role === roleFilter) &&
        (!s || [u.name, u.email, u.phone, u.location_name].some((x) => x && String(x).toLowerCase().includes(s))),
    );
  }, [data, q, roleFilter]);

  const toggleActive = async (u: User) => {
    if (u.id === me?.id) return toast.error("You can't deactivate your own account");
    setBusyId(u.id);
    try {
      await api.put<User>(`/users/${u.id}`, { is_active: !u.is_active });
      toast.success(u.is_active ? `${u.name} deactivated` : `${u.name} activated`);
      mutate();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div>
      <PageHeader
        title="Users"
        subtitle="Head office, warehouse and store staff logins"
        actions={
          <Button icon={<Plus className="h-4 w-4" />} onClick={() => setModal({ open: true, user: null })}>
            New user
          </Button>
        }
      />

      {data ? (
        <StatStrip>
          <StatCell label="Active users" value={activeBy()} sub={`${data.length - activeBy()} inactive`} />
          {ROLES.map((r) => (
            <StatCell key={r} label={ROLE_LABEL[r] ?? r} value={activeBy(r)} sub="active" />
          ))}
        </StatStrip>
      ) : !error ? (
        <StatStripSkeleton cells={4} />
      ) : null}

      <FilterBar actions={<Refreshing show={isValidating && !!data} />}>
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email, location…" className="pl-9" />
        </div>
        <Select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as Role | '')} className="w-44">
          <option value="">All roles</option>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABEL[r]}
            </option>
          ))}
        </Select>
      </FilterBar>

      <Card padded={false}>
        {error && !data ? (
          <div className="p-5">
            <ErrorBox error={error} onRetry={() => mutate()} />
          </div>
        ) : !data ? (
          <TableSkeleton rows={8} cols={7} />
        ) : !list.length ? (
          <EmptyState icon={<Users className="h-6 w-6" />} title={data?.length ? 'No users match' : 'No users yet'} />
        ) : (
          <Table>
            <THead>
              <tr>
                <Th>Name</Th>
                <Th>Email</Th>
                <Th>Role</Th>
                <Th>Location</Th>
                <Th>Status</Th>
                <Th>Last login</Th>
                <Th />
              </tr>
            </THead>
            <TBody>
              {list.map((u) => (
                <Tr key={u.id} className={!u.is_active ? 'opacity-60' : undefined}>
                  <Td>
                    <div className="flex items-center gap-3">
                      <div className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold', u.role === 'ADMIN' ? 'bg-brand-700/10 text-brand-800' : 'bg-slate-100 text-slate-600')}>
                        {u.name
                          .split(/\s+/)
                          .map((p) => p[0])
                          .slice(0, 2)
                          .join('')
                          .toUpperCase()}
                      </div>
                      <div>
                        <div className="font-semibold text-slate-900">
                          {u.name} {u.id === me?.id && <span className="text-xs font-normal text-slate-400">(you)</span>}
                        </div>
                        {u.phone && <div className="text-xs text-slate-500">{u.phone}</div>}
                      </div>
                    </div>
                  </Td>
                  <Td>{u.email}</Td>
                  <Td>
                    <RoleBadge role={u.role} />
                  </Td>
                  <Td>
                    {u.location_name ? (
                      <div className="flex items-center gap-2">
                        <span>{u.location_name}</span>
                        {u.location_type && <LocationTypeBadge type={u.location_type} />}
                      </div>
                    ) : (
                      <span className="text-slate-400">{u.role === 'ADMIN' ? 'All locations' : '—'}</span>
                    )}
                  </Td>
                  <Td>{u.is_active ? <Badge tone="green">Active</Badge> : <Badge tone="red">Inactive</Badge>}</Td>
                  <Td className="text-xs text-slate-500">{u.last_login_at ? fmtDateTime(u.last_login_at) : 'Never'}</Td>
                  <Td align="right">
                    <div className="flex justify-end gap-1">
                      <Button size="sm" variant="ghost" icon={<Pencil className="h-3.5 w-3.5" />} onClick={() => setModal({ open: true, user: u })}>
                        Edit
                      </Button>
                      {u.id !== me?.id && (
                        <Button
                          size="sm"
                          variant="ghost"
                          loading={busyId === u.id}
                          icon={u.is_active ? <UserX className="h-3.5 w-3.5" /> : <UserCheck className="h-3.5 w-3.5" />}
                          onClick={() => toggleActive(u)}
                          className={u.is_active ? 'text-red-600 hover:bg-red-50 hover:text-red-700' : 'text-emerald-700 hover:bg-emerald-50'}
                        >
                          {u.is_active ? 'Deactivate' : 'Activate'}
                        </Button>
                      )}
                    </div>
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        )}
      </Card>

      {modal.open && <UserModal user={modal.user} isSelf={modal.user?.id === me?.id} onClose={() => setModal({ open: false, user: null })} onSaved={() => mutate()} />}
    </div>
  );
}

function UserModal({ user, isSelf, onClose, onSaved }: { user: User | null; isSelf: boolean; onClose: () => void; onSaved: () => void }) {
  const { locations } = useMeta();
  const [f, setF] = useState({
    name: user?.name ?? '',
    email: user?.email ?? '',
    phone: user?.phone ?? '',
    role: (user?.role ?? 'STORE') as Role,
    location_id: (user?.location_id ?? '') as number | '',
    password: '',
    is_active: user?.is_active ?? true,
  });
  const [resetPw, setResetPw] = useState(false);
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));

  const allowedTypes = LOC_TYPES_FOR_ROLE[f.role];
  const locOptions = allowedTypes ? locations.filter((l) => allowedTypes.includes(l.type)) : [];
  const needsLocation = f.role !== 'ADMIN';

  const changeRole = (r: Role) => {
    setF((p) => {
      const types = LOC_TYPES_FOR_ROLE[r];
      const cur = locations.find((l) => l.id === p.location_id);
      const keep = types && cur && types.includes(cur.type);
      const auto = types ? locations.filter((l) => types.includes(l.type)) : [];
      return { ...p, role: r, location_id: !types ? '' : keep ? p.location_id : auto.length === 1 ? auto[0].id : '' };
    });
  };

  const save = async () => {
    if (!f.name.trim()) return toast.error('Name is required');
    if (!user && !f.email.trim()) return toast.error('Email is required');
    if (needsLocation && !f.location_id) return toast.error(`Select a ${f.role === 'WAREHOUSE' ? 'warehouse' : 'store'} for this user`);
    const pwRequired = !user || resetPw;
    if (pwRequired && (f.password.length < 10 || !/[a-z]/.test(f.password) || !/[A-Z]/.test(f.password) || !/\d/.test(f.password) || !/[^A-Za-z0-9]/.test(f.password))) {
      return toast.error('Password must be 10+ chars with uppercase, lowercase, number, and special character');
    }

    setSaving(true);
    try {
      if (user) {
        const body: Record<string, unknown> = {
          name: f.name.trim(),
          phone: f.phone.trim() || null,
          role: f.role,
          location_id: needsLocation ? f.location_id : null,
          is_active: f.is_active,
        };
        if (resetPw) body.password = f.password;
        await api.put<User>(`/users/${user.id}`, body);
        toast.success('User updated');
      } else {
        await api.post<User>('/users', {
          name: f.name.trim(),
          email: f.email.trim().toLowerCase(),
          phone: f.phone.trim() || undefined,
          password: f.password,
          role: f.role,
          location_id: needsLocation ? f.location_id : undefined,
        });
        toast.success('User created');
      }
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
      title={user ? `Edit user — ${user.name}` : 'New user'}
      footer={
        <>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} loading={saving}>
            {user ? 'Save changes' : 'Create user'}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Full name" required>
          <Input value={f.name} onChange={(e) => set('name', e.target.value)} autoFocus />
        </Field>
        <Field label="Email (login)" required={!user} hint={user ? 'Email cannot be changed' : undefined}>
          <Input type="email" value={f.email} onChange={(e) => set('email', e.target.value)} disabled={!!user} />
        </Field>
        <Field label="Phone">
          <Input value={f.phone} onChange={(e) => set('phone', e.target.value)} inputMode="tel" />
        </Field>
        <Field label="Role" required hint={isSelf ? "You can't change your own role" : undefined}>
          <Select value={f.role} onChange={(e) => changeRole(e.target.value as Role)} disabled={isSelf}>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r]}
              </option>
            ))}
          </Select>
        </Field>
        {needsLocation ? (
          <Field
            label={f.role === 'WAREHOUSE' ? 'Warehouse' : 'Store / franchise'}
            required
            className="sm:col-span-2"
            hint={f.role === 'STORE' ? 'Store staff only see and bill for this location' : 'Warehouse staff work from this warehouse'}
          >
            <Select value={f.location_id} onChange={(e) => set('location_id', e.target.value ? Number(e.target.value) : '')}>
              <option value="">Select…</option>
              {locOptions.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} ({l.code})
                </option>
              ))}
            </Select>
          </Field>
        ) : (
          <div className="rounded-lg bg-brand-700/[0.06] px-3 py-2 text-[13px] text-brand-800 sm:col-span-2">Head office admins have access to all locations.</div>
        )}

        {user ? (
          <div className="space-y-3 sm:col-span-2">
            <Toggle checked={resetPw} onChange={setResetPw} label="Reset password" />
            {resetPw && (
              <Field label="New password" required hint="10+ chars with uppercase, lowercase, number & symbol. Share securely.">
                <Input type="password" value={f.password} onChange={(e) => set('password', e.target.value)} autoComplete="new-password" />
              </Field>
            )}
            {!isSelf && <Toggle checked={f.is_active} onChange={(v) => set('is_active', v)} label="Active (can log in)" />}
          </div>
        ) : (
          <Field label="Password" required hint="10+ chars with uppercase, lowercase, number & symbol" className="sm:col-span-2">
            <Input type="password" value={f.password} onChange={(e) => set('password', e.target.value)} autoComplete="new-password" />
          </Field>
        )}
      </div>
    </Modal>
  );
}
