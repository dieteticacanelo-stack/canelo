import { presentationForVariant } from "../src/utils/variantPrice.js";
import crypto from "crypto";
import { getSql } from "./db.mjs";
import { listProducts } from "./catalog.mjs";
import { listPublicSyncState } from "./sync.mjs";
import { applySyncState } from "../src/utils/applySyncState.js";
import { resolvePresentationPricing } from "../src/utils/presentationPricing.js";
import { DEFAULT_SHIPPING, quoteShipping, sanitizeShipping } from "../shared/shipping.mjs";

export class CheckoutError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

const MP_API = "https://api.mercadopago.com";

export function getMpToken() {
  return process.env.MP_ACCESS_TOKEN?.trim() || "";
}

export function isMercadoPagoEnabled() {
  return getMpToken().length > 20;
}

// Se puede cobrar online: hay token Y el dueño lo prendió en Gestión → Envíos y pagos
export function isMercadoPagoOnline(shippingConfig) {
  return isMercadoPagoEnabled() && shippingConfig?.mpOnline === true;
}

// --- Ajustes guardados (envíos y avisos) ---------------------------------

async function readSetting(key) {
  const sql = getSql();
  try {
    const rows = await sql`SELECT value FROM app_settings WHERE key = ${key} LIMIT 1`;
    return rows[0]?.value ?? null;
  } catch {
    return null;
  }
}

async function writeSetting(key, value) {
  const sql = getSql();
  await sql`
    INSERT INTO app_settings (key, value, updated_at) VALUES (${key}, ${JSON.stringify(value)}::jsonb, now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()
  `;
  return value;
}

export async function getShippingConfig() {
  return sanitizeShipping((await readSetting("shipping")) ?? DEFAULT_SHIPPING);
}

export async function saveShippingConfig(raw) {
  return writeSetting("shipping", sanitizeShipping(raw));
}

export function sanitizeNotify(raw) {
  const topic = String(raw?.ntfyTopic ?? "").trim().slice(0, 64);
  return { ntfyTopic: /^[A-Za-z0-9_-]{6,64}$/.test(topic) ? topic : "" };
}

export async function getNotifyConfig() {
  return sanitizeNotify(await readSetting("notify"));
}

export async function saveNotifyConfig(raw) {
  return writeSetting("notify", sanitizeNotify(raw));
}

// --- Precios del lado del servidor ---------------------------------------
// Nunca usamos el precio que manda el navegador: lo recalculamos con la base y las ofertas.

const MP_MEDIOS = new Set(["debito", "credito"]);

// Mercado Pago = tarjeta o dinero en cuenta: valen las ofertas "todos los medios" o con tarjeta
export function offersValidForMercadoPago(links) {
  return links.map((link) => ({
    ...link,
    ofertas: (link.ofertas ?? []).filter(
      (o) => !Array.isArray(o.medios) || o.medios.length === 0 || o.medios.some((m) => MP_MEDIOS.has(m))
    ),
  }));
}

// productos del carrito marcados "Solo retiro en el local"
export function pickupOnlyNames(catalog, rawItems) {
  const byId = new Map((catalog ?? []).map((p) => [p.id, p]));
  const names = [];
  for (const raw of rawItems ?? []) {
    const p = byId.get(String(raw?.productId ?? ""));
    if (p?.pickupOnly && !names.includes(p.name)) names.push(p.name);
  }
  return names;
}

