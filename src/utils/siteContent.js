// Menú de navegación y páginas de contenido (Quiénes somos, Políticas, Preguntas frecuentes...).
// Todo se edita desde Gestión → "Menú y páginas". Estos son los valores iniciales.

import { sanitizeOrderMessage } from "./whatsapp";
import { sanitizeFilters } from "./storeFilters";
import { sanitizeBanners } from "./banners";

const WHATSAPP_PHONE = import.meta.env.VITE_WHATSAPP_PHONE?.replace(/\D/g, "") || "";

export const MENU_TYPES = {
  home: "Inicio (catálogo completo)",
  shop: "Tienda (lista de categorías)",
  offers: "Ofertas (productos en oferta)",
  page: "Página de texto",
  link: "Link a otra web",
};

// Datos del vendedor para el pie (obligatorios en la venta online)
export const DEFAULT_LEGAL = {
  razonSocial: "",
  cuit: "",
  domicilio: "España 353, Alta Gracia, Córdoba",
  dataFiscalUrl: "",
  dataFiscalImg: "",
  whatsapp: "",
};

// Banner de fiestas (se edita en Gestión → Menú y páginas → Decoración de fiestas)
export const DEFAULT_BANNER = {
  show: true,
  kicker: "Navidad en Canelo",
  title: "Regalá salud esta Navidad",
  text: "Frutos secos, mixes, chocolates y opciones sin TACC: ideas ricas para regalar o para tu mesa de fiestas.",
  button: "Ver ideas para regalar",
  link: "#/ofertas",
};

