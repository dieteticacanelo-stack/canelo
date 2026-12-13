import { useEffect, useState } from "react";
import { fetchProductDescription, saveProductDescription } from "../api/productInfo";

// Gestión: descripción del producto que se ve en su ficha (para qué sirve, cómo se usa, ingredientes).
export default function ProductDescriptionField({ productId }) {
  const [text, setText] = useState("");
  const [saved, setSaved] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setText("");
    setSaved("");
    setStatus("");
    if (productId) {
      fetchProductDescription(productId).then((t) => {
        if (!cancelled) {
          setText(t);
          setSaved(t);
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, [productId]);

  if (!productId) {
    return <p className="field-hint">La descripción se carga después de guardar el producto por primera vez.</p>;
  }

  const save = async () => {
    setBusy(true);
    setStatus("");
    try {
      const result = await saveProductDescription(productId, text);
      setSaved(result);
      setText(result);
      setStatus("Descripción guardada: ya se ve en la ficha del producto.");
    } catch (err) {
      setStatus(err.message || "No se pudo guardar la descripción.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="product-description-field">
      <label className="field-label" htmlFor={`desc-${productId}`}>
        Descripción (se ve en la ficha del producto)
      </label>
      <textarea
        id={`desc-${productId}`}
        rows={5}
        maxLength={3000}
        value={text}
        placeholder="Ej: Para qué sirve, cómo se usa, ingredientes, si es apto celíacos…"
        onChange={(e) => setText(e.target.value)}
      />
      <div className="product-description-actions">
        <button type="button" className="button" onClick={save} disabled={busy || text === saved}>
          {busy ? "Guardando…" : "Guardar descripción"}
        </button>
        {status && <small>{status}</small>}
      </div>
    </div>
  );
}
