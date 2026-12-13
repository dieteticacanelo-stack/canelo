// Fotos o diseños propios de los banners (app_settings 'banner_images': { [id]: dataUri }).
// La web las pide por /api/banner-img/<id>?h=<hash>, con caché larga (si cambia la foto, cambia el hash).
import { createHash } from "node:crypto";
import { getSql } from "./db.mjs";
import { decodeDataUri, isDataUri } from "./imageRefs.mjs";

const MAX_BYTES = 900 * 1024;

export function bannerImageUrl(id, dataUri) {
  const h = createHash("sha1").update(dataUri).digest("hex").slice(0, 12);
  return `/api/banner-img/${id}?h=${h}`;
}

export async function saveBannerImage(id, dataUri) {
  const key = String(id ?? "").trim();
  if (!/^[a-z0-9_-]{2,40}$/i.test(key)) {
    const err = new Error("Banner inválido.");
    err.status = 400;
    throw err;
  }
  if (!isDataUri(dataUri) || !/^data:image\/(png|jpe?g|webp)/i.test(dataUri)) {
    const err = new Error("La imagen tiene que ser JPG, PNG o WEBP.");
    err.status = 400;
    throw err;
  }
  const decoded = decodeDataUri(dataUri);
  if (!decoded || decoded.buffer.length > MAX_BYTES) {
    const err = new Error("La imagen es muy pesada (máximo 900 KB después de achicarla).");
    err.status = 400;
    throw err;
  }
  const sql = getSql();
  const value = JSON.stringify({ [key]: dataUri });
  await sql`
    INSERT INTO app_settings (key, value, updated_at) VALUES ('banner_images', ${value}::jsonb, now())
    ON CONFLICT (key) DO UPDATE SET value = app_settings.value || EXCLUDED.value, updated_at = now()
  `;
  return { url: bannerImageUrl(key, dataUri) };
}

export async function getBannerImage(id) {
  const sql = getSql();
  const rows = await sql`SELECT value ->> ${String(id)} AS img FROM app_settings WHERE key = 'banner_images'`;
  const img = rows[0]?.img;
  return img ? decodeDataUri(img) : null;
}
