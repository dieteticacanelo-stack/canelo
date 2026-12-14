import { getSql } from "./db.mjs";
import { listProducts } from "./catalog.mjs";
import { ensureAutoLinkColumn, ensureRemovedColumn, getEnforceNp, listPublicSyncState, planAutoLinks } from "./sync.mjs";
import { getNotifyConfig } from "./checkout.mjs";
import { presentationForVariant } from "../src/utils/variantPrice.js";
import { listarPendientes } from "./arrepentimiento.mjs";
import { HEAVY_IMAGE_ALERT_BYTES, listProductImageWeights, withImageRefs } from "./imageRefs.mjs";
import { applySyncState, variantsForPresentation } from "../src/utils/applySyncState.js";

// Control automático: compara lo que muestra la web con lo que dice el sistema del local
// (y revisa pagos y la conexión). Cada problema nuevo se avisa por ntfy una sola vez.

// Horario en que el sistema del local debería estar abierto (hora de Argentina, UTC-3).
// Fuera de este horario no se avisa que está desconectado.
// Lun a vie 9–13 y 17–21; sábado 9–13. (0 = domingo)
const H = (from, to) => ({ open: from * 60, close: to * 60 });
export const STORE_HOURS = {
  1: [H(9, 13), H(17, 21)],
  2: [H(9, 13), H(17, 21)],
  3: [H(9, 13), H(17, 21)],
  4: [H(9, 13), H(17, 21)],
  5: [H(9, 13), H(17, 21)],
  6: [H(9, 13)],
};
const SYNC_SILENCE_MINUTES = 30; // el sistema manda una señal cada 5 minutos
const SYNC_GRACE_AFTER_OPEN = 30;

function argentinaClock(date) {
  const local = new Date(date.getTime() - 3 * 3600000);
  return { day: local.getUTCDay(), minutes: local.getUTCHours() * 60 + local.getUTCMinutes() };
}

function formatWhen(date, now) {
  const d = new Date(date);
  const hora = d.toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "America/Argentina/Buenos_Aires" });
  const mismoDia = argentinaClock(d).day === argentinaClock(now).day && now.getTime() - d.getTime() < 86400000;
  if (mismoDia) return `hoy ${hora}`;
  const dia = d.toLocaleDateString("es-AR", { weekday: "long", day: "numeric", timeZone: "America/Argentina/Buenos_Aires" });
  return `${dia} ${hora}`;
}

export function checkSyncStale({ lastSyncAt, syncVersion = null, now = new Date(), hours = STORE_HOURS }) {
  const clock = argentinaClock(now);
  const open = (hours[clock.day] ?? []).some(
    (r) => clock.minutes >= r.open + SYNC_GRACE_AFTER_OPEN && clock.minutes < r.close
  );
  if (!open) return null;
  const minutes = lastSyncAt ? (now.getTime() - new Date(lastSyncAt).getTime()) / 60000 : Infinity;
  if (minutes <= SYNC_SILENCE_MINUTES) return null;
  const desde = lastSyncAt ? `Última señal: ${formatWhen(lastSyncAt, now)}${syncVersion ? ` (desde ${syncVersion})` : ""}.` : "Nunca recibió datos.";
  return {
    title: "El sistema del local no está conectado a la web",
    detail: `${desde} Mientras tanto la web no se entera de las ventas ni del stock. ` +
      "Fijate que el sistema esté abierto y que abajo a la izquierda se vea el globito 🌐 en verde. Si no aparece, esa versión del sistema no tiene la conexión: avisame.",
  };
}
const MP_PENDING_MINUTES = 60;
const CATALOG_LIST_ALERT_BYTES = 350 * 1024; // hoy pesa ~80 KB

const money = (n) => `$${Math.round(Number(n) || 0).toLocaleString("es-AR")}`;

// --- tabla -----------------------------------------------------------------

