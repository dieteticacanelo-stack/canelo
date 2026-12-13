import { buildCartPresentationFields } from "../utils/cartItemPricing";
import { buildFlavorLineCartItem } from "../utils/flavorLineCart";
import { clampToStock, maxAllowed, stockLimitFields } from "../utils/cartStock";

export const cartInitialState = {
  items: [],
};

export function cartReducer(state, action) {
  switch (action.type) {
    case "ADD_FLAVOR_LINE_ITEM": {
      const { line, variant, presentation } = action.payload;
      const wanted = Math.max(1, Math.floor(Number(action.payload.quantity) || 1));
      const nextItem = buildFlavorLineCartItem({ line, variant, presentation });
      const existing = state.items.find((item) => item.key === nextItem.key);
      const current = existing?.quantity ?? 0;
      const limited = { ...(existing ?? {}), ...nextItem, quantity: current };
      const add = Math.min(wanted, maxAllowed(state.items, limited) - current);
      if (add <= 0) return state;

      if (existing) {
        return {
          ...state,
          items: state.items.map((item) =>
            item.key === nextItem.key ? { ...item, quantity: item.quantity + add } : item
          ),
        };
      }

      return {
        ...state,
        items: [...state.items, { ...nextItem, quantity: add }],
      };
    }
    case "ADD_ITEM": {
      const { product, presentation } = action.payload;
      const key = `${product.id}-${presentation.label}`;
      const existing = state.items.find((item) => item.key === key);
      const priceFields = buildCartPresentationFields(presentation);
      const limits = stockLimitFields(presentation);
      const current = existing?.quantity ?? 0;
      const wanted = Math.max(1, Math.floor(Number(action.payload.quantity) || 1));
      const add = Math.min(wanted, maxAllowed(state.items, { key, ...limits }) - current);
      if (add <= 0) return state;

      if (existing) {
        return {
          ...state,
          items: state.items.map((item) =>
            item.key === key ? { ...item, ...limits, quantity: item.quantity + add } : item
          ),
        };
      }

      return {
        ...state,
        items: [
          ...state.items,
          {
            key,
            productId: product.id,
            name: product.name,
            image: product.image,
            presentation: presentation.label,
            ...priceFields,
            ...limits,
            quantity: add,
          },
        ],
      };
    }
    case "SET_QUANTITY": {
      const { key, quantity } = action.payload;

      if (quantity <= 0) {
        return {
          ...state,
          items: state.items.filter((item) => item.key !== key),
        };
      }

      return {
        ...state,
        items: state.items.map((item) =>
          item.key === key ? { ...item, quantity: Math.max(1, Math.min(quantity, maxAllowed(state.items, item))) } : item
        ),
      };
    }
    case "REMOVE_ITEM":
      return {
        ...state,
        items: state.items.filter((item) => item.key !== action.payload.key),
      };
    case "RECONCILE_WITH_CATALOG":
      return {
        ...state,
        items: clampToStock(action.payload.items),
      };
    case "CLEAR_CART":
      return cartInitialState;
    case "RESTORE_ITEMS":
      return {
        ...state,
        items: Array.isArray(action.payload.items) ? action.payload.items : [],
      };
    default:
      return state;
  }
}

export function computeCartTotals(items) {
  const subtotal = items.reduce((acc, item) => acc + item.unitPrice * item.quantity, 0);
  return {
    subtotal,
    total: subtotal,
    totalItems: items.reduce((acc, item) => acc + item.quantity, 0),
  };
}
