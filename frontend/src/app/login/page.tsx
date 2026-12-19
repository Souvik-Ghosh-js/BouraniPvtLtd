'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ArrowRight, Boxes, Eye, EyeOff, Lock, Mail, ShoppingCart, Star, Truck } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { errMsg } from '@/lib/api';
import { Button, Field, Input } from '@/components/ui';
import { BrandMark } from '@/components/layout/AppShell';
import { startProgress } from '@/components/TopProgress';

const FEATURES = [
  { icon: Boxes, title: 'Live price-slab stock', text: 'Received, sold and remaining for every slab' },
  { icon: Truck, title: 'Scan & dispatch', text: 'Challans that credit franchise stock instantly' },
  { icon: ShoppingCart, title: 'Fast POS billing', text: 'UPI, cash, card & credit notes in seconds' },
  { icon: Star, title: '₹650 signature range', text: 'Highlighted across billing and reports' },
];

export default function LoginPage() {
  const { login, user, loading } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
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
      startProgress();
      router.replace(u.role === 'STORE' ? '/pos' : '/dashboard');
    } catch (err) {
      setError(errMsg(err));
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-screen bg-white lg:grid-cols-[1.05fr_1fr]">
      {/* Brand panel */}
      <div className="relative hidden overflow-hidden bg-brand-900 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div
          className="absolute inset-0 opacity-[0.07]"
          style={{ backgroundImage: 'radial-gradient(circle at 1px 1px, white 1px, transparent 0)', backgroundSize: '22px 22px' }}
        />
        <div className="absolute -right-32 -top-32 h-[28rem] w-[28rem] rounded-full bg-gold-400/15 blur-3xl" />
        <div className="absolute -bottom-40 -left-24 h-[26rem] w-[26rem] rounded-full bg-brand-500/25 blur-3xl" />

        <div className="relative">
          <BrandMark light />
        </div>

        <div className="relative max-w-lg animate-fade">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-gold-200 ring-1 ring-white/15">
            <span className="h-1.5 w-1.5 rounded-full bg-gold-300" /> Warehouse · Stores · Franchises
          </span>
          <h1 className="mt-5 text-[2.6rem] font-extrabold leading-[1.1] tracking-[-0.03em]">
            One dashboard for your entire saree business.
          </h1>
          <p className="mt-4 text-[15px] leading-relaxed text-brand-100/75">
            Price-slab inventory, barcode dispatch, fast POS billing and live franchise ledgers — all in real time.
          </p>
          <div className="mt-9 grid grid-cols-2 gap-3">
            {FEATURES.map((f) => (
              <div key={f.title} className="rounded-xl bg-white/[0.06] p-3.5 ring-1 ring-white/10 backdrop-blur-sm">
                <f.icon className="h-[18px] w-[18px] text-gold-300" />
                <div className="mt-2 text-[13px] font-semibold">{f.title}</div>
                <div className="mt-0.5 text-xs leading-snug text-brand-100/60">{f.text}</div>
              </div>
            ))}
          </div>
        </div>

        <p className="relative text-xs text-brand-200/50">© {new Date().getFullYear()} Bourani Pvt. Ltd.</p>
      </div>

      {/* Form */}
      <div className="flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-[380px] animate-fade">
          <div className="mb-10 lg:hidden">
            <BrandMark />
          </div>
          <h2 className="text-[1.75rem] font-extrabold tracking-[-0.02em] text-slate-900">Welcome back</h2>
          <p className="mt-1.5 text-sm text-slate-500">Sign in with the account given by your head office.</p>

          <form onSubmit={submit} className="mt-8 space-y-5">
            <Field label="Email">
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="h-11 pl-10" placeholder="you@bourani.com" required autoFocus />
              </div>
            </Field>
            <Field label="Password">
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  type={show ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="h-11 pl-10 pr-11"
                  placeholder="••••••••"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShow((s) => !s)}
                  className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                  aria-label={show ? 'Hide password' : 'Show password'}
                >
                  {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </Field>
            {error && <div className="animate-fade rounded-xl border border-red-200/70 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{error}</div>}
            <Button type="submit" size="lg" className="w-full" loading={busy}>
              {busy ? 'Signing in…' : (
                <>
                  Sign in <ArrowRight className="h-4 w-4" />
                </>
              )}
            </Button>
          </form>
          <p className="mt-8 text-center text-xs text-slate-400">Trouble signing in? Contact your head office admin.</p>
        </div>
      </div>
    </div>
  );
}
