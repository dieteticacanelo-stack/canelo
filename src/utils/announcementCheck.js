// Revisa que los textos de la barra de novedades digan lo mismo que cobra la tienda:
// envío gratis por zona, descuentos por medio de pago (con mínimo), cuotas / Mercado Pago.
import { mediosTexto } from "../../shared/paymentPromos.mjs";
import { formatPrice } from "./whatsapp";

const norm = (v) =>
  String(v ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

// "$100.000" · "+ $50.000" · "100000" · "100 mil" · "90k"
export function amountsIn(text) {
  const t = norm(text);
  const out = [];
  for (const m of t.matchAll(/(\d{1,3}(?:[.,]\d{3})+|\d{4,})/g)) out.push(Number(m[1].replace(/[.,]/g, "")));
  for (const m of t.matchAll(/(\d{1,4})\s*(mil\b|k\b)/g)) out.push(Number(m[1]) * 1000);
  return out.filter((n) => n >= 1000);
}

function percentIn(text) {
  const m = String(text).match(/(\d{1,2}(?:[.,]\d)?)\s*%|%\s*(\d{1,2}(?:[.,]\d)?)/);
  if (!m) return null;
  return Number(String(m[1] ?? m[2]).replace(",", "."));
}

const MEDIO_WORDS = {
  efectivo: ["efectivo", "contado"],
  transferencia: ["transferencia", "transf"],
  qr: ["qr", "mercado pago qr"],
  debito: ["debito"],
  credito: ["credito"],
};

function zoneFor(text, zones) {
  const t = norm(text);
  const enabled = zones.filter((z) => z.enabled !== false);
  const named = enabled.find((z) => !z.provinces?.length && t.includes(norm(z.name)));
  if (named) return named;
  const byCp = enabled.find((z) => z.postalCodes && String(z.postalCodes).split(/[,\s]+/).some((cp) => cp && t.includes(cp)));
  if (byCp) return byCp;
  if (/provincia|cordoba/.test(t)) {
    const prov = enabled.find((z) => z.provinces?.some((p) => norm(p) === "cordoba"));
    if (prov) return prov;
  }
  if (/pais|argentina|todo el/.test(t)) return enabled.find((z) => z.provinces?.includes("*")) ?? null;
  return null;
}

function zoneText(zone) {
  if (zone.provinces?.includes("*")) return "todo el país";
  if (zone.provinces?.some((p) => norm(p) === "cordoba")) return "la provincia de Córdoba";
  return zone.name;
}

function promoSuggestion(promo) {
  const medios = mediosTexto(promo.medios);
  const base = medios === "cualquier medio de pago" ? `${promo.pct}% OFF en toda la tienda` : `${promo.pct}% OFF pagando con ${medios}`;
  return promo.minMonto > 0 ? `${base} (desde ${formatPrice(promo.minMonto)})` : base;
}

export function checkAnnouncement(text, { shipping = {}, promos = [], mpEnabled = false } = {}) {
  const t = norm(text);
  const problems = [];
  let suggestion = null;
  const zones = shipping.zones ?? [];

  if (/envio gratis|envios gratis|gratis el envio/.test(t)) {
    const amounts = amountsIn(text);
    const zone = zoneFor(text, zones);
    const free = zone ? Number(zone.freeFrom) || 0 : 0;
    if (zone && !free) {
      problems.push(`${zone.name} no tiene envío gratis en la tienda.`);
    } else if (zone && amounts.length && !amounts.includes(free)) {
      problems.push(`En el carrito, ${zoneText(zone)} tiene envío gratis desde ${formatPrice(free)}.`);
      suggestion = `Envío gratis en ${zoneText(zone)} desde ${formatPrice(free)}`;
    } else if (!zone && amounts.length) {
      const frees = zones.filter((z) => z.enabled !== false && Number(z.freeFrom) > 0);
      if (!frees.some((z) => amounts.includes(Number(z.freeFrom)))) {
        problems.push(
          `Ninguna zona tiene envío gratis desde ${formatPrice(amounts[0])}. ` +
            frees.map((z) => `${z.name}: desde ${formatPrice(z.freeFrom)}`).join(" · ")
        );
      }
    }
  }

  const pct = percentIn(text);
  if (pct != null) {
    const match = promos.find((p) => Number(p.pct) === pct);
    if (!match) {
      if (promos.length) {
        problems.push(
          `No hay ninguna promo de ${pct}% activa. Las activas: ${promos.map((p) => `${p.pct}% pagando con ${mediosTexto(p.medios)}`).join(" · ")}.`
        );
        if (promos.length === 1) suggestion = promoSuggestion(promos[0]);
      } else {
        problems.push(`No hay promos de descuento por medio de pago activas (puede estar vencida).`);
      }
    } else {
      const restricted = match.medios?.length && match.medios.length < 5;
      const mentions = (match.medios ?? []).some((id) => (MEDIO_WORDS[id] ?? [id]).some((w) => t.includes(w)));
      if (restricted && !mentions) {
        problems.push(
          `El ${pct}% es solo pagando con ${mediosTexto(match.medios)}${match.minMonto > 0 ? `, en compras desde ${formatPrice(match.minMonto)}` : ""}.`
        );
        suggestion = promoSuggestion(match);
      } else if (match.minMonto > 0 && !amountsIn(text).includes(Number(match.minMonto))) {
        problems.push(`El ${pct}% es en compras desde ${formatPrice(match.minMonto)} y el texto no lo aclara.`);
        suggestion = promoSuggestion(match);
      } else if (/%\s*\d/.test(String(text))) {
        problems.push(`El porcentaje está escrito al revés ("%${pct}").`);
        suggestion = promoSuggestion(match);
      }
    }
  }

  if (/cuota/.test(t) && !mpEnabled) problems.push("La web no cobra con tarjeta (Mercado Pago está apagado), así que no hay cuotas.");
  if (/mercado ?pago/.test(t) && !/qr/.test(t) && !mpEnabled) problems.push("Mercado Pago está apagado en la web.");

  return { ok: problems.length === 0, problems, suggestion };
}

export function checkAnnouncements(announcements, config, dismissed = []) {
  if (!config) return [];
  return (announcements ?? [])
    .map((a, index) => ({ index, icon: a.icon, text: a.text, ...checkAnnouncement(a.text, config) }))
    .map((r) => ({ ...r, dismissed: dismissed.includes(r.text) }));
}
