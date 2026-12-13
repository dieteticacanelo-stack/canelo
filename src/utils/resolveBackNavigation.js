export const BACK_ACTIONS = {
  CLOSE_LAYER: "close_layer",
  SWITCH_TO_CATALOGO: "switch_to_catalogo",
  CONFIRM_EXIT: "confirm_exit",
  ALLOW_EXIT: "allow_exit",
};

const LAYER_PRIORITY = ["productEdit", "adminLogin", "flavorPicker", "cart"];

// isExitEntry: el "atrás" llevó a la primera página con la que se entró (o sea, el próximo atrás sale de la tienda).
// Si es un atrás entre páginas de la tienda (por ejemplo, de la ficha de un producto al listado), se deja pasar.
export function resolveBackNavigation({ layers, isAdmin, activeView, cartItemCount, isExitEntry = true }) {
  for (const layer of LAYER_PRIORITY) {
    if (layers[layer]) {
      return { type: BACK_ACTIONS.CLOSE_LAYER, layer };
    }
  }

  if (isAdmin && activeView === "gestion") {
    return { type: BACK_ACTIONS.SWITCH_TO_CATALOGO };
  }

  if (cartItemCount > 0 && isExitEntry) {
    return { type: BACK_ACTIONS.CONFIRM_EXIT };
  }

  return { type: BACK_ACTIONS.ALLOW_EXIT };
}

export function shouldWarnBeforeUnload(cartItemCount) {
  return cartItemCount > 0;
}

export const EXIT_CONFIRM_MESSAGE =
  "¿Querés salir de la tienda? Tu carrito todavía tiene productos.";
