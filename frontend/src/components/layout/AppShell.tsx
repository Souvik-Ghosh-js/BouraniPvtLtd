'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { LogOut, Menu, X, KeyRound, MapPin } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { ROLE_LABEL } from '@/lib/format';
import { cn } from '@/components/ui';
import { isActive, navFor } from './nav';
import ChangePasswordModal from './ChangePasswordModal';

export function BrandMark({ light }: { light?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-gold-300 to-gold-500 font-display text-lg font-bold text-brand-900 shadow-sm">B</div>
      <div className="leading-tight">
        <div className={cn('font-display text-lg font-semibold tracking-wide', light ? 'text-white' : 'text-slate-900')}>Bourani</div>
        <div className={cn('text-[10px] uppercase tracking-[0.18em]', light ? 'text-brand-200' : 'text-slate-500')}>Sarees · Churidars</div>
      </div>
    </div>
  );
}

export default function AppShell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const groups = navFor(user?.role);
  const allHrefs = groups.flatMap((g) => g.items.map((i) => i.href));

  useEffect(() => setMobileOpen(false), [pathname]);

  const sidebar = (
    <div className="flex h-full flex-col bg-gradient-to-b from-brand-900 via-brand-900 to-brand-950 text-brand-100">
      <div className="flex h-16 items-center justify-between px-5">
        <BrandMark light />
        <button className="rounded p-1 text-brand-200 hover:bg-white/10 lg:hidden" onClick={() => setMobileOpen(false)} aria-label="Close menu">
          <X className="h-5 w-5" />
        </button>
      </div>
      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {groups.map((g) => (
          <div key={g.title}>
            <div className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-brand-300/70">{g.title}</div>
            <div className="space-y-0.5">
              {g.items.map((item) => {
                const active = isActive(item.href, pathname, allHrefs);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      'group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition',
                      active ? 'bg-white text-brand-900 shadow-sm' : 'text-brand-100/85 hover:bg-white/10 hover:text-white',
                    )}
                  >
                    <Icon className={cn('h-[18px] w-[18px] shrink-0', active ? 'text-brand-700' : 'text-brand-300 group-hover:text-white')} />
                    {item.label}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>
      <div className="border-t border-white/10 p-3">
        <div className="rounded-lg bg-white/5 p-3">
          <div className="truncate text-sm font-semibold text-white">{user?.name}</div>
          <div className="truncate text-xs text-brand-200">{user ? ROLE_LABEL[user.role] : ''}</div>
          <div className="mt-3 flex gap-1">
            <button onClick={() => setPwOpen(true)} className="flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-brand-100 hover:bg-white/10">
              <KeyRound className="h-3.5 w-3.5" /> Password
            </button>
            <button onClick={logout} className="flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs text-brand-100 hover:bg-white/10">
              <LogOut className="h-3.5 w-3.5" /> Logout
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 lg:block print:hidden">{sidebar}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden print:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72">{sidebar}</aside>
        </div>
      )}
      <div className="lg:pl-64 print:pl-0">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white/85 px-4 backdrop-blur sm:px-6 print:hidden">
          <div className="flex items-center gap-3">
            <button className="rounded-md p-2 text-slate-600 hover:bg-slate-100 lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open menu">
              <Menu className="h-5 w-5" />
            </button>
            <div className="lg:hidden">
              <BrandMark />
            </div>
          </div>
          <div className="flex items-center gap-3">
            {user?.location_name && (
              <span className="hidden items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-600 sm:inline-flex">
                <MapPin className="h-3.5 w-3.5 text-brand-600" /> {user.location_name}
              </span>
            )}
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-100 text-sm font-semibold text-brand-800">
              {user?.name?.slice(0, 1).toUpperCase()}
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-[1600px] p-4 sm:p-6 lg:p-8 print:p-0">{children}</main>
      </div>
      <ChangePasswordModal open={pwOpen} onClose={() => setPwOpen(false)} />
    </div>
  );
}
