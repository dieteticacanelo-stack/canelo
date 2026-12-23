import crypto from "crypto";
import { getSql } from "./db.mjs";

export class OrderError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = "OrderError";
    this.code = code;
    this.details = details;
  }
}

function normalizeText(value) {
  return String(value ?? "").trim();
}

function normalizeOrderItems(items) {
  if (!Array.isArray(items) || !items.length) {
    throw new OrderError("invalid_order_items", "El pedido debe incluir al menos un producto.");
  }

  return items.map((item, index) => {
    const productName = normalizeText(item?.name ?? item?.productName);
    const presentationLabel = normalizeText(item?.presentation ?? item?.presentationLabel);
    const unitPrice = Math.round(Number(item?.unitPrice));
    const quantity = Math.round(Number(item?.quantity));

    if (!productName || !presentationLabel) {
      throw new OrderError("invalid_order_item", `El item ${index + 1} es inválido.`);
    }
    if (Number.isNaN(unitPrice) || unitPrice <= 0) {
      throw new OrderError("invalid_order_item", `Precio inválido en el item ${index + 1}.`);
    }
    if (Number.isNaN(quantity) || quantity <= 0) {
      throw new OrderError("invalid_order_item", `Cantidad inválida en el item ${index + 1}.`);
    }

    return {
      productId: normalizeText(item?.productId) || null,
      productName,
      presentationLabel,
      unitPrice,
      quantity,
    };
  });
}

function computeTotals(items) {
  const subtotal = items.reduce((acc, item) => acc + item.unitPrice * item.quantity, 0);
  return { subtotal, total: subtotal };
}

function normalizeWhatsAppCustomer(raw) {
  if (!raw || typeof raw !== "object") return null;
  const t = (v, max) => normalizeText(v).slice(0, max);
  return {
    email: t(raw.email, 160) || null,
    dni: t(raw.dni, 15).replace(/\D/g, "") || null,
    notes: t(raw.notes, 500) || null,
    shippingCost: Math.max(0, Math.round(Number(raw.shippingCost) || 0)),
    declaredTotal: Math.round(Number(raw.total) || 0),
    shipping: {
      method: raw.method === "delivery" ? "delivery" : "pickup",
      label: t(raw.shippingLabel, 120),
      province: t(raw.province, 60),
      city: t(raw.city, 80),
      postalCode: t(raw.postalCode, 10),
      street: t(raw.street, 160),
      apartment: t(raw.apartment, 60),
      days: t(raw.shippingDays, 40),
      coordinate: raw.shippingCoordinate === true,
      // medio de pago que eligió el cliente y cómo se armó el total (se guarda junto al envío, sin tocar la tabla)
      payment: {
        label: t(raw.paymentLabel, 40),
        promo: t(raw.paymentPromo, 120),
        discount: Math.max(0, Math.round(Number(raw.paymentDiscount) || 0)),
        surcharge: Math.max(0, Math.round(Number(raw.paymentSurcharge) || 0)),
        surchargePct: Math.max(0, Math.min(100, Number(raw.paymentSurchargePct) || 0)),
      },
    },
  };
}

// Número de pedido correlativo (#1001, #1002...). Se crea solo la primera vez.
let orderNumberReady = null;
function ensureOrderNumber(sql) {
  if (!orderNumberReady) {
    orderNumberReady = (async () => {
      await sql`CREATE SEQUENCE IF NOT EXISTS orders_number_seq START WITH 1001`;
      await sql`ALTER TABLE orders ADD COLUMN IF NOT EXISTS order_number BIGINT`;
    })().catch((err) => {
      orderNumberReady = null;
      throw err;
    });
  }
  return orderNumberReady;
}

