// Ficha de producto: links, cuándo hace falta elegir y productos similares.
export function productHref(id) {
  return `#/producto/${encodeURIComponent(id)}`;
}

export function productNeedsChoice(product) {
  const sizes = (product?.presentations ?? []).filter((p) => !p.outOfStock).length;
  return sizes > 1 || (product?.variants?.length ?? 0) > 0;
}

// Otros productos de la misma categoría: primero los que tienen stock y oferta.
export function similarProducts(products, product, limit = 12) {
  if (!product) return [];
  const same = (products ?? []).filter((p) => p.id !== product.id && p.category === product.category);
  const score = (p) =>
    (p.outOfStock ? 100 : 0) -
    ((p.presentations ?? []).some((x) => Number(x.discountPercent) > 0 || Number(x.discountAmount) > 0) ? 1 : 0);
  return [...same].sort((a, b) => score(a) - score(b)).slice(0, limit);
}

// Fotos para la galería: la del producto y las propias de cada sabor (sin repetir).
export function productGallery(product) {
  const out = [];
  const add = (src, variantId = null) => {
    const s = String(src ?? "").trim();
    if (s && !out.some((g) => g.src === s)) out.push({ src: s, variantId });
  };
  add(product?.image);
  for (const v of product?.variants ?? []) add(v.image, v.id);
  return out;
}
