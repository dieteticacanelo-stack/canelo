import { useEffect, useState } from "react";
import { fetchProductInfo, saveProductInfo } from "../api/productInfo";
import { brandFromName } from "../utils/productBrand";

// Gestión: marca (para el buscador por marca) y descripción que se ve en la ficha del producto.
export default function ProductDescriptionField({ productId, productName = "", onBrandSaved }) {
  const [text, setText] = useState("");
  const [brand, setBrand] = useState("");
  const [saved, setSaved] = useState({ text: "", brand: "" });
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const autoBrand = brandFromName(productName);

  useEffect(() => {
    let cancelled = false;
    setText("");
    setBrand("");
    setSaved({ text: "", brand: "" });
    setStatus("");
    if (productId) {
      fetchProductInfo(productId).then((info) => {
        if (cancelled) return;
        const b = info.brand ?? autoBrand;
        setText(info.description);
        setBrand(b);
        setSaved({ text: info.description, brand: b });
      });
    }
    return () => {
      cancelled = true;
    };
  }, [productId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!productId) {
    return <p className="field-hint">La marca y la descripción se cargan después de guardar el producto por primera vez.</p>;
  }

  const dirty = text !== saved.text || brand.trim() !== saved.brand;

  const save = async () => {
    setBusy(true);
    setStatus("");
    try {
      const cleanBrand = brand.replace(/\s+/g, " ").trim();
      // si la marca es la misma que sale del nombre, no la guardamos aparte (así se actualiza sola si cambia el nombre)
      const result = await saveProductInfo(productId, {
        description: text,
        brand: cleanBrand === autoBrand ? null : cleanBrand,
      });
      const b = result.brand ?? autoBrand;
      setSaved({ text: result.description, brand: b });
      setText(result.description);
      setBrand(b);
      onBrandSaved?.(productId, result.brand);
      window.dispatchEvent(new CustomEvent("canelo:brand", { detail: { id: productId, brand: result.brand } }));
      setStatus("Guardado: ya se ve en la tienda.");
    } catch (err) {
      setStatus(err.message || "No se pudo guardar.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="product-description-field">
      <label className="field-label" htmlFor={`brand-${productId}`}>
        Marca (para el buscador por marca)
      </label>
      <input
        id={`brand-${productId}`}
        value={brand}
        maxLength={60}
        placeholder={autoBrand ? `Sale del nombre: ${autoBrand}` : "Sin marca (producto suelto)"}
        onChange={(e) => setBrand(e.target.value)}
      />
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
        <button type="button" className="button" onClick={save} disabled={busy || !dirty}>
          {busy ? "Guardando…" : "Guardar marca y descripción"}
        </button>
        {status && <small>{status}</small>}
      </div>
    </div>
  );
}
