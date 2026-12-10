// Guarda las promociones por medio de pago que manda el sistema del local (app_settings 'promos_pago').
import { getSql } from "./db.mjs";
import { sanitizePaymentPromos, sanitizeRecargos, vigentes } from "../shared/paymentPromos.mjs";

export async function savePaymentPromos(raw) {
  const json = JSON.stringify(sanitizePaymentPromos(raw));
  const sql = getSql();
  // solo escribe si cambió (el sistema manda las promos en cada sincronización)
  await sql`
    INSERT INTO app_settings (key, value, updated_at) VALUES ('promos_pago', ${json}::jsonb, now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()
    WHERE app_settings.value IS DISTINCT FROM EXCLUDED.value
  `;
}

export async function getActivePaymentPromos(now = new Date()) {
  try {
    const sql = getSql();
    const rows = await sql`SELECT value FROM app_settings WHERE key = 'promos_pago'`;
    return vigentes(rows[0]?.value ?? [], now);
  } catch {
    return [];
  }
}

export async function saveRecargos(raw) {
  const json = JSON.stringify(sanitizeRecargos(raw));
  const sql = getSql();
  await sql`
    INSERT INTO app_settings (key, value, updated_at) VALUES ('recargos_pago', ${json}::jsonb, now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()
    WHERE app_settings.value IS DISTINCT FROM EXCLUDED.value
  `;
}

export async function getRecargos() {
  try {
    const sql = getSql();
    const rows = await sql`SELECT value FROM app_settings WHERE key = 'recargos_pago'`;
    return sanitizeRecargos(rows[0]?.value ?? {});
  } catch {
    return {};
  }
}
