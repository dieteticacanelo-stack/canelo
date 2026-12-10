import { cartItemPromoLabel, itemHasCartDiscount } from "./cartItemPricing";

const CURRENCY_FORMATTER = new Intl.NumberFormat("es-AR", {
  style: "currency",
  currency: "ARS",
  maximumFractionDigits: 0,
});

/**
 * Símbolos del plano BMP. Los emoji pictográficos (U+1Fxxx) se corrompen en
 * wa.me, api.whatsapp.com y a menudo en WhatsApp Web al prefijar el mensaje.
 */
const SYMBOL = {
  greenHeart: "\u2665",
  pointRight: "\u2192",
};

export function formatPrice(value) {
  return CURRENCY_FORMATTER.formatToParts(value)
    .filter((part) => !(part.type === "literal" && part.value.trim() === ""))
    .map((part) => part.value)
    .join("");
}

export function encodeWhatsAppText(text) {
  const bytes = new TextEncoder().encode(text);
  return Array.from(bytes, (byte) => `%${byte.toString(16).toUpperCase().padStart(2, "0")}`).join("");
}

export function formatCartLine(item) {
  const lineTotal = item.unitPrice * item.quantity;
  const condition = item.offerCondition ? ` - ${item.offerCondition.toLowerCase()}` : "";
  const promoSuffix = itemHasCartDiscount(item) ? ` (${cartItemPromoLabel(item)}${condition})` : "";

  return `${item.name} (${item.presentation}) x${item.quantity} ${SYMBOL.pointRight} ${formatPrice(lineTotal)}${promoSuffix}`;
}

export function buildWhatsAppMessage({ customer = {}, customerName, customerPhone, items, totals }) {
  const productLines = items.map((item) => formatCartLine(item));
  const c = { name: customerName, ...customer };
  const shippingCost = Number(c.shippingCost) || 0;
  const total = Number(c.total) || totals.total;
  const lines = [
    `¡Hola! Les mando el pedido que armé en la web de Canelo ${SYMBOL.greenHeart}:`,
    "",
    productLines.join("\n\n"),
    "",
    `Subtotal: ${formatPrice(totals.total)}`,
  ];
  if (c.method === "delivery" && c.shippingCoordinate) {
    lines.push("Envío: a coordinar por WhatsApp");
  } else if (c.method === "delivery") {
    lines.push(`Envío: ${shippingCost ? formatPrice(shippingCost) : "Gratis"}${c.shippingLabel ? ` (${c.shippingLabel.replace("Envío a domicilio · ", "")})` : ""}`);
  } else if (c.method === "pickup") {
    lines.push("Retiro en el local");
  }
  if (Number(c.paymentDiscount) > 0) lines.push(`Descuento ${c.paymentPromo || "por medio de pago"}: -${formatPrice(Number(c.paymentDiscount))}`);
  if (Number(c.paymentSurcharge) > 0) lines.push(`Recargo ${c.paymentSurchargePct}% (${String(c.paymentLabel || "").toLowerCase()}): +${formatPrice(Number(c.paymentSurcharge))}`);
  lines.push(`${c.method === "delivery" && c.shippingCoordinate ? "Total (sin envío)" : "Total"}: ${formatPrice(total)}`, "", `Pago: ${c.paymentLabel || "efectivo o transferencia"}`, "", "Mis datos:");
  lines.push(`Nombre: ${c.name || "Sin nombre"}`);
  if (c.phone || customerPhone) lines.push(`Teléfono: ${c.phone || customerPhone}`);
  if (c.method === "delivery") {
    if (c.dni) lines.push(`DNI: ${c.dni}`);
    lines.push(`Dirección: ${[c.street, c.apartment].filter(Boolean).join(", ")}`);
    lines.push(`${c.city || ""} (${c.postalCode || ""}), ${c.province || ""}`);
  }
  if (c.notes) lines.push(`Notas: ${c.notes}`);
  lines.push("", "¡Avísenme cómo seguimos!");
  return lines.join("\n");
}

export function isMobileWhatsAppClient() {
  if (typeof navigator === "undefined") return false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
}

export function resolveWhatsAppClient(client = "auto") {
  if (client === "mobile" || client === "desktop") return client;
  return isMobileWhatsAppClient() ? "mobile" : "desktop";
}

export function buildWhatsAppLink({ phoneNumber, message, client = "auto" }) {
  const normalizedPhone = phoneNumber.replace(/\D/g, "");
  const encodedText = encodeWhatsAppText(message);

  if (resolveWhatsAppClient(client) === "mobile") {
    return `whatsapp://send?phone=${normalizedPhone}&text=${encodedText}`;
  }

  return `https://web.whatsapp.com/send?phone=${normalizedPhone}&text=${encodedText}`;
}

export function openWhatsAppLink(params) {
  const url = buildWhatsAppLink(params);
  const isMobile = resolveWhatsAppClient(params.client ?? "auto") === "mobile";

  if (isMobile) {
    window.location.assign(url);
    return;
  }

  window.open(url, "_blank", "noopener,noreferrer");
}
