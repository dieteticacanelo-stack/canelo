import { useMemo, useState } from "react";
import { isGlutenFreeFilterCategory, isKetoFilterCategory, isVeganFilterCategory } from "../utils/productCategories";
import { findFilter, productInFilter } from "../utils/storeFilters";

function belongs(product, category, filters) {
  const filter = findFilter(filters, category);
  if (filter) return productInFilter(product, filter);
  if (isVeganFilterCategory(category)) return product.isVegan;
  if (isKetoFilterCategory(category)) return product.isKeto;
  if (isGlutenFreeFilterCategory(category)) return product.isGlutenFree || product.category === category;
  return product.category === category || (Array.isArray(product.extraCategories) && product.extraCategories.includes(category));
}

// Foto de la categoría: la del primer producto con foto (preferimos uno con stock).
export function categoryImages(categories, products, filters = []) {
  const map = {};
  for (const category of categories) {
    const list = products.filter((p) => p.image && belongs(p, category, filters));
    const best = list.find((p) => !p.outOfStock) ?? list[0];
    map[category] = best?.image ?? "";
  }
  return map;
}

// Inicio: "Comprar por categoría" con tarjetas grandes (3 por fila en el celu, 6 en la compu).
export default function CategoryCards({ categories, products, filters = [], selected, search, onSelect, onClearSearch }) {
  const [expanded, setExpanded] = useState(false);
  const images = useMemo(() => categoryImages(categories, products, filters), [categories, products, filters]);
  const query = String(search ?? "").trim();

  if (query) {
    return (
      <section className="category-cards-section is-search" aria-live="polite">
        <p className="category-cards-search">
          Resultados para <strong>«{query}»</strong>
          <button type="button" className="category-cards-clear" onClick={onClearSearch}>
            ✕ Borrar búsqueda
          </button>
        </p>
      </section>
    );
  }

  if (!categories.length) return null;
  const selectedIndex = categories.indexOf(selected);
  const open = expanded || selectedIndex >= 9;

  return (
    <section className="category-cards-section" aria-label="Categorías">
      <h2 className="category-cards-title">Categorías</h2>
      <div className={`category-cards${open ? "" : " is-collapsed"}`}>
        {categories.map((category) => (
          <button
            key={category}
            type="button"
            className={`category-card${selected === category ? " active" : ""}`}
            aria-pressed={selected === category}
            onClick={() => onSelect(category)}
          >
            <span className="category-card-img">
              {images[category] ? <img src={images[category]} alt="" loading="lazy" decoding="async" /> : <span aria-hidden="true">🌿</span>}
            </span>
            <span className="category-card-name">
              {category.split("/").map((part, i) => (
                <span key={i}>
                  {i > 0 && "/"}
                  {i > 0 && <wbr />}
                  {part}
                </span>
              ))}
            </span>
          </button>
        ))}
      </div>
      <div className="category-cards-actions">
        {categories.length > 9 && (
          <button type="button" className="category-cards-more" onClick={() => setExpanded((v) => !v)}>
            {open ? "Ver menos" : `Ver todas las categorías (${categories.length})`}
          </button>
        )}
        {selected && selected !== "Todas" && (
          <button type="button" className="category-cards-more is-reset" onClick={() => onSelect("Todas")}>
            ✕ Ver todos los productos
          </button>
        )}
      </div>
    </section>
  );
}
