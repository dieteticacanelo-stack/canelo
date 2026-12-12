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

// Mensaje del pedido: saludo + número y fecha + ticket alineado + datos del cliente + despedida.
// El saludo, la despedida y los emojis se editan desde Gestión → Tienda web → "Mensaje del pedido".
export const DEFAULT_ORDER_MESSAGE = {
  greeting: "¡Hola! Les mando el pedido que armé en la web de Canelo 🧡:",
  closing: "¡Gracias! Les escribo para confirmar 🙌",
  emojis: true,
};

export function sanitizeOrderMessage(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const text = (v, fallback) => (typeof v === "string" ? v.slice(0, 300) : fallback);
  return {
    greeting: text(r.greeting, DEFAULT_ORDER_MESSAGE.greeting),
    closing: text(r.closing, DEFAULT_ORDER_MESSAGE.closing),
    emojis: r.emojis !== false,
  };
}

const TICKET = { qty: 3, name: 18, amount: 11 };
const TICKET_WIDTH = TICKET.qty + TICKET.name + TICKET.amount;
const SHORT_PAY = { efectivo: "efectivo", transferencia: "transf.", qr: "QR", "débito": "débito", "crédito": "crédito" };

function fit(text, max) {
  const t = String(text ?? "").replace(/\s+/g, " ").trim();
  return t.length <= max ? t : `${t.slice(0, max - 1).trimEnd()}.`;
}

// Nombre del producto partido en renglones de 18 letras (sin cortar palabras) para que el ticket no se corra.
export function ticketItemLines(item) {
  const pres = String(item.presentation ?? "").replace(/\s+/g, "").trim();
  const words = `${String(item.name ?? "").trim()} ${pres}`.split(/\s+/).filter(Boolean);
  const lines = [];
  let current = "";
  for (const raw of words) {
    const word = fit(raw, TICKET.name);
    if (!current) current = word;
    else if (`${current} ${word}`.length <= TICKET.name) current = `${current} ${word}`;
    else {
      lines.push(current);
      current = word;
    }
  }
  lines.push(current);
  return lines.slice(0, 3);
}

const ticketRow = (left, right) => `${left.padEnd(TICKET.qty + TICKET.name)}${String(right).padStart(TICKET.amount)}`;
const ticketTotalRow = (label, value) => ticketRow(`${" ".repeat(TICKET.qty)}${fit(label, TICKET.name)}`, value);

export function formatOrderDate(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("es-AR", {
      timeZone: "America/Argentina/Cordoba",
      weekday: "short",
      day: "2-digit",
      month: "2-digit",
      hour: "numeric",
      minute: "2-digit",
      hour12: false,
    })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  );
  const wd = String(parts.weekday ?? "").replace(".", "");
  return `${wd.charAt(0).toUpperCase()}${wd.slice(1)} ${parts.day}/${parts.month} · ${Number(parts.hour) % 24}:${parts.minute}`;
}

function storeAddressShort(address) {
  return String(address || "España 353, Alta Gracia, Córdoba").replace(/,\s*C[óo]rdoba\s*$/i, "").trim();
}

