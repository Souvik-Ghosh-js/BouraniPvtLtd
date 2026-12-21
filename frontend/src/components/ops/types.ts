import type { CreditNote, ItemSummary, Location, Paginated, PaymentMode, Settings, Vendor } from '@/lib/types';

/* ----------------------------------------------------------- Stock */
export interface StockSlabRow {
  price_slab_id: number;
  slab_label: string;
  category_code: 'S' | 'C';
  category_name: string;
  price: number;
  is_highlight: boolean;
  in_stock: number;
  stock_value_mrp?: number;
}
export interface StockSummary {
  location_id: number | null;
  slabs: StockSlabRow[];
  totals: { in_stock: number; stock_value_mrp: number };
}

/* ----------------------------------------------------------- Sales */
export type SaleStatus = 'COMPLETED' | 'CANCELLED' | string;

export interface SaleRow {
  id: number;
  invoice_no: string;
  location_id: number;
  location_name: string;
  customer_name?: string | null;
  customer_phone?: string | null;
  total_qty: number;
  gross_amount: number;
  discount_amount: number;
  net_amount: number;
  status: SaleStatus;
  payment_modes?: string | null;
  created_at: string;
  created_by_name?: string | null;
}

export interface SalesList extends Paginated<SaleRow> {
  summary?: { count: number; net_amount: number; by_mode: Partial<Record<PaymentMode, number>> };
}

export interface SalePayment {
  mode: PaymentMode;
  amount: number;
  reference?: string | null;
  credit_note_code?: string | null;
}

export interface SaleItem {
  id: number;
  item_id: number;
  serial: number;
  barcode: string;
  slab_label: string;
  category_name: string;
  price: number;
  is_highlight: boolean;
  returned: boolean;
}

export interface SaleReturnRow {
  id: number;
  return_no: string;
  total_amount: number;
  credit_note_code: string;
  created_at: string;
}

export interface SaleShare {
  public_url?: string | null;
  expires_at?: string | null;
  whatsapp_link?: string;
}

export interface SaleWhatsAppResult {
  sent: boolean;
  mode?: 'template' | 'fallback_link' | 'skipped';
  template_name?: string | null;
  error?: string;
  reason?: string;
  whatsapp_link?: string;
  message_id?: string | null;
}

export interface SaleDetail extends SaleRow {
  notes?: string | null;
  cancel_reason?: string | null;
  cancelled_at?: string | null;
  whatsapp_sent_at?: string | null;
  whatsapp?: SaleWhatsAppResult;
  location: Location;
  items: SaleItem[];
  payments: SalePayment[];
  returns: SaleReturnRow[];
  company?: Partial<Settings>;
  share?: SaleShare;
}

export interface ReturnResult {
  return: { id: number; return_no: string; total_amount: number };
  /** null when the return totals ₹0 (e.g. fully-discounted bill) */
  credit_note: CreditNote | null;
}

/* ----------------------------------------------------------- Purchases */
export interface PurchaseRow {
  id: number;
  purchase_no: string;
  vendor_id: number;
  vendor_name: string;
  vendor_invoice_no?: string | null;
  invoice_date?: string | null;
  location_name?: string | null;
  total_qty: number;
  total_cost: number;
  total_mrp: number;
  created_at: string;
  created_by_name?: string | null;
}

export interface PurchaseLine {
  id: number;
  price_slab_id: number;
  slab_label: string;
  price: number;
  is_highlight: boolean;
  qty: number;
  unit_cost: number;
  design_ref?: string | null;
  color?: string | null;
  description?: string | null;
  first_serial: number;
  last_serial: number;
}

export interface PurchaseDetail extends PurchaseRow {
  notes?: string | null;
  vendor: Vendor;
  location: Location;
  lines: PurchaseLine[];
  status_counts: { IN_STOCK: number; SOLD: number; RETURNED_TO_VENDOR: number; DAMAGED: number };
}

export interface LabelRow {
  item_id: number;
  serial: number;
  barcode: string;
  slab_label: string;
  category_name: string;
  price: number;
  is_highlight: boolean;
  design_ref?: string | null;
  color?: string | null;
  vendor_code?: string | null;
}

export interface LabelsResponse {
  company_name: string;
  labels: LabelRow[];
}

/* ----------------------------------------------------------- Transfers */
export interface TransferRow {
  id: number;
  challan_no: string;
  from_location_id: number;
  from_location_name: string;
  to_location_id: number;
  to_location_name: string;
  to_location_type?: string;
  is_wholesale?: boolean;
  total_qty: number;
  total_mrp: number;
  vehicle_no?: string | null;
  created_at: string;
  created_by_name?: string | null;
}

export interface SlabSummaryRow {
  price_slab_id: number;
  slab_label: string;
  price: number;
  is_highlight: boolean;
  qty: number;
  amount: number;
}

export interface TransferDetail extends TransferRow {
  notes?: string | null;
  from_location: Location;
  to_location: Location;
  slab_summary: SlabSummaryRow[];
  items: { item_id: number; serial: number; barcode: string; slab_label: string; mrp: number }[];
}

/* ----------------------------------------------------------- Vendor returns */
export type VendorReturnType = 'RETURN' | 'EXCHANGE';
export type ExchangeStatus = 'NOT_APPLICABLE' | 'PENDING' | 'RECEIVED';

export interface VendorReturnRow {
  id: number;
  return_no: string;
  vendor_id: number;
  vendor_name: string;
  location_id?: number;
  location_name?: string | null;
  type: VendorReturnType;
  exchange_status?: ExchangeStatus;
  replacement_purchase_id?: number | null;
  replacement_purchase_no?: string | null;
  replacement_qty?: number | null;
  received_at?: string | null;
  received_by_name?: string | null;
  total_qty: number;
  total_cost: number;
  created_at: string;
  created_by_name?: string | null;
}

export interface VendorReturnDetail extends VendorReturnRow {
  notes?: string | null;
  vendor: Vendor;
  items: { item_id: number; serial: number; barcode: string; slab_label: string; unit_cost: number; purchase_no: string; received_at: string }[];
  replacement_purchase?: PurchaseDetail | null;
}

/* ----------------------------------------------------------- Item lookup */
export interface ItemLookup extends ItemSummary {
  unit_cost: number | null;
  vendor: Vendor | null;
  purchase: { id: number; purchase_no: string; vendor_invoice_no?: string | null; invoice_date?: string | null; created_at: string } | null;
  exchange_deadline?: string | null;
  exchange_days_left?: number | null;
  age_days?: number;
}
