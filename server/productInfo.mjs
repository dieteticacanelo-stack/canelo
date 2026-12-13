// Datos extra de cada producto (app_settings 'product_info': { [productId]: { description, brand } }).
// La descripción se pide de a un producto al abrir la ficha; las marcas, todas juntas para el buscador.
import { getSql } from "./db.mjs";

const MAX = 3000;

export function sanitizeDescription(text) {
  return String(text ?? "").replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, MAX);
}

export function sanitizeBrand(text) {
  return String(text ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
}

export async function getProductInfo(id) {
  const sql = getSql();
  const rows = await sql`SELECT value -> ${String(id)} AS info FROM app_settings WHERE key = 'product_info'`;
  const info = rows[0]?.info;
  return {
    description: typeof info?.description === "string" ? info.description : "",
    brand: typeof info?.brand === "string" ? info.brand : null,
  };
}

// Marcas cargadas a mano en Gestión ("" = sin marca a propósito). Las que no están se deducen del nombre en la web.
export async function getBrandOverrides() {
  const sql = getSql();
  const rows = await sql`SELECT value FROM app_settings WHERE key = 'product_info'`;
  const value = rows[0]?.value ?? {};
  const out = {};
  for (const [id, info] of Object.entries(value)) {
    if (info && typeof info.brand === "string") out[id] = info.brand;
  }
  return out;
}

export async function saveProductInfo(id, body = {}) {
  const sql = getSql();
  const key = String(id).slice(0, 120);
  const patch = {};
  if (body.description !== undefined) patch.description = sanitizeDescription(body.description);
  if (body.brand !== undefined) patch.brand = body.brand === null ? null : sanitizeBrand(body.brand);
  const patchJson = JSON.stringify(Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== null)));
  const removeBrand = body.brand === null;
  await sql`
    INSERT INTO app_settings (key, value, updated_at)
    VALUES ('product_info', jsonb_build_object(${key}::text, ${patchJson}::jsonb), now())
    ON CONFLICT (key) DO UPDATE SET
      value = jsonb_set(
        app_settings.value,
        ARRAY[${key}::text],
        (COALESCE(app_settings.value -> ${key}::text, '{}'::jsonb) || ${patchJson}::jsonb) - (CASE WHEN ${removeBrand} THEN 'brand' ELSE '' END)
      ),
      updated_at = now()
  `;
  return getProductInfo(key);
}
