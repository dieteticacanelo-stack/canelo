// Filtros de tienda (Sin TACC, Keto, Veganos y los que se creen en Gestión).
// Los 3 de siempre usan las casillas de cada producto; los nuevos guardan su lista de productos.
import { GLUTEN_FREE_FILTER_CATEGORY, KETO_FILTER_CATEGORY, VEGAN_FILTER_CATEGORY } from "./productCategories.js";

export const BUILTIN_FILTERS = [
  { id: "sin-tacc", builtin: "gluten", name: GLUTEN_FREE_FILTER_CATEGORY, icon: "🌾", flag: "isGlutenFree" },
  { id: "keto", builtin: "keto", name: KETO_FILTER_CATEGORY, icon: "🥑", flag: "isKeto" },
  { id: "veganos", builtin: "vegan", name: VEGAN_FILTER_CATEGORY, icon: "🌱", flag: "isVegan" },
];
const BUILTIN_BY_KIND = Object.fromEntries(BUILTIN_FILTERS.map((f) => [f.builtin, f]));

export const FILTER_ICONS = ["🌾", "🥑", "🌱", "🎁", "⭐", "💪", "🍫", "🥜", "🍯", "☕", "🔥", "❤️"];

const key = (v) => String(v ?? "").trim().toLowerCase();

function slug(value) {
  return (
    String(value ?? "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "filtro"
  );
}

export function sanitizeFilters(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const out = [];
  const names = new Set();
  const ids = new Set();
  for (const f of list.slice(0, 30)) {
    if (!f || typeof f !== "object") continue;
    const b = BUILTIN_BY_KIND[f.builtin];
    if (b) {
      if (ids.has(b.id)) continue;
      ids.add(b.id);
      names.add(key(b.name));
      out.push({
        id: b.id,
        builtin: b.builtin,
        name: b.name,
        icon: typeof f.icon === "string" && f.icon.trim() ? f.icon.trim().slice(0, 8) : b.icon,
        visible: f.visible !== false,
      });
      continue;
    }
    const name = String(f.name ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
    if (!name || names.has(key(name)) || BUILTIN_FILTERS.some((x) => key(x.name) === key(name))) continue;
    let id = slug(f.id || name);
    while (ids.has(id)) id = `${id}-2`;
    ids.add(id);
    names.add(key(name));
    const productIds = [...new Set((Array.isArray(f.productIds) ? f.productIds : []).map((p) => String(p ?? "").trim()).filter(Boolean))].slice(0, 800);
    out.push({
      id,
      builtin: null,
      name,
      icon: typeof f.icon === "string" && f.icon.trim() ? f.icon.trim().slice(0, 8) : "⭐",
      visible: f.visible !== false,
      productIds,
    });
  }
  // los 3 de siempre no se pueden borrar (solo ocultar)
  BUILTIN_FILTERS.forEach((b) => {
    if (!ids.has(b.id)) out.push({ id: b.id, builtin: b.builtin, name: b.name, icon: b.icon, visible: true });
  });
  return out;
}

export function builtinFlag(filter) {
  return BUILTIN_BY_KIND[filter?.builtin]?.flag ?? null;
}

export function productInFilter(product, filter) {
  if (!product || !filter) return false;
  const flag = builtinFlag(filter);
  if (flag) return Boolean(product[flag]);
  return Array.isArray(filter.productIds) && filter.productIds.includes(product.id);
}

export function findFilter(filters, name) {
  const k = key(name);
  return (filters ?? []).find((f) => key(f.name) === k) ?? null;
}

export function newFilterId(filters, name) {
  const ids = new Set((filters ?? []).map((f) => f.id));
  let id = slug(name);
  while (ids.has(id)) id = `${id}-2`;
  return id;
}
