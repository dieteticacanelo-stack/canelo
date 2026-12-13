import { requestJson } from "./adminCatalog";

const cache = new Map();

export async function fetchProductInfo(id) {
  if (!id) return { description: "", brand: null };
  if (cache.has(id)) return cache.get(id);
  try {
    const res = await fetch(`/api/product-info/${encodeURIComponent(id)}`);
    const data = res.ok ? await res.json() : {};
    const info = {
      description: typeof data.description === "string" ? data.description : "",
      brand: typeof data.brand === "string" ? data.brand : null,
    };
    cache.set(id, info);
    return info;
  } catch {
    return { description: "", brand: null };
  }
}

export async function fetchProductDescription(id) {
  return (await fetchProductInfo(id)).description;
}

// Marcas cargadas a mano en Gestión: { [productId]: "ENA" | "" }
export async function fetchBrandOverrides() {
  try {
    const res = await fetch("/api/product-brands");
    const data = res.ok ? await res.json() : {};
    return data.brands && typeof data.brands === "object" ? data.brands : {};
  } catch {
    return {};
  }
}

export async function saveProductInfo(id, patch) {
  const data = await requestJson(`/api/admin/product-info/${encodeURIComponent(id)}`, {
    method: "PUT",
    body: patch,
    fallbackCode: "product_info_failed",
    fallbackMessage: "No se pudo guardar.",
  });
  const info = { description: data.description ?? "", brand: typeof data.brand === "string" ? data.brand : null };
  cache.set(id, info);
  return info;
}

export async function saveProductDescription(id, description) {
  return (await saveProductInfo(id, { description })).description;
}
