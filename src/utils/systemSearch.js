// Buscador de "Sistema del local": encuentra un artículo por su nombre del sistema
// o por el nombre del producto de la web con el que está vinculado (o sugerido).
// Sin importar tildes, mayúsculas, plurales, el orden de las palabras ni palabras a medio escribir;
// tolera una letra de error en palabras largas ("almendas" → "almendras").

import { normalizeText } from "./suggestSystemLink";

function words(text) {
  return normalizeText(text)
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter(Boolean);
}

function singular(word) {
  if (word.length > 4 && word.endsWith("es")) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith("s")) return word.slice(0, -1);
  return word;
}

// distancia de edición, cortando apenas supera 1
function withinOneEdit(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1;
      j += 1;
      continue;
    }
    edits += 1;
    if (edits > 1) return false;
    if (a.length > b.length) i += 1;
    else if (a.length < b.length) j += 1;
    else {
      i += 1;
      j += 1;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

function wordMatches(queryWord, haystackWords, { fuzzy }) {
  const q = singular(queryWord);
  return haystackWords.some((h) => {
    const hs = singular(h);
    if (h.startsWith(queryWord) || hs.startsWith(q)) return true; // "cop" → "copos"
    if (/^\d+$/.test(queryWord)) return h.includes(queryWord); // números: "500" → "500gr"
    return fuzzy && q.length >= 4 && withinOneEdit(q, hs);
  });
}

export function buildSearchText(item, productsById, suggestion) {
  const parts = [item.nombre];
  const productId = item.productId ?? suggestion?.productId;
  const product = productId ? productsById.get(productId) : null;
  if (product) {
    parts.push(product.name);
    const presentation = item.productId ? item.presentationLabel : suggestion?.presentationLabel;
    if (presentation) parts.push(presentation);
    const variantId = item.productId ? item.variantId : suggestion?.variantId;
    const variant = variantId ? (product.variants ?? []).find((v) => v.id === variantId) : null;
    if (variant) parts.push(variant.label);
  }
  return parts.join(" ");
}

/**
 * Devuelve los ítems que coinciden con la búsqueda. Primero exacto (todas las palabras);
 * si no encuentra nada, prueba tolerando una letra de error.
 */
export function searchSystemItems(items, query, { productsById = new Map(), suggestions = new Map() } = {}) {
  const qWords = words(query).filter((w) => w.length >= 2 || /\d/.test(w));
  if (!qWords.length) return items;
  const indexed = items.map((item) => ({ item, hay: words(buildSearchText(item, productsById, suggestions.get(item.id))) }));
  const run = (fuzzy) => indexed.filter(({ hay }) => qWords.every((w) => wordMatches(w, hay, { fuzzy }))).map(({ item }) => item);
  const exact = run(false);
  return exact.length ? exact : run(true);
}
