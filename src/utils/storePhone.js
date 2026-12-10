// Número de WhatsApp de la tienda (adonde llegan los pedidos).
// Se carga en Gestión → Tienda web → Menú y páginas → "WhatsApp de la tienda".
// Si no está cargado, se usa VITE_WHATSAPP_PHONE de Vercel.

// Lleva un número argentino al formato que usa WhatsApp: 549 + característica + número
export function normalizeArPhone(value) {
  let d = String(value ?? "").replace(/\D/g, "");
  if (!d) return "";
  d = d.replace(/^00/, "");
  if (d.startsWith("54")) {
    d = d.slice(2);
    if (d.startsWith("9")) d = d.slice(1);
  }
  d = d.replace(/^0/, "");
  // celular viejo con 15: 3547 15 123456 → 3547 123456
  if (d.length === 12 && /^\d{2,4}15/.test(d)) {
    for (const len of [4, 3, 2]) {
      if (d.slice(len, len + 2) === "15") {
        d = d.slice(0, len) + d.slice(len + 2);
        break;
      }
    }
  }
  return d.length === 10 ? `549${d}` : "";
}

export function storePhone(site) {
  return normalizeArPhone(site?.legal?.whatsapp) || normalizeArPhone(import.meta.env?.VITE_WHATSAPP_PHONE) || "";
}
