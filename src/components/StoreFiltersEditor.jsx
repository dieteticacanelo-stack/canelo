import { useMemo, useState } from "react";
import { saveSiteRequest, updateProduct } from "../api/adminCatalog";
import { sanitizeSite } from "../utils/siteContent";
import { FILTER_ICONS, builtinFlag, newFilterId, productInFilter } from "../utils/storeFilters";
import { isGlutenFreeFilterCategory } from "../utils/productCategories";

const norm = (v) =>
  String(v ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

// Gestión → Productos → Filtros de tienda: crear, ordenar, ocultar, borrar y sumar o sacar productos.
// Todo se guarda solo al tocar.
export default function StoreFiltersEditor({ site, onSiteSaved, products = [], shelfCategories = [], onProductsChanged }) {
  const filters = useMemo(() => site?.filters ?? [], [site]);
  const [openId, setOpenId] = useState(null);
  const [search, setSearch] = useState("");
  const [renaming, setRenaming] = useState(null);
  const [renameValue, setRenameValue] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const sortedProducts = useMemo(
    () => [...products].sort((a, b) => String(a.name).localeCompare(String(b.name), "es")),
    [products]
  );

  const run = async (label, task, okMessage) => {
    setBusy(label);
    setError("");
    setMessage("");
    try {
      await task();
      if (okMessage) setMessage(okMessage);
    } catch (err) {
      setError(err?.message || "No se pudo guardar.");
    } finally {
      setBusy("");
    }
  };

  const saveFilters = async (next) => {
    const saved = sanitizeSite(await saveSiteRequest(sanitizeSite({ ...site, filters: next })));
    onSiteSaved?.(saved);
    return saved;
  };

  const patch = (id, change) => filters.map((f) => (f.id === id ? { ...f, ...change } : f));

  const move = (index, delta) => {
    const target = index + delta;
    if (target < 0 || target >= filters.length) return;
    const next = [...filters];
    [next[index], next[target]] = [next[target], next[index]];
    run("orden", () => saveFilters(next));
  };

  const isLocked = (filter, product) => filter.builtin === "gluten" && isGlutenFreeFilterCategory(product.category);

  // Sumar o sacar productos. Los 3 de siempre cambian la casilla del producto; los nuevos, su lista.
  const setMembers = (filter, ids, add) =>
    run(
      "productos",
      async () => {
        const flag = builtinFlag(filter);
        if (flag) {
          for (const id of ids) {
            await updateProduct(id, { [flag]: add });
          }
          await onProductsChanged?.();
        } else {
          const current = new Set(filter.productIds ?? []);
          ids.forEach((id) => (add ? current.add(id) : current.delete(id)));
          await saveFilters(patch(filter.id, { productIds: [...current] }));
        }
      },
      ids.length > 1 ? `${add ? "Sumados" : "Sacados"} ${ids.length} productos.` : ""
    );

  const createFilter = () => {
    const name = newName.replace(/\s+/g, " ").trim();
    if (!name) return;
    if (filters.some((f) => norm(f.name) === norm(name))) {
      setError("Ya hay un filtro con ese nombre.");
      return;
    }
    const id = newFilterId(filters, name);
    run(
      "nuevo",
      async () => {
        await saveFilters([...filters, { id, name, icon: "⭐", visible: false, productIds: [] }]);
        setNewName("");
        setSearch("");
        setOpenId(id);
      },
      `Filtro "${name}" creado. Sumale productos y prendelo para que se vea en la web.`
    );
  };

  return (
    <div className="category-admin-block store-filters">
      <h3 className="category-admin-block-title">Filtros de tienda</h3>
      <p className="category-admin-block-hint">
        Aparecen primero en Categorías. Tocá un filtro para ver y cambiar sus productos. Todo se guarda solo.
      </p>

      {filters.map((filter, index) => {
        const open = openId === filter.id;
        const members = sortedProducts.filter((p) => productInFilter(p, filter));
        const q = norm(search.trim());
        const candidates = open
          ? sortedProducts.filter((p) => !productInFilter(p, filter) && (!q || norm(p.name).includes(q) || norm(p.category).includes(q))).slice(0, q ? 40 : 12)
          : [];
        return (
          <div key={filter.id} className={`store-filter${open ? " is-open" : ""}`}>
            <div className="store-filter-head">
              <button
                type="button"
                className="store-filter-toggle"
                aria-expanded={open}
                onClick={() => {
                  setOpenId(open ? null : filter.id);
                  setSearch("");
                }}
              >
                <span className="store-filter-icon" aria-hidden="true">{filter.icon}</span>
                <span>
                  <b>{filter.name}</b>
                  <small>
                    {members.length} {members.length === 1 ? "producto" : "productos"}
                    {!filter.visible && " · oculto en la web"}
                  </small>
                </span>
              </button>
              <label className="store-filter-switch" title={filter.visible ? "Se ve en la web" : "Oculto en la web"}>
                <input
                  type="checkbox"
                  checked={filter.visible}
                  disabled={!!busy}
                  onChange={(e) => run("visible", () => saveFilters(patch(filter.id, { visible: e.target.checked })))}
                />
                <span aria-hidden="true" />
                <span className="sr-only">Mostrar en la web</span>
              </label>
              <button type="button" className="button ghost" aria-label="Subir" disabled={!!busy || index === 0} onClick={() => move(index, -1)}>↑</button>
              <button type="button" className="button ghost" aria-label="Bajar" disabled={!!busy || index === filters.length - 1} onClick={() => move(index, 1)}>↓</button>
              <span className="store-filter-caret" aria-hidden="true">{open ? "⌃" : "⌄"}</span>
            </div>

            {open && (
              <div className="store-filter-body">
                <div className="store-filter-tools">
                  <div className="store-filter-icons" role="group" aria-label="Ícono">
                    {FILTER_ICONS.map((icon) => (
                      <button
                        key={icon}
                        type="button"
                        className={filter.icon === icon ? "active" : ""}
                        disabled={!!busy}
                        onClick={() => run("icono", () => saveFilters(patch(filter.id, { icon })))}
                      >
                        {icon}
                      </button>
                    ))}
                  </div>
                  {!filter.builtin &&
                    (renaming === filter.id ? (
                      <form
                        className="store-filter-rename"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const name = renameValue.replace(/\s+/g, " ").trim();
                          if (!name) return;
                          if (filters.some((f) => f.id !== filter.id && norm(f.name) === norm(name))) {
                            setError("Ya hay un filtro con ese nombre.");
                            return;
                          }
                          run("nombre", async () => {
                            await saveFilters(patch(filter.id, { name }));
                            setRenaming(null);
                          });
                        }}
                      >
                        <input value={renameValue} maxLength={40} onChange={(e) => setRenameValue(e.target.value)} autoFocus />
                        <button type="submit" className="button primary">Guardar</button>
                        <button type="button" className="button" onClick={() => setRenaming(null)}>Cancelar</button>
                      </form>
                    ) : (
                      <button type="button" className="button" onClick={() => { setRenaming(filter.id); setRenameValue(filter.name); }}>
                        ✎ Nombre
                      </button>
                    ))}
                  {!filter.builtin &&
                    (confirmDelete === filter.id ? (
                      <span className="store-filter-confirm">
                        ¿Borrar "{filter.name}"?
                        <button
                          type="button"
                          className="button button-danger"
                          disabled={!!busy}
                          onClick={() =>
                            run("borrar", async () => {
                              await saveFilters(filters.filter((f) => f.id !== filter.id));
                              setConfirmDelete(null);
                              setOpenId(null);
                            }, "Filtro borrado.")
                          }
                        >
                          Sí, borrar
                        </button>
                        <button type="button" className="button" onClick={() => setConfirmDelete(null)}>No</button>
                      </span>
                    ) : (
                      <button type="button" className="button store-filter-del" onClick={() => setConfirmDelete(filter.id)}>🗑 Borrar</button>
                    ))}
                </div>
                {filter.builtin && (
                  <p className="store-filter-note">
                    Es uno de los filtros de siempre: no se borra, pero lo podés ocultar con el interruptor.
                  </p>
                )}

                <div className="store-filter-chips">
                  {members.length === 0 && <span className="store-filter-empty">Todavía no tiene productos.</span>}
                  {members.map((p) =>
                    isLocked(filter, p) ? (
                      <span key={p.id} className="store-filter-chip is-locked" title="Está en la categoría Sin tacc: para sacarlo, cambiale la categoría">
                        {p.name} 🔒
                      </span>
                    ) : (
                      <button
                        key={p.id}
                        type="button"
                        className="store-filter-chip"
                        disabled={!!busy}
                        onClick={() => setMembers(filter, [p.id], false)}
                        title="Sacar del filtro"
                      >
                        {p.name} <span aria-hidden="true">✕</span>
                      </button>
                    )
                  )}
                </div>

                <div className="store-filter-search">
                  <input
                    type="search"
                    value={search}
                    placeholder="🔍 Buscar producto para sumar…"
                    onChange={(e) => setSearch(e.target.value)}
                  />
                  <select
                    value=""
                    disabled={!!busy}
                    onChange={(e) => {
                      const category = e.target.value;
                      if (!category) return;
                      const ids = sortedProducts.filter((p) => p.category === category && !productInFilter(p, filter)).map((p) => p.id);
                      if (ids.length) setMembers(filter, ids, true);
                    }}
                  >
                    <option value="">Sumar categoría entera…</option>
                    {shelfCategories.filter((c) => sortedProducts.some((p) => p.category === c)).map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <ul className="store-filter-list">
                  {candidates.map((p) => (
                    <li key={p.id}>
                      <label>
                        <input type="checkbox" checked={false} disabled={!!busy} onChange={() => setMembers(filter, [p.id], true)} />
                        {p.image ? <img src={p.image} alt="" loading="lazy" /> : <span className="store-filter-thumb" />}
                        <span>{p.name}</span>
                        <small>{p.category}</small>
                      </label>
                    </li>
                  ))}
                  {candidates.length === 0 && <li className="store-filter-empty">No hay más productos que coincidan.</li>}
                </ul>
                {!q && <small className="store-filter-hint">Escribí en el buscador para ver más productos.</small>}
              </div>
            )}
          </div>
        );
      })}

      <form
        className="store-filter-new"
        onSubmit={(e) => {
          e.preventDefault();
          createFilter();
        }}
      >
        <input value={newName} maxLength={40} placeholder="Nuevo filtro (ej: Para regalar)" onChange={(e) => setNewName(e.target.value)} />
        <button type="submit" className="button primary" disabled={!!busy || !newName.trim()}>+ Crear filtro</button>
      </form>
      {busy && <p className="system-sync-notice">Guardando…</p>}
      {message && !busy && <p className="system-sync-notice">{message}</p>}
      {error && <p className="admin-error">{error}</p>}
    </div>
  );
}
