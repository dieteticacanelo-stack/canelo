import { requestJson } from "./adminCatalog";

const cache = new Map();

export async function fetchProductDescription(id) {
  if (!id) return "";
  if (cache.has(id)) return cache.get(id);
  try {
    const res = await fetch(`/api/product-info/${encodeURIComponent(id)}`);
    const data = res.ok ? await res.json() : {};
    const text = typeof data.description === "string" ? data.description : "";
    cache.set(id, text);
    return text;
  } catch {
    return "";
  }
}

export async function saveProductDescription(id, description) {
  const data = await requestJson(`/api/admin/product-info/${encodeURIComponent(id)}`, {
    method: "PUT",
    body: { description },
    fallbackCode: "product_info_failed",
    fallbackMessage: "No se pudo guardar la descripción.",
  });
  cache.set(id, data.description ?? "");
  return data.description ?? "";
}
