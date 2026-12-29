import ProductNutritionBadges from "./ProductNutritionBadges";
import ProductPresentationPrice from "./ProductPresentationPrice";
import ProductPromoBadge from "./ProductPromoBadge";
import ProductNewBadge from "./ProductNewBadge";
import GiftTag from "./GiftTag";
import { resolvePresentationPricing } from "../utils/presentationPricing";
import { isMeasureLabel } from "../utils/sizeLabel";
import { normalizeProductName } from "../utils/productName";
import { productHref, productNeedsChoice } from "../utils/productPage";

// Tarjeta del catálogo: toda la tarjeta abre la ficha del producto.
// "Agregar al carrito" agrega directo si hay una sola opción; si hay tamaños o sabores, abre la ficha para elegir.
export default function ProductTile({ product, onAddToCart, onOpen }) {
  const presentation =
    (product.presentations ?? []).find((p) => !p.outOfStock) ?? product.presentations?.[0] ?? null;
  const pricing = presentation ? resolvePresentationPricing(presentation) : null;
  const name = normalizeProductName(product.name, product.category);
  const href = productHref(product.id);
  const needsChoice = productNeedsChoice(product);
  const sizes = (product.presentations ?? []).filter((p) => !p.outOfStock).map((p) => p.label);
  // etiqueta del peso al lado del nombre: solo con un único tamaño (los fraccionados, con varios tamaños, no la llevan)
  // y si el nombre no lo dice ya (ej. "Premezcla 500gr")
  const compact = (t) => String(t ?? "").toLowerCase().replace(/\s+/g, "");
  const sizeTag =
    (product.presentations ?? []).length === 1 &&
    isMeasureLabel(presentation?.label) &&
    !compact(name).includes(compact(presentation.label))
      ? presentation.label
      : null;
  const unavailable = Boolean(product.outOfStock || !presentation || presentation.outOfStock);

  const handleButton = () => {
    if (unavailable) return;
    if (needsChoice) onOpen?.(product);
    else onAddToCart?.(product, presentation, 1);
  };

  return (
    <article className={`product-card product-tile${unavailable ? " is-unavailable" : ""}`}>
      <a href={href} className="product-tile-link" aria-label={`Ver ${name}`}>
        <div className="product-media">
          <img src={product.image} alt={name} className="product-image" loading="lazy" decoding="async" />
          <ProductPromoBadge promoLabel={pricing?.promoLabel ?? presentation?.extraBadge ?? null} />
          <ProductNewBadge isNew={product.isNew} />
          <GiftTag text={product.giftTag} />
        </div>
        <div className="product-content">
          {/* marca, nombre e insignias ocupan siempre el mismo alto: así el precio queda alineado entre tarjetas */}
          <p className="product-tile-brand">{product.brand || "\u00a0"}</p>
          <h3 className="product-tile-name">
            {name}
            {sizeTag && (
              <>
                {" "}
                <span className="product-size-tag">{sizeTag}</span>
              </>
            )}
          </h3>
          <div className="product-tile-badges">
            <ProductNutritionBadges isVegan={product.isVegan} isKeto={product.isKeto} isGlutenFree={product.isGlutenFree} />
          </div>
          {presentation && (
            <ProductPresentationPrice
              presentation={presentation}
            />
          )}
          {sizes.length > 1 ? (
            <p className="product-tile-sizes">{sizes.length} tamaños: {sizes.join(" · ")}</p>
          ) : (product.variants?.length ?? 0) > 1 ? (
            <p className="product-tile-sizes">{product.variants.filter((v) => !v.outOfStock).length} sabores</p>
          ) : null}
        </div>
      </a>
      <div className="product-tile-actions">
        <button
          type="button"
          className={`button primary product-tile-add${unavailable ? " disabled" : ""}`}
          onClick={handleButton}
          disabled={unavailable}
        >
          {unavailable ? "Sin stock" : product.byOrder ? "📝 Encargar" : "Agregar al carrito"}
        </button>
      </div>
    </article>
  );
}