let tableReady = false;
async function ensureTable(sql) {
  if (tableReady) return;
  await sql`
    CREATE TABLE IF NOT EXISTS alerts (
      id TEXT PRIMARY KEY,
      severity TEXT NOT NULL,
      kind TEXT NOT NULL,
      title TEXT NOT NULL,
      detail TEXT NOT NULL DEFAULT '',
      first_seen TIMESTAMPTZ NOT NULL DEFAULT now(),
      last_seen TIMESTAMPTZ NOT NULL DEFAULT now(),
      resolved_at TIMESTAMPTZ,
      notified_at TIMESTAMPTZ
    )
  `;
  await sql`ALTER TABLE alerts ADD COLUMN IF NOT EXISTS target JSONB`;
  await sql`ALTER TABLE alerts ADD COLUMN IF NOT EXISTS muted_at TIMESTAMPTZ`;
  tableReady = true;
}

// --- lógica pura (testeable) ----------------------------------------------

// "X 500 ML", "1kg", "250gr", "1L" → { unit: "g" | "ml", amount }
export function parseQuantity(text) {
  const match = /(\d+(?:[.,]\d+)?)\s*(kg|kilos?|grs?|gramos|g|ml|cc|lts?|litros?|l)(?![a-záéíóúñ])/i.exec(String(text ?? ""));
  if (!match) return null;
  const value = Number(match[1].replace(",", "."));
  if (!Number.isFinite(value) || value <= 0) return null;
  const unit = match[2].toLowerCase();
  if (unit.startsWith("k")) return { unit: "g", amount: Math.round(value * 1000) };
  if (unit.startsWith("g")) return { unit: "g", amount: Math.round(value) };
  if (unit === "ml" || unit === "cc") return { unit: "ml", amount: Math.round(value) };
  return { unit: "ml", amount: Math.round(value * 1000) };
}

function formatQty({ unit, amount }) {
  if (amount >= 1000 && amount % 100 === 0) return `${(amount / 1000).toString().replace(".", ",")} ${unit === "g" ? "kg" : "L"}`;
  return `${amount} ${unit === "g" ? "g" : "ml"}`;
}

function comboKey(productId, presentationLabel, variantId) {
  return `${productId}|${presentationLabel ?? "*"}|${variantId ?? "*"}`;
}

function describeCombo(product, presentationLabel, variantId) {
  const variant = variantId ? product.variants?.find((v) => v.id === variantId)?.label : null;
  return [product.name, variant, presentationLabel].filter(Boolean).join(" · ");
}

// ¿La web deja comprar esta combinación?
export function isPurchasableOnWeb(catalogProduct, presentationLabel, variantId) {
  if (!catalogProduct || catalogProduct.outOfStock) return false;
  const presentations = presentationLabel
    ? catalogProduct.presentations.filter((p) => p.label === presentationLabel)
    : catalogProduct.presentations;
  return presentations.some((presentation) => {
    if (presentation.outOfStock) return false;
    if (!variantId) return true;
    const variant = variantsForPresentation(catalogProduct.variants, presentation.label).find((v) => v.id === variantId);
    return Boolean(variant && !variant.outOfStock);
  });
}

