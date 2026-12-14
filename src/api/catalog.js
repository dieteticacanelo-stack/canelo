import { getAdminToken } from "./adminAuth";

// En Gestión pedimos siempre lo último (sin la copia de 30 s del CDN), para ver los cambios al instante.
function withFresh(url) {
  return getAdminToken() ? `${url}?fresh=${Date.now()}` : url;
}

// Barra de novedades. Si falla, no se muestra.
async function fetchAnnouncements() {
  try {
    const response = await fetch(withFresh("/api/announcements"));
    if (!response.ok) return null;
    const { announcements } = await response.json();
    return Array.isArray(announcements) ? announcements : null;
  } catch {
    return null;
  }
}

// Menú y páginas. Si falla, se usan los valores iniciales.
async function fetchSite() {
  try {
    const response = await fetch(withFresh("/api/site"));
    if (!response.ok) return null;
    const { site, maintenance } = await response.json();
    return { site: site ?? null, maintenance: maintenance ?? null };
  } catch {
    return null;
  }
}

// Estado que manda el sistema del local (stock, NP, ofertas). Si falla, el catálogo sigue igual.
async function fetchSyncLinks() {
  try {
    const response = await fetch("/api/sync/state");
    if (!response.ok) return [];
    const { links } = await response.json();
    return Array.isArray(links) ? links : [];
  } catch {
    return [];
  }
}

export async function fetchCatalogFromApi() {
  const [categoriesResponse, productsResponse, syncLinks, announcements, siteInfo] = await Promise.all([
    fetch(withFresh("/api/categories")),
    fetch(withFresh("/api/products")),
    fetchSyncLinks(),
    fetchAnnouncements(),
    fetchSite(),
  ]);

  if (!categoriesResponse.ok || !productsResponse.ok) {
    throw new Error("catalog_fetch_failed");
  }

  const { categories: categoryRows } = await categoriesResponse.json();
  const { products } = await productsResponse.json();

  const categories = (categoryRows ?? [])
    .map((row) => {
      const name = String(row?.name ?? "").trim();
      if (!name) return null;
      return {
        name,
        sortOrder: Number(row?.sortOrder ?? row?.sort_order ?? 0),
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "es"));

  return { categories, products: products ?? [], syncLinks, announcements, site: siteInfo?.site ?? null, maintenance: siteInfo?.maintenance ?? null };
}
