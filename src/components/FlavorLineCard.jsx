import { useEffect, useMemo, useState } from "react";
import QuantitySelector from "./QuantitySelector";
import ProductNutritionBadges from "./ProductNutritionBadges";
import ProductPresentationPrice from "./ProductPresentationPrice";
import ProductPromoBadge from "./ProductPromoBadge";
import ProductNewBadge from "./ProductNewBadge";
import GiftTag from "./GiftTag";
import { resolvePresentationPricing } from "../utils/presentationPricing";
import { normalizeProductName } from "../utils/productName";
import { getFirstAvailableVariant } from "../utils/flavorLineCart";
import { variantsForPresentation } from "../utils/applySyncState";
import { presentationForVariant } from "../utils/variantPrice";

export default function FlavorLineCard({ line, onAddToCart, preview = false }) {
  const [selectedVariantId, setSelectedVariantId] = useState(
    () => getFirstAvailableVariant(line?.variants)?.id ?? ""
  );
  const [selectedPresentation, setSelectedPresentation] = useState(
    () => line?.presentations?.[0]?.label ?? ""
  );

  useEffect(() => {
    const firstVariant = getFirstAvailableVariant(line?.variants);
    setSelectedVariantId(firstVariant?.id ?? "");
    setSelectedPresentation(line?.presentations?.[0]?.label ?? "");
  }, [line?.id, line?.variants, line?.presentations]);

  const currentPresentation = useMemo(
    () =>
      line?.presentations?.find((presentation) => presentation.label === selectedPresentation) ??
      line?.presentations?.[0] ??
      null,
    [line?.presentations, selectedPresentation]
  );

  // sabores disponibles para el tamaño elegido
  const variantsHere = useMemo(
    () => variantsForPresentation(line?.variants, currentPresentation?.label),
    [line?.variants, currentPresentation?.label]
  );

  const selectedVariant = useMemo(
    () => variantsHere.find((variant) => variant.id === selectedVariantId) ?? null,
    [variantsHere, selectedVariantId]
  );

  // si el sabor elegido no existe en este tamaño, pasamos al primero disponible
  useEffect(() => {
    if (!selectedVariant || selectedVariant.outOfStock) {
      const next = getFirstAvailableVariant(variantsHere);
      if (next && next.id !== selectedVariantId) setSelectedVariantId(next.id);
    }
  }, [variantsHere, selectedVariant, selectedVariantId]);

  // el precio que se muestra y se cobra es el del sabor elegido (si tiene precio propio)
  const pricedPresentation = useMemo(
    () => presentationForVariant(currentPresentation, selectedVariant),
    [currentPresentation, selectedVariant]
  );

  const presentationPricing = useMemo(
    () => (pricedPresentation ? resolvePresentationPricing(pricedPresentation) : null),
    [pricedPresentation]
  );

  const displayName = normalizeProductName(line.name, line.category);
  const canAdd =
    !preview &&
    selectedVariant &&
    !selectedVariant.outOfStock &&
    !line.outOfStock &&
    currentPresentation &&
    !currentPresentation.outOfStock;
  const stockBlocksAdd =
    line.outOfStock || Boolean(selectedVariant?.outOfStock) || Boolean(currentPresentation?.outOfStock);

  const handleAdd = () => {
    if (!canAdd) return;
    onAddToCart(line, selectedVariant, pricedPresentation);
  };

  return (
    <article className="product-card flavor-line-card">
      <div className="product-media">
        <img src={line.image} alt={displayName} className="product-image" loading="lazy" decoding="async" />
        <ProductPromoBadge promoLabel={presentationPricing?.promoLabel ?? currentPresentation?.extraBadge ?? null} />
        <ProductNewBadge isNew={line.isNew} />
        <GiftTag text={line.giftTag} />
      </div>
      <div className="product-content">
        <h3>{displayName}</h3>
        <ProductNutritionBadges
          isVegan={selectedVariant?.isVegan}
          isKeto={line.isKeto}
          isGlutenFree={line.isGlutenFree}
        />
        {pricedPresentation && <ProductPresentationPrice presentation={pricedPresentation} />}

        {preview ? (
          <p className="product-preview-note">Vista previa del catálogo</p>
        ) : (
          <div className="flavor-line-actions">
            <label className="flavor-line-flavor-field">
              <span className="flavor-line-flavor-label">Sabor</span>
              <select
                className="flavor-line-select"
                aria-label="Sabor"
                value={selectedVariantId}
                onChange={(event) => setSelectedVariantId(event.target.value)}
                disabled={line.outOfStock}
              >
                {variantsHere.map((variant) => (
                  <option key={variant.id} value={variant.id} disabled={variant.outOfStock}>
                    {variant.label}
                    {variant.outOfStock ? " (sin stock)" : ""}
                  </option>
                ))}
              </select>
            </label>

            {line.presentations.length > 1 ? (
              <QuantitySelector
                idPrefix={`${line.id}-line`}
                presentations={line.presentations}
                value={selectedPresentation}
                onChange={setSelectedPresentation}
              />
            ) : (
              currentPresentation?.label && (
                <QuantitySelector
                  idPrefix={`${line.id}-line`}
                  presentations={line.presentations}
                  value={currentPresentation.label}
                  readOnly
                />
              )
            )}

            <button
              type="button"
              className={`button primary ${canAdd ? "" : "disabled"}`.trim()}
              onClick={handleAdd}
              disabled={!canAdd}
            >
              {stockBlocksAdd ? "Sin stock" : line?.byOrder ? "📝 Encargar" : "Agregar al carrito"}
            </button>
          </div>
        )}
      </div>
    </article>
  );
}