export function buildWhatsAppMessage({
  customer = {},
  customerName,
  customerPhone,
  items,
  totals,
  orderNumber = null,
  date = new Date(),
  config,
  storeAddress = "",
}) {
  const cfg = sanitizeOrderMessage(config);
  const e = (icon) => (cfg.emojis ? `${icon} ` : "");
  const c = { name: customerName, ...customer };
  const shippingCost = Number(c.shippingCost) || 0;
  const total = Number(c.total) || totals.total;
  const coordinate = c.method === "delivery" && c.shippingCoordinate;
  const payKey = String(c.paymentLabel || "").toLowerCase();
  const payShort = SHORT_PAY[payKey] ?? payKey;

  const ticket = ["-".repeat(TICKET_WIDTH)];
  for (const item of items) {
    const nameLines = ticketItemLines(item);
    nameLines.forEach((text, i) => {
      const prefix = i === 0 ? `${String(item.quantity).padStart(2)} ` : " ".repeat(TICKET.qty);
      const isLast = i === nameLines.length - 1;
      ticket.push(isLast ? ticketRow(`${prefix}${text}`, formatPrice(item.unitPrice * item.quantity)) : `${prefix}${text}`);
    });
    if (itemHasCartDiscount(item)) ticket.push(`${" ".repeat(TICKET.qty)}${fit(cartItemPromoLabel(item), TICKET.name)}`);
  }
  ticket.push("-".repeat(TICKET_WIDTH));
  ticket.push(ticketTotalRow("Subtotal", formatPrice(totals.total)));
  if (Number(c.paymentDiscount) > 0) {
    const pct = String(c.paymentPromo || "").match(/^(\d+(?:[.,]\d+)?)%/)?.[1];
    ticket.push(ticketTotalRow(`Desc.${pct ? ` ${pct}%` : ""} ${payShort}`.trim(), `-${formatPrice(Number(c.paymentDiscount))}`));
  }
  if (Number(c.paymentSurcharge) > 0) {
    ticket.push(ticketTotalRow(`Rec. ${c.paymentSurchargePct}% ${payShort}`, `+${formatPrice(Number(c.paymentSurcharge))}`));
  }
  if (coordinate) ticket.push(ticketTotalRow("Envío", "a coordinar"));
  else if (c.method === "delivery") ticket.push(ticketTotalRow("Envío", shippingCost ? formatPrice(shippingCost) : "Gratis"));
  else if (c.method === "pickup") ticket.push(ticketTotalRow("Retiro en local", "Gratis"));
  ticket.push("=".repeat(TICKET_WIDTH));
  ticket.push(ticketTotalRow(coordinate ? "TOTAL s/envío" : "TOTAL", formatPrice(total)));
  ticket.push("=".repeat(TICKET_WIDTH));

  const lines = [];
  if (cfg.greeting.trim()) lines.push(cfg.greeting.trim(), "");
  lines.push(`${e("🛒")}*Pedido web${orderNumber ? ` #${orderNumber}` : ""} · Canelo*`);
  lines.push(`_${formatOrderDate(date)}_`);
  lines.push(`\`\`\`${ticket.join("\n")}\`\`\``);
  lines.push("");
  lines.push(`${e("💳")}*Pago:* ${payKey || "efectivo o transferencia"}`);
  lines.push(`${e("👤")}*Cliente:* ${c.name || "Sin nombre"}`);
  const phone = c.phone || customerPhone;
  if (phone) lines.push(cfg.emojis ? `📞 ${phone}` : `*Teléfono:* ${phone}`);
  if (c.method === "delivery") {
    if (c.dni) lines.push(`${e("🆔")}*DNI:* ${c.dni}`);
    const street = [c.street, c.apartment].filter(Boolean).join(", ");
    const place = [c.city, c.postalCode ? `(${c.postalCode})` : ""].filter(Boolean).join(" ");
    const province = c.province && !/^c[óo]rdoba$/i.test(String(c.city || "")) ? c.province : "";
    lines.push(`${e("🚚")}*Envío a:* ${[street, place, province].filter(Boolean).join(", ")}`);
  } else {
    lines.push(`${e("📍")}*Retira en:* ${storeAddressShort(storeAddress)}`);
  }
  if (c.notes) lines.push(`${e("📝")}*Notas:* ${c.notes}`);
  if (cfg.closing.trim()) lines.push("", cfg.closing.trim());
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

// En compu: abrimos la pestaña en el mismo clic (si no, el navegador la bloquea) y después le cargamos WhatsApp.
export function prepareWhatsAppWindow(client = "auto") {
  if (typeof window === "undefined" || resolveWhatsAppClient(client) === "mobile") return null;
  try {
    return window.open("about:blank", "_blank");
  } catch {
    return null;
  }
}

export function openWhatsAppLink(params) {
  const url = buildWhatsAppLink(params);
  const isMobile = resolveWhatsAppClient(params.client ?? "auto") === "mobile";
  const target = params.targetWindow;
  if (target && !target.closed) {
    try {
      target.opener = null;
      target.location.href = url;
      return;
    } catch {
      // seguimos con la forma de siempre
    }
  }

  if (isMobile) {
    window.location.assign(url);
    return;
  }

  window.open(url, "_blank", "noopener,noreferrer");
}
