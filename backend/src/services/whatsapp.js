import { config, whatsappEnabled } from '../config.js';
import { tenDigitPhone } from './share.js';

/**
 * Send an invoice PDF via WhatsApp Cloud API using the configured approved template
 * so business-initiated messages work outside a 24h customer-started chat window.
 * Returns { sent: true, mode: 'template', message_id } or { sent: false, mode, error?, whatsapp_link }.
 * Never throws for API failures.
 */
export async function sendInvoiceWhatsApp({ phone, sale, publicUrl, whatsappLink, companyName }) {
  const ten = tenDigitPhone(phone);
  if (!ten) {
    return {
      sent: false,
      mode: 'skipped',
      error: 'A valid 10-digit customer phone number is required',
      whatsapp_link: whatsappLink,
    };
  }
  if (!whatsappEnabled()) {
    return {
      sent: false,
      mode: 'fallback_link',
      error: 'WhatsApp Cloud API credentials are not configured on the server',
      template_name: config.whatsapp.templateName || null,
      whatsapp_link: whatsappLink,
    };
  }
  if (!publicUrl) {
    return {
      sent: false,
      mode: 'fallback_link',
      error: 'Public invoice link secret is not configured securely; cannot attach PDF URL for WhatsApp',
      template_name: config.whatsapp.templateName || null,
      whatsapp_link: whatsappLink,
    };
  }

  const filename = `${String(sale.invoice_no).replace(/[\\/]/g, '-')}.pdf`;
  const to = `91${ten}`;
  // Always use the approved utility template with DOCUMENT header so delivery succeeds
  // outside the 24-hour customer service window.
  const body = {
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
      return { sent: false, mode: 'template', error: msg, template_name: config.whatsapp.templateName, whatsapp_link: whatsappLink };
    }
    return {
      sent: true,
      mode: 'template',
      template_name: config.whatsapp.templateName,
      message_id: json?.messages?.[0]?.id ?? null,
    };
  } catch (err) {
    return {
      sent: false,
      mode: 'template',
      template_name: config.whatsapp.templateName,
      error: err.name === 'AbortError' ? 'WhatsApp API timed out' : err.message,
      whatsapp_link: whatsappLink,
    };
  }
}
