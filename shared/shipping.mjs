// Envíos por zona (versión sin conexión a Andreani).
// Se usa igual en la página (para mostrar el costo) y en el servidor (para cobrarlo).

export const PROVINCIAS = [
  "Buenos Aires", "CABA", "Catamarca", "Chaco", "Chubut", "Córdoba", "Corrientes", "Entre Ríos",
  "Formosa", "Jujuy", "La Pampa", "La Rioja", "Mendoza", "Misiones", "Neuquén", "Río Negro",
  "Salta", "San Juan", "San Luis", "Santa Cruz", "Santa Fe", "Santiago del Estero",
  "Tierra del Fuego", "Tucumán",
];

// ✏️ Valores iniciales: se cambian desde Gestión → Envíos y pagos.
// Cada zona tiene su "gratis desde" (0 = nunca gratis) y puede tener el precio "a coordinar por WhatsApp".
export const DEFAULT_SHIPPING = {
  freeShippingFrom: 0,
  mpOnline: false,
  pickup: { enabled: true, address: "España 353, Alta Gracia, Córdoba", note: "Te avisamos por WhatsApp cuando esté listo." },
  zones: [
    { id: "alta-gracia", name: "Alta Gracia", postalCodes: "5186", provinces: [], price: 3500, days: "24 a 48 hs", freeFrom: 50000, coordinate: false, enabled: true },
    { id: "cordoba", name: "Provincia de Córdoba", postalCodes: "", provinces: ["Córdoba"], price: 0, days: "", freeFrom: 90000, coordinate: true, enabled: true },
    { id: "resto-pais", name: "Resto del país", postalCodes: "", provinces: ["*"], price: 0, days: "", freeFrom: 0, coordinate: true, enabled: true },
  ],
};

function normKey(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

// "5186, 5187, 5000-5017" → lista de rangos
export function parsePostalCodes(text) {
  return String(text ?? "")
    .split(/[,;\s]+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const m = /^(\d{4})(?:-(\d{4}))?$/.exec(part);
      if (!m) return null;
      const from = Number(m[1]);
      const to = m[2] ? Number(m[2]) : from;
      return [Math.min(from, to), Math.max(from, to)];
    })
    .filter(Boolean);
}

export function normalizePostalCode(value) {
  const digits = String(value ?? "").replace(/\D/g, "");
  // acepta CP nuevo (X5186ABC) o viejo (5186)
  return digits.length >= 4 ? digits.slice(0, 4) : "";
}

export function sanitizeShipping(raw) {
  const base = raw && typeof raw === "object" ? raw : DEFAULT_SHIPPING;
  const num = (v, d = 0) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Math.round(Number(v)) : d);
  return {
    freeShippingFrom: num(base.freeShippingFrom, 0),
    // Cobro online con Mercado Pago: apagado salvo que se prenda a mano en Gestión
    mpOnline: base.mpOnline === true,
    pickup: {
      enabled: base.pickup?.enabled !== false,
      address: String(base.pickup?.address ?? "").slice(0, 200),
      note: String(base.pickup?.note ?? "").slice(0, 300),
    },
    zones: (Array.isArray(base.zones) ? base.zones : [])
      .slice(0, 30)
      .map((z, i) => ({
        id: String(z?.id ?? `zona-${i + 1}`).slice(0, 60),
        name: String(z?.name ?? "").slice(0, 80) || `Zona ${i + 1}`,
        postalCodes: String(z?.postalCodes ?? "").slice(0, 2000),
        provinces: Array.isArray(z?.provinces) ? z.provinces.map(String).slice(0, 30) : [],
        price: num(z?.price, 0),
        days: String(z?.days ?? "").slice(0, 60),
        // antes había un solo "gratis desde" para todas las zonas: si la zona no tiene el suyo, se hereda
        freeFrom: z?.freeFrom !== undefined ? num(z.freeFrom, 0) : z?.freeEligible !== false ? num(base.freeShippingFrom, 0) : 0,
        coordinate: z?.coordinate === true,
        enabled: z?.enabled !== false,
      })),
  };
}

// Busca la zona: primero por código postal, después por provincia, al final la que dice "*" (todo el país)
export function findZone(config, { postalCode, province }) {
  const cp = Number(normalizePostalCode(postalCode));
  const zones = (config?.zones ?? []).filter((z) => z.enabled);
  if (cp) {
    const byCp = zones.find((z) => parsePostalCodes(z.postalCodes).some(([a, b]) => cp >= a && cp <= b));
    if (byCp) return byCp;
  }
  const prov = normKey(province);
  if (prov) {
    const byProv = zones.find((z) => z.provinces.some((p) => normKey(p) === prov));
    if (byProv) return byProv;
  }
  return zones.find((z) => z.provinces.includes("*")) ?? null;
}

// Costo final del envío para un subtotal (en $)
export function quoteShipping(config, { method, postalCode, province, subtotal }) {
  if (method === "pickup") {
    return config?.pickup?.enabled ? { ok: true, cost: 0, label: "Retiro en el local", zone: null, free: true } : { ok: false, reason: "pickup_disabled" };
  }
  const zone = findZone(config, { postalCode, province });
  // Sin zona: el envío se arregla por WhatsApp (el pedido por WhatsApp igual se puede mandar)
  if (!zone) return { ok: false, reason: "no_zone", coordinate: true };
  const free = zone.freeFrom > 0 && subtotal >= zone.freeFrom;
  if (!free && zone.coordinate) return { ok: false, reason: "coordinate", coordinate: true, zone };
  return { ok: true, cost: free ? 0 : zone.price, label: `Envío a domicilio · ${zone.name}`, zone, free, days: zone.days };
}