export function findIssues({ products, links, systemItems, enforceNp, lastSyncAt, syncVersion = null, legacyAt = null, legacyVersion = null, adminPasswordChangedAt = undefined, orders = [], arrepentimientos = [], now = new Date() }) {
  const issues = [];
  const add = (severity, kind, key, title, detail = "", target = null) =>
    issues.push({ id: `${kind}:${key}`, severity, kind, title, detail, target });
  const sys = (items, productId) => ({ itemIds: items.map((i) => i.id), productId: productId ?? null });
  const productsById = new Map(products.map((p) => [p.id, p]));
  const catalog = applySyncState(products, links);
  const catalogById = new Map(catalog.map((p) => [p.id, p]));

  const linked = systemItems.filter((i) => i.product_id && !i.ignored);

  // 1) vínculos rotos
  for (const item of linked) {
    const product = productsById.get(item.product_id);
    if (!product) continue;
    if (item.presentation_label && !product.presentations.some((p) => p.label === item.presentation_label)) {
      add("red", "broken_link", item.id, `Vínculo roto: “${item.nombre}”`,
        `En la web, “${product.name}” ya no tiene el tamaño “${item.presentation_label}”. Volvé a vincularlo en Sistema del local.`,
        sys([item], product.id));
    }
    if (item.variant_id && !(product.variants ?? []).some((v) => v.id === item.variant_id)) {
      add("red", "broken_link", `${item.id}:v`, `Vínculo roto: “${item.nombre}”`,
        `En la web, “${product.name}” ya no tiene ese sabor. Volvé a vincularlo en Sistema del local.`,
        sys([item], product.id));
    }
  }

  // 1a) vinculados automáticamente por nombre: para que los confirmes
  for (const item of linked) {
    if (!item.auto_linked) continue;
    const product = productsById.get(item.product_id);
    if (!product) continue;
    add("orange", "link_auto", item.id, `Vinculado solo: “${item.nombre}”`,
      `El sistema lo vinculó por el nombre con “${describeCombo(product, item.presentation_label, item.variant_id)}”. Si está bien, tocá “Está bien”; si no, corregilo en Sistema del local.`,
      { ...sys([item], product.id), confirmItemId: item.id });
  }

  // 1b) vínculos dudosos: tamaño distinto (500 ml → 1 L) o sin sabor en un producto con sabores
  const genericIds = new Set();
  for (const item of linked) {
    const product = productsById.get(item.product_id);
    if (!product) continue;
    const presentation = item.presentation_label ?? (product.presentations.length === 1 ? product.presentations[0].label : null);
    const sysQty = parseQuantity(item.nombre);
    const webQty = presentation ? parseQuantity(presentation) ?? (product.presentations.length === 1 ? parseQuantity(product.name) : null) : null;
    if (sysQty && webQty && sysQty.unit === webQty.unit && sysQty.amount !== webQty.amount) {
      add("orange", "link_size_mismatch", item.id, `Vínculo dudoso: “${item.nombre}”`,
        `En el sistema es ${formatQty(sysQty)}, pero está vinculado a “${describeCombo(product, presentation, item.variant_id)}” (${formatQty(webQty)}). Revisá el producto y el tamaño.`,
        sys([item], product.id));
    }
    const hasVariants = (product.variants ?? []).length > 0;
    const siblingsWithVariant = linked.some(
      (o) => o !== item && o.product_id === item.product_id && o.variant_id &&
        (o.presentation_label ?? null) === (item.presentation_label ?? null)
    );
    if (hasVariants && !item.variant_id && siblingsWithVariant) {
      genericIds.add(item.id);
      add("orange", "link_generic", item.id, `Vínculo sin sabor: “${item.nombre}”`,
        `Está vinculado a “${product.name}” sin elegir sabor, y los sabores ya tienen su propio vínculo. Elegí el sabor o tocá “Ignorar”.`,
        sys([item], product.id));
    }
  }

  // 2) lo que muestra la web contra el sistema (agrupado por combinación)
  const groups = new Map();
  for (const item of linked) {
    if (genericIds.has(item.id)) continue;
    const product = productsById.get(item.product_id);
    if (!product) continue;
    const key = comboKey(item.product_id, item.presentation_label, item.variant_id);
    if (!groups.has(key)) groups.set(key, { product, presentation: item.presentation_label, variant: item.variant_id, items: [] });
    groups.get(key).items.push(item);
  }
  for (const [key, group] of groups) {
    const sellable = (i) => (!enforceNp || i.en_venta) && !i.sin_stock && Number(i.stock_qty) > 0;
    const anySellable = group.items.some(sellable);
    const onWeb = isPurchasableOnWeb(catalogById.get(group.product.id), group.presentation, group.variant);
    const label = describeCombo(group.product, group.presentation, group.variant);
    if (onWeb && !anySellable) {
      const why = group.items.every((i) => enforceNp && !i.en_venta) ? "no tiene NP" : "está sin stock";
      add("red", "web_sells_unavailable", key, `La web vende algo que no hay: ${label}`,
        `Se puede comprar en la web, pero en el sistema ${why} (${group.items.map((i) => i.nombre).join(", ")}).`,
        sys(group.items, group.product.id));
    }
    if (!onWeb && anySellable && productsById.has(group.product.id)) {
      add("orange", "web_hides_available", key, `No se ve en la web: ${label}`,
        `En el sistema tiene NP y stock (${group.items.filter(sellable).map((i) => i.nombre).join(", ")}), pero en la web no se puede comprar.`,
        sys(group.items, group.product.id));
    }
  }

  // 3) NP activado pero sin vincular
  for (const item of systemItems) {
    if (item.en_venta && !item.product_id && !item.ignored) {
      add("orange", "np_unlinked", item.id, `Con NP pero no está en la web: “${item.nombre}”`,
        "Vinculalo en Gestión → Sistema del local, o creá el producto.", sys([item]));
    }
  }

  // 4) precios distintos (cualquier diferencia)
  for (const item of linked) {
    const product = productsById.get(item.product_id);
    if (!product || item.precio === null || item.precio === undefined) continue;
    const presentation = item.presentation_label
      ? product.presentations.find((p) => p.label === item.presentation_label)
      : product.presentations.length === 1
        ? product.presentations[0]
        : null;
    if (!presentation) continue;
    // en las líneas de sabores (granolas) cada sabor puede tener su precio
    const perFlavor = product.productType === "flavor-line" && item.variant_id;
    const variant = perFlavor ? (product.variants ?? []).find((v) => v.id === item.variant_id) : null;
    const systemPrice = Math.round(Number(item.precio));
    const webPrice = Math.round(Number(presentationForVariant(presentation, variant).price));
    if (systemPrice > 0 && webPrice !== systemPrice) {
      add("orange", "price_mismatch", `${item.id}:${systemPrice}:${webPrice}`,
        `Precio distinto: ${describeCombo(product, presentation.label, item.variant_id)}`,
        `Sistema ${money(systemPrice)} · Web ${money(webPrice)} (“${item.nombre}”).`,
        {
          ...sys([item], product.id),
          fixPrice: { productId: product.id, presentationLabel: presentation.label, price: systemPrice, ...(variant ? { variantId: variant.id } : {}) },
        });
    }
  }

  // 5) productos que se ven en la web sin estar en el sistema (con la regla NP activa)
  if (enforceNp) {
    const linkedIds = new Set(linked.map((i) => i.product_id));
    for (const product of products) {
      if (!linkedIds.has(product.id) && catalogById.has(product.id)) {
        add("orange", "web_unlinked", product.id, `Se ve en la web sin estar en el sistema: ${product.name}`,
          "Como no está vinculado, no se controla su stock ni su NP.", { productId: product.id, searchSystem: product.name });
      }
    }
  }

  // 6) velocidad de la página: fotos pesadas y lista de productos demasiado grande
  for (const product of products) {
    for (const img of listProductImageWeights(product)) {
      if (img.bytes > HEAVY_IMAGE_ALERT_BYTES) {
        const name = [product.name, img.label].filter(Boolean).join(" · ");
        add("orange", "heavy_image", `${product.id}:${img.label ?? "main"}`, `Foto pesada: ${name}`,
          `Pesa ${Math.round(img.bytes / 1024)} KB y hace más lenta la página. Abrí el producto en Gestión y volvé a elegir la foto (se achica sola).`,
          { productId: product.id });
      }
    }
  }
  const listBytes = Buffer.byteLength(JSON.stringify(products.map(withImageRefs)), "utf8");
  if (listBytes > CATALOG_LIST_ALERT_BYTES) {
    add("orange", "catalog_heavy", "catalog", "La lista de productos está pesada",
      `Ocupa ${Math.round(listBytes / 1024)} KB (lo normal es menos de ${Math.round(CATALOG_LIST_ALERT_BYTES / 1024)} KB). Avisame para revisarlo.`);
  }

  // 6b) botón de arrepentimiento: solicitudes sin atender (hay que responder dentro de las 24 hs)
  for (const a of arrepentimientos) {
    const cuando = new Date(a.created_at).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short", hourCycle: "h23", timeZone: "America/Argentina/Buenos_Aires" });
    add("red", "arrepentimiento", a.id, `Botón de arrepentimiento: ${a.nombre} (${a.id})`,
      `Contacto: ${a.contacto}${a.pedido ? ` · Pedido: ${a.pedido}` : ""}${a.fecha_compra ? ` · Compra: ${a.fecha_compra}` : ""}${a.detalle ? ` · “${a.detalle}”` : ""}. Pedido el ${cuando}: respondele dentro de las 24 hs.`,
      { arrepentimientoId: a.id });
  }

  // 7) el sistema del local no está conectado (en horario del local)
  const stale = checkSyncStale({ lastSyncAt, syncVersion, now });
  if (stale) add("red", "sync_stale", "sync", stale.title, stale.detail);
  const legacy = checkLegacySync({ legacyAt, legacyVersion, now });
  if (legacy) add("red", "legacy_sync", "legacy", legacy.title, legacy.detail);
  // clave de Gestión: cambiarla cada 90 días (undefined = no se revisa, por ejemplo en las pruebas)
  if (adminPasswordChangedAt !== undefined) {
    const days = adminPasswordChangedAt ? (now.getTime() - new Date(adminPasswordChangedAt).getTime()) / 86400000 : Infinity;
    if (days > 90) {
      add("orange", "admin_password", "old",
        adminPasswordChangedAt ? "Es hora de cambiar la clave de Gestión" : "Cambiá la clave de Gestión por una propia",
        adminPasswordChangedAt
          ? `La última vez fue hace ${Math.round(days)} días. Se cambia en Gestión → Tienda web → Seguridad.`
          : "Todavía se usa la clave que se cargó en Vercel al armar la página. Cambiala en Gestión → Tienda web → Seguridad (y después cada 3 meses).");
    }
  }

  // 8) pagos
  for (const order of orders) {
    const minutes = (now.getTime() - new Date(order.created_at).getTime()) / 60000;
    const who = `${order.customer_name ?? "Sin nombre"} · ${money(order.total)}`;
    if (order.status === "payment_review") {
      add("red", "payment_review", order.id, `Revisar pago: ${who}`, "Mercado Pago informó un monto menor al total del pedido.", { orders: true });
    }
    if (order.status === "paid" && !order.notified_at) {
      add("orange", "paid_not_notified", order.id, `Pedido pagado: ${who}`, "No se pudo mandar el aviso del pago. Revisalo en Pedidos.", { orders: true });
    }
    if (order.status === "pending_payment" && order.payment_method === "mercadopago" && minutes > MP_PENDING_MINUTES && minutes < 48 * 60) {
      add("orange", "payment_pending", order.id, `Pago pendiente hace ${Math.round(minutes / 60) || 1} h: ${who}`,
        "Puede ser un pago en efectivo (Rapipago/Pago Fácil) o alguien que abandonó. Revisalo en Mercado Pago.", { orders: true });
    }
  }

  return issues;
}

