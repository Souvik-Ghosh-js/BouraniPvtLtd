export type Role = 'ADMIN' | 'WAREHOUSE' | 'STORE';
export type LocationType = 'WAREHOUSE' | 'COMPANY_STORE' | 'FRANCHISE' | 'WHOLESALE';
export type ItemStatus = 'IN_STOCK' | 'SOLD' | 'RETURNED_TO_VENDOR' | 'DAMAGED' | 'WHOLESALE_DISPATCHED';
export type PaymentMode = 'CASH' | 'UPI' | 'CARD' | 'CREDIT_NOTE';

export interface Slab {
  id: number;
  category_id: number;
  category_code: 'S' | 'C';
  category_name: string;
  price: number;
  is_highlight: boolean;
  is_active: boolean;
  sort_order: number;
  label: string;
}

export interface Location {
  id: number;
  code: string;
  name: string;
  type: LocationType;
  owner_name?: string | null;
  phone?: string | null;
  email?: string | null;
  gstin?: string | null;
  address?: string | null;
  city?: string | null;
  is_active: boolean;
}

export interface User {
  id: number;
  name: string;
  email: string;
  phone?: string | null;
  role: Role;
  location_id: number | null;
  location_name?: string | null;
  location_type?: LocationType | null;
  is_active: boolean;
  last_login_at?: string | null;
}

export interface Vendor {
  id: number;
  code: string;
  name: string;
  contact_person?: string | null;
  phone?: string | null;
  email?: string | null;
  gstin?: string | null;
  address?: string | null;
  city?: string | null;
  exchange_window_days: number;
  notes?: string | null;
  is_active: boolean;
  in_stock?: number;
  total_purchased?: number;
}

export interface ItemSummary {
  id: number;
  serial: number;
  barcode: string;
  price_slab_id: number;
  slab_label: string;
  category_code: 'S' | 'C';
  category_name: string;
  mrp: number;
  is_highlight: boolean;
  status: ItemStatus;
  location_id: number;
  location_name: string;
  vendor_id: number | null;
  vendor_name: string | null;
  purchase_id: number | null;
  purchase_no: string | null;
  received_at: string;
  last_moved_at: string;
}

export interface Settings {
  company_name: string;
  company_address?: string;
  company_phone?: string;
  company_gstin?: string;
  invoice_footer?: string;
  dead_stock_days: number;
  exchange_alert_days: number;
  credit_note_validity_days: number;
  credit_note_cross_store_allowed?: boolean;
  whatsapp_enabled?: boolean;
  whatsapp_template_name?: string | null;
}

export interface Meta {
  categories: { id: number; code: 'S' | 'C'; name: string }[];
  slabs: Slab[];
  locations: Location[];
  settings: Settings;
}

export interface Paginated<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface CreditNoteRedemption {
  id: number;
  sale_id: number;
  invoice_no: string;
  issued_location_id: number;
  issued_location_name: string;
  redeemed_location_id: number;
  redeemed_location_name: string;
  amount: number;
  status: 'APPLIED' | 'REVERSED';
  created_at: string;
  reversed_at?: string | null;
}

export interface CreditNote {
  id?: number;
  code: string;
  customer_name?: string | null;
  customer_phone?: string | null;
  location_id?: number;
  location_name?: string;
  redeemed_location_id?: number | null;
  redeemed_location_name?: string | null;
  redeemed_at?: string | null;
  amount?: number;
  balance: number;
  status: 'ACTIVE' | 'REDEEMED' | 'EXPIRED' | 'CANCELLED';
  expires_at?: string | null;
  created_at?: string;
  sale_invoice_no?: string | null;
  same_store?: boolean;
  cross_store_allowed?: boolean;
  customer_verification_required?: boolean;
  redemptions?: CreditNoteRedemption[];
}
