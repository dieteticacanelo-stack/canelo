import { useMemo, useState } from "react";
import { requestJson, saveSiteRequest } from "../api/adminCatalog";
import { sanitizeSite } from "../utils/siteContent";
import { BANNER_COLORS, DEFAULT_SECONDS, newBannerId, sanitizeBanner } from "../utils/banners";
import { optimizeImageFile } from "../utils/optimizeImage";
import BannerCarousel from "./BannerCarousel";

const STYLE_LABELS = {
  gift: "Color con regalito",
  products: "Color con fotos de productos",
  image: "Foto o diseño propio",
};

const blank = () =>
  sanitizeBanner({
    id: newBannerId(),
    enabled: false,
    style: "gift",
    color: "#0c5921",
    kicker: "",
    title: "",
    text: "",
    button: "",
    link: "",
    seconds: DEFAULT_SECONDS,
  });

function describe(b) {
  const parts = [STYLE_LABELS[b.style]];
  if (b.button) parts.push(`botón "${b.button}"`);
  parts.push(b.seconds ? `${b.seconds} s en pantalla` : "no pasa solo");
  if (b.from || b.to) parts.push(`${b.from ? `desde ${b.from.split("-").reverse().slice(0, 2).join("/")}` : ""}${b.to ? ` hasta ${b.to.split("-").reverse().slice(0, 2).join("/")}` : ""}`.trim());
  return parts.join(" · ");
}