// --- correr el control y avisar ---------------------------------------------

// Cada vez que el sistema del local manda datos (o su "señal de vida" cada 5 min) guardamos
// cuándo fue, desde qué versión del sistema y la huella de lo último que mandó completo.
export async function recordSyncHeartbeat({ version = null, hash = null } = {}) {
  const sql = getSql();
  const patch = { at: new Date().toISOString() };
  if (version) patch.version = String(version).slice(0, 120);
  if (hash) {
    patch.hash = String(hash).slice(0, 80);
    patch.fullAt = patch.at;
  }
  await sql`
    INSERT INTO app_settings (key, value, updated_at) VALUES ('last_sync', ${JSON.stringify(patch)}::jsonb, now())
    ON CONFLICT (key) DO UPDATE SET
      value = CASE WHEN jsonb_typeof(app_settings.value) = 'object' THEN app_settings.value || EXCLUDED.value ELSE EXCLUDED.value END,
      updated_at = now()
  `;
}

// El sistema viejo (archivo HTML) intentó mandar datos: se rechaza y se avisa en Gestión.
export async function recordLegacySyncAttempt({ version = null } = {}) {
  const sql = getSql();
  const value = { at: new Date().toISOString(), version: version ? String(version).slice(0, 120) : null };
  await sql`
    INSERT INTO app_settings (key, value, updated_at) VALUES ('legacy_sync', ${JSON.stringify(value)}::jsonb, now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()
  `;
}

