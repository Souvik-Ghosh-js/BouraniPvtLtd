import {
  LayoutDashboard, ShoppingCart, Receipt, TicketPercent, Boxes, ScanSearch, Network, PackagePlus, Truck,
  Undo2, Factory, BookOpenCheck, BarChart3, BellRing, Store, Users, Settings, type LucideIcon,
} from 'lucide-react';
import type { Role } from '@/lib/types';

export interface NavItem { href: string; label: string; icon: LucideIcon; roles: Role[] }
export interface NavGroup { title: string; items: NavItem[] }

const ALL: Role[] = ['ADMIN', 'WAREHOUSE', 'STORE'];
const HO: Role[] = ['ADMIN', 'WAREHOUSE'];

export const NAV: NavGroup[] = [
  { title: 'Overview', items: [{ href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ALL }] },
  {
    title: 'Billing',
    items: [
      { href: '/pos', label: 'POS Billing', icon: ShoppingCart, roles: ['ADMIN', 'STORE'] },
      { href: '/sales', label: 'Invoices', icon: Receipt, roles: ALL },
      { href: '/credit-notes', label: 'Credit Notes', icon: TicketPercent, roles: ALL },
    ],
  },
  {
    title: 'Inventory',
    items: [
      { href: '/inventory', label: 'Price-Slab Stock', icon: Boxes, roles: ALL },
      { href: '/inventory/lookup', label: 'Barcode Lookup', icon: ScanSearch, roles: ALL },
      { href: '/availability', label: 'Branch Availability', icon: Network, roles: ALL },
    ],
  },
  {
    title: 'Warehouse',
    items: [
      { href: '/purchases', label: 'Stock-In (Purchases)', icon: PackagePlus, roles: HO },
      { href: '/transfers', label: 'Dispatch Challans', icon: Truck, roles: ALL },
      { href: '/vendor-returns', label: 'Vendor Exchange', icon: Undo2, roles: HO },
      { href: '/vendors', label: 'Vendors', icon: Factory, roles: HO },
    ],
  },
  {
    title: 'Control',
    items: [
      { href: '/ledger', label: 'Franchise Ledger', icon: BookOpenCheck, roles: ALL },
      { href: '/reports', label: 'Reports', icon: BarChart3, roles: ALL },
      { href: '/alerts', label: 'Alerts', icon: BellRing, roles: ALL },
    ],
  },
  {
    title: 'Admin',
    items: [
      { href: '/locations', label: 'Locations', icon: Store, roles: ['ADMIN'] },
      { href: '/users', label: 'Users', icon: Users, roles: ['ADMIN'] },
      { href: '/settings', label: 'Settings', icon: Settings, roles: ['ADMIN'] },
    ],
  },
];

export function navFor(role: Role | undefined): NavGroup[] {
  if (!role) return [];
  return NAV.map((g) => ({ ...g, items: g.items.filter((i) => i.roles.includes(role)) })).filter((g) => g.items.length);
}

/** Longest-prefix match so /inventory/lookup doesn't also highlight /inventory */
export function isActive(href: string, pathname: string, all: string[]) {
  if (pathname === href) return true;
  if (!pathname.startsWith(href + '/')) return false;
  return !all.some((h) => h !== href && h.startsWith(href) && (pathname === h || pathname.startsWith(h + '/')));
}
