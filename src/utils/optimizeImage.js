// Achica y comprime las fotos ANTES de subirlas, en el navegador de quien carga el producto.
// Una foto de celular (3–5 MB) queda en ~40–120 KB, igual de nítida en la tarjeta del producto.

export const MAX_IMAGE_SIDE = 900; // px del lado más largo (la tarjeta se ve a ~300 px; alcanza para pantallas retina)
export const TARGET_IMAGE_BYTES = 120 * 1024;
export const MAX_IMAGE_BYTES = 350 * 1024; // el servidor rechaza fotos más pesadas que esto
const SMALL_SVG_BYTES = 80 * 1024;

export function dataUrlBytes(dataUrl) {
  const text = String(dataUrl ?? "");
  const comma = text.indexOf(",");
  if (!text.startsWith("data:") || comma < 0) return text.length;
  const body = text.slice(comma + 1);
  if (!/;base64/i.test(text.slice(0, comma))) return decodeURIComponentSafe(body).length;
  const padding = body.endsWith("==") ? 2 : body.endsWith("=") ? 1 : 0;
  return Math.floor((body.length * 3) / 4) - padding;
}

function decodeURIComponentSafe(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}

// Calcula el tamaño final manteniendo la proporción.
export function fitWithin(width, height, maxSide = MAX_IMAGE_SIDE) {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const longest = Math.max(w, h);
  if (longest <= maxSide) return { width: w, height: h };
  const scale = maxSide / longest;
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) };
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error("No se pudo leer la foto."));
    reader.readAsDataURL(file);
  });
}

async function decodeImage(file) {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      // algunos navegadores no aceptan la opción; seguimos con <img>
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error("No se pudo abrir la foto. Probá con un JPG o PNG."));
      img.src = url;
    });
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

function supportsWebp(canvas) {
  try {
    return canvas.toDataURL("image/webp", 0.8).startsWith("data:image/webp");
  } catch {
    return false;
  }
}

function render(source, width, height, { whiteBackground }) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (whiteBackground) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, width, height);
  return canvas;
}

/**
 * Devuelve { dataUrl, originalBytes, bytes, width, height, optimized }.
 * Si algo falla al comprimir, cae a la foto original (el servidor igual controla el peso).
 */
export async function optimizeImageFile(file, { maxSide = MAX_IMAGE_SIDE, targetBytes = TARGET_IMAGE_BYTES } = {}) {
  if (!file || !String(file.type || "").startsWith("image/")) {
    throw new Error("La foto debe ser un archivo de imagen (JPG, PNG o WEBP).");
  }
  const originalBytes = file.size ?? 0;

  // Los SVG chicos (dibujos/íconos) ya son livianos y nítidos: se dejan como están.
  if (file.type === "image/svg+xml" && originalBytes <= SMALL_SVG_BYTES) {
    const dataUrl = await readAsDataUrl(file);
    return { dataUrl, originalBytes, bytes: originalBytes, width: null, height: null, optimized: false };
  }

  let source;
  try {
    source = await decodeImage(file);
  } catch (err) {
    if (originalBytes <= MAX_IMAGE_BYTES) {
      const dataUrl = await readAsDataUrl(file);
      return { dataUrl, originalBytes, bytes: originalBytes, width: null, height: null, optimized: false };
    }
    throw err;
  }

  const naturalW = source.naturalWidth || source.width;
  const naturalH = source.naturalHeight || source.height;
  let side = maxSide;
  let best = null;

  // Probamos calidades de mayor a menor (y, si hace falta, un tamaño algo menor) hasta quedar livianos.
  for (let round = 0; round < 3 && !(best && best.bytes <= targetBytes); round += 1) {
    const { width, height } = fitWithin(naturalW, naturalH, side);
    const probe = render(source, 2, 2, { whiteBackground: false });
    const webp = supportsWebp(probe);
    const canvas = render(source, width, height, { whiteBackground: !webp });
    const mime = webp ? "image/webp" : "image/jpeg";
    for (const quality of [0.85, 0.78, 0.7, 0.62]) {
      const dataUrl = canvas.toDataURL(mime, quality);
      const bytes = dataUrlBytes(dataUrl);
      if (!best || bytes < best.bytes) best = { dataUrl, bytes, width, height };
      if (bytes <= targetBytes) break;
    }
    side = Math.round(side * 0.8);
  }
  if (typeof source.close === "function") source.close();

  // Si la original ya era más liviana (y no era gigante), nos quedamos con la original.
  if (originalBytes > 0 && originalBytes <= best.bytes && originalBytes <= targetBytes &&
      Math.max(naturalW, naturalH) <= maxSide && file.type !== "image/svg+xml") {
    const dataUrl = await readAsDataUrl(file);
    return { dataUrl, originalBytes, bytes: originalBytes, width: naturalW, height: naturalH, optimized: false };
  }

  return { ...best, originalBytes, optimized: true };
}

export function describeOptimization(result) {
  if (!result) return "";
  if (!result.optimized) return `Foto lista (${formatBytes(result.bytes)}).`;
  return `Foto optimizada: ${formatBytes(result.originalBytes)} → ${formatBytes(result.bytes)}.`;
}