export function checkLegacySync({ legacyAt, legacyVersion = null, now = new Date() }) {
  if (!legacyAt) return null;
  const hours = (now.getTime() - new Date(legacyAt).getTime()) / 3600000;
  if (!(hours >= 0 && hours < 24)) return null;
  return {
    title: "El sistema viejo (archivo HTML) intentó mandar datos a la web",
    detail: `Fue ${formatWhen(legacyAt, now)}${legacyVersion ? ` (${legacyVersion})` : ""}. La web lo rechazó y no cambió nada. ` +
      "Cerrá ese archivo en la PC donde esté abierto y usá solo el sistema en internet.",
  };
}

export async function getSyncStatus() {
  const sql = getSql();
  const rows = await sql`SELECT value, updated_at FROM app_settings WHERE key = 'last_sync' LIMIT 1`;
  if (!rows[0]) return { lastAt: null, version: null, hash: null, fullAt: null };
  const v = rows[0].value && typeof rows[0].value === "object" ? rows[0].value : {};
  return { lastAt: rows[0].updated_at, version: v.version ?? null, hash: v.hash ?? null, fullAt: v.fullAt ?? null };
}

async function loadAuditData() {
  const sql = getSql();
  await ensureRemovedColumn(sql);
  const [products, links, systemItems, enforceNp, syncRows, legacyRows, passRows] = await Promise.all([
    listProducts(),
    listPublicSyncState(),
    sql`SELECT * FROM system_items WHERE removed_at IS NULL`,
    getEnforceNp(),
    sql`SELECT value, updated_at FROM app_settings WHERE key = 'last_sync' LIMIT 1`,
    sql`SELECT value FROM app_settings WHERE key = 'legacy_sync' LIMIT 1`,
    sql`SELECT value FROM app_settings WHERE key = 'admin_password' LIMIT 1`,
  ]);
  let orders = [];
  try {
    orders = await sql`
      SELECT id, customer_name, total, status, payment_method, notified_at, created_at
      FROM orders WHERE created_at > now() - interval '3 days'
    `;
  } catch {
    orders = [];
  }
  let arrepentimientos = [];
  try {
    arrepentimientos = await listarPendientes();
  } catch {
    arrepentimientos = [];
  }
  const syncValue = syncRows[0]?.value && typeof syncRows[0].value === "object" ? syncRows[0].value : {};
  const legacy = legacyRows[0]?.value && typeof legacyRows[0].value === "object" ? legacyRows[0].value : {};
  return { products, links, systemItems, enforceNp, lastSyncAt: syncRows[0]?.updated_at ?? null, syncVersion: syncValue.version ?? null, legacyAt: legacy.at ?? null, legacyVersion: legacy.version ?? null, adminPasswordChangedAt: passRows[0]?.value?.changedAt ?? null, orders, arrepentimientos };
}

