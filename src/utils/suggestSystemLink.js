// Propone con qué producto / tamaño / sabor de la web se corresponde
// un producto del sistema del local, comparando nombres.

const STOPWORDS = new Set([
  "de", "del", "la", "el", "los", "las", "con", "sin", "y", "x", "en", "por", "a",
  "tacc", "caja", "pack", "bolsa", "paquete", "unidad", "unidades", "un", "u",
]);

const SINGULAR = [
  [/ces$/, "z"],
  [/es$/, ""],
  [/s$/, ""],
];

export function normalizeText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/ñ/g, "n");
}

const SIZE_RE = /(\d+(?:[.,]\d+)?)\s*(kg|kgs|kilo|kilos|k|g|gr|grs|gramos|cc|ml|l|lt|lts|litro|litros|u|un|unid|unidades)\b/g;

function toCanonicalSize(qty, unit) {
  const n = Number(String(qty).replace(",", "."));
  if (!Number.isFinite(n)) return null;
  if (["kg", "kgs", "kilo", "kilos", "k"].includes(unit)) return `${Math.round(n * 1000)}g`;
  if (["g", "gr", "grs", "gramos"].includes(unit)) return `${Math.round(n)}g`;
  if (["l", "lt", "lts", "litro", "litros"].includes(unit)) return `${Math.round(n * 1000)}ml`;
  if (["ml", "cc"].includes(unit)) return `${Math.round(n)}ml`;
  return `${Math.round(n)}u`;
}

export function extractSizes(value) {
  const text = normalizeText(value);
  const sizes = [];
  for (const match of text.matchAll(SIZE_RE)) {
    const size = toCanonicalSize(match[1], match[2]);
    if (size) sizes.push(size);
  }
  return sizes;
}

function stem(word) {
  if (word.length <= 4) return word;
  for (const [re, rep] of SINGULAR) {
    if (re.test(word)) return word.replace(re, rep);
  }
  return word;
}

export function nameTokens(value) {
  return normalizeText(value)
    .replace(SIZE_RE, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((w) => w && w.length > 1 && !STOPWORDS.has(w) && !/^\d+$/.test(w))
    .map(stem);
}

function similarity(aTokens, bTokens) {
  if (!aTokens.length || !bTokens.length) return 0;
  const a = new Set(aTokens);
  const b = new Set(bTokens);
  let common = 0;
  for (const t of b) if (a.has(t)) common += 1;
  // qué parte del nombre de la web aparece en el del sistema, y viceversa
  return (common / b.size) * 0.7 + (common / a.size) * 0.3;
}

export function suggestSystemLink(itemName, products) {
  const itemTokens = nameTokens(itemName);
  const itemSizes = extractSizes(itemName);
  let best = null;
  let runnerUp = 0; // puntaje del segundo mejor: si está muy cerca, no es seguro

  for (const product of products ?? []) {
    const productTokens = nameTokens(product.name);
    let score = similarity(itemTokens, productTokens);
    let variantId = null;

    if (Array.isArray(product.variants) && product.variants.length) {
      let bestVariant = null;
      for (const variant of product.variants) {
        const vTokens = nameTokens(variant.label);
        const vScore = similarity(itemTokens, vTokens);
        if (vScore > (bestVariant?.score ?? 0)) bestVariant = { id: variant.id, score: vScore };
      }
      if (bestVariant && bestVariant.score >= 0.5) {
        variantId = bestVariant.id;
        score = Math.min(1, score + 0.15);
      }
    }

    if (!best || score > best.score) {
      if (best) runnerUp = Math.max(runnerUp, best.score);
      best = { productId: product.id, variantId, score, product };
    } else {
      runnerUp = Math.max(runnerUp, score);
    }
  }

  if (!best || best.score < 0.5) return null;

  const presentations = best.product.presentations ?? [];
  let presentationLabel = null;
  if (presentations.length === 1) {
    presentationLabel = presentations[0].label;
  } else if (itemSizes.length) {
    const match = presentations.find((p) => {
      const sizes = extractSizes(p.label);
      return sizes.some((s) => itemSizes.includes(s));
    });
    presentationLabel = match?.label ?? null;
  }

  return {
    productId: best.productId,
    presentationLabel,
    variantId: best.variantId,
    score: Math.round(best.score * 100) / 100,
    runnerUp: Math.round(runnerUp * 100) / 100,
    // seguro = nombre muy parecido y, si la web tiene varios tamaños, se encontró el tamaño
    confident: best.score >= 0.75 && (presentations.length <= 1 || Boolean(presentationLabel)),
  };
}
