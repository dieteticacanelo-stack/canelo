import { getAdminToken } from "./adminAuth";

export async function createOrder({ customerName, customerPhone, customer, items }) {
  const response = await fetch("/api/orders", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ customerName, customerPhone, customer, items }),
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(payload?.error?.message || "No se pudo registrar el pedido.");
    error.code = payload?.error?.code || "order_create_failed";
    throw error;
  }

  return payload.order;
}

export async function fetchOrders({ limit = 50 } = {}) {
  const token = getAdminToken();
  const response = await fetch(`/api/orders?limit=${limit}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(payload?.error?.message || "No se pudieron cargar los pedidos.");
    error.status = response.status;
    throw error;
  }

  return payload.orders ?? [];
}

export async function saveOrderShipping(orderId, shippingCost) {
  const token = getAdminToken();
  const response = await fetch(`/api/orders/${encodeURIComponent(orderId)}/shipping`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ shippingCost }),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.error?.message || "No se pudo guardar el envío.");
  return payload.order;
}

export async function saveOrderDone(orderId, done) {
  const token = getAdminToken();
  const response = await fetch(`/api/orders/${encodeURIComponent(orderId)}/done`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ done }),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.error?.message || "No se pudo guardar.");
  return payload.order;
}

// "Pasar a Ventas": deja el pedido en cola para que el sistema del local lo cargue como venta
export async function saveOrderToPos(orderId, queued = true) {
  const token = getAdminToken();
  const response = await fetch(`/api/orders/${encodeURIComponent(orderId)}/to-pos`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ queued }),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.error?.message || "No se pudo pasar a Ventas.");
  return payload.order;
}
