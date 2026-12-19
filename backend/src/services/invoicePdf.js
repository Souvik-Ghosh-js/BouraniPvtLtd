import PDFDocument from 'pdfkit';
import { formatIst } from '../utils/dates.js';

// pdfkit's built-in Helvetica has no ₹ glyph, so amounts are printed as "Rs.".
const money = (n) =>
  `Rs. ${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const ascii = (s) => String(s ?? '').replace(/₹/g, 'Rs.');

/**
 * Render an A5 portrait invoice for a sale (GET /sales/:id shape). Resolves to a Buffer.
 */
export function renderInvoicePdf(sale) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A5', margin: 28, info: { Title: `Invoice ${sale.invoice_no}` } });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const c = sale.company || {};
    const L = doc.page.margins.left;
    const R = doc.page.width - doc.page.margins.right;
    const W = R - L;
    const brand = '#7a1f3d';

    // ---- Header
    doc.fillColor(brand).font('Helvetica-Bold').fontSize(16).text(ascii(c.company_name || 'Bourani Pvt. Ltd.'), L, 28, {
      width: W,
      align: 'center',
    });
    doc.fillColor('#333').font('Helvetica').fontSize(8);
    if (c.company_address) doc.text(ascii(c.company_address), { width: W, align: 'center' });
    const contact = [c.company_phone ? `Ph: ${c.company_phone}` : '', c.company_gstin ? `GSTIN: ${c.company_gstin}` : '']
      .filter(Boolean)
      .join('   ');
    if (contact) doc.text(contact, { width: W, align: 'center' });
    doc.moveDown(0.4);
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#000').text(
      sale.status === 'CANCELLED' ? 'TAX INVOICE (CANCELLED)' : 'TAX INVOICE',
      { width: W, align: 'center' },
    );
    doc.moveTo(L, doc.y + 4).lineTo(R, doc.y + 4).strokeColor(brand).lineWidth(1).stroke();
    doc.moveDown(0.8);

    // ---- Meta block
    const loc = sale.location || {};
    const metaTop = doc.y;
    doc.font('Helvetica').fontSize(8).fillColor('#000');
    doc.text(`Invoice No: `, L, metaTop, { continued: true }).font('Helvetica-Bold').text(sale.invoice_no);
    doc.font('Helvetica').text(`Date: ${formatIst(sale.created_at)}`);
    doc.text(`Store: ${ascii(loc.name || sale.location_name || '')}`);
    if (loc.address || loc.city) doc.text(ascii([loc.address, loc.city].filter(Boolean).join(', ')), { width: W / 2 });
    if (loc.phone) doc.text(`Ph: ${loc.phone}`);
    if (loc.gstin) doc.text(`GSTIN: ${loc.gstin}`);
    const leftBottom = doc.y;

    doc.text('Customer:', L + W / 2 + 10, metaTop, { width: W / 2 - 10 });
    doc.font('Helvetica-Bold').text(ascii(sale.customer_name || 'Walk-in customer'), { width: W / 2 - 10 });
    doc.font('Helvetica');
    if (sale.customer_phone) doc.text(`Ph: ${sale.customer_phone}`, { width: W / 2 - 10 });
    if (sale.created_by_name) doc.text(`Billed by: ${ascii(sale.created_by_name)}`, { width: W / 2 - 10 });
    doc.y = Math.max(leftBottom, doc.y) + 8;

    // ---- Items table
    const cols = [
      { key: 'idx', title: '#', x: L, w: 18, align: 'left' },
      { key: 'code', title: 'Barcode / Serial', x: L + 18, w: 120, align: 'left' },
      { key: 'desc', title: 'Description', x: L + 138, w: W - 138 - 80, align: 'left' },
      { key: 'price', title: 'MRP', x: R - 80, w: 80, align: 'right' },
    ];
    const drawHeader = () => {
      const y = doc.y;
      doc.rect(L, y - 2, W, 14).fill('#f3e6ea');
      doc.fillColor('#000').font('Helvetica-Bold').fontSize(8);
      for (const col of cols) doc.text(col.title, col.x + 2, y + 1, { width: col.w - 4, align: col.align });
      doc.y = y + 15;
      doc.font('Helvetica').fontSize(8);
    };
    drawHeader();
    (sale.items || []).forEach((it, i) => {
      if (doc.y > doc.page.height - 150) {
        doc.addPage();
        drawHeader();
      }
      const y = doc.y;
      const desc = ascii(it.slab_label || `${it.category_name} Rs.${Math.round(it.price)}`) + (it.returned ? ' (returned)' : '');
      doc.fillColor(it.returned ? '#888' : '#000');
      doc.text(String(i + 1), cols[0].x + 2, y, { width: cols[0].w - 4 });
      doc.text(`${it.barcode}  #${it.serial}`, cols[1].x + 2, y, { width: cols[1].w - 4 });
      doc.text(desc, cols[2].x + 2, y, { width: cols[2].w - 4 });
      doc.text(money(it.price), cols[3].x + 2, y, { width: cols[3].w - 4, align: 'right' });
      doc.y = y + 13;
      doc.moveTo(L, doc.y - 2).lineTo(R, doc.y - 2).strokeColor('#e5e5e5').lineWidth(0.5).stroke();
    });
    doc.fillColor('#000');

    // ---- Totals
    doc.moveDown(0.5);
    const row = (label, value, bold = false) => {
      const y = doc.y;
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(bold ? 10 : 8);
      doc.text(label, R - 200, y, { width: 110, align: 'right' });
      doc.text(value, R - 85, y, { width: 85, align: 'right' });
      doc.y = y + (bold ? 15 : 12);
    };
    row(`Total items: ${sale.total_qty}    Gross`, money(sale.gross_amount));
    if (Number(sale.discount_amount) > 0) row('Discount', `- ${money(sale.discount_amount)}`);
    row('Net Amount', money(sale.net_amount), true);

    // ---- Payments
    if ((sale.payments || []).length) {
      doc.moveDown(0.3);
      doc.font('Helvetica-Bold').fontSize(8).text('Payment', L, doc.y);
      doc.font('Helvetica');
      for (const p of sale.payments) {
        const extra = p.credit_note_code ? ` (${p.credit_note_code})` : p.reference ? ` (Ref: ${ascii(p.reference)})` : '';
        doc.text(`${p.mode.replace('_', ' ')}${extra}: ${money(p.amount)}`, L, doc.y);
      }
    }

    // ---- Footer
    doc.moveDown(1);
    doc.moveTo(L, doc.y).lineTo(R, doc.y).strokeColor(brand).lineWidth(0.5).stroke();
    doc.moveDown(0.4);
    doc.font('Helvetica-Bold').fontSize(8).fillColor('#000').text('MRP inclusive of all taxes', L, doc.y, {
      width: W,
      align: 'center',
    });
    if (c.invoice_footer) {
      doc.font('Helvetica').fontSize(8).text(ascii(c.invoice_footer), { width: W, align: 'center' });
    }
    doc.fontSize(6).fillColor('#888').text('This is a computer generated invoice.', { width: W, align: 'center' });
    doc.end();
  });
}
