function isValidDiscountPercent(value) {
  return Number.isInteger(value) && value >= 1 && value <= 99;
}

function formatAmountLabel(amount) {
  return `-$${Math.round(amount).toLocaleString("es-AR")}`;
}

export function resolvePresentationPricing(presentation) {
  const listPrice = Math.round(Number(presentation?.price));
  const discountPercent = Number(presentation?.discountPercent);
  const discountAmount = Math.round(Number(presentation?.discountAmount));
  const offerCondition = presentation?.offerCondition || null;
  const offerIcon = presentation?.offerIcon || null;

  if (Number.isFinite(discountAmount) && discountAmount > 0 && discountAmount < listPrice) {
    return {
      listPrice,
      salePrice: listPrice - discountAmount,
      promoLabel: formatAmountLabel(discountAmount),
      hasDiscount: true,
      ...(offerCondition ? { offerCondition, offerIcon } : {}),
    };
  }

  const hasDiscount = isValidDiscountPercent(discountPercent);
  const salePrice = hasDiscount
    ? Math.round(listPrice * (1 - discountPercent / 100))
    : listPrice;

  return {
    listPrice,
    salePrice,
    promoLabel: hasDiscount ? `${discountPercent}% OFF` : null,
    hasDiscount,
    ...(hasDiscount && offerCondition ? { offerCondition, offerIcon } : {}),
  };
}