async function sendNtfy(topic, { title, message, priority = 4, tags = ["warning"] }) {
  await fetch("https://ntfy.sh/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      topic,
      title,
      message: message.slice(0, 3500),
      priority,
      tags,
      click: "https://www.canelotiendasaludable.com.ar/#/admin",
    }),
  });
}

export async function runAudit({ summary = false } = {}) {
  const sql = getSql();
  await ensureTable(sql);
  await ensureAutoLinkColumn(sql);
  let data = await loadAuditData();
  // vínculos automáticos por nombre (quedan para confirmar en Alertas)
  const plan = planAutoLinks(data.systemItems, data.products);
  if (plan.length) {
    await sql`
      UPDATE system_items s
      SET product_id = x.product_id, presentation_label = x.presentation_label, variant_id = x.variant_id, auto_linked = true
      FROM jsonb_to_recordset(${JSON.stringify(plan)}::jsonb)
        AS x(id text, product_id text, presentation_label text, variant_id text)
      WHERE s.id = x.id AND s.product_id IS NULL AND NOT s.ignored
    `;
    data = await loadAuditData();
  }
  const issues = findIssues(data);
  const payload = JSON.stringify(issues);

  // guardar: nuevos, siguen activos, y resueltos (los que ya no aparecen)
  await sql`
    INSERT INTO alerts (id, severity, kind, title, detail, target, first_seen, last_seen, resolved_at)
    SELECT x.id, x.severity, x.kind, x.title, x.detail, x.target, now(), now(), NULL
    FROM jsonb_to_recordset(${payload}::jsonb) AS x(id text, severity text, kind text, title text, detail text, target jsonb)
    ON CONFLICT (id) DO UPDATE SET
      severity = EXCLUDED.severity, title = EXCLUDED.title, detail = EXCLUDED.detail, target = EXCLUDED.target, last_seen = now(),
      resolved_at = NULL,
      notified_at = CASE WHEN alerts.resolved_at IS NOT NULL THEN NULL ELSE alerts.notified_at END,
      muted_at = CASE WHEN alerts.resolved_at IS NOT NULL THEN NULL ELSE alerts.muted_at END
  `;
  const ids = issues.map((i) => i.id);
  await sql`UPDATE alerts SET resolved_at = now() WHERE resolved_at IS NULL AND NOT (id = ANY(${ids}))`;

  const { ntfyTopic } = await getNotifyConfig();
  const pending = await sql`
    SELECT id, severity, title, detail FROM alerts
    WHERE resolved_at IS NULL AND notified_at IS NULL AND muted_at IS NULL
    ORDER BY severity DESC, first_seen ASC
  `;
  if (ntfyTopic && pending.length) {
    const lines = pending.slice(0, 12).map((a) => `${a.severity === "red" ? "🔴" : "🟠"} ${a.title}`);
    if (pending.length > 12) lines.push(`…y ${pending.length - 12} más`);
    await sendNtfy(ntfyTopic, {
      title: pending.length === 1 ? "Canelo web: 1 alerta nueva" : `Canelo web: ${pending.length} alertas nuevas`,
      message: `${lines.join("\n")}\n\nTocá para ver el detalle en Gestión → Alertas.`,
      priority: pending.some((a) => a.severity === "red") ? 5 : 4,
    }).catch((err) => console.warn("[alerts/ntfy]", err));
    await sql`UPDATE alerts SET notified_at = now() WHERE id = ANY(${pending.map((a) => a.id)})`;
  }

  const mutedRows = await sql`SELECT id FROM alerts WHERE resolved_at IS NULL AND muted_at IS NOT NULL`;
  const mutedIds = new Set(mutedRows.map((r) => r.id));
  const visibles = issues.filter((i) => !mutedIds.has(i.id));
  if (summary && ntfyTopic) {
    const issues = visibles;
    const active = issues.length;
    await sendNtfy(ntfyTopic, {
      title: active ? `Canelo web: ${active} alertas activas` : "Canelo web: todo en orden ✅",
      message: active
        ? `${issues.filter((i) => i.severity === "red").length} graves · ${issues.filter((i) => i.severity === "orange").length} para revisar.\nTocá para verlas en Gestión → Alertas.`
        : "La web coincide con el sistema y no hay pagos pendientes.",
      priority: active ? 3 : 2,
      tags: active ? ["clipboard"] : ["white_check_mark"],
    }).catch((err) => console.warn("[alerts/summary]", err));
  }

  return {
    active: visibles.length,
    red: visibles.filter((i) => i.severity === "red").length,
    notified: ntfyTopic ? pending.length : 0,
    ntfyConfigured: Boolean(ntfyTopic),
  };
}

export async function listAlerts() {
  const sql = getSql();
  await ensureTable(sql);
  const rows = await sql`
    SELECT * FROM alerts
    WHERE resolved_at IS NULL OR resolved_at > now() - interval '2 days'
    ORDER BY (resolved_at IS NULL) DESC, severity DESC, first_seen DESC
    LIMIT 300
  `;
  return rows.map((r) => ({
    id: r.id,
    severity: r.severity,
    kind: r.kind,
    title: r.title,
    detail: r.detail,
    target: r.target ?? null,
    firstSeen: r.first_seen,
    resolvedAt: r.resolved_at,
    mutedAt: r.muted_at ?? null,
  }));
}

// 🔕 Silenciar: la alerta queda guardada pero no cuenta ni avisa al celular (vuelve sola si se resuelve y reaparece)
export async function muteAlert(id, muted = true) {
  const sql = getSql();
  await ensureTable(sql);
  await sql`UPDATE alerts SET muted_at = ${muted ? new Date().toISOString() : null} WHERE id = ${String(id)}`;
}
