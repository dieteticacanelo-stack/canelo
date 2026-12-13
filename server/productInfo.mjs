// Descripción de cada producto para la ficha (app_settings 'product_info': { [productId]: { description } }).
// Se pide de a un producto cuando se abre la ficha, así la lista de productos no se hace más pesada.
import { getSql } from "./db.mjs";

const MAX = 3000;

export function sanitizeDescription(text) {
  return String(text ?? "").replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, MAX);
}

export async function getProductInfo(id) {
  const sql = getSql();
  const rows = await sql`SELECT value -> ${String(id)} AS info FROM app_settings WHERE key = 'product_info'`;
  const info = rows[0]?.info;
  return { description: typeof info?.description === "string" ? info.description : "" };
}

export async function saveProductInfo(id, { description }) {
  const sql = getSql();
  const key = String(id).slice(0, 120);
  const clean = sanitizeDescription(description);
  const value = JSON.stringify({ [key]: { description: clean } });
  if (!clean) {
    await sql`UPDATE app_settings SET value = value - ${key}, updated_at = now() WHERE key = 'product_info'`;
  } else {
    await sql`
      INSERT INTO app_settings (key, value, updated_at) VALUES ('product_info', ${value}::jsonb, now())
      ON CONFLICT (key) DO UPDATE SET value = app_settings.value || EXCLUDED.value, updated_at = now()
    `;
  }
  return { description: clean };
}
