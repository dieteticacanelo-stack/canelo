// Aplica al catálogo lo que manda el sistema del local:
// - visible solo lo que está "En venta" (NP activado)
// - sin stock por tamaño / sabor
// - "¡Últimas N unidades!"
// - cartel NUEVO
// - ofertas por producto con medios de pago
//
// Los productos de la web que NO están vinculados con el sistema se muestran como siempre.

export const LOW_STOCK_THRESHOLD = 2;

// "¡Últimas unidades!" se muestra solo en lo que se vende por unidad. En los fraccionados
// (varios tamaños por peso o volumen: 250gr / 500gr / 1kg) cada tamaño tiene pocas bolsas armadas
// pero hay más a granel, así que el cartel confunde. El tope del carrito se mantiene igual.
const WEIGHT_LABEL = /^\s*[\d.,]+\s*(g|gr|grs|kg|kgs|cc|ml|l|lt|lts|lb|lbs)\.?\s*$/i;
const BULK_KILO = /^\s*1\s*kg\.?\s*$/i; // lo que se vende "x 1kg" sale del granel
export function isSoldByWeight(product) {
  const labels = (product?.presentations ?? []).map((p) => String(p?.label ?? ""));
  return labels.filter((l) => WEIGHT_LABEL.test(l)).length >= 2 || labels.some((l) => BULK_KILO.test(l));
}

const MEDIO_LABELS = {
  efectivo: "efectivo",
  transferencia: "transferencia",
  qr: "QR",
  debito: "débito",
  credito: "crédito",
};

