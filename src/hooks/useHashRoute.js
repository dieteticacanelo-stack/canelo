import { useEffect, useState } from "react";
import { parseRoute } from "../utils/siteContent";

// Cada página del historial lleva un id (history.state.cv). Al volver con la flecha del navegador
// se reconoce la página por ese id y se vuelve a la misma altura donde estaba el cliente.
const scrollById = new Map();
let currentId = null;
let counter = 0;

function newId() {
  counter += 1;
  return `v${Date.now().toString(36)}${counter}`;
}

function ensureId(isEntry = false) {
  const state = window.history.state;
  if (state && state.cv) return { id: state.cv, traverse: true };
  const id = newId();
  try {
    window.history.replaceState({ ...(state ?? {}), cv: id, ...(isEntry ? { base: true } : {}) }, "");
  } catch {
    /* sin historial */
  }
  return { id, traverse: false };
}

function restoreScroll(target) {
  const started = Date.now();
  const attempt = () => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    if (max >= target - 2 || Date.now() - started > 1500) {
      window.scrollTo({ top: Math.min(target, Math.max(0, max)) });
      return;
    }
    requestAnimationFrame(attempt);
  };
  requestAnimationFrame(attempt);
}

function readRoute(traverse, id) {
  return { ...parseRoute(window.location.hash), viewId: id, isTraverse: traverse };
}

export function useHashRoute() {
  const [route, setRoute] = useState(() => {
    const { id } = ensureId(true);
    currentId = id;
    return readRoute(false, id);
  });

  useEffect(() => {
    try {
      if ("scrollRestoration" in window.history) window.history.scrollRestoration = "manual";
    } catch {
      /* no disponible */
    }
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (currentId) scrollById.set(currentId, window.scrollY);
      });
    };
    const onChange = () => {
      const { id, traverse } = ensureId();
      currentId = id;
      setRoute(readRoute(traverse, id));
      const saved = traverse ? scrollById.get(id) : undefined;
      if (saved != null && saved > 0) restoreScroll(saved);
      else window.scrollTo({ top: 0 });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("hashchange", onChange);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("hashchange", onChange);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);
  return route;
}
