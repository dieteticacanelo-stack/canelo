import { useEffect, useMemo, useState } from "react";
import CollapsibleSection from "./CollapsibleSection";
import ContentPage from "./ContentPage";
import { saveSiteRequest } from "../api/adminCatalog";
import { DEFAULT_BANNER, MENU_TYPES, sanitizeSite, slugify } from "../utils/siteContent";

const FIXED_TYPES = new Set(["home", "shop", "offers"]);

function uniqueSlug(base, pages) {
  let slug = slugify(base) || "pagina";
  let n = 2;
  while (pages[slug]) slug = `${slugify(base) || "pagina"}-${n++}`;
  return slug;
}

const TAG_SUGERENCIAS = ["Ideal para regalar", "Para la mesa navideña", "Regalo saludable", "Edición fiestas", "Sin TACC para las fiestas"];

export default function SiteContentEditor({ site, onSaved, products = [], categories = [] }) {
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState(site);
  const [editingPage, setEditingPage] = useState(null);
  const [showPreview, setShowPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (isOpen) setDraft(site);
  }, [isOpen, site]);

  const productOptions = useMemo(
    () => [...products].sort((a, b) => a.name.localeCompare(b.name, "es")).map((p) => ({ id: p.id, name: p.name })),
    [products]
  );
  const decor = { navidad: false, tags: [], banner: DEFAULT_BANNER, ...(draft.decor ?? {}) };
  const setDecor = (patch) => setDraft((d) => ({ ...d, decor: { navidad: false, tags: [], banner: DEFAULT_BANNER, ...(d.decor ?? {}), ...patch } }));
  const setBanner = (patch) => setDecor({ banner: { ...decor.banner, ...patch } });
  const linkOptions = [
    { value: "#/ofertas", label: "Ofertas" },
    ...categories.map((c) => ({ value: `#/categoria/${c}`, label: `Categoría: ${c}` })),
  ];
  const setTag = (i, patch) => setDecor({ tags: decor.tags.map((t, j) => (j === i ? { ...t, ...patch } : t)) });

  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(site), [draft, site]);

  const setMenu = (fn) => setDraft((d) => ({ ...d, menu: fn(d.menu) }));
  const updateItem = (index, patch) => setMenu((menu) => menu.map((m, i) => (i === index ? { ...m, ...patch } : m)));
  const moveItem = (index, delta) =>
    setMenu((menu) => {
      const next = [...menu];
      const t = index + delta;
      if (t < 0 || t >= next.length) return menu;
      [next[index], next[t]] = [next[t], next[index]];
      return next;
    });
  const removeItem = (index) => {
    const item = draft.menu[index];
    if (!window.confirm(`¿Quitar “${item.label}” del menú?${item.type === "page" ? " También se borra el texto de la página." : ""}`)) return;
    setDraft((d) => {
      const pages = { ...d.pages };
      if (item.type === "page") delete pages[item.page];
      return { ...d, menu: d.menu.filter((_, i) => i !== index), pages };
    });
    if (editingPage === item.page) setEditingPage(null);
  };

  const addPage = () => {
    const name = window.prompt("Nombre de la página nueva (así aparece en el menú):", "");
    if (!name?.trim()) return;
    const slug = uniqueSlug(name, draft.pages);
    setDraft((d) => ({
      ...d,
      menu: [...d.menu, { id: slug, label: name.trim(), type: "page", page: slug, visible: false }],
      pages: { ...d.pages, [slug]: { title: name.trim(), content: "" } },
    }));
    setEditingPage(slug);
  };

  const addLink = () => {
    const name = window.prompt("Texto del link en el menú (ej: Instagram):", "");
    if (!name?.trim()) return;
    setMenu((menu) => [...menu, { id: `link-${Date.now()}`, label: name.trim(), type: "link", url: "https://", visible: false }]);
  };

  const page = editingPage ? draft.pages[editingPage] : null;
  const setPage = (patch) =>
    setDraft((d) => ({ ...d, pages: { ...d.pages, [editingPage]: { ...d.pages[editingPage], ...patch } } }));
  const setContact = (patch) => setPage({ contact: { ...page.contact, ...patch } });
  const setFaq = (fn) => setPage({ faq: fn(page.faq ?? []) });

  const save = async () => {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const saved = sanitizeSite(await saveSiteRequest(sanitizeSite(draft)));
      onSaved?.(saved);
      setDraft(saved);
      setMessage("Guardado: ya se ve en la página.");
    } catch (err) {
      setError(err.message || "No se pudo guardar.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <CollapsibleSection
      title="Menú y páginas"
      isOpen={isOpen}
      onToggle={() => setIsOpen((v) => !v)}
      className="site-editor-section"
    >
      <div className="site-editor">
        <p className="field-label">
          Elegí qué se ve en la barra negra del menú, en qué orden y con qué nombre. Las páginas con ✏️ tienen
          texto de ejemplo: completalas antes de mostrarlas.
        </p>

        <ul className="site-editor-menu">
          {draft.menu.map((item, index) => {
            const pageContent = item.type === "page" ? draft.pages[item.page] : null;
            const hasDraftText = pageContent && /✏️/.test(`${pageContent.content}${JSON.stringify(pageContent.faq ?? [])}`);
            return (
              <li key={item.id} className={`site-editor-row ${item.visible ? "" : "is-hidden"}`}>
                <label className="site-editor-visible" title="Mostrar en el menú">
                  <input
                    type="checkbox"
                    checked={item.visible}
                    onChange={(e) => updateItem(index, { visible: e.target.checked })}
                  />
                  {item.visible ? "Visible" : "Oculto"}
                </label>
                <input
                  type="text"
                  className="site-editor-label"
                  value={item.label}
                  maxLength={40}
                  onChange={(e) => updateItem(index, { label: e.target.value })}
                  aria-label="Nombre en el menú"
                />
                <span className="site-editor-type">
                  {MENU_TYPES[item.type]}
                  {hasDraftText ? " ✏️" : ""}
                </span>
                {item.type === "link" && (
                  <input
                    type="url"
                    className="site-editor-url"
                    value={item.url ?? ""}
                    placeholder="https://..."
                    onChange={(e) => updateItem(index, { url: e.target.value })}
                    aria-label="Dirección del link"
                  />
                )}
                <div className="site-editor-row-actions">
                  {item.type === "page" && (
                    <button
                      type="button"
                      className={`button ${editingPage === item.page ? "primary" : ""}`}
                      onClick={() => {
                        setEditingPage(editingPage === item.page ? null : item.page);
                        setShowPreview(false);
                      }}
                    >
                      {editingPage === item.page ? "Cerrar texto" : "Editar texto"}
                    </button>
                  )}
                  <button type="button" className="button ghost" onClick={() => moveItem(index, -1)} disabled={index === 0} aria-label="Subir">↑</button>
                  <button type="button" className="button ghost" onClick={() => moveItem(index, 1)} disabled={index === draft.menu.length - 1} aria-label="Bajar">↓</button>
                  {!FIXED_TYPES.has(item.type) && (
                    <button type="button" className="button ghost" onClick={() => removeItem(index)} aria-label="Quitar">✕</button>
                  )}
                </div>

                {editingPage === item.page && page && (
                  <div className="site-editor-page">
                    <label className="field-label">
                      Título de la página
                      <input type="text" value={page.title} maxLength={80} onChange={(e) => setPage({ title: e.target.value })} />
                    </label>
                    <label className="field-label">
                      Texto
                      <textarea
                        rows={10}
                        value={page.content}
                        onChange={(e) => setPage({ content: e.target.value })}
                        placeholder="Escribí el texto de la página…"
                      />
                    </label>
                    <p className="site-editor-help">
                      Formato: <code>## Subtítulo</code> · <code>- punto de lista</code> · <code>**negrita**</code> ·
                      línea en blanco = párrafo nuevo · los links (https://…) se activan solos.
                    </p>

                    {page.contact && (
                      <div className="site-editor-contact">
                        <strong>Datos de contacto</strong>
                        <label className="field-label">WhatsApp (solo números, con 549)
                          <input type="text" value={page.contact.whatsapp} onChange={(e) => setContact({ whatsapp: e.target.value })} />
                        </label>
                        <label className="field-label">Instagram (sin @)
                          <input type="text" value={page.contact.instagram} onChange={(e) => setContact({ instagram: e.target.value })} />
                        </label>
                        <label className="field-label">Dirección
                          <input type="text" value={page.contact.address} onChange={(e) => setContact({ address: e.target.value })} />
                        </label>
                        <label className="field-label">Horarios
                          <textarea rows={3} value={page.contact.hours} placeholder={"Lunes a viernes 9 a 13 y 17 a 21\nSábados 9 a 13"} onChange={(e) => setContact({ hours: e.target.value })} />
                        </label>
                        <label className="field-label">Email
                          <input type="email" value={page.contact.email} onChange={(e) => setContact({ email: e.target.value })} />
                        </label>
                      </div>
                    )}

                    {(page.faq || item.page === "preguntas-frecuentes") && (
                      <div className="site-editor-faq">
                        <strong>Preguntas y respuestas</strong>
                        {(page.faq ?? []).map((f, i) => (
                          <div key={i} className="site-editor-faq-row">
                            <input
                              type="text"
                              value={f.q}
                              placeholder="Pregunta"
                              onChange={(e) => setFaq((faq) => faq.map((x, j) => (j === i ? { ...x, q: e.target.value } : x)))}
                            />
                            <textarea
                              rows={2}
                              value={f.a}
                              placeholder="Respuesta"
                              onChange={(e) => setFaq((faq) => faq.map((x, j) => (j === i ? { ...x, a: e.target.value } : x)))}
                            />
                            <button type="button" className="button ghost" onClick={() => setFaq((faq) => faq.filter((_, j) => j !== i))}>
                              Quitar
                            </button>
                          </div>
                        ))}
                        <button type="button" className="button" onClick={() => setFaq((faq) => [...faq, { q: "", a: "" }])}>
                          + Agregar pregunta
                        </button>
                      </div>
                    )}

                    <button type="button" className="button" onClick={() => setShowPreview((v) => !v)}>
                      {showPreview ? "Ocultar vista previa" : "Ver vista previa"}
                    </button>
                    {showPreview && (
                      <div className="site-editor-preview">
                        <ContentPage page={sanitizeSite(draft).pages[item.page]} />
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>

        <fieldset className="site-editor-legal site-editor-decor">
          <legend>Decoración de fiestas 🎄</legend>
          <label className="stock-toggle">
            <input type="checkbox" checked={decor.navidad} onChange={(e) => setDecor({ navidad: e.target.checked })} />
            <span>Mostrar la decoración navideña (franja roja, nieve, banner y etiquetas)</span>
          </label>
          <small>Los textos de la franja de arriba se cambian en “Anuncios”. Al apagar la decoración se esconde todo, pero queda guardado para el año que viene.</small>

          <p className="field-label">Banner rojo (arriba del catálogo, en el inicio)</p>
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
          <p className="field-label">Etiquetas en productos</p>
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

        <fieldset className="site-editor-legal">
          <legend>Datos del vendedor (pie de la página, obligatorio para vender online)</legend>
          {[
            ["razonSocial", "Nombre o razón social (como en ARCA)", "Ej: Juan Cruz Pérez"],
            ["cuit", "CUIT", "Ej: 20-12345678-9"],
            ["domicilio", "Domicilio", "España 353, Alta Gracia, Córdoba"],
            ["dataFiscalUrl", "Link del Data Fiscal (ARCA)", "https://servicios1.afip.gov.ar/clavefiscal/qr/response.aspx?qr=…"],
            ["dataFiscalImg", "Imagen del QR de Data Fiscal (link)", "https://www.afip.gob.ar/images/f960/DATAWEB.jpg"],
          ].map(([key, label, placeholder]) => (
            <label key={key} className="site-editor-field">
              <span>{label}</span>
              <input
                type="text"
                value={draft.legal?.[key] ?? ""}
                placeholder={placeholder}
                onChange={(e) => setDraft((d) => ({ ...d, legal: { ...(d.legal ?? {}), [key]: e.target.value } }))}
              />
            </label>
          ))}
          <small>
            El Data Fiscal se saca en ARCA (ex AFIP) con tu clave fiscal: servicio “Data Fiscal” (formulario 960). Te da el
            código para pegar en la web: copiá acá el link y la imagen que aparecen en ese código.
          </small>
        </fieldset>

        <div className="site-editor-actions">
          <button type="button" className="button" onClick={addPage}>+ Agregar página</button>
          <button type="button" className="button" onClick={addLink}>+ Agregar link</button>
          <button type="button" className="button primary" onClick={save} disabled={saving || !dirty}>
            {saving ? "Guardando…" : dirty ? "Guardar cambios" : "Sin cambios"}
          </button>
        </div>
        {message && <p className="system-sync-notice">{message}</p>}
        {error && <p className="admin-error">{error}</p>}
      </div>
    </CollapsibleSection>
  );
}