export function describeMedios(medios) {
  if (!Array.isArray(medios) || medios.length === 0) return "Con todos los medios de pago";
  const has = (m) => medios.includes(m);
  const parts = [];
  if (has("efectivo")) parts.push("efectivo");
  if (has("transferencia") && has("qr")) parts.push("transferencia/QR");
  else {
    if (has("transferencia")) parts.push("transferencia");
    if (has("qr")) parts.push("QR");
  }
  if (has("debito") && has("credito")) parts.push("tarjeta");
  else {
    if (has("debito")) parts.push("débito");
    if (has("credito")) parts.push("crédito");
  }
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} o ${parts.at(-1)}` : parts[0];
  return `Pagando con ${list}`;
}

export function mediosIcon(medios) {
  if (!Array.isArray(medios) || medios.length === 0) return "💳";
  if (medios.every((m) => m === "efectivo" || m === "transferencia" || m === "qr")) return "💵";
  return "💳";
}

export { MEDIO_LABELS };

function formatMoney(value) {
  return `$${Math.round(value).toLocaleString("es-AR")}`;
}

function formatPct(value) {
  return `${Number(value).toLocaleString("es-AR", { maximumFractionDigits: 2 })}%`;
}

function mediosSuffix(medios) {
  const text = describeMedios(medios);
  return text.startsWith("Con todos") ? "" : ` · ${text.replace("Pagando con ", "con ")}`;
}

function minMontoSuffix(oferta) {
  return oferta.minMonto > 0 ? ` · superando ${formatMoney(oferta.minMonto)}` : "";
}

// Texto para ofertas que no cambian el precio de 1 unidad (escalones, monto mínimo, cuotas)
export function describeOfertaExtra(oferta) {
  if (oferta.tipo === "cuotas") {
    const base = `${oferta.cuotas} cuotas ${oferta.recargo > 0 ? `con ${formatPct(oferta.recargo)} de recargo` : "sin interés"}`;
    return { icon: "💳", text: base + mediosSuffix(oferta.medios) + minMontoSuffix(oferta), badge: `${oferta.cuotas} CUOTAS` };
  }
  if (oferta.tipo === "desc") {
    const esc = oferta.escalones ?? [];
    const last = esc.length - 1;
    const parts = esc
      .map((v, i) => {
        if (!(v > 0)) return null;
        const which = i === last && esc.length > 1 ? `desde la ${i + 1}ª unidad` : esc.length > 1 ? `${i + 1}ª unidad` : "";
        return `${which ? `${which} ` : ""}${formatPct(v)} OFF`.trim();
      })
      .filter(Boolean);
    const firstPaid = esc.findIndex((v) => v > 0);
    const badge = esc.length > 1 && firstPaid > 0 ? `${firstPaid + 1}ª AL ${formatPct(esc[firstPaid])}` : "PROMO";
    return {
      icon: mediosIcon(oferta.medios),
      text: parts.join(", ") + mediosSuffix(oferta.medios) + minMontoSuffix(oferta),
      badge,
    };
  }
  if (oferta.tipo === "monto") {
    return { icon: mediosIcon(oferta.medios), text: `${formatMoney(oferta.monto)} OFF` + mediosSuffix(oferta.medios), badge: "PROMO" };
  }
  return null;
}

// ¿La oferta cambia directamente el precio de 1 unidad?
function isPriceOffer(oferta) {
  if (oferta.minMonto > 0) return false;
  if (oferta.tipo === "monto") return oferta.monto > 0;
  return oferta.tipo === "desc" && oferta.escalones?.length === 1 && oferta.escalones[0] > 0;
}

function offersToPresentationFields(ofertas, price) {
  if (!ofertas?.length) return {};
  const fields = {};
  const priceOffer = ofertas.find(isPriceOffer);
  if (priceOffer) {
    const condition = { offerCondition: describeMedios(priceOffer.medios), offerIcon: mediosIcon(priceOffer.medios) };
    if (priceOffer.tipo === "monto") {
      const amount = Math.round(priceOffer.monto);
      if (amount > 0 && amount < price) Object.assign(fields, condition, { discountAmount: amount, discountPercent: undefined });
    } else {
      const pct = Math.round(priceOffer.escalones[0]);
      if (pct >= 1 && pct <= 99) Object.assign(fields, condition, { discountPercent: pct });
    }
  }
  const extras = ofertas
    .filter((o) => o !== priceOffer)
    .map(describeOfertaExtra)
    .filter(Boolean);
  if (extras.length) {
    fields.offerExtras = extras.map(({ icon, text }) => ({ icon, text }));
    if (!fields.discountPercent && !fields.discountAmount) fields.extraBadge = extras[0].badge;
  }
  return fields;
}

function collectOffers(states) {
  const seen = new Set();
  const out = [];
  for (const s of states) {
    for (const o of s.ofertas ?? []) {
      const key = JSON.stringify(o);
      if (!seen.has(key)) {
        seen.add(key);
        out.push(o);
      }
    }
  }
  return out;
}

// byOrder: producto "por encargo" — se puede pedir aunque el sistema tenga stock 0 (y sin tope de cantidad)
function aggregate(states, byOrder = false) {
  const visibleStates = states.filter((s) => s.visible);
  if (!visibleStates.length) return { visible: false };
  if (byOrder) {
    return { stockMax: 0, visible: true, outOfStock: false, lowStock: 0, isNew: visibleStates.some((s) => s.isNew), ofertas: collectOffers(visibleStates) };
  }
  const inStock = visibleStates.filter((s) => !s.outOfStock);
  const stockLeft = inStock.reduce((sum, s) => sum + (Number(s.stockLeft) || 0), 0);
  // tope real para el carrito (si el servidor lo manda en todos los estados)
  const stockMax = inStock.length && inStock.every((s) => Number.isFinite(Number(s.stockMax)) && s.stockMax !== undefined && s.stockMax !== null)
    ? inStock.reduce((sum, s) => sum + (Number(s.stockMax) || 0), 0) : 0;
  return {
    stockMax,
    visible: true,
    outOfStock: inStock.length === 0,
    lowStock: inStock.length > 0 && stockLeft > 0 && stockLeft <= LOW_STOCK_THRESHOLD ? stockLeft : 0,
    isNew: visibleStates.some((s) => s.isNew),
    ofertas: collectOffers(visibleStates),
  };
}

// Los productos vinculados al sistema del local toman las ofertas SOLO del sistema:
// un descuento cargado a mano en la página (Gestión → Aplicar descuento) no se usa.
function withoutManualDiscount(presentation) {
  // eslint-disable-next-line no-unused-vars
  const { discountPercent, discountAmount, ...rest } = presentation;
  return rest;
}

export function applySyncState(products, links) {
  if (!Array.isArray(products)) return [];
  if (!Array.isArray(links) || links.length === 0) return products;

  const byProduct = new Map();
  for (const link of links) {
    if (!link?.productId) continue;
    if (!byProduct.has(link.productId)) byProduct.set(link.productId, []);
    byProduct.get(link.productId).push(link);
  }

  const result = [];
  for (const product of products) {
    const productLinks = byProduct.get(product.id);
    if (!productLinks) {
      result.push(product);
      continue;
    }

    const whole = productLinks.filter((l) => !l.presentationLabel && !l.variantId);
    const byOrder = Boolean(product.byOrder);

    // --- presentaciones (tamaños)
    const presentations = [];
    const quietLowStock = isSoldByWeight(product);
    for (const presentation of product.presentations ?? []) {
      const own = productLinks.filter(
        (l) => l.presentationLabel && l.presentationLabel === presentation.label && !l.variantId
      );
      const withVariant = productLinks.filter(
        (l) => l.presentationLabel === presentation.label && l.variantId
      );
      // En productos con sabores, si hay vínculos por sabor mandan esos: un ítem genérico del sistema
      // ("BARRA MOLÉ" sin sabor) no debe esconder todo el tamaño cuando cada sabor tiene su propio stock.
      const hasVariants = (product.variants ?? []).length > 0;
      const states = hasVariants && withVariant.length
        ? withVariant
        : own.length ? own : withVariant.length ? withVariant : whole;
      if (!states.length) {
        // Tamaño sin vincular de un producto que SÍ está vinculado (ej. avellanas: el sistema tiene
        // un solo artículo a granel, vinculado al 1kg). Ese tamaño sigue el NP y el stock del artículo,
        // así no queda a la venta algo que en el sistema está sin NP o sin stock.
        const inherited = productLinks.filter((l) => !l.variantId);
        const source = inherited.length ? inherited : productLinks;
        const agg = aggregate(source, byOrder);
        if (!agg.visible) continue;
        presentations.push({ ...withoutManualDiscount(presentation), outOfStock: agg.outOfStock, inheritedSync: true });
        continue;
      }
      const agg = aggregate(states, byOrder);
      if (!agg.visible) continue;
      presentations.push({
        ...withoutManualDiscount(presentation),
        outOfStock: agg.outOfStock,
        ...(agg.lowStock ? { lowStock: agg.lowStock } : {}),
        ...(agg.stockMax > 0 ? { maxStock: agg.stockMax } : {}),
        ...(agg.lowStock && quietLowStock ? { lowStockBadge: false } : {}),
        ...offersToPresentationFields(agg.ofertas, presentation.price),
        ...(agg.isNew ? { isNew: true } : {}),
      });
    }
    if (!presentations.length) continue;

    // --- sabores
    let variants = product.variants ?? [];
    if (variants.length) {
      variants = variants
        .map((variant) => {
          const states = productLinks.filter((l) => l.variantId === variant.id);
          if (!states.length) return variant;
          const agg = aggregate(states, byOrder);
          if (!agg.visible) return null;
          // disponibilidad por tamaño: un sabor puede estar en "1u" pero no en "Caja 12u"
          const availability = {};
          const lowStockBy = {};
          const maxStockBy = {};
          for (const presentation of presentations) {
            const combo = states.filter((l) => l.presentationLabel === presentation.label);
            if (!combo.length) continue;
            const comboAgg = aggregate(combo, byOrder);
            if (!comboAgg.visible) availability[presentation.label] = "hidden";
            else if (comboAgg.outOfStock) availability[presentation.label] = "out";
            else if (comboAgg.lowStock) lowStockBy[presentation.label] = comboAgg.lowStock;
            if (comboAgg.visible && !comboAgg.outOfStock && comboAgg.stockMax > 0) maxStockBy[presentation.label] = comboAgg.stockMax;
          }
          return {
            ...variant,
            // sabor vinculado: manda el sistema (se ignora la marca manual vieja de "sin stock" de la web)
            outOfStock: agg.outOfStock,
            ...(Object.keys(availability).length ? { availability } : {}),
            ...(Object.keys(lowStockBy).length ? { lowStockBy } : {}),
            ...(Object.keys(maxStockBy).length ? { maxStockBy } : {}),
          };
        })
        .filter(Boolean);
      if (!variants.length) continue;
    }

    const sellable = presentations.filter((p) => !p.outOfStock);
    const variantsAllOut = variants.length > 0 && variants.every((v) => v.outOfStock);
    // producto vinculado al sistema: el stock lo decide el sistema, no la marca manual "sin stock" de la web
    const outOfStock = sellable.length === 0 || variantsAllOut;
    const isNew = !outOfStock && presentations.some((p) => p.isNew);

    // el primer tamaño que se muestra es uno con stock
    const ordered = sellable.length && presentations[0].outOfStock
      ? [...sellable, ...presentations.filter((p) => p.outOfStock)]
      : presentations;

    result.push({
      ...product,
      presentations: ordered,
      variants,
      outOfStock,
      ...(isNew ? { isNew: true } : {}),
    });
  }
  return result;
}

// Sabores que se pueden elegir para un tamaño: oculta los que no tienen NP en ese tamaño
// y marca "sin stock" los que no tienen stock en ese tamaño.
export function variantsForPresentation(variants, presentationLabel) {
  return (variants ?? [])
    .filter((variant) => variant.availability?.[presentationLabel] !== "hidden")
    .map((variant) =>
      variant.availability?.[presentationLabel] === "out" ? { ...variant, outOfStock: true } : variant
    );
}
