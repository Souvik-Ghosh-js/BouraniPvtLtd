'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, KeyRound, LogOut, MapPin, Menu, X } from 'lucide-react';
import useSWR from 'swr';
import { useAuth } from '@/lib/auth';
import { API_URL } from '@/lib/api';
import { ROLE_LABEL } from '@/lib/format';
import { cn } from '@/components/ui';
import { isActive, navFor } from './nav';
import ChangePasswordModal from './ChangePasswordModal';
import GlobalSearch from './GlobalSearch';

export function BrandMark({ light }: { light?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-[17px] font-black', light ? 'bg-white text-brand-800' : 'bg-brand-700 text-white')}>
        B
      </div>
      <div className="leading-tight">
        <div className={cn('text-[15px] font-extrabold tracking-[-0.01em]', light ? 'text-white' : 'text-brand-800')}>Bourani</div>
        <div className={cn('text-[10.5px] font-medium', light ? 'text-brand-100/80' : 'text-slate-500')}>Sarees · Churidars ERP</div>
      </div>
    </div>
  );
}

const COLLAPSE_KEY = 'bourani_nav_collapsed';

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { user } = useAuth();
  const pathname = usePathname();
  const groups = navFor(user?.role);
  const allHrefs = groups.flatMap((g) => g.items.map((i) => i.href));
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  useEffect(() => {
    try {
      setCollapsed(JSON.parse(localStorage.getItem(COLLAPSE_KEY) || '{}'));
    } catch {
      /* ignore */
    }
  }, []);

  const toggle = (title: string) =>
    setCollapsed((c) => {
      const next = { ...c, [title]: !c[title] };
      localStorage.setItem(COLLAPSE_KEY, JSON.stringify(next));
      return next;
    });

  return (
    <div className="flex h-full flex-col border-r border-slate-200 bg-white shadow-[2px_0_20px_rgb(134_29_66/0.04)]">
      <div className="flex h-14 shrink-0 items-center border-b border-slate-200 px-[18px]">
        <Link href="/dashboard" onClick={onNavigate}>
          <BrandMark />
        </Link>
      </div>
      <nav className="flex-1 overflow-y-auto overflow-x-hidden px-2 py-2.5">
        {groups.map((g) => {
          const hasActive = g.items.some((i) => isActive(i.href, pathname, allHrefs));
          const open = hasActive || !collapsed[g.title];
          return (
            <div key={g.title} className="mb-1">
              {g.title !== 'Overview' && (
                <button
                  onClick={() => toggle(g.title)}
                  aria-expanded={open}
                  className="mt-0.5 flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-[11.5px] font-bold text-slate-500 transition hover:bg-brand-700/[0.06] hover:text-brand-800"
                >
                  {g.title}
                  <ChevronDown className={cn('h-3.5 w-3.5 transition-transform duration-200 ease-out', !open && '-rotate-90')} />
                </button>
              )}
              {open && (
                <div className="space-y-px">
                  {g.items.map((item) => {
                    const active = isActive(item.href, pathname, allHrefs);
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={onNavigate}
                        className={cn(
                          'group flex items-center gap-2.5 rounded-[10px] px-2.5 py-[9px] text-[13.5px] font-medium transition-all duration-150 ease-out',
                          active ? 'bg-brand-700 font-semibold text-white shadow-brand' : 'text-slate-600 hover:bg-brand-700/[0.06] hover:text-brand-800',
                        )}
                      >
                        <Icon className={cn('h-[17px] w-[17px] shrink-0', active ? 'opacity-100' : 'opacity-70 group-hover:opacity-100')} />
                        {item.label}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>
      {user?.location_name && (
        <div className="shrink-0 border-t border-slate-200 p-3">
          <div className="flex items-center gap-2 rounded-[10px] bg-slate-50 px-3 py-2.5 text-xs text-slate-600">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-brand-700" />
            <span className="truncate">
              <span className="text-slate-400">Working at </span>
              <span className="font-semibold text-slate-800">{user.location_name}</span>
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

/** Green "Live" / red "Offline" pill from the API health check. */
function LivePill() {
  const { data, error } = useSWR(
    'health',
    () => fetch(`${API_URL}/health`).then((r) => r.json() as Promise<{ ok: boolean; db: boolean }>),
    { refreshInterval: 30000, revalidateOnFocus: true, keepPreviousData: true },
  );
  const live = !error && data?.ok && data?.db;
  const unknown = !data && !error;
  return (
    <span
      title={live ? 'Connected to server — data is live' : unknown ? 'Checking connection…' : 'Cannot reach server'}
      className={cn(
        'hidden items-center gap-1.5 rounded-full border-[1.5px] px-3 py-1 text-xs font-semibold sm:inline-flex',
        live || unknown ? 'border-slate-200 text-slate-500' : 'border-red-300 bg-red-50 text-red-600',
      )}
    >
      <span
        className={cn(
          'h-2 w-2 rounded-full',
          unknown ? 'bg-slate-300' : live ? 'bg-emerald-500 shadow-[0_0_0_3px_rgb(16_185_129/0.15)]' : 'bg-red-500 shadow-[0_0_0_3px_rgb(239_68_68/0.15)]',
        )}
      />
      {unknown ? 'Connecting' : live ? 'Live' : 'Offline'}
    </span>
  );
}

function UserMenu({ onPassword }: { onPassword: () => void }) {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDown = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} className="flex items-center gap-2 rounded-full border-[1.5px] border-slate-200 py-1 pl-1 pr-2.5 transition hover:border-slate-300">
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand-700 text-xs font-bold text-white">{user?.name?.slice(0, 1).toUpperCase()}</span>
        <span className="hidden max-w-[140px] truncate text-[13px] font-semibold text-slate-700 md:block">{user?.name}</span>
        <ChevronDown className={cn('h-3.5 w-3.5 text-slate-400 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="absolute right-0 top-[calc(100%+8px)] z-50 w-60 animate-scale overflow-hidden rounded-xl border border-slate-200 bg-white shadow-pop">
          <div className="border-b border-slate-100 px-4 py-3">
            <div className="truncate text-sm font-bold text-slate-900">{user?.name}</div>
            <div className="truncate text-xs text-slate-500">{user?.email}</div>
            <div className="mt-1.5 text-[11px] font-semibold uppercase tracking-wide text-brand-700">{user ? ROLE_LABEL[user.role] : ''}</div>
          </div>
          <button
            onClick={() => {
              setOpen(false);
              onPassword();
            }}
            className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-[13px] text-slate-700 hover:bg-slate-50"
          >
            <KeyRound className="h-4 w-4 text-slate-400" /> Change password
          </button>
          <button onClick={logout} className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-[13px] text-red-600 hover:bg-red-50">
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
      )}
    </div>
  );
}

export default function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);

  useEffect(() => setMobileOpen(false), [pathname]);
  useEffect(() => {
    document.body.style.overflow = mobileOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [mobileOpen]);

  return (
    <div className="min-h-screen">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[240px] lg:block print:hidden">
        <Sidebar />
      </aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden print:hidden">
          <div className="absolute inset-0 animate-[fadeIn_0.2s_ease] bg-[rgb(20_8_12/0.45)] backdrop-blur-[2px]" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-[272px] animate-[slideInLeft_0.25s_cubic-bezier(0.23,1,0.32,1)]">
            <button className="absolute right-3 top-3.5 z-10 rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500" onClick={() => setMobileOpen(false)} aria-label="Close menu">
              <X className="h-4 w-4" />
            </button>
            <Sidebar onNavigate={() => setMobileOpen(false)} />
          </aside>
        </div>
      )}
      <div className="min-w-0 lg:pl-[240px] print:pl-0">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur-xl sm:px-7 print:hidden">
          <button className="flex h-9 w-9 items-center justify-center rounded-[10px] border-[1.5px] border-slate-200 text-slate-600 lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open menu">
            <Menu className="h-5 w-5" />
          </button>
          <GlobalSearch />
          <div className="ml-auto flex items-center gap-2.5">
            <LivePill />
            <UserMenu onPassword={() => setPwOpen(true)} />
          </div>
        </header>
        <main key={pathname} className="mx-auto w-full min-w-0 max-w-[1440px] animate-fade p-4 sm:p-7 print:p-0">
          {children}
        </main>
      </div>
      <ChangePasswordModal open={pwOpen} onClose={() => setPwOpen(false)} />
      <style>{`@keyframes slideInLeft{from{transform:translateX(-100%)}to{transform:none}}`}</style>
    </div>
  );
}
