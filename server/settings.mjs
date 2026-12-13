import { getSql } from "./db.mjs";

// Barra de novedades de arriba de la página (se edita desde Gestión).
export const DEFAULT_ANNOUNCEMENTS = [
  { icon: "🚚", text: "Envío gratis a partir de $70.000" },
  { icon: "💳", text: "Cuotas sin interés" },
];

export function sanitizeAnnouncements(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry) => ({
      icon: String(entry?.icon ?? "").trim().slice(0, 8),
      text: String(entry?.text ?? "").replace(/\s+/g, " ").trim().slice(0, 120),
    }))
    .filter((entry) => entry.text)
    .slice(0, 10);
}

export async function getAnnouncements() {
  const sql = getSql();
  try {
    const rows = await sql`SELECT value FROM app_settings WHERE key = 'announcements' LIMIT 1`;
    if (!rows.length) return DEFAULT_ANNOUNCEMENTS;
    return sanitizeAnnouncements(rows[0].value);
  } catch {
    return [];
  }
}

export async function saveAnnouncements(raw) {
  const clean = sanitizeAnnouncements(raw);
  const sql = getSql();
  await sql`
    INSERT INTO app_settings (key, value, updated_at)
    VALUES ('announcements', ${JSON.stringify(clean)}::jsonb, now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()
  `;
  return clean;
}

// Menú y páginas de contenido. Se guarda tal cual lo arma Gestión (el navegador lo valida al mostrarlo).
const MAX_SITE_BYTES = 300_000;

export async function getSite() {
  const sql = getSql();
  try {
    const rows = await sql`SELECT value FROM app_settings WHERE key = 'site' LIMIT 1`;
    return rows[0]?.value ?? null;
  } catch {
    return null;
  }
}

export async function saveSite(site) {
  if (!site || typeof site !== "object" || !Array.isArray(site.menu) || typeof site.pages !== "object") {
    const err = new Error("Formato de menú inválido.");
    err.status = 400;
    throw err;
  }
  const json = JSON.stringify({
    menu: site.menu,
    pages: site.pages,
    ...(site.legal && typeof site.legal === "object" ? { legal: site.legal } : {}),
    ...(site.decor && typeof site.decor === "object" ? { decor: site.decor } : {}),
    ...(site.orderMessage && typeof site.orderMessage === "object" ? { orderMessage: site.orderMessage } : {}),
    ...(Array.isArray(site.filters) ? { filters: site.filters } : {}),
    ...(Array.isArray(site.banners) ? { banners: site.banners } : {}),
  });
  if (json.length > MAX_SITE_BYTES) {
    const err = new Error("El contenido es demasiado largo.");
    err.status = 400;
    throw err;
  }
  const sql = getSql();
  await sql`
    INSERT INTO app_settings (key, value, updated_at) VALUES ('site', ${json}::jsonb, now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()
  `;
  return JSON.parse(json);
}
