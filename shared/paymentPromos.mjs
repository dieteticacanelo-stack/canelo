// Promociones por medio de pago que manda el sistema del local (ej.: 5% pagando en efectivo o transferencia).
// Se usan igual en el servidor (para guardarlas) y en el carrito (para mostrar el total con descuento).

export const MEDIOS_PAGO = [
  { id: "efectivo", label: "Efectivo", icon: "💵" },
  { id: "transferencia", label: "Transferencia", icon: "🏦" },
  { id: "qr", label: "QR", icon: "📱" },
  { id: "debito", label: "Débito", icon: "💳" },
  { id: "credito", label: "Crédito", icon: "💳" },
];
const IDS = MEDIOS_PAGO.map((m) => m.id);
const LEGACY = { efectivo: ["efectivo"], posnet: ["debito", "credito"], digital: ["transferencia", "qr"], ambos: [] };
// "$40.000" / "40000" / "40.000,50" → 40000
function parseMonto(v) {
  const t = String(v ?? "").replace(/[^\d,.-]/g, "");
  if (!t) return 0;
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : /\.\d{3}(\.|$)/.test(t) ? t.replace(/\./g, "") : t);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}
const isDate = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

export function sanitizePaymentPromos(raw) {
  return (Array.isArray(raw) ? raw : [])
    .map((p) => {
      const pct = Number(String(p?.pct ?? "").replace(",", "."));
      const medios = Array.isArray(p?.medios) ? p.medios : LEGACY[p?.aplica] ?? [];
      return {
        id: String(p?.id ?? "").slice(0, 60),
        nombre: String(p?.nombre ?? "").trim().slice(0, 60),
        pct: Number.isFinite(pct) ? Math.round(pct * 100) / 100 : 0,
        desde: isDate(p?.desde) ? p.desde : "",
        hasta: isDate(p?.hasta) ? p.hasta : "",
        medios: [...new Set(medios.map(String))].filter((m) => IDS.includes(m)),
        minMonto: parseMonto(p?.minMonto),
      };
    })
    .filter((p) => p.pct > 0 && p.pct <= 100 && p.desde && p.hasta && p.desde <= p.hasta)
    .slice(0, 20);
}

// Fecha de hoy en Argentina (YYYY-MM-DD)
export function todayAR(now = new Date()) {
  return new Date(now.getTime() - 3 * 3600000).toISOString().slice(0, 10);
}

export function vigentes(promos, now = new Date()) {
  const hoy = todayAR(now);
  return sanitizePaymentPromos(promos).filter((p) => p.desde <= hoy && hoy <= p.hasta);
}

// La mejor promo para un medio de pago (la de mayor %), o null
export function promoParaMedio(promos, medio, subtotal = Infinity) {
  let best = null;
  for (const p of promos ?? []) {
    if (p.medios.length && !p.medios.includes(medio)) continue;
    if ((p.minMonto || 0) > subtotal) continue;
    if (!best || p.pct > best.pct) best = p;
  }
  return best;
}

export function mediosTexto(medios) {
  const ids = medios?.length ? medios : IDS;
  const names = ids.map((id) => (id === "qr" ? "QR" : MEDIOS_PAGO.find((m) => m.id === id)?.label.toLowerCase() ?? id));
  if (names.length >= IDS.length) return "cualquier medio de pago";
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} o ${names.at(-1)}` : names[0];
}

export function descuentoPromo(subtotal, promo) {
  return promo ? Math.round((subtotal * promo.pct) / 100) : 0;
}

// Recargo % por medio de pago (Ventas → Promociones y recargos). Se suma después del descuento.
export function sanitizeRecargos(raw) {
  const out = {};
  for (const id of ["debito", "credito", "transferencia", "qr"]) {
    const n = Number(String(raw?.[id] ?? "").replace(",", "."));
    if (Number.isFinite(n) && n > 0) out[id] = Math.min(Math.round(n * 100) / 100, 100);
  }
  return out;
}

export function recargoMonto(base, pct) {
  return pct > 0 ? Math.round((base * pct) / 100) : 0;
}