export function priceCartItems(catalog, rawItems) {
  if (!Array.isArray(rawItems) || !rawItems.length) {
    throw new CheckoutError("empty_cart", "El carrito está vacío.");
  }
  if (rawItems.length > 100) throw new CheckoutError("too_many_items", "Demasiados productos.");
  const byId = new Map(catalog.map((p) => [p.id, p]));
  return rawItems.map((raw) => {
    const product = byId.get(String(raw?.productId ?? ""));
    const quantity = Math.round(Number(raw?.quantity));
    if (!product) throw new CheckoutError("product_unavailable", `“${raw?.name ?? "Un producto"}” ya no está disponible. Actualizá la página.`, 409);
    if (!(quantity >= 1 && quantity <= 99)) throw new CheckoutError("invalid_quantity", "Cantidad inválida.");
    const presentation = (product.presentations ?? []).find((p) => p.label === raw?.presentation);
    if (!presentation) throw new CheckoutError("product_unavailable", `“${product.name}” cambió. Actualizá la página.`, 409);
    if (product.outOfStock || presentation.outOfStock) {
      throw new CheckoutError("out_of_stock", `“${product.name} ${presentation.label}” se quedó sin stock. Sacalo del carrito.`, 409);
    }
    let variantLabel = null;
    let pricedPresentation = presentation;
    if (raw?.variantId) {
      const variant = (product.variants ?? []).find((v) => v.id === raw.variantId);
      if (!variant) throw new CheckoutError("product_unavailable", `Ese sabor de “${product.name}” ya no está.`, 409);
      const combo = variant.availability?.[presentation.label];
      if (combo === "hidden") throw new CheckoutError("product_unavailable", `“${product.name} – ${variant.label}” no está disponible en ${presentation.label}.`, 409);
      if (variant.outOfStock || combo === "out") throw new CheckoutError("out_of_stock", `“${product.name} – ${variant.label}” se quedó sin stock.`, 409);
      variantLabel = variant.label;
      pricedPresentation = presentationForVariant(presentation, variant); // precio propio del sabor
      const maxV = Number(variant.maxStockBy?.[presentation.label]) || 0;
      if (maxV > 0 && quantity > maxV) throw new CheckoutError("not_enough_stock", `De “${product.name} – ${variant.label}” quedan ${maxV}. Bajá la cantidad en el carrito.`, 409);
    } else {
      const maxP = Number(presentation.maxStock) || 0;
      if (maxP > 0 && quantity > maxP) throw new CheckoutError("not_enough_stock", `De “${product.name} ${presentation.label}” quedan ${maxP}. Bajá la cantidad en el carrito.`, 409);
    }
    const pricing = resolvePresentationPricing(pricedPresentation);
    return {
      productId: product.id,
      productName: variantLabel ? `${product.name} – ${variantLabel}` : product.name,
      presentationLabel: presentation.label,
      unitPrice: pricing.salePrice,
      quantity,
    };
  });
}

