import { DEFAULT_SHIPPING, sanitizeShipping } from "../../shared/shipping.mjs";
import { sanitizeRecargos, vigentes } from "../../shared/paymentPromos.mjs";

export async function fetchCheckoutConfig() {
  try {
    const response = await fetch("/api/checkout/config");
    if (!response.ok) return null;
    const payload = await response.json();
    return {
      shipping: sanitizeShipping(payload.shipping ?? DEFAULT_SHIPPING),
      mpEnabled: Boolean(payload.mpEnabled),
      promos: vigentes(payload.promos ?? []),
      recargos: sanitizeRecargos(payload.recargos ?? {}),
    };
  } catch {
    return null;
  }
}

export async function startMercadoPagoCheckout({ customer, items }) {
  const response = await fetch("/api/checkout/mercadopago", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      customer,
      items: items.map((item) => ({
        // los sabores se guardan en el carrito con el id del sabor y el de la línea aparte
        productId: item.lineId ?? item.productId,
        variantId: item.lineId ? item.productId : null,
        presentation: item.presentation,
        name: item.name,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
      })),
    }),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.checkoutUrl) {
    throw new Error(payload?.error?.message || "No se pudo abrir Mercado Pago.");
  }
  return payload;
}
