'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Lock, Mail, Star, Boxes, Truck, ShoppingCart } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { errMsg } from '@/lib/api';
import { Button, Field, Input } from '@/components/ui';
import { BrandMark } from '@/components/layout/AppShell';

export default function LoginPage() {
  const { login, user, loading } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && user) router.replace(user.role === 'STORE' ? '/pos' : '/dashboard');
  }, [loading, user, router]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const u = await login(email.trim(), password);
      router.replace(u.role === 'STORE' ? '/pos' : '/dashboard');
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-gradient-to-br from-brand-800 via-brand-900 to-brand-950 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="absolute -right-24 -top-24 h-96 w-96 rounded-full bg-gold-400/10 blur-3xl" />
        <div className="absolute -bottom-32 -left-16 h-96 w-96 rounded-full bg-brand-500/20 blur-3xl" />
        <BrandMark light />
        <div className="relative">
          <h1 className="font-display text-4xl font-semibold leading-tight">
            One dashboard for your
            <br />
            warehouse, stores &amp; franchises.
          </h1>
          <p className="mt-4 max-w-md text-brand-100/80">Price-slab inventory, barcode dispatch, fast POS billing and live franchise ledgers — all in real time.</p>
          <div className="mt-10 grid max-w-md grid-cols-2 gap-3 text-sm">
            {[
              [Boxes, 'Live price-slab stock'],
              [Truck, 'Scan & dispatch challans'],
              [ShoppingCart, 'POS with UPI / Cash / Card'],
              [Star, '₹650 signature range'],
            ].map(([Icon, label]: any) => (
              <div key={label} className="flex items-center gap-2 rounded-lg bg-white/5 px-3 py-2.5 ring-1 ring-white/10">
                <Icon className="h-4 w-4 text-gold-300" /> {label}
              </div>
            ))}
          </div>
        </div>
        <p className="relative text-xs text-brand-200/60">© {new Date().getFullYear()} Bourani Pvt. Ltd.</p>
      </div>

      <div className="flex items-center justify-center bg-white p-6 sm:p-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <BrandMark />
          </div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">Sign in</h2>
          <p className="mt-1 text-sm text-slate-500">Use the account given by your head office.</p>
          <form onSubmit={submit} className="mt-8 space-y-5">
            <Field label="Email">
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="h-11 pl-9" placeholder="you@bourani.com" required autoFocus />
              </div>
            </Field>
            <Field label="Password">
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="h-11 pl-9" placeholder="••••••••" required />
              </div>
            </Field>
            {error && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
            <Button type="submit" size="lg" className="w-full" loading={busy}>
              Sign in
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
