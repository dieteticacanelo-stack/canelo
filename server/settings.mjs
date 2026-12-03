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
