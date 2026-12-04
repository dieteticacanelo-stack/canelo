// Menú de navegación y páginas de contenido (Quiénes somos, Políticas, Preguntas frecuentes...).
// Todo se edita desde Gestión → "Menú y páginas". Estos son los valores iniciales.

const WHATSAPP_PHONE = import.meta.env.VITE_WHATSAPP_PHONE?.replace(/\D/g, "") || "";

export const MENU_TYPES = {
  home: "Inicio (catálogo completo)",
  shop: "Tienda (lista de categorías)",
  offers: "Ofertas (productos en oferta)",
  page: "Página de texto",
  link: "Link a otra web",
};

export const DEFAULT_SITE = {
  menu: [
    { id: "inicio", label: "Inicio", type: "home", visible: true },
    { id: "tienda", label: "Tienda", type: "shop", visible: true },
    { id: "ofertas", label: "Ofertas", type: "offers", visible: true },
    { id: "contacto", label: "Contacto", type: "page", page: "contacto", visible: true },
    { id: "quienes-somos", label: "Quiénes somos", type: "page", page: "quienes-somos", visible: false },
    { id: "politica-de-devolucion", label: "Política de devolución", type: "page", page: "politica-de-devolucion", visible: false },
    { id: "politicas-de-envio", label: "Políticas de envío", type: "page", page: "politicas-de-envio", visible: false },
    { id: "preguntas-frecuentes", label: "Preguntas frecuentes", type: "page", page: "preguntas-frecuentes", visible: false },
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
      title: "Política de devolución",
      content:
        "✏️ Texto de ejemplo: completalo con tu política antes de mostrar esta página.\n\n## Cambios\n- Plazo para pedir un cambio: …\n- Estado del producto: …\n\n## Productos con fallas\nSi recibiste un producto en mal estado, escribinos por WhatsApp dentro de las … horas con una foto y lo resolvemos.",
    },
    "politicas-de-envio": {
      title: "Políticas de envío",
      content:
        "✏️ Texto de ejemplo: completalo antes de mostrar esta página.\n\n## Zonas y costos\n- Alta Gracia: …\n- Resto de Córdoba: …\n- Envío gratis a partir de $70.000\n\n## Tiempos de entrega\n…\n\n## Retiro en el local\nPodés retirar tu pedido en España 353, Alta Gracia.",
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
  return { menu, pages };
}

// Rutas: #/  #/ofertas  #/categoria/<nombre>  #/<pagina>
export function parseRoute(hash) {
  const path = decodeURIComponent(String(hash ?? "").replace(/^#\/?/, "")).trim();
  if (!path || path === "inicio" || path === "tienda") return { kind: "home" };
  if (path === "ofertas") return { kind: "offers" };
  if (path.startsWith("categoria/")) return { kind: "category", category: path.slice("categoria/".length) };
  if (path.startsWith("pedido/")) return { kind: "order", orderId: path.slice("pedido/".length).split("?")[0] };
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
