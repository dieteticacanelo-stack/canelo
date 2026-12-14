import { formatPrice } from "../utils/whatsapp";
import { resolvePresentationPricing } from "../utils/presentationPricing";

export default function ProductPresentationPrice({ presentation, className = "product-price" }) {
  const pricing = resolvePresentationPricing(presentation);
  const lowStock = Number(presentation?.lowStock) > 0 && !presentation?.outOfStock && presentation?.lowStockBadge !== false
    ? Number(presentation.lowStock)
    : 0;

  const extras = (
    <>
      {pricing.offerCondition && (
        <span className="product-offer-condition">
          {pricing.offerIcon ? `${pricing.offerIcon} ` : ""}
          {pricing.offerCondition}
        </span>
      )}
      {(presentation?.offerExtras ?? []).map((extra) => (
        <span key={extra.text} className="product-offer-condition">
          {extra.icon ? `${extra.icon} ` : ""}
          {extra.text}
        </span>
      ))}
      {lowStock > 0 && (
        <p className="product-low-stock">
          {lowStock === 1 ? "¡Última unidad!" : `¡Últimas ${lowStock} unidades!`}
        </p>
      )}
    </>
  );

  if (!pricing.hasDiscount) {
    return (
      <>
        <p className={className}>{formatPrice(pricing.salePrice)}</p>
        {extras}
      </>
    );
  }

  return (
    <>
      <p className={`${className} product-price-promo`.trim()}>
        <span className="product-price-list">{formatPrice(pricing.listPrice)}</span>{" "}
        <span className="product-price-sale">{formatPrice(pricing.salePrice)}</span>
      </p>
      {extras}
    </>
  );
}