async function assignOrderNumber(sql, orderId) {
  try {
    await ensureOrderNumber(sql);
    const rows = await sql`
      UPDATE orders SET order_number = nextval('orders_number_seq')
      WHERE id = ${orderId} AND order_number IS NULL
      RETURNING order_number
    `;
    const n = Number(rows[0]?.order_number);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch (err) {
    console.warn("[orders] No se pudo asignar número de pedido:", err?.message);
    return null;
  }
}

// Total con descuento o recargo por medio de pago (el mismo que ve el cliente), dentro de un margen razonable.
function orderTotal(total, extra) {
  const fallback = total + extra.shippingCost;
  const declared = extra.declaredTotal;
  return declared > 0 && declared >= total * 0.5 && declared <= (total + extra.shippingCost) * 1.5 ? declared : fallback;
}

export async function createOrder({
  customerName,
  customerPhone,
  customer,
  items,
}) {
  const extra = normalizeWhatsAppCustomer(customer);
  const sql = getSql();
  const normalizedItems = normalizeOrderItems(items);
  const { subtotal, total } = computeTotals(normalizedItems);
  const orderId = crypto.randomUUID();

  if (extra) {
    try {
      await sql`
        INSERT INTO orders (id, customer_name, customer_phone, customer_email, customer_dni, subtotal, total,
                            shipping, shipping_cost, notes, status, payment_method)
        VALUES (
          ${orderId}, ${normalizeText(customerName) || null}, ${normalizeText(customerPhone) || null},
          ${extra.email}, ${extra.dni}, ${subtotal}, ${orderTotal(total, extra)},
          ${JSON.stringify(extra.shipping)}::jsonb, ${extra.shippingCost}, ${extra.notes},
          'sent_whatsapp', 'whatsapp'
        )
      `;
    } catch {
      // si todavía no se corrió la migración 011, guardamos como antes
      await sql`
        INSERT INTO orders (id, customer_name, customer_phone, subtotal, total, status)
        VALUES (${orderId}, ${normalizeText(customerName) || null}, ${normalizeText(customerPhone) || null}, ${subtotal}, ${total}, 'sent_whatsapp')
      `;
    }
  } else {
    await sql`
      INSERT INTO orders (id, customer_name, customer_phone, subtotal, total, status)
      VALUES (
        ${orderId},
        ${normalizeText(customerName) || null},
        ${normalizeText(customerPhone) || null},
        ${subtotal},
        ${total},
        'sent_whatsapp'
      )
    `;
  }

  for (const item of normalizedItems) {
    await sql`
      INSERT INTO order_items (
        order_id,
        product_id,
        product_name,
        presentation_label,
        unit_price,
        quantity
      )
      VALUES (
        ${orderId},
        ${item.productId},
        ${item.productName},
        ${item.presentationLabel},
        ${item.unitPrice},
        ${item.quantity}
      )
    `;
  }

  const orderNumber = await assignOrderNumber(sql, orderId);

  return {
    id: orderId,
    orderNumber,
    customerName: normalizeText(customerName) || null,
    customerPhone: normalizeText(customerPhone) || null,
    subtotal,
    total,
    status: "sent_whatsapp",
    items: normalizedItems,
  };
}

export async function listOrders({ limit = 50 } = {}) {
  const sql = getSql();
  const safeLimit = Math.min(Math.max(Number(limit) || 50, 1), 100);

  let orderRows;
  try {
    orderRows = await sql`
      SELECT id, order_number, customer_name, customer_phone, customer_email, customer_dni, subtotal, total, status, created_at,
             shipping, shipping_cost, notes, payment_method, payment_status, mp_payment_id, paid_amount, paid_at
      FROM orders
      ORDER BY created_at DESC
      LIMIT ${safeLimit}
    `;
  } catch {
    orderRows = null;
  }
  if (!orderRows) try {
    orderRows = await sql`
      SELECT id, customer_name, customer_phone, customer_email, customer_dni, subtotal, total, status, created_at,
             shipping, shipping_cost, notes, payment_method, payment_status, mp_payment_id, paid_amount, paid_at
      FROM orders
      ORDER BY created_at DESC
      LIMIT ${safeLimit}
    `;
  } catch {
    orderRows = await sql`
      SELECT id, customer_name, customer_phone, subtotal, total, status, created_at
      FROM orders
      ORDER BY created_at DESC
      LIMIT ${safeLimit}
    `;
  }

  if (!orderRows.length) {
    return [];
  }

  const orderIds = orderRows.map((row) => row.id);
  const itemRows = await sql`
    SELECT order_id, product_id, product_name, presentation_label, unit_price, quantity
    FROM order_items
    WHERE order_id = ANY(${orderIds})
    ORDER BY id ASC
  `;

  const itemsByOrderId = itemRows.reduce((acc, row) => {
    if (!acc[row.order_id]) {
      acc[row.order_id] = [];
    }
    acc[row.order_id].push({
      productId: row.product_id,
      productName: row.product_name,
      presentationLabel: row.presentation_label,
      unitPrice: row.unit_price,
      quantity: row.quantity,
    });
    return acc;
  }, {});

  return orderRows.map((row) => ({
    id: row.id,
    orderNumber: row.order_number ? Number(row.order_number) : null,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    subtotal: row.subtotal,
    total: row.total,
    status: row.status,
    createdAt: row.created_at,
    customerEmail: row.customer_email ?? null,
    customerDni: row.customer_dni ?? null,
    shipping: row.shipping ?? null,
    shippingCost: row.shipping_cost ?? 0,
    notes: row.notes ?? null,
    paymentMethod: row.payment_method ?? "whatsapp",
    paymentStatus: row.payment_status ?? null,
    mpPaymentId: row.mp_payment_id ?? null,
    paidAmount: row.paid_amount === null || row.paid_amount === undefined ? null : Number(row.paid_amount),
    paidAt: row.paid_at ?? null,
    items: itemsByOrderId[row.id] ?? [],
  }));
}

// El dueño carga a mano el costo del envío (ej. "a coordinar"): se guarda y se suma al total.
export async function setOrderShippingCost(orderId, amount) {
  const value = Math.max(0, Math.round(Number(amount) || 0));
  if (value > 10_000_000) throw Object.assign(new Error("Monto de envío inválido."), { status: 400, code: "invalid_shipping" });
  const sql = getSql();
  const rows = await sql`
    UPDATE orders SET
      total = total - COALESCE(shipping_cost, 0) + ${value},
      shipping_cost = ${value},
      shipping = jsonb_set(COALESCE(shipping, '{}'::jsonb), '{manualShipping}', 'true'::jsonb)
    WHERE id = ${String(orderId)} AND COALESCE(payment_method, 'whatsapp') <> 'mercadopago'
    RETURNING id, total, shipping_cost, shipping
  `;
  if (!rows.length) throw Object.assign(new Error("No se encontró el pedido (o fue pagado con Mercado Pago)."), { status: 404, code: "order_not_found" });
  return { id: rows[0].id, total: Number(rows[0].total), shippingCost: Number(rows[0].shipping_cost), shipping: rows[0].shipping };
}

// ===== "Pasar a Ventas": el pedido de la web queda en cola para que el sistema del local lo cargue como venta =====
export async function setOrderPosQueue(orderId, queued) {
  const sql = getSql();
  const rows = queued
    ? await sql`UPDATE orders SET shipping = jsonb_set(COALESCE(shipping, '{}'::jsonb) - 'posImportedAt', '{posQueuedAt}', to_jsonb(${new Date().toISOString()}::text))
                WHERE id = ${String(orderId)} RETURNING id, shipping`
    : await sql`UPDATE orders SET shipping = COALESCE(shipping, '{}'::jsonb) - 'posQueuedAt' - 'posImportedAt' WHERE id = ${String(orderId)} RETURNING id, shipping`;
  if (!rows.length) throw Object.assign(new Error("No se encontró el pedido."), { status: 404, code: "order_not_found" });
  return { id: rows[0].id, shipping: rows[0].shipping };
}

function normLabel(s) {
  return String(s ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, "").replace(/gramos?|grs?\b/g, "g").replace(/kilos?|kgs?/g, "kg");
}

// Pedidos en cola para el sistema, con cada producto ya buscado en la lista del local (system_items)
export async function listPosQueue() {
  const sql = getSql();
  const rows = await sql`
    SELECT id, order_number, customer_name, customer_phone, subtotal, total, shipping, shipping_cost, payment_method, created_at
    FROM orders
    WHERE shipping ? 'posQueuedAt' AND NOT (shipping ? 'posImportedAt')
    ORDER BY created_at ASC
    LIMIT 10
  `;
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const itemRows = await sql`
    SELECT order_id, product_id, product_name, presentation_label, unit_price, quantity
    FROM order_items WHERE order_id = ANY(${ids}) ORDER BY id ASC
  `;
  const pids = [...new Set(itemRows.map((r) => r.product_id).filter(Boolean))];
  let sys = [], prods = [];
  if (pids.length) {
    sys = await sql`SELECT id, nombre, product_id, presentation_label, variant_id FROM system_items WHERE product_id = ANY(${pids}) AND NOT ignored`;
    try { prods = await sql`SELECT id, variants FROM products WHERE id = ANY(${pids})`; } catch { prods = []; }
  }
  const variantsOf = Object.fromEntries(prods.map((p) => [p.id, Array.isArray(p.variants) ? p.variants : []]));
  const resolve = (it) => {
    const cands = sys.filter((s) => s.product_id === it.product_id);
    if (!cands.length) return null;
    // sabor: el nombre del pedido termina en " — <sabor>"
    const name = String(it.product_name || "");
    const vs = variantsOf[it.product_id] || [];
    const v = vs.find((x) => x && x.label && name.endsWith(" — " + x.label));
    const pres = normLabel(it.presentation_label);
    const score = (s) => (v ? (s.variant_id === v.id ? 4 : s.variant_id ? -9 : 1) : (s.variant_id ? 0 : 1)) + (pres && normLabel(s.presentation_label) === pres ? 4 : (!s.presentation_label ? 1 : -2));
    const best = cands.slice().sort((a, b) => score(b) - score(a))[0];
    return score(best) > 0 ? best : null;
  };
  return rows.map((r) => ({
    id: r.id,
    orderNumber: r.order_number ? Number(r.order_number) : null,
    customerName: r.customer_name,
    customerPhone: r.customer_phone,
    subtotal: Number(r.subtotal),
    total: Number(r.total),
    shippingCost: Number(r.shipping_cost || 0),
    payment: (r.shipping && r.shipping.payment) || null,
    paymentMethod: r.payment_method || "whatsapp",
    createdAt: r.created_at,
    items: itemRows.filter((i) => i.order_id === r.id).map((i) => {
      const s = resolve(i);
      return { name: i.product_name, presentation: i.presentation_label, quantity: Number(i.quantity), unitPrice: Number(i.unit_price), systemItemId: s ? s.id : null, systemNombre: s ? s.nombre : null };
    }),
  }));
}

// Una sola PC se queda con el pedido: si ya lo cargó otra, devuelve false
export async function claimPosQueued(orderId) {
  const sql = getSql();
  const rows = await sql`
    UPDATE orders SET shipping = jsonb_set(shipping, '{posImportedAt}', to_jsonb(${new Date().toISOString()}::text))
    WHERE id = ${String(orderId)} AND shipping ? 'posQueuedAt' AND NOT (shipping ? 'posImportedAt')
    RETURNING id
  `;
  return rows.length > 0;
}

// "Cobrado y entregado": se marca con fecha dentro de los datos del pedido (no cambia el estado del pago)
export async function setOrderDone(orderId, done) {
  const sql = getSql();
  const rows = done
    ? await sql`UPDATE orders SET shipping = jsonb_set(COALESCE(shipping, '{}'::jsonb), '{completedAt}', to_jsonb(${new Date().toISOString()}::text))
                WHERE id = ${String(orderId)} RETURNING id, shipping`
    : await sql`UPDATE orders SET shipping = COALESCE(shipping, '{}'::jsonb) - 'completedAt' WHERE id = ${String(orderId)} RETURNING id, shipping`;
  if (!rows.length) throw Object.assign(new Error("No se encontró el pedido."), { status: 404, code: "order_not_found" });
  return { id: rows[0].id, shipping: rows[0].shipping };
}
