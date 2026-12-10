import {
  siteFooterContact,
  siteFooterLegal,
  siteFooterWhatsappInquiryMessage,
} from "../config/siteFooter";
import { buildWhatsAppLink } from "../utils/whatsapp";

const WHATSAPP_PHONE =
  import.meta.env.VITE_WHATSAPP_PHONE?.replace(/\D/g, "") || "5491122334455";

const DEFENSA_CONSUMIDOR_URL = "https://www.argentina.gob.ar/iniciar-un-reclamo-ante-defensa-de-las-y-los-consumidores";

const INFO_PAGES = [
  ["preguntas-frecuentes", "Preguntas frecuentes"],
  ["politicas-de-envio", "Envíos"],
  ["politica-de-devolucion", "Cambios y devoluciones"],
  ["terminos-y-condiciones", "Términos y condiciones"],
  ["politica-de-privacidad", "Privacidad"],
];

const INSTAGRAM_URL = "https://www.instagram.com/canelo.tiendasaludable/";

export default function SiteFooter({
  legal = siteFooterLegal,
  seller = null, // datos del vendedor (site.legal)
  contact = siteFooterContact,
  pages = {}, // páginas cargadas en Gestión → Menú y páginas
  categories = [],
  whatsappInquiryMessage = siteFooterWhatsappInquiryMessage,
  whatsappPhone = WHATSAPP_PHONE,
  showAdminLink = false,
  onAdminAccessClick,
}) {
  const whatsappHref =
    whatsappInquiryMessage &&
    buildWhatsAppLink({ phoneNumber: whatsappPhone, message: whatsappInquiryMessage, client: "desktop" });
  const infoLinks = INFO_PAGES.filter(([slug]) => pages?.[slug]);
  const shopCategories = categories.slice(0, 4);

  return (
    <footer className="site-footer" role="contentinfo">
      <div className="site-footer-band" aria-hidden="true" />
      <div className="site-footer-main">
        <section className="site-footer-brand">
          <img src="/images/logo-canelo-2026.webp" alt="Canelo Tienda Saludable" width="200" height="60" loading="lazy" />
          <p>Comida real para tu día a día. Atención en Alta Gracia y envíos coordinados por WhatsApp.</p>
          <div className="site-footer-social">
            <a href={INSTAGRAM_URL} target="_blank" rel="noopener noreferrer" aria-label="Instagram de Canelo">
              <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="currentColor" strokeWidth="2" /><circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" strokeWidth="2" /><circle cx="17.5" cy="6.5" r="1.3" fill="currentColor" /></svg>
            </a>
            {whatsappHref && (
              <a href={whatsappHref} target="_blank" rel="noopener noreferrer" aria-label="WhatsApp de Canelo">
                <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.3-.4.8-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.2 2.2 2.2 0 0 0 .1-1.2c0-.1-.2-.2-.4-.3Z" /></svg>
              </a>
            )}
          </div>
        </section>

        <nav className="site-footer-col" aria-label="Tienda">
          <h2>Tienda</h2>
          <ul>
            <li><a href="#/">Inicio</a></li>
            <li><a href="#/ofertas">Ofertas</a></li>
            {shopCategories.map((c) => (
              <li key={c}><a href={`#/categoria/${encodeURIComponent(c)}`}>{c}</a></li>
            ))}
          </ul>
        </nav>

        <nav className="site-footer-col" aria-label="Información">
          <h2>Información</h2>
          <ul>
            {infoLinks.map(([slug, label]) => (
              <li key={slug}><a href={`#/${slug}`}>{label}</a></li>
            ))}
            <li><a href={DEFENSA_CONSUMIDOR_URL} target="_blank" rel="noopener noreferrer">Defensa del consumidor</a></li>
          </ul>
        </nav>

        <section className="site-footer-col" aria-label="Contacto">
          <h2>Contacto</h2>
          <ul>
            {contact.address && <li>{contact.address}</li>}
            {(contact.hours ?? "").split(" · ").filter(Boolean).map((h) => <li key={h}>{h}</li>)}
            {contact.email && <li><a href={`mailto:${contact.email}`}>{contact.email}</a></li>}
            {whatsappHref && (
              <li><a href={whatsappHref} target="_blank" rel="noopener noreferrer">Consultanos por WhatsApp</a></li>
            )}
          </ul>
          <div className="site-footer-chips">
            <span>💵 Efectivo</span>
            <span>🏦 Transferencia</span>
          </div>
        </section>
      </div>

      <div className="site-footer-bottom">
        <div className="site-footer-bottom-inner">
          <p className="site-footer-legal">
            © {legal.year} {legal.businessName}
            {seller?.razonSocial ? ` · ${seller.razonSocial}` : ""}
            {seller?.cuit ? ` · CUIT ${seller.cuit}` : ""}
            {seller?.domicilio ? ` · ${seller.domicilio}` : ""}
            {" · "}
            <a href={DEFENSA_CONSUMIDOR_URL} target="_blank" rel="noopener noreferrer">
              Defensa de las y los consumidores. Para reclamos ingrese aquí
            </a>
          </p>
          <div className="site-footer-bottom-actions">
            <a className="site-footer-arrepentimiento" href="#/arrepentimiento">Botón de arrepentimiento</a>
            {seller?.dataFiscalUrl && seller?.dataFiscalImg && (
              <a href={seller.dataFiscalUrl} target="_blank" rel="noopener noreferrer" className="site-footer-datafiscal">
                <img src={seller.dataFiscalImg} alt="Data Fiscal" width="46" height="62" loading="lazy" />
              </a>
            )}
            {showAdminLink && (
              <button type="button" className="admin-access-link" onClick={onAdminAccessClick}>
                Ingresar admin
              </button>
            )}
          </div>
        </div>
      </div>
    </footer>
  );
}
