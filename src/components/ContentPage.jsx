import { RichText } from "../utils/richText";
import { buildWhatsAppLink } from "../utils/whatsapp";
import { normalizeArPhone } from "../utils/storePhone";
import { siteFooterContact } from "../config/siteFooter";

// Los textos marcados con ✏️ son borradores: no se muestran al público
const isDraft = (text) => String(text ?? "").trim().startsWith("✏️");
const withoutDrafts = (text) =>
  String(text ?? "")
    .split("\n")
    .filter((line) => !isDraft(line))
    .join("\n");

// Respuestas de reemplazo para preguntas que quedaron sin completar
const FAQ_DEFAULTS = [
  [/medios? de pago/i, "Efectivo, transferencia, QR, débito y crédito. Cuando elegís cómo pagás en el carrito, ves el total exacto: con efectivo o transferencia puede haber descuento según la promo vigente, y débito y crédito tienen recargo."],
  [/env[ií]o/i, "Sí. Poniendo tu código postal en el carrito ves el costo de envío; si tu zona no figura, lo coordinamos por WhatsApp. También podés retirar sin cargo en el local."],
];

function ContactBlock({ contact, storePhone }) {
  if (!contact) return null;
  // si el número de la página de contacto está incompleto, se usa el WhatsApp de la tienda
  const phone = normalizeArPhone(contact.whatsapp) || storePhone;
  const wa = phone
    ? buildWhatsAppLink({ phoneNumber: phone, message: "Hola, tengo una consulta sobre la tienda Canelo.", client: "desktop" })
    : null;
  contact = { ...contact, hours: contact.hours || siteFooterContact.hours || "" };
  const rows = [
    wa && { icon: "💬", label: "WhatsApp", value: <a href={wa} target="_blank" rel="noopener noreferrer">Escribinos</a> },
    contact.instagram && {
      icon: "📷",
      label: "Instagram",
      value: (
        <a href={`https://instagram.com/${encodeURIComponent(contact.instagram)}`} target="_blank" rel="noopener noreferrer">
          @{contact.instagram}
        </a>
      ),
    },
    contact.address && {
      icon: "📍",
      label: "Dirección",
      value: (
        <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(contact.address)}`} target="_blank" rel="noopener noreferrer">
          {contact.address}
        </a>
      ),
    },
    contact.hours && { icon: "🕒", label: "Horarios", value: <RichText text={contact.hours} className="contact-hours" /> },
    contact.email && { icon: "✉️", label: "Email", value: <a href={`mailto:${contact.email}`}>{contact.email}</a> },
  ].filter(Boolean);
  if (!rows.length) return null;
  return (
    <ul className="contact-list">
      {rows.map((row) => (
        <li key={row.label}>
          <span className="contact-icon" aria-hidden="true">{row.icon}</span>
          <div>
            <strong>{row.label}</strong>
            <div>{row.value}</div>
          </div>
        </li>
      ))}
    </ul>
  );
}

export default function ContentPage({ page, storePhone = "" }) {
  if (!page) {
    return (
      <section className="content-page">
        <h2>Página no encontrada</h2>
        <p>
          <a href="#/">Volver a la tienda</a>
        </p>
      </section>
    );
  }
  const faq = (page.faq ?? [])
    .map((item) => {
      if (!isDraft(item.a)) return item;
      const def = FAQ_DEFAULTS.find(([re]) => re.test(item.q));
      return def ? { ...item, a: def[1] } : null;
    })
    .filter((item) => item && item.q);

  return (
    <section className="content-page">
      <h2>{page.title}</h2>
      {withoutDrafts(page.content).trim() && <RichText text={withoutDrafts(page.content)} />}
      <ContactBlock contact={page.contact} storePhone={storePhone} />
      {faq.length > 0 && (
        <div className="faq-list">
          {faq.map((item, i) => (
            <details key={i} className="faq-item">
              <summary>{item.q}</summary>
              <RichText text={item.a} />
            </details>
          ))}
        </div>
      )}
      <p className="content-page-back">
        <a href="#/">← Volver a la tienda</a>
      </p>
    </section>
  );
}
