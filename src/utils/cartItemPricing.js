import { resolvePresentationPricing } from "./presentationPricing";

export function buildCartPresentationFields(presentation) {
  const pricing = resolvePresentationPricing(presentation);
  const fields = {
    unitPrice: pricing.salePrice,
    listPrice: pricing.listPrice,
  };

  if (pricing.hasDiscount) {
    const discountAmount = Math.round(Number(presentation.discountAmount));
    if (discountAmount > 0) {
      fields.discountAmount = discountAmount;
    } else {
      fields.discountPercent = Number(presentation.discountPercent);
    }
    if (pricing.offerCondition) fields.offerCondition = pricing.offerCondition;
  }

  return fields;
}

export function itemHasCartDiscount(item) {
  const discountPercent = Number(item?.discountPercent);
  if (Number.isInteger(discountPercent) && discountPercent >= 1 && discountPercent <= 99) return true;
  const discountAmount = Number(item?.discountAmount);
  return Number.isFinite(discountAmount) && discountAmount > 0;
}

export function cartItemPromoLabel(item) {
  const discountPercent = Number(item?.discountPercent);
  if (Number.isInteger(discountPercent) && discountPercent >= 1) return `${discountPercent}% OFF`;
  const discountAmount = Number(item?.discountAmount);
  if (discountAmount > 0) return `-$${Math.round(discountAmount).toLocaleString("es-AR")}`;
  return null;
}
