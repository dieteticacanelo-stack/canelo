import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import CollapsibleSection from "./CollapsibleSection";
import { fetchSyncSettings, fetchSystemItems, saveSyncSettings, saveSystemLinks } from "../api/adminCatalog";
import { searchSystemItems } from "../utils/systemSearch";
import { suggestSystemLink } from "../utils/suggestSystemLink";

const FILTERS = [
  { id: "pendientes", label: "Para revisar" },
  { id: "vinculados", label: "Vinculados" },
  { id: "ignorados", label: "Ignorados" },
  { id: "todos", label: "Todos" },
];

function linkKey(item) {
  return `${item.productId ?? ""}|${item.presentationLabel ?? ""}|${item.variantId ?? ""}`;
}

// En la lista se ve el nombre y los tamaños, así se distinguen productos con el mismo nombre
// (ej. "Jugo Smudis · 500ml" y "Jugo Smudis · 1L").
export function productOptionLabel(product) {
  const sizes = (product.presentations ?? []).map((p) => p.label).filter(Boolean);
  return sizes.length ? `${product.name} · ${sizes.join(" / ")}` : product.name;
}

export default function SystemSyncPanel({ products, onLinksSaved, focus }) {
  const [isOpen, setIsOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [filter, setFilter] = useState("pendientes");
  const [search, setSearch] = useState("");
  const [drafts, setDrafts] = useState({}); // id -> {productId, presentationLabel, variantId}
  const [saving, setSaving] = useState(false);
  const [enforceNp, setEnforceNp] = useState(null);
  const [onlyIds, setOnlyIds] = useState(null); // al venir desde una alerta: mostrar solo esos ítems
  const rootRef = useRef(null);

  useEffect(() => {
    if (!focus) return;
    setIsOpen(true);
    setFilter("todos");
    setSearch(focus.search ?? "");
    setOnlyIds(focus.ids?.length ? focus.ids : null);
    requestAnimationFrame(() => rootRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }, [focus]);

  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const sortedProducts = useMemo(
    () => [...products].sort((a, b) => a.name.localeCompare(b.name, "es")),
    [products]
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [list, settings] = await Promise.all([fetchSystemItems(), fetchSyncSettings()]);
      setItems(list);
      setEnforceNp(Boolean(settings?.enforceNp));
    } catch (err) {
      setError(err.message || "No se pudieron leer los productos del sistema.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) load();
  }, [isOpen, load]);

  const suggestions = useMemo(() => {
    const map = new Map();
    for (const item of items) {
      if (item.productId || item.ignored) continue;
      const s = suggestSystemLink(item.nombre, products);
      if (s) map.set(item.id, s);
    }
    return map;
  }, [items, products]);

  const counts = useMemo(() => {
    const c = { pendientes: 0, vinculados: 0, ignorados: 0, todos: items.length };
    for (const item of items) {
      if (item.ignored) c.ignorados += 1;
      else if (item.productId) c.vinculados += 1;
      else c.pendientes += 1;
    }
    return c;
  }, [items]);

  const npSinVincular = useMemo(
    () => items.filter((i) => i.enVenta && !i.productId && !i.ignored).length,
    [items]
  );

  const productsById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const isSearching = search.trim().length > 0;

  const visibleItems = useMemo(() => {
    // Al buscar se busca en TODOS (vinculados, sin vincular e ignorados), sin importar el filtro de arriba.
    if (isSearching) {
      return searchSystemItems(items, search, { productsById, suggestions }).sort(
        (a, b) => Number(b.enVenta) - Number(a.enVenta) || a.nombre.localeCompare(b.nombre, "es")
      );
    }
    return items
      .filter((item) => {
        if (filter === "pendientes") return !item.productId && !item.ignored;
        if (filter === "vinculados") return Boolean(item.productId) && !item.ignored;
        if (filter === "ignorados") return item.ignored;
        return true;
      })
      .filter((item) => !onlyIds || onlyIds.includes(item.id))
      .sort((a, b) => Number(b.enVenta) - Number(a.enVenta) || a.nombre.localeCompare(b.nombre, "es"));
  }, [items, filter, search, isSearching, onlyIds, productsById, suggestions]);

  const currentValue = (item) => {
    if (drafts[item.id]) return drafts[item.id];
    if (item.productId) return item;
    const s = suggestions.get(item.id);
    return s ?? { productId: null, presentationLabel: null, variantId: null };
  };

  const setDraft = (item, patch) => {
    setDrafts((prev) => {
      const base = prev[item.id] ?? currentValue(item);
      const next = { productId: base.productId, presentationLabel: base.presentationLabel, variantId: base.variantId, ...patch };
      if (patch.productId !== undefined && patch.productId !== base.productId) {
        const product = productById.get(patch.productId);
        next.presentationLabel = product?.presentations?.length === 1 ? product.presentations[0].label : null;
        next.variantId = null;
      }
      return { ...prev, [item.id]: next };
    });
  };

  const persist = async (links, message) => {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const saved = [];
      for (let i = 0; i < links.length; i += 40) {
        saved.push(...(await saveSystemLinks(links.slice(i, i + 40))));
      }
      const byId = new Map(saved.map((s) => [s.id, s]));
      setItems((prev) => prev.map((item) => byId.get(item.id) ?? item));
      setDrafts((prev) => {
        const next = { ...prev };
        for (const s of saved) delete next[s.id];
        return next;
      });
      setNotice(message);
      onLinksSaved?.();
    } catch (err) {
      setError(err.message || "No se pudieron guardar los vínculos.");
    } finally {
      setSaving(false);
    }
  };

  const saveOne = (item) => {
    const v = currentValue(item);
    if (!v.productId) {
      setError("Elegí un producto de la web para vincular.");
      return;
    }
    persist([{ id: item.id, ...v, ignored: false }], `“${item.nombre}” vinculado.`);
  };

  const ignoreOne = (item) =>
    persist([{ id: item.id, ignored: !item.ignored }], item.ignored ? "Vuelve a la lista." : "Ignorado: no se usa en la web.");

  const unlinkOne = (item) =>
    persist([{ id: item.id, productId: null, ignored: false }], `“${item.nombre}” desvinculado.`);

  const acceptConfident = () => {
    const links = [];
    for (const item of items) {
      if (item.productId || item.ignored || drafts[item.id]) continue;
      const s = suggestions.get(item.id);
      if (s?.confident) links.push({ id: item.id, productId: s.productId, presentationLabel: s.presentationLabel, variantId: s.variantId });
    }
    if (!links.length) {
      setNotice("No hay sugerencias seguras para aceptar.");
      return;
    }
    persist(links, `Se vincularon ${links.length} productos.`);
  };

  const linkedWithoutNp = useMemo(
    () => items.filter((i) => i.productId && !i.ignored && !i.enVenta).length,
    [items]
  );

  const toggleEnforce = async () => {
    const next = !enforceNp;
    if (next && linkedWithoutNp > 0) {
      const ok = window.confirm(
        `Se van a ocultar de la web ${linkedWithoutNp} producto(s) vinculados que no tienen NP activado en el sistema. ¿Seguimos?`
      );
      if (!ok) return;
    }
    setSaving(true);
    setError("");
    try {
      const res = await saveSyncSettings({ enforceNp: next });
      setEnforceNp(Boolean(res?.enforceNp));
      setNotice(next ? "Listo: en la web solo se ven los productos con NP activado." : "Regla NP apagada: se ven todos los productos vinculados.");
      onLinksSaved?.();
    } catch (err) {
      setError(err.message || "No se pudo guardar el ajuste.");
    } finally {
      setSaving(false);
    }
  };

  const confidentCount = useMemo(
    () => items.filter((i) => !i.productId && !i.ignored && suggestions.get(i.id)?.confident).length,
    [items, suggestions]
  );

  return (
    <div ref={rootRef} className="system-sync-anchor">
    <CollapsibleSection
      title={`Sistema del local${counts.pendientes ? ` · ${counts.pendientes} para revisar` : ""}`}
      isOpen={isOpen}
      onToggle={() => setIsOpen((v) => !v)}
      className="system-sync-section"
    >
      <div className="system-sync">
        {loading && <p className="field-label">Cargando productos del sistema…</p>}
        {error && <p className="admin-error">{error}</p>}
        {notice && <p className="system-sync-notice">{notice}</p>}

        {!loading && items.length === 0 && !error && (
          <p className="field-label">
            Todavía no llegó nada del sistema del local. Cuando lo conectes, sus productos aparecen acá para
            emparejarlos con los de la web.
          </p>
        )}

        {items.length > 0 && (
          <>
            {enforceNp !== null && (
              <div className={`system-sync-enforce ${enforceNp ? "on" : ""}`}>
                <div>
                  <strong>
                    {enforceNp ? "✔ Solo se ve en la web lo que tiene NP activado" : "Regla NP apagada"}
                  </strong>
                  <p>
                    {enforceNp
                      ? "Si desactivás NP en el sistema, el producto desaparece de la web."
                      : `Por ahora se ven todos los productos vinculados, tengan o no NP. Activala cuando termines de vincular y de marcar NP en el sistema.${linkedWithoutNp ? ` Hoy se ocultarían ${linkedWithoutNp}.` : ""}`}
                  </p>
                </div>
                <button type="button" className={`button ${enforceNp ? "" : "primary"}`} disabled={saving} onClick={toggleEnforce}>
                  {enforceNp ? "Apagar regla" : "Activar regla NP"}
                </button>
              </div>
            )}

            {npSinVincular > 0 && (
              <p className="system-sync-alert">
                ⚠ {npSinVincular} producto{npSinVincular === 1 ? "" : "s"} con NP activado todavía no
                {npSinVincular === 1 ? " está" : " están"} en la web. Vinculalos a un producto existente o, en el sistema, tocá
                “✏️ Editar todo” en ese producto para cargarlo en la web.
              </p>
            )}

            <div className="system-sync-toolbar">
              <div className="system-sync-filters" role="tablist">
                {FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className={`presentation-chip ${filter === f.id ? "active" : ""}`}
                    onClick={() => setFilter(f.id)}
                  >
                    {f.label} ({counts[f.id]})
                  </button>
                ))}
              </div>
              <input
                type="search"
                className="system-sync-search"
                placeholder="Buscar por nombre del sistema o de la web…"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  if (e.target.value) setOnlyIds(null);
                }}
              />
              {confidentCount > 0 && (
                <button type="button" className="button primary" disabled={saving} onClick={acceptConfident}>
                  Aceptar {confidentCount} sugerencias seguras
                </button>
              )}
            </div>

            {isSearching && (
              <p className="system-sync-notice">
                {visibleItems.length
                  ? `${visibleItems.length} resultado${visibleItems.length === 1 ? "" : "s"} buscando en todos (vinculados, sin vincular e ignorados).`
                  : "No encontré nada con esas palabras, ni con una letra de diferencia. Probá con una sola palabra clave."}
              </p>
            )}

            {onlyIds && !isSearching && (
              <p className="system-sync-notice alert-focus-note">
                Mostrando {visibleItems.length === 1 ? "el producto" : `los ${visibleItems.length} productos`} de la alerta.{" "}
                <button type="button" className="link-button" onClick={() => setOnlyIds(null)}>
                  Ver todos
                </button>
              </p>
            )}

            <ul className="system-sync-list">
              {visibleItems.map((item) => {
                const v = currentValue(item);
                const product = v.productId ? productById.get(v.productId) : null;
                const suggestion = suggestions.get(item.id);
                const isSuggested = !item.productId && !drafts[item.id] && suggestion;
                const dirty = item.productId && drafts[item.id] && linkKey(drafts[item.id]) !== linkKey(item);
                return (
                  <li key={item.id} className={`system-sync-row ${item.enVenta ? "is-np" : ""}`}>
                    <div className="system-sync-item">
                      <strong>{item.nombre || "(sin nombre)"}</strong>
                      <span className="system-sync-meta">
                        {item.enVenta ? "✔ En venta" : "NP"} · Stock {item.sinStock ? "0 (sin stock)" : item.stockQty}
                        {item.oferta ? " · 🏷 oferta" : ""}
                      </span>
                    </div>

                    {item.ignored ? (
                      <div className="system-sync-controls">
                        <span className="field-label">Ignorado</span>
                        <button type="button" className="button" disabled={saving} onClick={() => ignoreOne(item)}>
                          Volver a usar
                        </button>
                      </div>
                    ) : (
                      <div className="system-sync-controls">
                        <select
                          value={v.productId ?? ""}
                          onChange={(e) => setDraft(item, { productId: e.target.value || null })}
                          aria-label="Producto de la web"
                        >
                          <option value="">— Elegir producto de la web —</option>
                          {sortedProducts.map((p) => (
                            <option key={p.id} value={p.id}>
                              {productOptionLabel(p)}
                            </option>
                          ))}
                        </select>
                        {product && product.presentations.length > 1 && (
                          <select
                            value={v.presentationLabel ?? ""}
                            onChange={(e) => setDraft(item, { presentationLabel: e.target.value || null })}
                            aria-label="Tamaño"
                          >
                            <option value="">Todos los tamaños</option>
                            {product.presentations.map((p) => (
                              <option key={p.label} value={p.label}>
                                {p.label}
                              </option>
                            ))}
                          </select>
                        )}
                        {product && product.variants?.length > 0 && (
                          <select
                            value={v.variantId ?? ""}
                            onChange={(e) => setDraft(item, { variantId: e.target.value || null })}
                            aria-label="Sabor"
                          >
                            <option value="">Todos los sabores</option>
                            {product.variants.map((variant) => (
                              <option key={variant.id} value={variant.id}>
                                {variant.label}
                              </option>
                            ))}
                          </select>
                        )}
                        {isSuggested && (
                          <span className={`system-sync-hint ${suggestion.confident ? "ok" : ""}`}>
                            {suggestion.confident ? "Sugerencia segura" : "Sugerencia: revisar"}
                          </span>
                        )}
                        {(!item.productId || dirty) && (
                          <button type="button" className="button primary" disabled={saving || !v.productId} onClick={() => saveOne(item)}>
                            Vincular
                          </button>
                        )}
                        {item.productId && !dirty && (
                          <button type="button" className="button" disabled={saving} onClick={() => unlinkOne(item)}>
                            Desvincular
                          </button>
                        )}
                        <button type="button" className="button ghost" disabled={saving} onClick={() => ignoreOne(item)}>
                          Ignorar
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </CollapsibleSection>
    </div>
  );
}
