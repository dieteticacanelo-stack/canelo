import { useEffect, useMemo, useState } from "react";
import { fetchSystemItems } from "../api/adminCatalog";
import { suggestSystemLink } from "../utils/suggestSystemLink";

// Recuadro dentro de la ficha de un producto: con qué artículo(s) del sistema está vinculado,
// su NP y stock, y un botón para ir a corregirlo en "Sistema del local".
export default function ProductSyncLinks({ product, products, onOpenSystemItems, onClose }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetchSystemItems()
      .then((list) => !cancelled && setItems(list))
      .catch((err) => !cancelled && setError(err?.message || "No se pudo leer el sistema."));
    return () => {
      cancelled = true;
    };
  }, [product?.id]);

  const { linked, candidates } = useMemo(() => {
    if (!items || !product) return { linked: [], candidates: [] };
    const linkedList = items.filter((i) => i.productId === product.id && !i.ignored);
    const candidateList = linkedList.length
      ? []
      : items
          .filter((i) => !i.productId && !i.ignored)
          .filter((i) => suggestSystemLink(i.nombre, products)?.productId === product.id)
          .slice(0, 5);
    return { linked: linkedList, candidates: candidateList };
  }, [items, product, products]);

  if (!product) return null;

  const variantLabel = (id) => (product.variants ?? []).find((v) => v.id === id)?.label;
  const where = (i) =>
    [i.presentationLabel || "todos los tamaños", i.variantId ? variantLabel(i.variantId) || "sabor" : null].filter(Boolean).join(" · ");

  const goFix = () => {
    const ids = [...linked, ...candidates].map((i) => i.id);
    const firstWord = product.name.split(/[\s-]+/).find((w) => w.length > 3) ?? product.name;
    onOpenSystemItems?.(ids.length ? { ids, search: "" } : { ids: [], search: firstWord });
    onClose?.();
  };

  return (
    <section className={`product-sync-links ${linked.length ? "is-linked" : "is-unlinked"}`} aria-label="Vínculo con el sistema">
      <strong>🔗 Vínculo con el sistema del local</strong>
      {error && <p className="admin-error">{error}</p>}
      {!items && !error && <p>Cargando…</p>}
      {items && linked.length > 0 && (
        <ul>
          {linked.map((i) => (
            <li key={i.id}>
              <span className="psl-name">{i.nombre}</span> → {where(i)}
              <span className="psl-state">
                {i.enVenta ? "NP ✔" : "sin NP"} · {i.sinStock || i.stockQty <= 0 ? "sin stock" : `stock ${i.stockQty}`}
                {i.autoLinked ? " · vinculado solo" : ""}
              </span>
            </li>
          ))}
        </ul>
      )}
      {items && !linked.length && (
        <p>
          No está vinculado: la web muestra lo que tenga cargado acá, sin controlar NP ni stock.
          {candidates.length > 0 && (
            <>
              {" "}
              Posible{candidates.length > 1 ? "s" : ""} en el sistema: <em>{candidates.map((c) => c.nombre).join(", ")}</em>.
            </>
          )}
        </p>
      )}
      {items && (
        <button type="button" className="button" onClick={goFix}>
          {linked.length ? "Ver / corregir en Sistema del local" : "Vincular en Sistema del local"}
        </button>
      )}
    </section>
  );
}
