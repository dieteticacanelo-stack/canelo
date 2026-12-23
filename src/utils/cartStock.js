// Tope de cantidad en el carrito cuando el sistema avisa "¡Últimas N unidades!".
// El sistema solo informa el stock cuando quedan pocas (hasta 3); si no, no hay tope.

export function stockLimitFields(presentation, variant = null, groupKey = "") {
  // tope: lo que avisa "últimas N" o, si no, el stock real del sistema (no se muestra, solo limita)
  const pres = Number(presentation?.lowStock) || Number(presentation?.maxStock) || 0;
  const own = Number(variant?.lowStockBy?.[presentation?.label]) || Number(variant?.maxStockBy?.[presentation?.label]) || 0;
  const fields = {};
  if (variant) {
    if (own > 0) fields.maxQuantity = own;
    // los sabores de un mismo tamaño comparten el stock que se ve en la tarjeta
    if (pres > 0 && groupKey) {
      fields.stockGroup = groupKey;
      fields.groupMax = pres;
    }
  } else if (pres > 0) {
    fields.maxQuantity = pres;
  }
  return fields;
}

// Cuántas unidades de este ítem se pueden tener como máximo, según lo que ya hay en el carrito.
export function maxAllowed(items, item) {
  let max = Number(item?.maxQuantity) > 0 ? Number(item.maxQuantity) : Infinity;
  if (item?.stockGroup && Number(item.groupMax) > 0) {
    const others = items
      .filter((i) => i.key !== item.key && i.stockGroup === item.stockGroup)
      .reduce((sum, i) => sum + (Number(i.quantity) || 0), 0);
    max = Math.min(max, Number(item.groupMax) - others);
  }
  return Math.max(0, max);
}

export function stripStockFields(item) {
  // eslint-disable-next-line no-unused-vars
  const { maxQuantity, stockGroup, groupMax, ...rest } = item;
  return rest;
}

// Ajusta las cantidades para que ninguna pase el stock disponible (en orden: el primero que se cargó tiene prioridad).
export function clampToStock(items) {
  const out = [];
  for (const item of items) {
    const allowed = maxAllowed(out, item);
    if (allowed <= 0) continue;
    out.push(item.quantity > allowed ? { ...item, quantity: allowed } : item);
  }
  return out;
}