export const DEFAULT_SITE = {
  legal: DEFAULT_LEGAL,
  menu: [
    { id: "inicio", label: "Inicio", type: "home", visible: true },
    { id: "tienda", label: "Tienda", type: "shop", visible: true },
    { id: "ofertas", label: "Ofertas", type: "offers", visible: true },
    { id: "contacto", label: "Contacto", type: "page", page: "contacto", visible: true },
    { id: "quienes-somos", label: "Quiénes somos", type: "page", page: "quienes-somos", visible: false },
    { id: "politica-de-devolucion", label: "Política de devolución", type: "page", page: "politica-de-devolucion", visible: false },
    { id: "politicas-de-envio", label: "Políticas de envío", type: "page", page: "politicas-de-envio", visible: false },
    { id: "preguntas-frecuentes", label: "Preguntas frecuentes", type: "page", page: "preguntas-frecuentes", visible: false },
    { id: "terminos-y-condiciones", label: "Términos y condiciones", type: "page", page: "terminos-y-condiciones", visible: false },
    { id: "politica-de-privacidad", label: "Política de privacidad", type: "page", page: "politica-de-privacidad", visible: false },
  ],
  pages: {
    contacto: {
      title: "Contacto",
      content: "¿Tenés alguna consulta? Escribinos por WhatsApp o pasá por el local, te esperamos.",
      contact: {
        whatsapp: WHATSAPP_PHONE,
        instagram: "canelo.tiendasaludable",
        address: "España 353, Alta Gracia, Córdoba",
        hours: "",
        email: "",
      },
    },
    "quienes-somos": {
      title: "Quiénes somos",
      content:
        "Somos Canelo, una tienda saludable en Alta Gracia, Córdoba.\n\nOfrecemos frutos secos, semillas, cereales, productos sin TACC, keto y veganos, para deportistas y para todos los que buscan comer mejor.",
    },
    "politica-de-devolucion": {
      title: "Cambios, devoluciones y arrepentimiento",
      content:
        "## Botón de arrepentimiento\nSi compraste por la web, tenés **10 días corridos** desde que recibiste el pedido (o desde la compra, lo último que ocurra) para arrepentirte, sin dar explicaciones. Podés pedirlo desde el **Botón de arrepentimiento** que está al pie de todas las páginas, sin registrarte: te damos un código de constancia y te contactamos dentro de las 24 horas.\n\n- Tenés que poner el producto a nuestra disposición, sin usar y en su envase original.\n- Los gastos de devolución corren por nuestra cuenta.\n- Te devolvemos el dinero por el mismo medio de pago.\n- No aplica a productos perecederos (por ejemplo frutas, panificados o productos fraccionados y abiertos) ni a productos que ya fueron usados o consumidos.\n\n## Productos con fallas o en mal estado\nSi recibiste un producto vencido, roto o en mal estado, escribinos por WhatsApp con una foto y lo cambiamos o te devolvemos el dinero.\n\n## Reclamos\nSi no quedaste conforme con nuestra respuesta, podés iniciar un reclamo ante Defensa de las y los Consumidores desde el link que está al pie de la página.",
    },
    "politicas-de-envio": {
      title: "Envíos y retiro",
      content:
        "## Retiro en el local\nPodés retirar tu pedido sin cargo en España 353, Alta Gracia. Te avisamos por WhatsApp cuando esté listo.\n\n## Envíos\nLas zonas, costos y tiempos de entrega se calculan al finalizar la compra, según tu código postal.\n\n## Envío gratis\nEl envío gratis aplica en las zonas indicadas al finalizar la compra, a partir del monto que figura en la barra de anuncios.\n\n## Al recibir\nRevisá el pedido al recibirlo. Si algo llegó mal, escribinos por WhatsApp dentro de las 48 horas con una foto.",
    },
    "terminos-y-condiciones": {
      title: "Términos y condiciones",
      content:
        "✏️ Texto base: revisalo antes de lanzar (no reemplaza el consejo de un abogado o contador).\n\n## Quiénes somos\nEsta tienda online pertenece a Canelo Tienda Saludable, con local en España 353, Alta Gracia, Córdoba. Nuestros datos fiscales (nombre o razón social, CUIT y domicilio) figuran al pie de la página, junto al formulario Data Fiscal.\n\n## Productos, precios y stock\n- Los precios están en pesos argentinos e incluyen IVA.\n- Las fotos son ilustrativas; el envase puede variar según el lote.\n- El stock se actualiza desde nuestro local. Si un producto se agotó justo después de tu compra, te avisamos y te ofrecemos un cambio o la devolución del dinero.\n- Las ofertas valen mientras se muestren en la web y hasta agotar stock, con los medios de pago indicados en cada una.\n\n## Cómo comprar\nPodés comprar enviándonos el pedido por WhatsApp (efectivo o transferencia) o pagando online con Mercado Pago cuando esté disponible. El pedido queda confirmado cuando lo aceptamos por WhatsApp o cuando Mercado Pago aprueba el pago.\n\n## Envíos\nLos costos y tiempos de entrega se muestran antes de pagar. Ver la página de Envíos y retiro.\n\n## Derecho de arrepentimiento\nTenés 10 días corridos desde que recibís el producto para arrepentirte de la compra (Ley 24.240, art. 34). Ver la página de Cambios, devoluciones y arrepentimiento.\n\n## Datos personales\nUsamos tus datos solo para gestionar tu pedido. Ver la Política de privacidad.\n\n## Contacto\nPor cualquier consulta o reclamo escribinos por WhatsApp o acercate al local.",
    },
    "politica-de-privacidad": {
      title: "Política de privacidad",
      content:
        "✏️ Texto base: revisalo antes de lanzar.\n\n## Qué datos pedimos\nNombre, teléfono, email y, si elegís envío, tu dirección. Los usamos solo para preparar, cobrar y entregar tu pedido y para comunicarnos con vos sobre esa compra.\n\n## Con quién los compartimos\nSolo con quienes intervienen en tu compra: Mercado Pago (si pagás online) y, si corresponde, la persona o empresa que hace el envío. No vendemos ni cedemos tus datos.\n\n## Pagos\nLos datos de tu tarjeta los carga y procesa Mercado Pago; nosotros nunca los vemos ni los guardamos.\n\n## Tus derechos\nPodés pedirnos en cualquier momento que te mostremos, corrijamos o borremos tus datos, escribiéndonos por WhatsApp o en el local.\n\nEl titular de los datos personales tiene la facultad de ejercer el derecho de acceso a los mismos en forma gratuita a intervalos no inferiores a seis meses, salvo que se acredite un interés legítimo al efecto conforme lo establecido en el artículo 14, inciso 3 de la Ley Nº 25.326. La AGENCIA DE ACCESO A LA INFORMACIÓN PÚBLICA, en su carácter de Órgano de Control de la Ley Nº 25.326, tiene la atribución de atender las denuncias y reclamos que interpongan quienes resulten afectados en sus derechos por incumplimiento de las normas vigentes en materia de protección de datos personales.",
    },
    "preguntas-frecuentes": {
      title: "Preguntas frecuentes",
      content: "",
      faq: [
        { q: "¿Cómo hago un pedido?", a: "Agregá los productos al carrito y tocá “Enviar pedido por WhatsApp”. Te respondemos para coordinar el pago y la entrega." },
        { q: "¿Qué medios de pago aceptan?", a: "✏️ Completar: efectivo, transferencia, tarjetas…" },
        { q: "¿Hacen envíos?", a: "✏️ Completar zonas y costos." },
      ],
    },
  },
};

