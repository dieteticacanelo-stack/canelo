import { RichText } from "../utils/richText";
import { buildWhatsAppLink } from "../utils/whatsapp";

function ContactBlock({ contact }) {
  if (!contact) return null;
  const wa = contact.whatsapp
    ? buildWhatsAppLink({ phoneNumber: contact.whatsapp, message: "Hola, tengo una consulta sobre la tienda Canelo.", client: "desktop" })
    : null;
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

export default function ContentPage({ page }) {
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
  return (
    <section className="content-page">
      <h2>{page.title}</h2>
      {page.content?.trim() && <RichText text={page.content} />}
      <ContactBlock contact={page.contact} />
      {page.faq?.length > 0 && (
        <div className="faq-list">
          {page.faq.map((item, i) => (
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