export function sanitizeCustomer(raw) {
  const t = (v, max) => String(v ?? "").trim().slice(0, max);
  const c = {
    name: t(raw?.name, 120),
    phone: t(raw?.phone, 40),
    email: t(raw?.email, 160),
    dni: t(raw?.dni, 15).replace(/\D/g, ""),
    method: raw?.method === "delivery" ? "delivery" : "pickup",
    province: t(raw?.province, 60),
    city: t(raw?.city, 80),
    postalCode: t(raw?.postalCode, 10),
    street: t(raw?.street, 160),
    apartment: t(raw?.apartment, 60),
    notes: t(raw?.notes, 500),
  };
  if (c.name.length < 3) throw new CheckoutError("invalid_customer", "Falta tu nombre y apellido.");
  if (c.phone.replace(/\D/g, "").length < 8) throw new CheckoutError("invalid_customer", "Falta un teléfono válido.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email)) throw new CheckoutError("invalid_customer", "Falta un email válido.");
  if (c.method === "delivery" && (!c.street || !c.city || !c.postalCode)) {
    throw new CheckoutError("invalid_customer", "Faltan datos del envío (dirección, localidad o código postal).");
  }
  return c;
}

async function loadCatalogForMercadoPago() {
  const [products, links] = await Promise.all([listProducts(), listPublicSyncState()]);
  return applySyncState(products, offersValidForMercadoPago(links));
}

// --- Crear pedido + preferencia de Mercado Pago ---------------------------

export async function createMercadoPagoCheckout({ customer: rawCustomer, items: rawItems }, { baseUrl }) {
  if (!isMercadoPagoEnabled()) throw new CheckoutError("mp_disabled", "El pago online todavía no está activado.", 503);
  const customer = sanitizeCustomer(rawCustomer);
  const [catalog, shippingConfig] = await Promise.all([loadCatalogForMercadoPago(), getShippingConfig()]);
  if (!isMercadoPagoOnline(shippingConfig)) throw new CheckoutError("mp_disabled", "El pago online todavía no está activado.", 503);
  const items = priceCartItems(catalog, rawItems);
  if (customer.method === "delivery") {
    const soloRetiro = pickupOnlyNames(catalog, rawItems);
    if (soloRetiro.length) throw new CheckoutError("pickup_only", `${soloRetiro.join(", ")} no se puede enviar: solo retiro por el local.`, 409);
  }
  const subtotal = items.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
  const quote = quoteShipping(shippingConfig, {
    method: customer.method,
    postalCode: customer.postalCode,
    province: customer.province,
    subtotal,
  });
  if (!quote.ok) throw new CheckoutError("no_shipping", "No hacemos envíos a ese código postal. Escribinos por WhatsApp.");
  const shippingCost = quote.cost;
  const total = subtotal + shippingCost;
  const orderId = crypto.randomUUID();
  const shipping = {
    method: customer.method,
    label: quote.label,
    zone: quote.zone?.name ?? null,
    days: quote.days ?? null,
    free: Boolean(quote.free),
    province: customer.province,
    city: customer.city,
    postalCode: customer.postalCode,
    street: customer.street,
    apartment: customer.apartment,
    pickupAddress: customer.method === "pickup" ? shippingConfig.pickup.address : null,
  };

  const sql = getSql();
  await sql`
    INSERT INTO orders (id, customer_name, customer_phone, customer_email, customer_dni, subtotal, total,
                        shipping, shipping_cost, notes, status, payment_method, payment_status)
    VALUES (${orderId}, ${customer.name}, ${customer.phone}, ${customer.email}, ${customer.dni || null},
            ${subtotal}, ${total}, ${JSON.stringify(shipping)}::jsonb, ${shippingCost}, ${customer.notes || null},
            'pending_payment', 'mercadopago', 'pending')
  `;
  const itemsJson = JSON.stringify(items.map((i) => ({ ...i, orderId })));
  await sql`
    INSERT INTO order_items (order_id, product_id, product_name, presentation_label, unit_price, quantity)
    SELECT x."orderId", x."productId", x."productName", x."presentationLabel", x."unitPrice", x.quantity
    FROM jsonb_to_recordset(${itemsJson}::jsonb)
      AS x("orderId" text, "productId" text, "productName" text, "presentationLabel" text, "unitPrice" int, quantity int)
  `;

  const money = (n) => (Math.round(n * 100) / 100).toFixed(2);
  const mpItems = items.map((i) => ({
    title: `${i.productName} (${i.presentationLabel})`.slice(0, 250),
    quantity: i.quantity,
    unit_price: money(i.unitPrice),
  }));
  if (shippingCost > 0) {
    mpItems.push({ title: `Envío – ${quote.zone?.name ?? ""}`.trim(), quantity: 1, unit_price: money(shippingCost) });
  }
  // API de Orders (Checkout Pro). total_amount tiene que ser igual a la suma de los ítems.
  const mpOrder = {
    type: "online",
    processing_mode: "manual",
    total_amount: money(total),
    external_reference: orderId,
    description: "Pedido Tienda Canelo",
    payer: { email: customer.email },
    items: mpItems,
    config: {
      online: {
        success_url: `${baseUrl}/#/pedido/${orderId}`,
        pending_url: `${baseUrl}/#/pedido/${orderId}`,
        failure_url: `${baseUrl}/#/pedido/${orderId}`,
        auto_return: "approved",
      },
    },
  };

  const response = await fetch(`${MP_API}/v1/orders`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${getMpToken()}`,
      "Content-Type": "application/json",
      accept: "application/json",
      "X-Idempotency-Key": orderId,
    },
    body: JSON.stringify(mpOrder),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.checkout_url) {
    console.error("[mp/order]", response.status, JSON.stringify(data));
    await sql`UPDATE orders SET payment_status = 'error', status = 'cancelled' WHERE id = ${orderId}`;
    throw new CheckoutError("mp_error", "Mercado Pago no respondió. Probá de nuevo en un rato o pedí por WhatsApp.", 502);
  }
  await sql`UPDATE orders SET mp_order_id = ${String(data.id)} WHERE id = ${orderId}`;
  return { orderId, checkoutUrl: data.checkout_url, total };
}

// --- Aviso de Mercado Pago (webhook) --------------------------------------

// Estado de la order de Mercado Pago → estado del pedido
export function mapMercadoPagoOrderStatus(mpOrder) {
  const status = String(mpOrder?.status ?? "");
  const detail = String(mpOrder?.status_detail ?? "");
  if (status === "processed" && (detail === "accredited" || detail === "")) return "paid";
  if (status === "failed") return "payment_rejected";
  if (status === "cancelled" || status === "expired") return "cancelled";
  if (status === "refunded" || status === "charged_back") return "refunded";
  return "pending_payment";
}

export async function handleMercadoPagoNotification(mpOrderId) {
  if (!mpOrderId || !isMercadoPagoEnabled()) return null;
  // Siempre le preguntamos a Mercado Pago: así nadie puede marcar un pedido pagado con un aviso falso
  const response = await fetch(`${MP_API}/v1/orders/${encodeURIComponent(mpOrderId)}`, {
    headers: { Authorization: `Bearer ${getMpToken()}`, accept: "application/json" },
  });
  if (!response.ok) {
    console.warn("[mp/webhook] order no encontrada", mpOrderId, response.status);
    return null;
  }
  const mpOrder = await response.json();
  const orderId = mpOrder.external_reference;
  if (!orderId) return null;
  const sql = getSql();
  const rows = await sql`SELECT id, total FROM orders WHERE id = ${orderId} LIMIT 1`;
  const order = rows[0];
  if (!order) return null;

  let status = mapMercadoPagoOrderStatus(mpOrder);
  const paid = Number(mpOrder.total_paid_amount ?? mpOrder.total_amount);
  // control: si pagaron menos que el total, no lo damos por pagado
  if (status === "paid" && !(paid + 1 >= Number(order.total))) status = "payment_review";
  const paymentId = mpOrder.transactions?.payments?.[0]?.id ?? null;

  const updated = await sql`
    UPDATE orders SET
      payment_status = ${`${mpOrder.status ?? ""}${mpOrder.status_detail ? `/${mpOrder.status_detail}` : ""}`},
      status = ${status},
      mp_order_id = ${String(mpOrder.id)},
      mp_payment_id = ${paymentId ? String(paymentId) : null},
      paid_amount = ${Number.isFinite(paid) ? paid : null},
      paid_at = CASE WHEN ${status} = 'paid' THEN COALESCE(paid_at, now()) ELSE paid_at END
    WHERE id = ${orderId}
    RETURNING id, customer_name, customer_phone, total, shipping, status, notified_at
  `;
  const row = updated[0];
  if (row && status === "paid" && !row.notified_at) {
    await notifyPaidOrder(row).catch((err) => console.warn("[notify]", err));
    await sql`UPDATE orders SET notified_at = now() WHERE id = ${orderId}`;
  }
  return { orderId, status };
}

// Si el aviso se demora, la pantalla de "gracias" consulta directamente a Mercado Pago
export async function refreshOrderFromMercadoPago(orderId) {
  const sql = getSql();
  const rows = await sql`SELECT mp_order_id, status FROM orders WHERE id = ${orderId} LIMIT 1`;
  const row = rows[0];
  if (!row?.mp_order_id || row.status !== "pending_payment") return;
  await handleMercadoPagoNotification(row.mp_order_id);
}

async function notifyPaidOrder(order) {
  const { ntfyTopic } = await getNotifyConfig();
  if (!ntfyTopic) return;
  const shipping = order.shipping ?? {};
  const where = shipping.method === "delivery" ? `Envío a ${shipping.city ?? ""} (${shipping.postalCode ?? ""})` : "Retira en el local";
  const total = `$${Math.round(Number(order.total)).toLocaleString("es-AR")}`;
  await fetch("https://ntfy.sh/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      topic: ntfyTopic,
      title: "💰 Pedido web pagado",
      message: `${order.customer_name} · ${total}\n${where}\nTel: ${order.customer_phone}`,
      priority: 4,
      tags: ["moneybag"],
    }),
  });
}

// Estado público de un pedido (para la pantalla de "gracias por tu compra")
export async function getPublicOrderStatus(orderId, { refresh = false } = {}) {
  if (!/^[0-9a-f-]{36}$/i.test(String(orderId))) return null;
  if (refresh) await refreshOrderFromMercadoPago(orderId).catch((err) => console.warn("[mp/refresh]", err));
  const sql = getSql();
  const rows = await sql`
    SELECT id, status, payment_status, total, shipping, customer_name, created_at
    FROM orders WHERE id = ${orderId} LIMIT 1
  `;
  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id,
    status: row.status,
    total: Number(row.total),
    method: row.shipping?.method ?? null,
    firstName: String(row.customer_name ?? "").split(" ")[0],
  };
}
