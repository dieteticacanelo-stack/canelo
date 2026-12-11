import { useEffect, useRef, useState } from "react";
import { routeHref } from "../utils/siteContent";

// Barra negra de navegación: Inicio, Tienda (con categorías), Ofertas y páginas.
export default function SiteNav({ menu, categories, route, mobileOpen: openProp, onMobileOpenChange }) {
  const [openState, setOpenState] = useState(false);
  // el botón ☰ del encabezado puede abrir el menú en el celular
  const mobileOpen = openProp ?? openState;
  const setMobileOpen = (v) => {
    const next = typeof v === "function" ? v(mobileOpen) : v;
    if (onMobileOpenChange) onMobileOpenChange(next);
    else setOpenState(next);
  };
  const [shopOpen, setShopOpen] = useState(false);
  const navRef = useRef(null);
  const canHover = typeof window !== "undefined" && window.matchMedia?.("(hover: hover)").matches;

  useEffect(() => {
    setMobileOpen(false);
    setShopOpen(false);
  }, [route]);

  useEffect(() => {
    const onClick = (e) => {
      if (navRef.current && !navRef.current.contains(e.target)) setShopOpen(false);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  const items = (menu ?? []).filter((item) => item.visible);
  if (!items.length) return null;

  const isActive = (item) => {
    if (item.type === "home") return route.kind === "home";
    if (item.type === "shop") return route.kind === "category";
    if (item.type === "offers") return route.kind === "offers";
    if (item.type === "page") return route.kind === "page" && route.slug === item.page;
    return false;
  };

  return (
    <nav className={`site-nav ${mobileOpen ? "is-open" : ""}`} aria-label="Menú principal" ref={navRef}>
      <button
        type="button"
        className="site-nav-toggle"
        aria-expanded={mobileOpen}
        onClick={() => setMobileOpen((v) => !v)}
      >
        <span aria-hidden="true">{mobileOpen ? "✕" : "☰"}</span> Menú
      </button>
      <ul className="site-nav-list">
        {items.map((item) =>
          item.type === "shop" ? (
            <li
              key={item.id}
              className={`site-nav-item has-dropdown ${shopOpen ? "open" : ""}`}
              onMouseEnter={() => canHover && setShopOpen(true)}
              onMouseLeave={() => canHover && setShopOpen(false)}
            >
              <button
                type="button"
                className={`site-nav-link ${isActive(item) ? "active" : ""}`}
                aria-expanded={shopOpen}
                onClick={(e) => {
                  e.stopPropagation();
                  setShopOpen((v) => !v);
                }}
              >
                {item.label} <span className="site-nav-caret" aria-hidden="true">⌄</span>
              </button>
              <ul className="site-nav-dropdown">
                <li>
                  <a href="#/" onClick={() => setShopOpen(false)}>Ver todo</a>
                </li>
                {categories.map((category) => (
                  <li key={category}>
                    <a href={`#/categoria/${encodeURIComponent(category)}`} onClick={() => setShopOpen(false)}>
                      {category}
                    </a>
                  </li>
                ))}
              </ul>
            </li>
          ) : (
            <li key={item.id} className="site-nav-item">
              <a
                className={`site-nav-link ${isActive(item) ? "active" : ""}`}
                href={routeHref(item)}
                {...(item.type === "link" ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              >
                {item.label}
              </a>
            </li>
          )
        )}
      </ul>
    </nav>
  );
}
