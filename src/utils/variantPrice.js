// Precio propio de un sabor (para las granolas y demás "líneas de sabores").
// variant.prices = { "350gr": 7000, "1kg": 17500 } — si un tamaño no tiene precio propio,
// se usa el precio general del producto para ese tamaño.

export function sanitizeVariantPrices(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out = {};
  for (const [label, value] of Object.entries(raw)) {
    const key = String(label ?? "").trim();
    const price = Math.round(Number(String(value ?? "").replace(/\./g, "").replace(",", ".")));
    if (key && Number.isFinite(price) && price > 0) out[key] = price;
  }
  return Object.keys(out).length ? out : undefined;
}

export function variantPriceFor(variant, presentationLabel) {
  const price = variant?.prices?.[presentationLabel];
  return Number.isFinite(price) && price > 0 ? price : null;
}

// Devuelve el tamaño con el precio del sabor (si tiene uno propio); si no, el mismo tamaño.
export function presentationForVariant(presentation, variant) {
  if (!presentation) return presentation;
  const own = variantPriceFor(variant, presentation.label);
  if (own === null || own === presentation.price) return presentation;
  return { ...presentation, price: own };
}

// "desde $X" para la tarjeta: el precio más bajo entre los sabores de ese tamaño
export function hasVariantPrices(variants) {
  return (variants ?? []).some((v) => v?.prices && Object.keys(v.prices).length);
}
