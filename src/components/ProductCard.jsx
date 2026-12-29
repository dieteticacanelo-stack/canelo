import { useEffect, useMemo, useState } from "react";
import QuantitySelector from "./QuantitySelector";
import ProductNutritionBadges from "./ProductNutritionBadges";
import ProductPresentationPrice from "./ProductPresentationPrice";
import ProductPromoBadge from "./ProductPromoBadge";
import ProductNewBadge from "./ProductNewBadge";
import GiftTag from "./GiftTag";
import { resolvePresentationPricing } from "../utils/presentationPricing";
import ProductTitleBlock from "./ProductTitleBlock";
import { normalizeProductName } from "../utils/productName";

export default function ProductCard({ product, onAddToCart, preview = false }) {
  const [selectedPresentation, setSelectedPresentation] = useState(
    product.presentations[0].label
  );

  useEffect(() => {
    setSelectedPresentation(product.presentations[0].label);
  }, [product.id, product.presentations]);

  const currentPresentation = useMemo(
    () =>
      product.presentations.find(
        (presentation) => presentation.label === selectedPresentation
      ) ?? product.presentations[0],
    [product.presentations, selectedPresentation]
  );

  const presentationPricing = useMemo(
    () => resolvePresentationPricing(currentPresentation),
    [currentPresentation]
  );

  const displayName = useMemo(
    () => normalizeProductName(product.name, product.category),
    [product.category, product.name]
  );

  const isUnavailable = Boolean(product.outOfStock || currentPresentation?.outOfStock);

  const handleAdd = () => {
    if (isUnavailable) return;
    onAddToCart(product, currentPresentation);
  };

  return (
    <article className="product-card">
      <div className="product-media">
        <img
          src={product.image}
          alt={displayName}
          className="product-image"
          loading="lazy" decoding="async"
        />
        <ProductPromoBadge promoLabel={presentationPricing?.promoLabel ?? currentPresentation?.extraBadge ?? null} />
        <ProductNewBadge isNew={product.isNew} />
        <GiftTag text={product.giftTag} />
      </div>
      <div className="product-content">
        <ProductTitleBlock
          name={product.name}
          category={product.category}
          shelfNote={product.shelfNote}
        />
        <ProductNutritionBadges
          isVegan={product.isVegan}
          isKeto={product.isKeto}
          isGlutenFree={product.isGlutenFree}
        />
        <ProductPresentationPrice presentation={currentPresentation} />

        <QuantitySelector
          idPrefix={product.id}
          presentations={product.presentations}
          value={selectedPresentation}
          onChange={setSelectedPresentation}
        />

        {preview ? (
          <p className="product-preview-note">Vista previa del catálogo</p>
        ) : (
          <button
            className={`button primary ${isUnavailable ? "disabled" : ""}`.trim()}
            onClick={handleAdd}
            disabled={isUnavailable}
          >
            {isUnavailable ? "Sin stock" : product.byOrder ? "📝 Encargar" : "Agregar al carrito"}
          </button>
        )}
      </div>
    </article>
  );
}
