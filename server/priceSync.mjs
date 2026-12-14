// "¿Actualizar también en la web?": cuando cambiás el precio minorista en el sistema del local,
// el sistema pregunta y, si decís que sí, la web toma ese precio.
import { getSql } from "./db.mjs";
import { ensureRemovedColumn } from "./sync.mjs";
import { listProducts, updateProduct } from "./catalog.mjs";
import { presentationForVariant } from "../src/utils/variantPrice.js";

function webTarget(item, product) {
  const presentation = item.presentation_label
    ? product.presentations.find((p) => p.label === item.presentation_label)
    : product.presentations.length === 1
      ? product.presentations[0]
      : null;
  if (!presentation) return null;
  // granolas (línea de sabores): cada sabor tiene su precio; el resto: precio del tamaño
  const variant =
    product.productType === "flavor-line" && item.variant_id
      ? (product.variants ?? []).find((v) => v.id === item.variant_id) ?? null
      : null;
  return { presentation, variant, webPrice: Math.round(Number(presentationForVariant(presentation, variant).price)) };
}

// Lógica pura: qué precios de la web cambiarían
export function planPriceUpdates(systemItems, products, ids) {
  const wanted = new Set((ids ?? []).map(String));
  const byId = new Map(products.map((p) => [p.id, p]));
  const plan = [];
  for (const item of systemItems) {
    if (!wanted.has(String(item.id)) || !item.product_id || item.ignored) continue;
    const product = byId.get(item.product_id);
    const systemPrice = Math.round(Number(item.precio));
    if (!product || !(systemPrice > 0)) continue;
    const target = webTarget(item, product);
    if (!target || target.webPrice === systemPrice) continue;
    plan.push({
      id: item.id,
      nombre: item.nombre,
      productId: product.id,
      presentationLabel: target.presentation.label,
      variantId: target.variant?.id ?? null,
      web: [product.name, target.variant?.label, target.presentation.label].filter(Boolean).join(" · "),
      webPrice: target.webPrice,
      systemPrice,
    });
  }
  return plan;
}

// prices: { id: precio } que manda el sistema en el momento (así no hay que esperar la sincronización completa)
async function loadPlan(ids, prices = {}) {
  const sql = getSql();
  const list = (ids ?? []).map(String).slice(0, 500);
  if (!list.length) return { plan: [], products: [], linked: [] };
  await ensureRemovedColumn(sql);
  const [rows, products] = await Promise.all([
    sql`SELECT id, nombre, precio, product_id, presentation_label, variant_id, ignored FROM system_items WHERE id = ANY(${list}) AND removed_at IS NULL`,
    listProducts(),
  ]);
  const items = rows.map((row) => {
    const fresh = Math.round(Number(prices?.[row.id]));
    return Number.isFinite(fresh) && fresh > 0 ? { ...row, precio: fresh } : row;
  });
  // vinculados a un tamaño de la web (para saber si el precio "está al día" o si no está en la web)
  const byId = new Map(products.map((p) => [p.id, p]));
  const linked = items
    .filter((it) => it.product_id && !it.ignored && byId.get(it.product_id) && webTarget(it, byId.get(it.product_id)))
    .map((it) => String(it.id));
  return { plan: planPriceUpdates(items, products, list), products, linked };
}

export async function checkPriceUpdates(ids, prices) {
  const { plan } = await loadPlan(ids, prices);
  return plan;
}

export async function checkPriceStatus(ids, prices) {
  const { plan, linked } = await loadPlan(ids, prices);
  return { changes: plan, linked };
}

export async function applyPriceUpdates(ids, prices) {
  const { plan, products } = await loadPlan(ids, prices);
  if (!plan.length) return [];
  const byProduct = new Map();
  for (const change of plan) {
    if (!byProduct.has(change.productId)) byProduct.set(change.productId, []);
    byProduct.get(change.productId).push(change);
  }
  for (const [productId, changes] of byProduct) {
    const product = products.find((p) => p.id === productId);
    const sizeChanges = changes.filter((c) => !c.variantId);
    const flavorChanges = changes.filter((c) => c.variantId);
    const input = {};
    if (sizeChanges.length) {
      input.presentations = product.presentations.map((p) => {
        const c = sizeChanges.find((x) => x.presentationLabel === p.label);
        return c ? { ...p, price: c.systemPrice } : p;
      });
    }
    if (flavorChanges.length) {
      input.variants = product.variants.map((v) => {
        const mine = flavorChanges.filter((x) => x.variantId === v.id);
        if (!mine.length) return v;
        const prices = { ...(v.prices ?? {}) };
        for (const c of mine) prices[c.presentationLabel] = c.systemPrice;
        return { ...v, prices };
      });
    }
    await updateProduct(productId, input);
  }
  return plan;
}
