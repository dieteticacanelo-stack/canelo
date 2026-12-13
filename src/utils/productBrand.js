// Marca de cada producto: la que se cargó en Gestión o, si no, la que dice el nombre.
// Los productos sueltos (frutos secos, harinas, semillas…) quedan sin marca.

const KNOWN = [
  ["happy food", "Happy Food"],
  ["dimax", "Dimax"],
  ["íntegra", "Íntegra"],
  ["integra", "Íntegra"],
  ["yuka", "Yuka"],
  ["olympic", "Olympic"],
  ["entre-nuts", "EntreNuts"],
  ["entrenuts", "EntreNuts"],
  ["2good", "2Good"],
  ["ena", "ENA"],
  ["molé", "Molé"],
  ["muecas", "Muecas"],
  ["pont", "Pont"],
  ["que lo paleó", "Que lo paleó"],
  ["colonial", "Colonial"],
  ["beepure", "Beepure"],
  ["el árbol", "El Árbol"],
  ["croccanto", "Croccanto"],
  ["cuca", "Cuca"],
  ["go natural", "Go Natural"],
  ["tutti grani", "Tutti Grani"],
  ["frutigran", "Granix"],
  ["canelo", "Canelo"],
];

const ALIASES = { "entre-nuts": "EntreNuts", entrenuts: "EntreNuts", canelo: "Canelo", "happy food": "Happy Food" };
const NOT_BRANDS = new Set(["premium", "sin tacc", "sin azúcar", "sin azucar"]);

export function brandFromName(name) {
  let text = String(name ?? "").trim();
  text = text.replace(/\s*-\s*sin\s+tacc\s*$/i, "");
  const dash = text.lastIndexOf(" - ");
  if (dash > 0) {
    const raw = text
      .slice(dash + 3)
      .replace(/\(.*?\)/g, "")
      .trim();
    const key = raw.toLowerCase();
    if (raw && !NOT_BRANDS.has(key)) return ALIASES[key] ?? raw;
  }
  const lower = text.toLowerCase();
  const word = (k) => new RegExp(`(^|[^a-z0-9áéíóúüñ])${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9áéíóúüñ])`, "i");
  const hit = KNOWN.find(([k]) => word(k).test(lower));
  return hit ? hit[1] : "";
}

export function productBrand(product, overrides = {}) {
  if (product && Object.prototype.hasOwnProperty.call(overrides, product.id)) return overrides[product.id];
  return brandFromName(product?.name);
}

export const normText = (v) =>
  String(v ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
