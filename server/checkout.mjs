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
    if (raw?.variantId) {
      const variant = (product.variants ?? []).find((v) => v.id === raw.variantId);
      if (!variant) throw new CheckoutError("product_unavailable", `Ese sabor de “${product.name}” ya no está.`, 409);
      if (variant.outOfStock) throw new CheckoutError("out_of_stock", `“${product.name} – ${variant.label}” se quedó sin stock.`, 409);
      variantLabel = variant.label;
    }
    const pricing = resolvePresentationPricing(presentation);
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
  if (c.method === "delivery" && (!c.street || !c.city || !c.postalCode || c.dni.length < 7)) {
    throw new CheckoutError("invalid_customer", "Faltan datos del envío (dirección, localidad, código postal o DNI).");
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
  const items = priceCartItems(catalog, rawItems);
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

  const mpItems = items.map((i) => ({
    id: i.productId,
    title: `${i.productName} (${i.presentationLabel})`.slice(0, 250),
    quantity: i.quantity,
    unit_price: i.unitPrice,
    currency_id: "ARS",
  }));
  if (shippingCost > 0) {
    mpItems.push({ id: "envio", title: `Envío – ${quote.zone?.name ?? ""}`.trim(), quantity: 1, unit_price: shippingCost, currency_id: "ARS" });
  }
  const [firstName, ...rest] = customer.name.split(" ");
  const preference = {
    items: mpItems,
    payer: {
      name: firstName,
      surname: rest.join(" "),
      email: customer.email,
      phone: { number: customer.phone.replace(/\D/g, "") },
      ...(customer.dni ? { identification: { type: "DNI", number: customer.dni } } : {}),
    },
    external_reference: orderId,
    statement_descriptor: "CANELO",
    back_urls: {
      success: `${baseUrl}/#/pedido/${orderId}`,
      pending: `${baseUrl}/#/pedido/${orderId}`,
      failure: `${baseUrl}/#/pedido/${orderId}`,
    },
    auto_return: "approved",
    notification_url: `${baseUrl}/api/mp/webhook`,
    metadata: { order_id: orderId },
  };

  const response = await fetch(`${MP_API}/checkout/preferences`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${getMpToken()}`,
      "Content-Type": "application/json",
      "X-Idempotency-Key": orderId,
    },
    body: JSON.stringify(preference),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.init_point) {
    console.error("[mp/preference]", response.status, data);
    await sql`UPDATE orders SET payment_status = 'error', status = 'cancelled' WHERE id = ${orderId}`;
    throw new CheckoutError("mp_error", "Mercado Pago no respondió. Probá de nuevo en un rato o pedí por WhatsApp.", 502);
  }
  await sql`UPDATE orders SET mp_preference_id = ${data.id} WHERE id = ${orderId}`;
  return { orderId, checkoutUrl: data.init_point, total };
}

// --- Aviso de Mercado Pago (webhook) --------------------------------------

const STATUS_TO_ORDER = {
  approved: "paid",
  authorized: "pending_payment",
  in_process: "pending_payment",
  pending: "pending_payment",
  rejected: "payment_rejected",
  cancelled: "cancelled",
  refunded: "refunded",
  charged_back: "refunded",
};

export async function handleMercadoPagoNotification(paymentId) {
  if (!paymentId || !isMercadoPagoEnabled()) return null;
  // Siempre le preguntamos a Mercado Pago: así nadie puede marcar un pedido pagado con un aviso falso
  const response = await fetch(`${MP_API}/v1/payments/${encodeURIComponent(paymentId)}`, {
    headers: { Authorization: `Bearer ${getMpToken()}` },
  });
  if (!response.ok) {
    console.warn("[mp/webhook] pago no encontrado", paymentId, response.status);
    return null;
  }
  const payment = await response.json();
  const orderId = payment.external_reference;
  if (!orderId) return null;
  const sql = getSql();
  const rows = await sql`SELECT id, total, status, notified_at FROM orders WHERE id = ${orderId} LIMIT 1`;
  const order = rows[0];
  if (!order) return null;

  let status = STATUS_TO_ORDER[payment.status] ?? "pending_payment";
  const paid = Number(payment.transaction_amount);
  // control: si pagaron menos que el total, no lo damos por pagado
  if (status === "paid" && paid + 1 < Number(order.total)) status = "payment_review";

  const updated = await sql`
    UPDATE orders SET
      payment_status = ${payment.status},
      status = ${status},
      mp_payment_id = ${String(payment.id)},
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
export async function getPublicOrderStatus(orderId) {
  if (!/^[0-9a-f-]{36}$/i.test(String(orderId))) return null;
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