// Gestión → Banners: lista para prender/apagar, ordenar, editar, borrar y agregar.
export default function BannersEditor({ site, onSaved, products = [], categories = [], whatsappPhone = "" }) {
  const banners = useMemo(() => site?.banners ?? [], [site]);
  const [editing, setEditing] = useState(null); // banner en edición (copia)
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [productSearch, setProductSearch] = useState("");

  const sortedProducts = useMemo(
    () => [...products].filter((p) => p.image).sort((a, b) => a.name.localeCompare(b.name, "es")),
    [products]
  );
  const linkOptions = [
    { value: "", label: "Sin botón" },
    { value: "#/ofertas", label: "Ofertas" },
    { value: "whatsapp", label: "WhatsApp de la tienda" },
    ...categories.map((c) => ({ value: `#/categoria/${c}`, label: `Categoría: ${c}` })),
    ...sortedProducts.map((p) => ({ value: `#/producto/${p.id}`, label: `Producto: ${p.name}` })),
  ];

  const save = async (next, okMessage) => {
    setBusy("guardar");
    setError("");
    setMessage("");
    try {
      const result = sanitizeSite(await saveSiteRequest(sanitizeSite({ ...site, banners: next })));
      onSaved?.(result);
      if (okMessage) setMessage(okMessage);
      return true;
    } catch (err) {
      setError(err.message || "No se pudo guardar.");
      return false;
    } finally {
      setBusy("");
    }
  };

  const move = (i, d) => {
    const j = i + d;
    if (j < 0 || j >= banners.length) return;
    const next = [...banners];
    [next[i], next[j]] = [next[j], next[i]];
    save(next);
  };

  const set = (patch) => setEditing((b) => ({ ...b, ...patch }));

  const startFromDesign = async (file) => {
    const b = { ...blank(), style: "image", imageOnly: true, enabled: true, title: "" };
    setEditing(b);
    await uploadImage(file, false, b);
  };

  const uploadImage = async (file, mobile = false, target = editing) => {
    if (!file || !target) return;
    setBusy("imagen");
    setError("");
    try {
      const opt = await optimizeImageFile(file, { maxSide: 1800, targetBytes: 320 * 1024 });
      const key = mobile ? `${target.id}-cel` : target.id;
      const data = await requestJson(`/api/admin/banner-img/${encodeURIComponent(key)}`, {
        method: "PUT",
        body: { image: opt.dataUrl },
        fallbackCode: "banner_image",
        fallbackMessage: "No se pudo subir la imagen.",
      });
      set(mobile ? { imageMobile: data.url } : { image: data.url, style: "image" });
    } catch (err) {
      setError(err.message || "No se pudo subir la imagen.");
    } finally {
      setBusy("");
    }
  };

  const saveEditing = async () => {
    const clean = sanitizeBanner(editing);
    const exists = banners.some((b) => b.id === clean.id);
    const next = exists ? banners.map((b) => (b.id === clean.id ? clean : b)) : [...banners, clean];
    if (await save(next, "Banner guardado: ya se ve en la tienda (si está prendido).")) setEditing(null);
  };

  const q = productSearch.trim().toLowerCase();
  const pickable = editing
    ? sortedProducts.filter((p) => !editing.productIds.includes(p.id) && (!q || p.name.toLowerCase().includes(q))).slice(0, 12)
    : [];

  return (
    <section className="banners-editor">
      <div className="banners-editor-head">
        <h3>🎞️ Banners del inicio</h3>
        <p className="site-editor-help">
          Se ven arriba del inicio y van pasando de lado a lado. Cada uno queda en pantalla los segundos que elijas
          (0 = no pasa solo). El interruptor lo prende o apaga sin borrarlo.
        </p>
      </div>

      {banners.length === 0 && <p className="field-hint">Todavía no hay banners. Tocá "+ Agregar banner".</p>}
      {banners.map((b, i) => (
        <div key={b.id} className={`banner-row${editing?.id === b.id ? " is-editing" : ""}`}>
          <span
            className="banner-row-mini"
            style={{
              background: b.image ? `${b.color} url(${b.image}) center/cover` : b.color,
            }}
            aria-hidden="true"
          />
          <div className="banner-row-text">
            <b>{b.title || (b.imageOnly ? "Diseño propio" : "(sin título)")}</b>
            <small>{describe(b)}</small>
          </div>
          <label className="store-filter-switch" title={b.enabled ? "Prendido" : "Apagado"}>
            <input
              type="checkbox"
              checked={b.enabled}
              disabled={!!busy}
              onChange={(e) => save(banners.map((x) => (x.id === b.id ? { ...x, enabled: e.target.checked } : x)))}
            />
            <span aria-hidden="true" />
            <span className="sr-only">Prendido</span>
          </label>
          <button type="button" className="button ghost" aria-label="Subir" disabled={!!busy || i === 0} onClick={() => move(i, -1)}>↑</button>
          <button type="button" className="button ghost" aria-label="Bajar" disabled={!!busy || i === banners.length - 1} onClick={() => move(i, 1)}>↓</button>
          <button type="button" className="button" onClick={() => setEditing({ ...b })}>✎ Editar</button>
          <button
            type="button"
            className="button store-filter-del"
            disabled={!!busy}
            onClick={() => {
              if (window.confirm(`¿Borrar el banner "${b.title || "sin título"}"?`)) save(banners.filter((x) => x.id !== b.id), "Banner borrado.");
            }}
          >
            🗑
          </button>
        </div>
      ))}

      {!editing && (
        <div className="banner-add-row">
          <label className={`button primary banner-upload-main${busy || banners.length >= 12 ? " is-disabled" : ""}`}>
            ⬆️ Subir diseño
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              hidden
              disabled={!!busy || banners.length >= 12}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) startFromDesign(file);
              }}
            />
          </label>
          <button type="button" className="button ghost banner-add-alt" onClick={() => setEditing(blank())} disabled={banners.length >= 12}>
            o armar uno de color con texto
          </button>
        </div>
      )}

      {editing && editing.style === "image" && editing.imageOnly && (
        <div className="banner-form">
          <div className="banner-form-grid">
            <div className="site-editor-field banner-form-wide">
              <span>Diseño (ideal 1600 × 500 px)</span>
              <div className="banner-mobile-row">
                <label className="button">
                  {editing.image ? "Cambiar diseño" : "Elegir diseño"}
                  <input type="file" accept="image/png,image/jpeg,image/webp" hidden disabled={!!busy} onChange={(e) => uploadImage(e.target.files?.[0])} />
                </label>
                <label className="button ghost">
                  {editing.imageMobile ? "Cambiar versión celular" : "+ Versión para celular (opcional, 1080 × 1080)"}
                  <input type="file" accept="image/png,image/jpeg,image/webp" hidden disabled={!!busy} onChange={(e) => uploadImage(e.target.files?.[0], true)} />
                </label>
                {editing.imageMobile && (
                  <button type="button" className="button ghost" onClick={() => set({ imageMobile: "" })}>Quitar versión celular</button>
                )}
              </div>
              {busy === "imagen" && <small>Subiendo y achicando la imagen…</small>}
            </div>
            <label className="site-editor-field">
              <span>Nombre (solo para vos, en esta lista)</span>
              <input maxLength={90} value={editing.title} onChange={(e) => set({ title: e.target.value })} placeholder="Ej: Promo granolas" />
            </label>
            <label className="site-editor-field">
              <span>Al tocarlo lleva a…</span>
              <select value={editing.link} onChange={(e) => set({ link: e.target.value })}>
                {!linkOptions.some((o) => o.value === editing.link) && editing.link && <option value={editing.link}>{editing.link}</option>}
                {linkOptions.map((o) => (
                  <option key={o.value || "none"} value={o.value}>{o.value ? o.label : "No lleva a ningún lado"}</option>
                ))}
              </select>
            </label>
            <label className="site-editor-field">
              <span>Botón encima del diseño (opcional)</span>
              <input maxLength={40} value={editing.button} onChange={(e) => set({ button: e.target.value })} placeholder="Ej: Ver ofertas (vacío = sin botón)" />
            </label>
            <label className="site-editor-field">
              <span>Segundos en pantalla (0 = no pasa solo)</span>
              <input type="number" min={0} max={60} value={editing.seconds} onChange={(e) => set({ seconds: Number(e.target.value) })} />
            </label>
            <label className="site-editor-field">
              <span>Mostrar desde (opcional)</span>
              <input type="date" value={editing.from} onChange={(e) => set({ from: e.target.value })} />
            </label>
            <label className="site-editor-field">
              <span>Mostrar hasta (opcional, se apaga solo)</span>
              <input type="date" value={editing.to} onChange={(e) => set({ to: e.target.value })} />
            </label>
            <label className="stock-toggle banner-form-wide">
              <input type="checkbox" checked={editing.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
              <span>Prendido (se ve en la tienda)</span>
            </label>
          </div>
          {editing.button && !editing.link && <p className="field-hint">Para que se vea el botón, elegí a dónde lleva.</p>}

          <p className="field-label">Vista previa</p>
          {editing.image ? (
            <div className="banner-preview-pair">
              <div>
                <small>Compu</small>
                <div className="banner-preview">
                  <BannerCarousel banners={[{ ...sanitizeBanner(editing), imageMobile: "", enabled: true, from: "", to: "" }]} products={products} whatsappPhone={whatsappPhone} />
                </div>
              </div>
              <div className="banner-preview-phone">
                <small>Celular</small>
                <div className="banner-preview is-phone">
                  <BannerCarousel
                    banners={[{ ...sanitizeBanner(editing), image: editing.imageMobile || editing.image, imageMobile: "", enabled: true, from: "", to: "" }]}
                    products={products}
                    whatsappPhone={whatsappPhone}
                  />
                </div>
              </div>
            </div>
          ) : (
            <p className="field-hint">Elegí el diseño para ver cómo queda.</p>
          )}

          <div className="banner-form-actions">
            <button type="button" className="button" onClick={() => setEditing(null)} disabled={!!busy}>Cancelar</button>
            <button type="button" className="button primary" onClick={saveEditing} disabled={!!busy || !editing.image}>
              {busy === "guardar" ? "Guardando…" : "Guardar banner"}
            </button>
          </div>
        </div>
      )}

      {editing && !(editing.style === "image" && editing.imageOnly) && (
        <div className="banner-form">
          <div className="banner-form-grid">
            <label className="site-editor-field banner-form-wide">
              <span>Estilo</span>
              <div className="banner-style-pick">
                {Object.entries(STYLE_LABELS).map(([k, label]) => (
                  <button key={k} type="button" className={`pp-chip${editing.style === k ? " active" : ""}`} onClick={() => set({ style: k })}>
                    {label}
                  </button>
                ))}
              </div>
            </label>

            {editing.style === "image" && (
              <div className="site-editor-field banner-form-wide">
                <span>Foto o diseño propio (JPG, PNG o WEBP; ideal 1600 × 500 px para la compu)</span>
                <input type="file" accept="image/png,image/jpeg,image/webp" disabled={!!busy} onChange={(e) => uploadImage(e.target.files?.[0])} />
                {busy === "imagen" && <small>Subiendo y achicando la imagen…</small>}
                <span>Versión para celular (opcional; ideal 1080 × 1080 px, cuadrada)</span>
                <div className="banner-mobile-row">
                  <input type="file" accept="image/png,image/jpeg,image/webp" disabled={!!busy} onChange={(e) => uploadImage(e.target.files?.[0], true)} />
                  {editing.imageMobile && (
                    <button type="button" className="button ghost" onClick={() => set({ imageMobile: "" })}>
                      Quitar versión celular
                    </button>
                  )}
                </div>
                <small className="field-hint">
                  Si no subís una, en el celular se muestra el mismo diseño achicado: conviene que los textos estén grandes y al centro.
                </small>
                <label className="stock-toggle">
                  <input type="checkbox" checked={editing.imageOnly} onChange={(e) => set({ imageOnly: e.target.checked })} />
                  <span>Es un diseño terminado (con sus textos): mostrarlo solo, sin agregar título ni botón encima</span>
                </label>
              </div>
            )}

            {!(editing.style === "image" && editing.imageOnly) && (
              <>
                <label className="site-editor-field">
                  <span>Texto chico de arriba</span>
                  <input maxLength={40} value={editing.kicker} onChange={(e) => set({ kicker: e.target.value })} placeholder="Ej: Nuevo en suplementos" />
                </label>
                <label className="site-editor-field">
                  <span>Título</span>
                  <input maxLength={90} value={editing.title} onChange={(e) => set({ title: e.target.value })} placeholder="Ej: 5% OFF todo diciembre" />
                </label>
                <label className="site-editor-field banner-form-wide">
                  <span>Texto</span>
                  <textarea rows={2} maxLength={240} value={editing.text} onChange={(e) => set({ text: e.target.value })} />
                </label>
                <label className="site-editor-field">
                  <span>Texto del botón (vacío = sin botón)</span>
                  <input maxLength={40} value={editing.button} onChange={(e) => set({ button: e.target.value })} placeholder="Ej: Ver ofertas" />
                </label>
              </>
            )}
            <label className="site-editor-field">
              <span>{editing.style === "image" && editing.imageOnly ? "Al tocar el banner lleva a…" : "El botón lleva a…"}</span>
              <select value={editing.link} onChange={(e) => set({ link: e.target.value })}>
                {!linkOptions.some((o) => o.value === editing.link) && editing.link && <option value={editing.link}>{editing.link}</option>}
                {linkOptions.map((o) => (
                  <option key={o.value || "none"} value={o.value}>{o.label}</option>
                ))}
              </select>
            </label>

            {!(editing.style === "image" && editing.imageOnly) && (
              <div className="site-editor-field">
                <span>Color de fondo</span>
                <div className="banner-colors">
                  {BANNER_COLORS.map((c) => (
                    <button key={c} type="button" className={editing.color === c ? "active" : ""} style={{ background: c }} onClick={() => set({ color: c })} aria-label={`Color ${c}`} />
                  ))}
                </div>
              </div>
            )}

            {editing.style === "products" && (
              <div className="site-editor-field banner-form-wide">
                <span>Fotos de productos (hasta 3)</span>
                <div className="store-filter-chips">
                  {editing.productIds.map((id) => {
                    const p = products.find((x) => x.id === id);
                    return (
                      <button key={id} type="button" className="store-filter-chip" onClick={() => set({ productIds: editing.productIds.filter((x) => x !== id) })}>
                        {p?.name ?? id} ✕
                      </button>
                    );
                  })}
                </div>
                {editing.productIds.length < 3 && (
                  <>
                    <input type="search" placeholder="🔍 Buscar producto…" value={productSearch} onChange={(e) => setProductSearch(e.target.value)} />
                    <div className="banner-product-pick">
                      {pickable.map((p) => (
                        <button key={p.id} type="button" onClick={() => set({ productIds: [...editing.productIds, p.id] })}>
                          <img src={p.image} alt="" loading="lazy" />
                          <span>{p.name}</span>
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}

            <label className="site-editor-field">
              <span>Segundos en pantalla (0 = no pasa solo)</span>
              <input type="number" min={0} max={60} value={editing.seconds} onChange={(e) => set({ seconds: Number(e.target.value) })} />
            </label>
            <label className="site-editor-field">
              <span>Mostrar desde (opcional)</span>
              <input type="date" value={editing.from} onChange={(e) => set({ from: e.target.value })} />
            </label>
            <label className="site-editor-field">
              <span>Mostrar hasta (opcional, se apaga solo)</span>
              <input type="date" value={editing.to} onChange={(e) => set({ to: e.target.value })} />
            </label>
            <label className="stock-toggle banner-form-wide">
              <input type="checkbox" checked={editing.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
              <span>Prendido (se ve en la tienda)</span>
            </label>
          </div>

          <p className="field-label">Vista previa</p>
          <div className="banner-preview">
            <BannerCarousel banners={[{ ...sanitizeBanner(editing), enabled: true, from: "", to: "" }]} products={products} whatsappPhone={whatsappPhone} />
          </div>

          <div className="banner-form-actions">
            <button type="button" className="button" onClick={() => setEditing(null)} disabled={!!busy}>Cancelar</button>
            <button type="button" className="button primary" onClick={saveEditing} disabled={!!busy}>
              {busy === "guardar" ? "Guardando…" : "Guardar banner"}
            </button>
          </div>
        </div>
      )}

      {message && <p className="system-sync-notice">{message}</p>}
      {error && <p className="admin-error">{error}</p>}
      <p className="site-editor-help">
        ¿Necesitás un diseño especial? Armalo en Canva (1600 × 500 px, y si querés otro de 1080 × 1080 para celular) y tocá "Subir diseño", o pasámelo por el chat y lo cargo yo.
      </p>
    </section>
  );
}
