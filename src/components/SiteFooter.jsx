import {
  siteFooterContact,
  siteFooterLegal,
  siteFooterSocialLinks,
  siteFooterWhatsappInquiryMessage,
} from "../config/siteFooter";
import { buildWhatsAppLink } from "../utils/whatsapp";

const WHATSAPP_PHONE =
  import.meta.env.VITE_WHATSAPP_PHONE?.replace(/\D/g, "") || "5491122334455";

function hasContactContent(contact) {
  return Boolean(
    contact.address ||
      contact.hours ||
      contact.email ||
      contact.shippingNote
  );
}

const DEFENSA_CONSUMIDOR_URL = "https://www.argentina.gob.ar/iniciar-un-reclamo-ante-defensa-de-las-y-los-consumidores";

export default function SiteFooter({
  legal = siteFooterLegal,
  seller = null, // datos del vendedor (site.legal)
  contact = siteFooterContact,
  socialLinks = siteFooterSocialLinks,
  whatsappInquiryMessage = siteFooterWhatsappInquiryMessage,
  whatsappPhone = WHATSAPP_PHONE,
  showAdminLink = false,
  onAdminAccessClick,
}) {
  const whatsappInquiryHref =
    whatsappInquiryMessage &&
    buildWhatsAppLink({
      phoneNumber: whatsappPhone,
      message: whatsappInquiryMessage,
      client: "desktop",
    });

  return (
    <footer className="site-footer" role="contentinfo">
      <div className="site-footer-inner">
        {hasContactContent(contact) && (
          <section className="site-footer-contact" aria-label="Contacto">
            {contact.address && (
              <p className="site-footer-address">{contact.address}</p>
            )}
            {contact.hours && <p className="site-footer-hours">{contact.hours}</p>}
            {contact.email && (
              <p className="site-footer-email">
                <a href={`mailto:${contact.email}`}>{contact.email}</a>
              </p>
            )}
            {contact.shippingNote && (
              <p className="site-footer-shipping">{contact.shippingNote}</p>
            )}
          </section>
        )}

        <section className="site-footer-actions" aria-label="Enlaces del pie">
          {whatsappInquiryHref && (
            <a
              className="site-footer-whatsapp-link"
              href={whatsappInquiryHref}
              target="_blank"
              rel="noopener noreferrer"
            >
              Consultanos por WhatsApp
            </a>
          )}

          {socialLinks.length > 0 && (
            <ul className="site-footer-social">
              {socialLinks.map((link) => (
                <li key={link.url}>
                  <a href={link.url} target="_blank" rel="noopener noreferrer">
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          )}

          {showAdminLink && (
            <button
              type="button"
              className="admin-access-link"
              onClick={onAdminAccessClick}
            >
              Ingresar admin
            </button>
          )}
        </section>
      </div>

      <nav className="site-footer-legal-links" aria-label="Información legal">
        <a className="site-footer-arrepentimiento" href="#/arrepentimiento">
          Botón de arrepentimiento
        </a>
        <a href="#/terminos-y-condiciones">Términos y condiciones</a>
        <a href="#/politica-de-privacidad">Política de privacidad</a>
        <a href="#/politica-de-devolucion">Cambios y devoluciones</a>
        <a href={DEFENSA_CONSUMIDOR_URL} target="_blank" rel="noopener noreferrer">
          Defensa de las y los consumidores. Para reclamos ingrese aquí
        </a>
      </nav>

      <div className="site-footer-seller">
        {seller?.dataFiscalUrl && seller?.dataFiscalImg && (
          <a href={seller.dataFiscalUrl} target="_blank" rel="noopener noreferrer" className="site-footer-datafiscal">
            <img src={seller.dataFiscalImg} alt="Data Fiscal" width="60" height="82" loading="lazy" />
          </a>
        )}
        <p className="site-footer-legal">
          © {legal.year} {legal.businessName}
          {seller?.razonSocial ? ` · ${seller.razonSocial}` : ""}
          {seller?.cuit ? ` · CUIT ${seller.cuit}` : ""}
          {seller?.domicilio ? ` · ${seller.domicilio}` : ""}
        </p>
      </div>
    </footer>
  );
}
