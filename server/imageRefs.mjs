import crypto from "crypto";

// Las fotos de los productos están guardadas en la base como "data:image/...;base64,...".
// Mandarlas adentro de la lista de productos hacía que la página bajara ~6 MB de golpe.
// Ahora la lista lleva solo una dirección corta (/api/img/...) y cada foto se baja aparte,
// en paralelo, solo cuando hace falta, y queda guardada en el navegador y en el CDN.

export const IMG_PREFIX = "/api/img/";

function hashOf(value) {
  // igual que left(md5(image), 12) en la base (ver listProducts)
  return crypto.createHash("md5").update(value).digest("hex").slice(0, 12);
}

export function isDataUri(value) {
  return typeof value === "string" && value.startsWith("data:");
}

export function toImageRef(productId, image, variantId = null) {
  if (!isDataUri(image)) return image;
  const base = `${IMG_PREFIX}${encodeURIComponent(productId)}${variantId ? `/v/${encodeURIComponent(variantId)}` : ""}`;
  return `${base}?h=${hashOf(image)}`;
}

export function withImageRefs(product) {
  if (!product || typeof product !== "object") return product;
  return {
    ...product,
    image: toImageRef(product.id, product.image),
    variants: Array.isArray(product.variants)
      ? product.variants.map((variant) => ({
          ...variant,
          image: toImageRef(product.id, variant?.image, variant?.id),
        }))
      : product.variants,
  };
}

export function parseImageRef(value) {
  if (typeof value !== "string" || !value.startsWith(IMG_PREFIX)) return null;
  const path = value.slice(IMG_PREFIX.length).split("?")[0];
  const [productPart, marker, variantPart] = path.split("/");
  if (!productPart) return null;
  try {
    return {
      productId: decodeURIComponent(productPart),
      variantId: marker === "v" && variantPart ? decodeURIComponent(variantPart) : null,
    };
  } catch {
    return null;
  }
}

export function pickStoredImage(row, variantId) {
  if (!row) return null;
  if (!variantId) return row.image ?? null;
  const variants = Array.isArray(row.variants) ? row.variants : [];
  return variants.find((v) => v?.id === variantId)?.image ?? null;
}

// Si el panel de Gestión devuelve una dirección /api/img/..., la cambiamos por la foto guardada.
export async function resolveInputImageRefs(sql, input) {
  if (!input || typeof input !== "object") return input;
  const refs = [];
  if (parseImageRef(input.image)) refs.push(parseImageRef(input.image));
  for (const variant of Array.isArray(input.variants) ? input.variants : []) {
    if (parseImageRef(variant?.image)) refs.push(parseImageRef(variant.image));
  }
  if (!refs.length) return input;

  const ids = [...new Set(refs.map((r) => r.productId))];
  const rows = await sql`SELECT id, image, variants FROM products WHERE id = ANY(${ids})`;
  const byId = new Map(rows.map((r) => [r.id, r]));
  const resolve = (value) => {
    const ref = parseImageRef(value);
    if (!ref) return value;
    return pickStoredImage(byId.get(ref.productId), ref.variantId) ?? undefined;
  };

  const next = { ...input };
  if (parseImageRef(input.image)) {
    const resolved = resolve(input.image);
    if (resolved === undefined) delete next.image;
    else next.image = resolved;
  }
  if (Array.isArray(input.variants)) {
    next.variants = input.variants.map((variant) => {
      if (!parseImageRef(variant?.image)) return variant;
      const resolved = resolve(variant.image);
      return { ...variant, image: resolved ?? "" };
    });
  }
  return next;
}

export function decodeDataUri(value) {
  const match = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(value ?? "");
  if (!match) return null;
  const mime = match[1] || "application/octet-stream";
  const body = match[3];
  const buffer = match[2] ? Buffer.from(body, "base64") : Buffer.from(decodeURIComponent(body), "utf8");
  return { mime, buffer };
}

// --- control de peso ---------------------------------------------------------
// Gestión achica las fotos antes de subirlas (src/utils/optimizeImage.js). Esto es la red de seguridad
// por si llega una foto pesada por otro camino: no la guardamos, así la página nunca se pone lenta.

export const MAX_STORED_IMAGE_BYTES = 350 * 1024;
export const HEAVY_IMAGE_ALERT_BYTES = 200 * 1024;

export function dataUriBytes(value) {
  if (!isDataUri(value)) return 0;
  const comma = value.indexOf(",");
  if (comma < 0) return 0;
  const header = value.slice(0, comma);
  const body = value.slice(comma + 1);
  if (!/;base64/i.test(header)) return Buffer.byteLength(body, "utf8");
  const padding = body.endsWith("==") ? 2 : body.endsWith("=") ? 1 : 0;
  return Math.floor((body.length * 3) / 4) - padding;
}

// Lista las fotos guardadas como data URI de un producto (principal + sabores), con su peso.
export function listProductImageWeights(product) {
  const out = [];
  if (!product) return out;
  // con la lista liviana (sin fotos) viene el largo del texto de la foto: ~4/3 del peso real
  const fromLength = (n) => Math.round((Number(n) || 0) * 0.75);
  const main = dataUriBytes(product.image) || fromLength(product.imageBytes);
  if (main) out.push({ label: null, bytes: main });
  for (const variant of Array.isArray(product.variants) ? product.variants : []) {
    const bytes = dataUriBytes(variant?.image) || fromLength(variant?.imageBytes);
    if (bytes) out.push({ label: variant?.label || variant?.id || "sabor", bytes });
  }
  return out;
}

// Devuelve la primera foto que se pasa del límite, o null.
export function findOversizedImage(input, limit = MAX_STORED_IMAGE_BYTES) {
  return listProductImageWeights(input).find((img) => img.bytes > limit) ?? null;
}