export function slugify(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

const str = (v, max) => String(v ?? "").slice(0, max);

export function sanitizeSite(raw) {
  const base = raw && typeof raw === "object" ? raw : DEFAULT_SITE;
  const menu = (Array.isArray(base.menu) ? base.menu : DEFAULT_SITE.menu)
    .filter((item) => item && MENU_TYPES[item.type])
    .slice(0, 20)
    .map((item) => ({
      id: str(item.id, 60) || slugify(item.label),
      label: str(item.label, 40).trim() || "Sin nombre",
      type: item.type,
      visible: item.visible !== false,
      ...(item.type === "page" ? { page: slugify(item.page) } : {}),
      ...(item.type === "link" ? { url: str(item.url, 300).trim() } : {}),
    }));
  const pages = {};
  const rawPages = base.pages && typeof base.pages === "object" ? base.pages : {};
  for (const [slug, page] of Object.entries(rawPages).slice(0, 30)) {
    const key = slugify(slug);
    if (!key || !page || typeof page !== "object") continue;
    pages[key] = {
      title: str(page.title, 80),
      content: str(page.content, 20000),
      ...(Array.isArray(page.faq)
        ? { faq: page.faq.slice(0, 50).map((f) => ({ q: str(f?.q, 300), a: str(f?.a, 3000) })).filter((f) => f.q.trim()) }
        : {}),
      ...(page.contact && typeof page.contact === "object"
        ? {
            contact: {
              whatsapp: str(page.contact.whatsapp, 20).replace(/\D/g, ""),
              instagram: str(page.contact.instagram, 60).replace(/^@/, "").trim(),
              address: str(page.contact.address, 200),
              hours: str(page.contact.hours, 300),
              email: str(page.contact.email, 120).trim(),
            },
          }
        : {}),
    };
  }
  const rawLegal = base.legal && typeof base.legal === "object" ? base.legal : DEFAULT_LEGAL;
  const url = (v) => (/^https:\/\//i.test(String(v ?? "").trim()) ? str(v, 500).trim() : "");
  const legal = {
    razonSocial: str(rawLegal.razonSocial, 120).trim(),
    cuit: str(rawLegal.cuit, 20).replace(/[^\d-]/g, ""),
    domicilio: str(rawLegal.domicilio, 200).trim(),
    dataFiscalUrl: url(rawLegal.dataFiscalUrl),
    dataFiscalImg: url(rawLegal.dataFiscalImg),
    whatsapp: str(rawLegal.whatsapp, 30).replace(/[^\d+ ()-]/g, "").trim(),
  };
  const rawDecor = base.decor && typeof base.decor === "object" ? base.decor : {};
  const seen = new Set();
  const rb = rawDecor.banner && typeof rawDecor.banner === "object" ? rawDecor.banner : DEFAULT_BANNER;
  const link = str(rb.link, 300).trim();
  const decor = {
    navidad: rawDecor.navidad === true,
    banner: {
      show: rb.show !== false,
      kicker: str(rb.kicker, 40),
      title: str(rb.title, 80),
      text: str(rb.text, 240),
      button: str(rb.button, 40),
      link: link.startsWith("#/") || /^https:\/\//i.test(link) ? link : "",
    },
    tags: (Array.isArray(rawDecor.tags) ? rawDecor.tags : [])
      .map((t) => ({ productId: str(t?.productId, 120).trim(), text: str(t?.text, 40).trim() }))
      .filter((t) => t.productId && !seen.has(t.productId) && seen.add(t.productId))
      .slice(0, 200),
  };
  return {
    legal,
    menu,
    pages,
    decor,
    orderMessage: sanitizeOrderMessage(base.orderMessage),
    filters: sanitizeFilters(base.filters),
    banners: sanitizeBanners(base.banners, decor),
  };
}

// Etiquetas de fiestas por producto (solo si la decoración está prendida)
export function giftTagsById(site) {
  const map = new Map();
  if (!site?.decor?.navidad) return map;
  for (const t of site.decor.tags ?? []) if (t.text) map.set(t.productId, t.text);
  return map;
}

// Rutas: #/  #/ofertas  #/categoria/<nombre>  #/<pagina>
export function parseRoute(hash) {
  const path = decodeURIComponent(String(hash ?? "").replace(/^#\/?/, "")).trim();
  if (!path || path === "inicio" || path === "tienda") return { kind: "home" };
  if (path === "ofertas") return { kind: "offers" };
  if (path.startsWith("producto/")) return { kind: "product", productId: path.slice("producto/".length).split("?")[0] };
  if (path.startsWith("categoria/")) return { kind: "category", category: path.slice("categoria/".length) };
  if (path.startsWith("pedido/")) return { kind: "order", orderId: path.slice("pedido/".length).split("?")[0] };
  if (path === "arrepentimiento") return { kind: "arrepentimiento" };
  if (path === "vista-previa") return { kind: "preview" };
  return { kind: "page", slug: slugify(path) };
}

export function routeHref(item) {
  if (item.type === "home" || item.type === "shop") return "#/";
  if (item.type === "offers") return "#/ofertas";
  if (item.type === "page") return `#/${item.page}`;
  return /^https?:\/\//i.test(item.url ?? "") ? item.url : "#/";
}

export function productHasOffer(product) {
  return (product.presentations ?? []).some(
    (p) => Number(p.discountPercent) > 0 || Number(p.discountAmount) > 0 || p.extraBadge
  );
}
