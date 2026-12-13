import { BACK_ACTIONS, resolveBackNavigation } from "./resolveBackNavigation";

export function createBrowserBackHandler({
  getNavigationState,
  onCloseLayer,
  onSwitchToCatalogo,
  onConfirmExit,
  pushState,
}) {
  return function handlePopState(event) {
    const state = event?.state ?? null;
    // la página con la que se entró a la tienda lleva base: true; volver ahí es "querer salir".
    // Un link interno (#/producto/...) también dispara popstate, con state vacío: eso no es salir.
    const isExitEntry = Boolean(state?.base);
    const action = resolveBackNavigation({ ...getNavigationState(), isExitEntry });

    if (action.type === BACK_ACTIONS.ALLOW_EXIT) {
      return { handled: false };
    }

    pushState();

    if (action.type === BACK_ACTIONS.CLOSE_LAYER) {
      onCloseLayer(action.layer);
    } else if (action.type === BACK_ACTIONS.SWITCH_TO_CATALOGO) {
      onSwitchToCatalogo();
    } else if (action.type === BACK_ACTIONS.CONFIRM_EXIT) {
      onConfirmExit();
    }

    return { handled: true };
  };
}
