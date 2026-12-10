import { useEffect, useMemo, useState } from "react";
import { saveSiteRequest } from "../api/adminCatalog";
import { DEFAULT_BANNER, sanitizeSite } from "../utils/siteContent";

const TAG_SUGERENCIAS = ["Ideal para regalar", "Para la mesa navideña", "Regalo saludable", "Edición fiestas", "Sin TACC para las fiestas"];

const emptyDecor = () => ({ navidad: false, tags: [], banner: DEFAULT_BANNER });

// Pestaña "Fiestas" de Gestión: prender/apagar (se guarda al toque), banner rojo y etiquetas de regalo.
export default function HolidayEditor({ site, onSaved, products = [], categories = [], onGoToAnnouncements }) {
  const saved = useMemo(() => ({ ...emptyDecor(), ...(site?.decor ?? {}) }), [site]);
  const [decor, setDecorState] = useState(saved);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => setDecorState(saved), [saved]);

  const productOptions = useMemo(
    () => [...products].sort((a, b) => a.name.localeCompare(b.name, "es")).map((p) => ({ id: p.id, name: p.name })),
    [products]
  );
  const linkOptions = [
    { value: "#/ofertas", label: "Ofertas" },
    ...categories.map((c) => ({ value: `#/categoria/${c}`, label: `Categoría: ${c}` })),
  ];

  const dirty = JSON.stringify({ ...decor, navidad: saved.navidad }) !== JSON.stringify(saved);
  const setDecor = (patch) => setDecorState((d) => ({ ...d, ...patch }));
  const setBanner = (patch) => setDecor({ banner: { ...decor.banner, ...patch } });
  const setTag = (i, patch) => setDecor({ tags: decor.tags.map((t, j) => (j === i ? { ...t, ...patch } : t)) });

  const persist = async (next, okMessage) => {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const result = sanitizeSite(await saveSiteRequest(sanitizeSite({ ...site, decor: next })));
      onSaved?.(result);
      setMessage(okMessage);
    } catch (err) {
      setError(err.message || "No se pudo guardar.");
    } finally {
      setSaving(false);
    }
  };

  // El interruptor se guarda solo (con lo que ya estaba guardado, sin mezclar cambios a medio hacer)
  const toggle = (on) =>
    persist({ ...saved, navidad: on }, on ? "🎄 Decoración prendida: ya se ve en la tienda." : "Decoración apagada.");

  return (
    <section className="holiday-editor">
      <div className="holiday-editor-head">
        <h3>
          Decoración de fiestas{" "}
          <span className={saved.navidad ? "status-pill on" : "status-pill off"}>{saved.navidad ? "PRENDIDA" : "APAGADA"}</span>
        </h3>
        <p className="site-editor-help">Un solo botón prende la franja roja, la nieve, el banner y las etiquetas. Al apagarla queda todo guardado para el año que viene.</p>
      </div>

      <label className={`holiday-switch ${saved.navidad ? "is-on" : ""}`}>
        <input type="checkbox" checked={saved.navidad} disabled={saving} onChange={(e) => toggle(e.target.checked)} />
        <span>Mostrar la decoración navideña en la tienda</span>
      </label>

      <fieldset className="site-editor-legal">
        <legend>Banner rojo (arriba del catálogo, en el inicio)</legend>
        <label className="stock-toggle">
          <input type="checkbox" checked={decor.banner.show} onChange={(e) => setBanner({ show: e.target.checked })} />
          <span>Mostrar el banner</span>
        </label>
        {[
          ["kicker", "Texto chico de arriba", 40],
          ["title", "Título", 80],
          ["text", "Texto", 240],
          ["button", "Texto del botón (vacío = sin botón)", 40],
        ].map(([key, label, max]) => (
          <label key={key} className="site-editor-field">
            <span>{label}</span>
            {key === "text" ? (
              <textarea rows={2} maxLength={max} value={decor.banner[key]} onChange={(e) => setBanner({ [key]: e.target.value })} />
            ) : (
              <input type="text" maxLength={max} value={decor.banner[key]} onChange={(e) => setBanner({ [key]: e.target.value })} />
            )}
          </label>
        ))}
        <label className="site-editor-field">
          <span>El botón lleva a…</span>
          <select value={decor.banner.link} onChange={(e) => setBanner({ link: e.target.value })}>
            <option value="">Ningún lado (sin botón)</option>
            {!linkOptions.some((o) => o.value === decor.banner.link) && decor.banner.link && (
              <option value={decor.banner.link}>{decor.banner.link}</option>
            )}
            {linkOptions.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </label>
      </fieldset>

      <fieldset className="site-editor-legal">
        <legend>Etiquetas de regalo en productos</legend>
        <datalist id="decor-tag-sugerencias">
          {TAG_SUGERENCIAS.map((t) => <option key={t} value={t} />)}
        </datalist>
        {decor.tags.length === 0 && <small>Todavía no hay etiquetas. Agregá una y elegí el producto.</small>}
        {decor.tags.map((tag, i) => (
          <div key={i} className="site-editor-decor-row">
            <select value={tag.productId} onChange={(e) => setTag(i, { productId: e.target.value })} aria-label="Producto">
              <option value="">Elegí un producto…</option>
              {productOptions.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            <input
              type="text"
              list="decor-tag-sugerencias"
              maxLength={40}
              value={tag.text}
              placeholder="Ideal para regalar"
              onChange={(e) => setTag(i, { text: e.target.value })}
              aria-label="Texto de la etiqueta"
            />
            <button type="button" className="button ghost" onClick={() => setDecor({ tags: decor.tags.filter((_, j) => j !== i) })} aria-label="Quitar etiqueta">✕</button>
          </div>
        ))}
        <button type="button" className="button" onClick={() => setDecor({ tags: [...decor.tags, { productId: "", text: "Ideal para regalar" }] })}>
          + Agregar etiqueta
        </button>
      </fieldset>

      <p className="site-editor-help">
        Los textos de la franja de arriba se cambian en la{" "}
        <button type="button" className="link-button" onClick={onGoToAnnouncements}>Barra de novedades (pestaña Tienda web)</button>.
      </p>

      <div className="holiday-editor-actions">
        <button
          type="button"
          className="button primary"
          disabled={saving || !dirty}
          onClick={() => persist({ ...decor, navidad: saved.navidad }, "Guardado: ya se ve en la tienda.")}
        >
          {saving ? "Guardando…" : dirty ? "Guardar banner y etiquetas" : "Sin cambios"}
        </button>
        {message && <span className="holiday-ok">{message}</span>}
        {error && <span className="admin-error">{error}</span>}
      </div>
    </section>
  );
}
