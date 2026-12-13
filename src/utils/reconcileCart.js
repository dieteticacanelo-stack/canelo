import { buildCartPresentationFields } from "./cartItemPricing";
import { productHasFlavorVariants } from "./sanitizeCatalog";
import { resolveVariantImage } from "./variantImage.js";
import { presentationForVariant } from "./variantPrice.js";
import { stockLimitFields, stripStockFields } from "./cartStock.js";

function cartItemMatchesCatalogSnapshot(item, nextItem) {
  return (
    nextItem.name === item.name &&
    nextItem.image === item.image &&
    nextItem.unitPrice === item.unitPrice &&
    nextItem.listPrice === item.listPrice &&
    (nextItem.discountPercent ?? null) === (item.discountPercent ?? null) &&
    (nextItem.discountAmount ?? null) === (item.discountAmount ?? null) &&
    (nextItem.offerCondition ?? null) === (item.offerCondition ?? null) &&
    nextItem.presentation === item.presentation &&
    (nextItem.maxQuantity ?? null) === (item.maxQuantity ?? null) &&
    (nextItem.groupMax ?? null) === (item.groupMax ?? null)
  );
}

function stripMissingDiscountFields(nextItem, priceFields) {
  for (const key of ["discountPercent", "discountAmount", "offerCondition"]) {
    if (!priceFields[key]) delete nextItem[key];
  }
}

function buildCatalogIndexes(products) {
  const productById = new Map();
  const flavorLineByVariantId = new Map();

  for (const product of products) {
    productById.set(product.id, product);
    if (!productHasFlavorVariants(product.productType) || !Array.isArray(product.variants)) {
      continue;
    }

    for (const variant of product.variants) {
      flavorLineByVariantId.set(variant.id, { line: product, variant });
    }
  }

  return { productById, flavorLineByVariantId };
}

export function reconcileCartItems(cartItems, products) {
  if (!cartItems.length) {
    return { items: [], removedCount: 0, updatedCount: 0 };
  }

  const { productById, flavorLineByVariantId } = buildCatalogIndexes(products);
  let removedCount = 0;
  let updatedCount = 0;
  const nextItems = [];

  for (const item of cartItems) {
    const flavorEntry = flavorLineByVariantId.get(item.productId);

    if (flavorEntry) {
      const { line, variant } = flavorEntry;

      if (variant.outOfStock || line.outOfStock) {
        removedCount += 1;
        continue;
      }

      const presentation = line.presentations.find((entry) => entry.label === item.presentation);

      if (!presentation || presentation.outOfStock || variant.availability?.[presentation.label]) {
        removedCount += 1;
        continue;
      }

      const priceFields = buildCartPresentationFields(presentationForVariant(presentation, variant));
      const nextItem = {
        ...stripStockFields(item),
        ...stockLimitFields(presentation, variant, `${line.id}-${presentation.label}`),
        key: `${variant.id}-${presentation.label}`,
        lineId: line.id,
        flavorLabel: variant.label,
        name: `${line.name} — ${variant.label}`,
        image: resolveVariantImage(variant, line),
        presentation: presentation.label,
        ...priceFields,
      };

      stripMissingDiscountFields(nextItem, priceFields);

      if (!cartItemMatchesCatalogSnapshot(item, nextItem)) {
        updatedCount += 1;
      }

      nextItems.push(nextItem);
      continue;
    }

    const product = productById.get(item.productId);

    if (!product || product.outOfStock) {
      removedCount += 1;
      continue;
    }

    const presentation = product.presentations.find((entry) => entry.label === item.presentation);

    if (!presentation || presentation.outOfStock) {
      removedCount += 1;
      continue;
    }

    const priceFields = buildCartPresentationFields(presentation);
    const nextItem = {
      ...stripStockFields(item),
      ...stockLimitFields(presentation),
      key: `${product.id}-${presentation.label}`,
      name: product.name,
      image: product.image,
      presentation: presentation.label,
      ...priceFields,
    };

    stripMissingDiscountFields(nextItem, priceFields);

    if (!cartItemMatchesCatalogSnapshot(item, nextItem)) {
      updatedCount += 1;
    }

    nextItems.push(nextItem);
  }

  return { items: nextItems, removedCount, updatedCount };
}
