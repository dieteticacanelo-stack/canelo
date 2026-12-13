// Banners del inicio (carrusel). Se guardan en el contenido del sitio (site.banners).
export const BANNER_STYLES = ["gift", "products", "image"];
export const BANNER_COLORS = ["#c62828", "#0c5921", "#ffa629", "#f3e6d3", "#1c2b22", "#2b6cb0"];
export const DEFAULT_SECONDS = 6;
const MAX = 12;

const str = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");
const date = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? "")) ? String(v) : "");

export function cleanLink(value) {
  const link = String(value ?? "").trim().slice(0, 300);
  if (link === "whatsapp" || link.startsWith("#/") || /^https:\/\//i.test(link)) return link;
  return "";
}

export function newBannerId() {
  return `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function sanitizeBanner(raw, i = 0) {
  const r = raw && typeof raw === "object" ? raw : {};
  const color = /^#[0-9a-f]{6}$/i.test(String(r.color ?? "")) ? r.color : BANNER_COLORS[i % 2];
  const secs = Math.round(Number(r.seconds));
  return {
    id: /^[a-z0-9_-]{2,40}$/i.test(String(r.id ?? "")) ? r.id : `b${i + 1}`,
    enabled: r.enabled !== false,
    style: BANNER_STYLES.includes(r.style) ? r.style : "gift",
    kicker: str(r.kicker, 40),
    title: str(r.title, 90),
    text: str(r.text, 240),
    button: str(r.button, 40),
    link: cleanLink(r.link),
    color,
    productIds: (Array.isArray(r.productIds) ? r.productIds : []).map((x) => String(x).slice(0, 120)).filter(Boolean).slice(0, 3),
    image: /^\/api\/banner-img\/[a-z0-9_-]+(\?h=[a-z0-9]+)?$/i.test(String(r.image ?? "")) ? r.image : "",
    imageMobile: /^\/api\/banner-img\/[a-z0-9_-]+(\?h=[a-z0-9]+)?$/i.test(String(r.imageMobile ?? "")) ? r.imageMobile : "",
    imageOnly: r.imageOnly === true,
    from: date(r.from),
    to: date(r.to),
    seconds: Number.isFinite(secs) ? Math.min(60, Math.max(0, secs)) : DEFAULT_SECONDS,
  };
}

// Si todavía no hay banners guardados, el banner rojo de fiestas pasa a ser el primero.
export function sanitizeBanners(raw, decor) {
  if (Array.isArray(raw)) {
    const seen = new Set();
    return raw
      .slice(0, MAX)
      .map(sanitizeBanner)
      .filter((b) => !seen.has(b.id) && seen.add(b.id));
  }
  const old = decor?.banner;
  if (old && (old.title || old.text)) {
    return [
      sanitizeBanner({
        id: "navidad",
        enabled: Boolean(decor.navidad && old.show !== false),
        style: "gift",
        color: "#c62828",
        kicker: old.kicker,
        title: old.title,
        text: old.text,
        button: old.button,
        link: old.link,
        seconds: DEFAULT_SECONDS,
      }),
    ];
  }
  return [];
}

function todayArt() {
  return new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
}

export function activeBanners(banners, today = todayArt()) {
  return (banners ?? []).filter(
    (b) =>
      b.enabled &&
      (!b.from || b.from <= today) &&
      (!b.to || b.to >= today) &&
      (b.image || b.title || b.text)
  );
}
