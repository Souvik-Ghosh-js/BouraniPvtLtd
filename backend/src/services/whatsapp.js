import { config, whatsappEnabled } from '../config.js';
import { tenDigitPhone } from './share.js';

/**
 * Send an invoice PDF via WhatsApp Cloud API.
 * Returns { sent: true } or { sent: false, error?, whatsapp_link }.
 * Never throws for API failures.
 */
export async function sendInvoiceWhatsApp({ phone, sale, publicUrl, whatsappLink, companyName }) {
  if (!whatsappEnabled()) return { sent: false, whatsapp_link: whatsappLink };
  const ten = tenDigitPhone(phone);
  if (!ten) return { sent: false, error: 'A valid 10-digit customer phone number is required', whatsapp_link: whatsappLink };

  const filename = `${String(sale.invoice_no).replace(/[\\/]/g, '-')}.pdf`;
  const to = `91${ten}`;
  let body;
  if (config.whatsapp.templateName) {
    body = {
      messaging_product: 'whatsapp',
      to,
      type: 'template',
      template: {
        name: config.whatsapp.templateName,
        language: { code: config.whatsapp.templateLang || 'en' },
        components: [
          {
            type: 'header',
            parameters: [{ type: 'document', document: { link: publicUrl, filename } }],
          },
        ],
      },
    };
  } else {
    body = {
      messaging_product: 'whatsapp',
      to,
      type: 'document',
      document: {
        link: publicUrl,
        filename,
        caption: `${companyName} — Invoice ${sale.invoice_no}, Amount Rs. ${Number(sale.net_amount).toFixed(2)}`,
      },
    };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const res = await fetch(`https://graph.facebook.com/v20.0/${config.whatsapp.phoneNumberId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.whatsapp.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    clearTimeout(timer);
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = json?.error?.message || `WhatsApp API error (HTTP ${res.status})`;
      return { sent: false, error: msg, whatsapp_link: whatsappLink };
    }
    return { sent: true, message_id: json?.messages?.[0]?.id ?? null };
  } catch (err) {
    return { sent: false, error: err.name === 'AbortError' ? 'WhatsApp API timed out' : err.message, whatsapp_link: whatsappLink };
  }
}
