import crypto from "crypto";
import { getSql } from "./db.mjs";
import { suggestSystemLink } from "../src/utils/suggestSystemLink.js";

// Sincronización con el sistema del local (lista_precios.html).
// El sistema manda sus productos (stock, NP / en venta, oferta) y la web los
// aplica a los productos vinculados.

export class SyncError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

export const NEW_BADGE_DAYS = 5;
const PUBLIC_STOCK_CAP = 3; // al público solo le decimos "quedan pocas", no el stock real

function getSyncKey() {
  return process.env.SYNC_API_KEY?.trim() || "";
}

export function isSyncConfigured() {
  return getSyncKey().length >= 16;
}

export function verifySyncKey(token) {
  const key = getSyncKey();
  if (!key || !token) return false;
  const a = Buffer.from(String(token));
  const b = Buffer.from(key);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// --- normalización -------------------------------------------------------

const MEDIO_ALIASES = {
  efectivo: ["efectivo"],
  transferencia: ["transferencia"],
  qr: ["qr"],
  debito: ["debito"],
  credito: ["credito"],
  posnet: ["debito", "credito"],
  tarjeta: ["debito", "credito"],
  digital: ["transferencia", "qr"],
};

const TODOS = new Set(["ambos", "todos", "todo", "cualquiera", ""]);

function normalizeKey(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();
}

// Devuelve [] cuando la oferta vale con cualquier medio de pago.
export function normalizeMedios(raw) {
  const list = Array.isArray(raw) ? raw : raw === undefined || raw === null ? [] : [raw];
  const out = new Set();
  for (const entry of list) {
    const key = normalizeKey(entry);
    if (TODOS.has(key)) return [];
    for (const medio of MEDIO_ALIASES[key] ?? []) out.add(medio);
  }
  const all = ["efectivo", "transferencia", "qr", "debito", "credito"];
  if (all.every((m) => out.has(m))) return [];
  return all.filter((m) => out.has(m));
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function toNumber(value) {
  const n = Number(String(value ?? "").replace(/[^\d.,-]/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : NaN;
}

// Oferta simple vieja del sistema: { valor, modo: 'pct'|'monto', hasta }
export function normalizeOferta(raw) {
  if (!raw || typeof raw !== "object") return null;
  const valor = toNumber(raw.valor);
  if (!Number.isFinite(valor) || valor <= 0) return null;
  const modo = raw.modo === "monto" ? "monto" : "pct";
  if (modo === "pct" && valor >= 100) return null;
  const hasta = DATE_RE.test(String(raw.hasta ?? "")) ? raw.hasta : "";
  const desde = DATE_RE.test(String(raw.desde ?? "")) ? raw.desde : "";
  const medios = normalizeMedios(raw.medios ?? raw.medio ?? raw.aplica);
  return { valor, modo, ...(desde ? { desde } : {}), ...(hasta ? { hasta } : {}), medios };
}

// Reglas nuevas del sistema:
// { tipo:'desc'|'cuotas', medios:[], escalones:['10','5'], minMonto:'', cuotas:3, recargo:'', hasta:'' }
export function normalizeRegla(raw) {
  if (!raw || typeof raw !== "object") return null;
  const hasta = DATE_RE.test(String(raw.hasta ?? "")) ? raw.hasta : "";
  const medios = normalizeMedios(raw.medios);
  const minMonto = toNumber(raw.minMonto);
  const base = {
    ...(hasta ? { hasta } : {}),
    medios,
    ...(minMonto > 0 ? { minMonto } : {}),
  };
  if (raw.tipo === "cuotas") {
    const cuotas = Math.round(toNumber(raw.cuotas));
    if (!(cuotas >= 2 && cuotas <= 24)) return null;
    const recargo = toNumber(raw.recargo);
    return { tipo: "cuotas", cuotas, ...(recargo > 0 ? { recargo } : {}), ...base };
  }
  const escalones = (Array.isArray(raw.escalones) ? raw.escalones : [])
    .map((x) => toNumber(x))
    .map((x) => (Number.isFinite(x) && x > 0 && x < 100 ? x : 0));
  if (!escalones.some((x) => x > 0)) return null;
  return { tipo: "desc", escalones, ...base };
}

// Junta la oferta vieja y las reglas nuevas en una sola lista de ofertas.
export function normalizeOfertas(raw) {
  const out = [];
  const vieja = normalizeOferta(raw?.oferta);
  if (vieja) {
    out.push(
      vieja.modo === "monto"
        ? { tipo: "monto", monto: vieja.valor, medios: vieja.medios, ...(vieja.hasta ? { hasta: vieja.hasta } : {}) }
        : { tipo: "desc", escalones: [vieja.valor], medios: vieja.medios, ...(vieja.hasta ? { hasta: vieja.hasta } : {}) }
    );
  }
  for (const regla of Array.isArray(raw?.reglas) ? raw.reglas : []) {
    const n = normalizeRegla(regla);
    if (n) out.push(n);
  }
  return out.slice(0, 10);
}

export function normalizeIncomingItem(raw) {
  const id = String(raw?.id ?? "").trim();
  if (!id) return null;
  const stock = Number(raw?.stockQty);
  const precio = Number(String(raw?.minorista ?? raw?.precio ?? "").replace(/[^\d.,]/g, "").replace(",", "."));
  return {
    id: id.slice(0, 120),
    nombre: String(raw?.nombre ?? "").trim().slice(0, 300),
    enVenta: Boolean(raw?.enVenta),
    stockQty: Number.isFinite(stock) ? stock : 0,
    sinStock: Boolean(raw?.sinStock),
    precio: Number.isFinite(precio) && precio > 0 ? precio : null,
    ofertas: normalizeOfertas(raw),
  };
}

// --- lógica pura (testeable) -------------------------------------------

function todayISO(now) {
  // fecha de Argentina (UTC-3)
  return new Date(now.getTime() - 3 * 3600 * 1000).toISOString().slice(0, 10);
}

export function ofertasVigentes(ofertas, now = new Date()) {
  return (Array.isArray(ofertas) ? ofertas : []).filter((o) => isOfertaVigente(o, now));
}

export function isOfertaVigente(oferta, now = new Date()) {
  if (!oferta) return false;
  const hoy = todayISO(now);
  if (oferta.desde && oferta.desde > hoy) return false;
  if (oferta.hasta && oferta.hasta < hoy) return false;
  return true;
}

// Estado público por vínculo: lo que el catálogo necesita para mostrar.
export function buildPublicLinkState(row, now = new Date()) {
  const stock = Number(row.stock_qty ?? row.stockQty ?? 0);
  const sinStock = Boolean(row.sin_stock ?? row.sinStock);
  const enVenta = Boolean(row.en_venta ?? row.enVenta);
  const outOfStock = sinStock || !(stock > 0);
  const since = row.en_venta_since ?? row.enVentaSince ?? null;
  const sinceMs = since ? new Date(since).getTime() : NaN;
  const isNew =
    enVenta &&
    !outOfStock &&
    Number.isFinite(sinceMs) &&
    now.getTime() - sinceMs < NEW_BADGE_DAYS * 24 * 3600 * 1000;
  const ofertas = ofertasVigentes(row.oferta, now);
  return {
    productId: row.product_id ?? row.productId,
    presentationLabel: row.presentation_label ?? row.presentationLabel ?? null,
    variantId: row.variant_id ?? row.variantId ?? null,
    visible: enVenta,
    outOfStock,
    stockLeft: outOfStock ? 0 : Math.min(Math.floor(stock), PUBLIC_STOCK_CAP),
    // tope para el carrito (no se muestra): no se puede pedir más de lo que hay
    stockMax: outOfStock ? 0 : Math.max(0, Math.min(Math.floor(stock), 999)),
    isNew,
    ofertas,
  };
}

// --- base de datos ------------------------------------------------------

// Los artículos que se borran en el sistema quedan marcados (removed_at): dejan de contar en la web
// y en las alertas, pero se guarda su vínculo por si vuelven a aparecer.
let removedColumnReady = false;
export async function ensureRemovedColumn(sql = getSql()) {
  if (removedColumnReady) return;
  await sql`ALTER TABLE system_items ADD COLUMN IF NOT EXISTS removed_at TIMESTAMPTZ`;
  removedColumnReady = true;
}

export async function upsertSystemItems(rawItems) {
  if (!Array.isArray(rawItems)) {
    throw new SyncError("invalid_items", "Se esperaba una lista de productos.");
  }
  const items = rawItems.map(normalizeIncomingItem).filter(Boolean);
  if (items.length > 5000) {
    throw new SyncError("too_many_items", "Demasiados productos en un envío.");
  }
  const sql = getSql();
  await ensureRemovedColumn(sql);
  // todo en una sola consulta: rápido aunque el sistema tenga cientos de productos
  const payload = JSON.stringify(
    items.map((item) => ({
      id: item.id,
      nombre: item.nombre,
      en_venta: item.enVenta,
      stock_qty: item.stockQty,
      sin_stock: item.sinStock,
      precio: item.precio,
      oferta: item.ofertas.length ? item.ofertas : null,
    }))
  );
  const rows = await sql`
    INSERT INTO system_items (id, nombre, en_venta, en_venta_since, stock_qty, sin_stock, precio, oferta, updated_at)
    SELECT x.id, x.nombre, x.en_venta, CASE WHEN x.en_venta THEN now() ELSE NULL END,
           x.stock_qty, x.sin_stock, x.precio, x.oferta, now()
    FROM jsonb_to_recordset(${payload}::jsonb)
      AS x(id text, nombre text, en_venta boolean, stock_qty numeric, sin_stock boolean, precio numeric, oferta jsonb)
    ON CONFLICT (id) DO UPDATE SET
      nombre = EXCLUDED.nombre,
      en_venta_since = CASE
        WHEN EXCLUDED.en_venta AND NOT system_items.en_venta THEN now()
        WHEN NOT EXCLUDED.en_venta THEN NULL
        ELSE system_items.en_venta_since
      END,
      en_venta = EXCLUDED.en_venta,
      stock_qty = EXCLUDED.stock_qty,
      sin_stock = EXCLUDED.sin_stock,
      precio = EXCLUDED.precio,
      oferta = EXCLUDED.oferta,
      removed_at = NULL,
      updated_at = now()
    WHERE system_items.removed_at IS NOT NULL
       OR system_items.nombre IS DISTINCT FROM EXCLUDED.nombre
       OR system_items.en_venta IS DISTINCT FROM EXCLUDED.en_venta
       OR system_items.stock_qty IS DISTINCT FROM EXCLUDED.stock_qty
       OR system_items.sin_stock IS DISTINCT FROM EXCLUDED.sin_stock
       OR system_items.precio IS DISTINCT FROM EXCLUDED.precio
       OR system_items.oferta IS DISTINCT FROM EXCLUDED.oferta
    RETURNING id
  `;
  let changed = rows.length;
  // lo que ya no está en el sistema (se borró allá): se marca como borrado.
  // Solo con una lista completa (por seguridad, si llega una lista muy corta no se borra nada).
  const [{ n: activos }] = await sql`SELECT count(*)::int AS n FROM system_items WHERE removed_at IS NULL`;
  if (items.length >= 20 && items.length >= activos * 0.6) {
    const ids = items.map((i) => i.id);
    const removed = await sql`
      UPDATE system_items SET removed_at = now()
      WHERE removed_at IS NULL AND NOT (id = ANY(${ids}))
      RETURNING id
    `;
    changed += removed.length;
  }
  const pending = await sql`
    SELECT count(*)::int AS n FROM system_items
    WHERE en_venta AND product_id IS NULL AND NOT ignored AND removed_at IS NULL
  `;
  return { received: items.length, changed, pendingLinks: pending[0]?.n ?? 0 };
}

export async function listPublicSyncState(now = new Date()) {
  const sql = getSql();
  await ensureRemovedColumn(sql);
  const enforceNp = await getEnforceNp();
  const rows = await sql`
    SELECT s.product_id, s.presentation_label, s.variant_id, s.en_venta, s.en_venta_since,
           s.stock_qty, s.sin_stock, s.oferta
    FROM system_items s
    JOIN products p ON p.id = s.product_id
    WHERE NOT s.ignored AND s.removed_at IS NULL
  `;
  const links = rows.map((row) => buildPublicLinkState(row, now));
  return enforceNp ? links : links.map((link) => ({ ...link, visible: true, isNew: link.isNew }));
}

export async function getPublicSyncPayload(now = new Date()) {
  const enforceNp = await getEnforceNp();
  const links = await listPublicSyncState(now);
  return { links, enforceNp };
}

function mapAdminRow(row) {
  return {
    id: row.id,
    nombre: row.nombre,
    enVenta: row.en_venta,
    enVentaSince: row.en_venta_since,
    stockQty: Number(row.stock_qty),
    sinStock: row.sin_stock,
    precio: row.precio === null ? null : Number(row.precio),
    oferta: row.oferta,
    productId: row.product_id,
    presentationLabel: row.presentation_label,
    variantId: row.variant_id,
    ignored: row.ignored,
    autoLinked: Boolean(row.auto_linked),
    updatedAt: row.updated_at,
  };
}

export async function listSystemItemsForAdmin() {
  const sql = getSql();
  await ensureRemovedColumn(sql);
  const rows = await sql`SELECT * FROM system_items WHERE removed_at IS NULL ORDER BY nombre ASC`;
  return rows.map(mapAdminRow);
}

export async function updateSystemItemLink(id, input) {
  const sql = getSql();
  await ensureAutoLinkColumn(sql);
  const productId = input?.productId ? String(input.productId).trim() : null;
  const presentationLabel = input?.presentationLabel ? String(input.presentationLabel).trim() : null;
  const variantId = input?.variantId ? String(input.variantId).trim() : null;
  const ignored = Boolean(input?.ignored);
  if (productId) {
    const exists = await sql`SELECT 1 FROM products WHERE id = ${productId} LIMIT 1`;
    if (!exists.length) throw new SyncError("product_not_found", "El producto de la web no existe.");
  }
  const rows = await sql`
    UPDATE system_items
    SET product_id = ${ignored ? null : productId},
        presentation_label = ${ignored ? null : presentationLabel},
        variant_id = ${ignored ? null : variantId},
        ignored = ${ignored},
        auto_linked = false
    WHERE id = ${id}
    RETURNING *
  `;
  if (!rows.length) throw new SyncError("item_not_found", "Ese producto del sistema no existe.");
  return mapAdminRow(rows[0]);
}

export async function updateSystemItemLinks(list) {
  if (!Array.isArray(list) || list.length > 2000) {
    throw new SyncError("invalid_links", "Lista de vínculos inválida.");
  }
  const sql = getSql();
  const clean = list
    .map((entry) => {
      const ignored = Boolean(entry?.ignored);
      return {
        id: String(entry?.id ?? "").trim(),
        product_id: ignored || !entry?.productId ? null : String(entry.productId).trim(),
        presentation_label: ignored || !entry?.presentationLabel ? null : String(entry.presentationLabel).trim(),
        variant_id: ignored || !entry?.variantId ? null : String(entry.variantId).trim(),
        ignored,
      };
    })
    .filter((e) => e.id);
  if (!clean.length) return [];
  await ensureAutoLinkColumn(sql);
  const rows = await sql`
    UPDATE system_items s
    SET product_id = x.product_id,
        presentation_label = x.presentation_label,
        variant_id = x.variant_id,
        ignored = x.ignored,
        auto_linked = false
    FROM jsonb_to_recordset(${JSON.stringify(clean)}::jsonb)
      AS x(id text, product_id text, presentation_label text, variant_id text, ignored boolean)
    WHERE s.id = x.id
      AND (x.product_id IS NULL OR EXISTS (SELECT 1 FROM products p WHERE p.id = x.product_id))
    RETURNING s.*
  `;
  return rows.map(mapAdminRow);
}

// --- Vínculo automático por nombre ------------------------------------------
// Si el nombre del sistema coincide claramente con UN producto de la web (y su tamaño/sabor),
// se vincula solo. Queda marcado como "automático" para que lo confirmes desde Alertas.

const AUTO_MIN_MARGIN = 0.15; // el mejor tiene que ganarle por lejos al segundo
let autoColumnReady = false;

export async function ensureAutoLinkColumn(sql = getSql()) {
  if (autoColumnReady) return;
  await sql`ALTER TABLE system_items ADD COLUMN IF NOT EXISTS auto_linked boolean NOT NULL DEFAULT false`;
  autoColumnReady = true;
}

// Lógica pura (testeable): decide qué vincular.
export function planAutoLinks(systemItems, products) {
  const comboKey = (productId, presentationLabel, variantId) => `${productId}|${presentationLabel ?? ""}|${variantId ?? ""}`;
  const taken = new Set(
    systemItems.filter((i) => i.product_id).map((i) => comboKey(i.product_id, i.presentation_label, i.variant_id))
  );
  const plan = [];
  for (const item of systemItems) {
    if (item.product_id || item.ignored) continue;
    const s = suggestSystemLink(item.nombre, products);
    if (!s || !s.confident || s.score - (s.runnerUp ?? 0) < AUTO_MIN_MARGIN) continue;
    const product = products.find((p) => p.id === s.productId);
    // en productos con sabores hay que saber el sabor; si no, mejor que lo elijas vos
    if ((product?.variants ?? []).length && !s.variantId) continue;
    const key = comboKey(s.productId, s.presentationLabel, s.variantId);
    if (taken.has(key)) continue; // ya hay otro artículo en ese lugar
    taken.add(key);
    plan.push({ id: item.id, product_id: s.productId, presentation_label: s.presentationLabel, variant_id: s.variantId });
  }
  return plan;
}

export async function autoLinkSystemItems(products) {
  const sql = getSql();
  await ensureAutoLinkColumn(sql);
  await ensureRemovedColumn(sql);
  const items = await sql`SELECT id, nombre, product_id, presentation_label, variant_id, ignored FROM system_items WHERE removed_at IS NULL`;
  const plan = planAutoLinks(items, products);
  if (!plan.length) return [];
  await sql`
    UPDATE system_items s
    SET product_id = x.product_id, presentation_label = x.presentation_label, variant_id = x.variant_id, auto_linked = true
    FROM jsonb_to_recordset(${JSON.stringify(plan)}::jsonb)
      AS x(id text, product_id text, presentation_label text, variant_id text)
    WHERE s.id = x.id AND s.product_id IS NULL AND NOT s.ignored
  `;
  return plan;
}

export async function confirmAutoLink(id) {
  const sql = getSql();
  await ensureAutoLinkColumn(sql);
  const rows = await sql`UPDATE system_items SET auto_linked = false WHERE id = ${id} RETURNING id`;
  if (!rows.length) throw new SyncError("item_not_found", "Ese producto del sistema no existe.");
}

// --- Ajuste: "solo se ve en la web lo que tiene NP activado" -------------
// Arranca apagado, para poder vincular todo con calma antes de que se oculte nada.

export async function getEnforceNp() {
  const sql = getSql();
  try {
    const rows = await sql`SELECT value FROM app_settings WHERE key = 'enforce_np' LIMIT 1`;
    return rows[0]?.value === true;
  } catch {
    return false;
  }
}

export async function setEnforceNp(enabled) {
  const sql = getSql();
  const value = JSON.stringify(Boolean(enabled));
  await sql`
    INSERT INTO app_settings (key, value, updated_at) VALUES ('enforce_np', ${value}::jsonb, now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()
  `;
  return Boolean(enabled);
}
