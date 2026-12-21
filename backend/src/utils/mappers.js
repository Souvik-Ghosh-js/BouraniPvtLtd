// Row → API shape mappers shared by routes and services.

export const priceText = (price) => String(Math.round(Number(price) || 0));
export const slabLabel = (categoryName, price) => `${categoryName} ₹${priceText(price)}`;
/** ASCII label for PDFs (Helvetica has no ₹ glyph). */
export const slabLabelAscii = (categoryName, price) => `${categoryName} Rs.${priceText(price)}`;

export const SLAB_SELECT = `
  SELECT s.id, s.category_id, c.code AS category_code, c.name AS category_name, s.price,
         s.is_highlight, s.is_active, s.sort_order
    FROM price_slabs s
    JOIN categories c ON c.id = s.category_id`;

export const SLAB_ORDER = `ORDER BY c.code = 'S' DESC, c.code, s.price`;

export function mapSlab(r) {
  return {
    id: r.id,
    category_id: r.category_id,
    category_code: r.category_code,
    category_name: r.category_name,
    price: Number(r.price),
    is_highlight: !!r.is_highlight,
    is_active: !!r.is_active,
    sort_order: r.sort_order,
    label: slabLabel(r.category_name, r.price),
  };
}

export const LOCATION_COLS = 'id, code, name, type, owner_name, phone, email, gstin, address, city, is_active';

export function mapLocation(r) {
  if (!r) return null;
  return {
    id: r.id,
    code: r.code,
    name: r.name,
    type: r.type,
    owner_name: r.owner_name ?? null,
    phone: r.phone ?? null,
    email: r.email ?? null,
    gstin: r.gstin ?? null,
    address: r.address ?? null,
    city: r.city ?? null,
    is_active: !!r.is_active,
  };
}

/** Public location projection for other branches (no owner/phone/email/GSTIN/address). */
export function mapLocationPublic(r) {
  if (!r) return null;
  return {
    id: r.id,
    code: r.code,
    name: r.name,
    type: r.type,
    city: r.city ?? null,
    is_active: !!r.is_active,
  };
}

export const VENDOR_COLS =
  'id, code, name, contact_person, phone, email, gstin, address, city, exchange_window_days, notes, is_active';

export function mapVendor(r) {
  if (!r) return null;
  return {
    id: r.id,
    code: r.code,
    name: r.name,
    contact_person: r.contact_person ?? null,
    phone: r.phone ?? null,
    email: r.email ?? null,
    gstin: r.gstin ?? null,
    address: r.address ?? null,
    city: r.city ?? null,
    exchange_window_days: r.exchange_window_days,
    notes: r.notes ?? null,
    is_active: !!r.is_active,
  };
}

export const ITEM_SELECT = `
  SELECT i.id, i.serial, i.barcode, i.price_slab_id, c.code AS category_code, c.name AS category_name,
         s.price AS slab_price, s.is_highlight, i.mrp, i.status, i.location_id, l.name AS location_name,
         i.vendor_id, v.name AS vendor_name, i.purchase_id, p.purchase_no, i.received_at, i.last_moved_at,
         i.sold_at, i.unit_cost, i.purchase_line_id
    FROM items i
    JOIN price_slabs s ON s.id = i.price_slab_id
    JOIN categories c ON c.id = s.category_id
    JOIN locations l ON l.id = i.location_id
    JOIN vendors v ON v.id = i.vendor_id
    JOIN purchases p ON p.id = i.purchase_id`;

export function mapItem(r) {
  return {
    id: r.id,
    serial: Number(r.serial),
    barcode: r.barcode,
    price_slab_id: r.price_slab_id,
    slab_label: slabLabel(r.category_name, r.slab_price ?? r.mrp),
    category_code: r.category_code,
    category_name: r.category_name,
    mrp: Number(r.mrp),
    is_highlight: !!r.is_highlight,
    status: r.status,
    location_id: r.location_id,
    location_name: r.location_name,
    vendor_id: r.vendor_id,
    vendor_name: r.vendor_name,
    purchase_id: r.purchase_id,
    purchase_no: r.purchase_no,
    received_at: r.received_at,
    last_moved_at: r.last_moved_at,
  };
}

/** Store-scoped item projection: strips supplier and purchase invoice details. */
export function mapItemForStore(r) {
  return {
    id: r.id,
    serial: Number(r.serial),
    barcode: r.barcode,
    price_slab_id: r.price_slab_id,
    slab_label: slabLabel(r.category_name, r.slab_price ?? r.mrp),
    category_code: r.category_code,
    category_name: r.category_name,
    mrp: Number(r.mrp),
    is_highlight: !!r.is_highlight,
    status: r.status,
    location_id: r.location_id,
    location_name: r.location_name,
    vendor_id: null,
    vendor_name: null,
    purchase_id: null,
    purchase_no: null,
    received_at: r.received_at,
    last_moved_at: r.last_moved_at,
  };
}

/** Normalise the TINYINT booleans and numeric aggregates of a row. */
export const num = (v) => (v === null || v === undefined ? 0 : Number(v));
