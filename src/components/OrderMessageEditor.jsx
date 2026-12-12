import { useEffect, useMemo, useState } from "react";
import CollapsibleSection from "./CollapsibleSection";
import { saveSiteRequest } from "../api/adminCatalog";
import { sanitizeSite } from "../utils/siteContent";
import { DEFAULT_ORDER_MESSAGE, buildWhatsAppMessage, sanitizeOrderMessage } from "../utils/whatsapp";

const SAMPLE_ITEMS = [
  { name: "Arándanos azules", presentation: "250 g", quantity: 1, unitPrice: 7300 },
  { name: "Almendras californianas", presentation: "500 g", quantity: 1, unitPrice: 15400 },
  { name: "Castañas de cajú", presentation: "500 g", quantity: 1, unitPrice: 13600 },
];
const SAMPLE_CUSTOMER = {
  name: "Juan Cruz",
  phone: "3547 53-2289",
  method: "pickup",
  paymentLabel: "Transferencia",
  paymentDiscount: 1815,
  paymentPromo: "5% pagando con efectivo o transferencia",
  total: 34485,
};

const escapeHtml = (t) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Muestra el texto como lo dibuja WhatsApp: *negrita*, _cursiva_ y ```ticket```.
export function whatsAppPreviewHtml(text) {
  return String(text)
    .split("```")
    .map((part, i) => {
      const safe = escapeHtml(part);
      if (i % 2 === 1) return `<code>${safe}</code>`;
      return safe.replace(/\*([^*\n]+)\*/g, "<b>$1</b>").replace(/(^|\s)_([^_\n]+)_/g, "$1<i>$2</i>");
    })
    .join("");
}

// Gestión → Tienda web → "Mensaje del pedido": saludo, despedida y emojis del mensaje que llega por WhatsApp.
export default function OrderMessageEditor({ site, onSaved }) {
  const saved = useMemo(() => sanitizeOrderMessage(site?.orderMessage), [site]);
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState(saved);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (isOpen) setDraft(saved);
  }, [isOpen, saved]);

  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const preview = buildWhatsAppMessage({
    customer: SAMPLE_CUSTOMER,
    items: SAMPLE_ITEMS,
    totals: { total: 36300 },
    orderNumber: 1001,
    config: draft,
    storeAddress: site?.legal?.domicilio,
  });

  const save = async () => {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const result = sanitizeSite(await saveSiteRequest(sanitizeSite({ ...site, orderMessage: draft })));
      onSaved?.(result);
      setMessage("Listo: los próximos pedidos llegan con este mensaje.");
    } catch (err) {
      setError(err.message || "No se pudo guardar.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <CollapsibleSection
      title="Mensaje del pedido (WhatsApp)"
      isOpen={isOpen}
      onToggle={() => setIsOpen((v) => !v)}
      className="order-message-editor-section"
    >
      <div className="order-message-editor">
        <div className="order-message-fields">
          <label className="site-editor-field">
            <span>Saludo (primera línea)</span>
            <textarea
              rows={2}
              value={draft.greeting}
              onChange={(e) => setDraft((d) => ({ ...d, greeting: e.target.value }))}
            />
          </label>
          <label className="site-editor-field">
            <span>Despedida (última línea)</span>
            <textarea
              rows={2}
              value={draft.closing}
              onChange={(e) => setDraft((d) => ({ ...d, closing: e.target.value }))}
            />
          </label>
          <label className="order-message-check">
            <input
              type="checkbox"
              checked={draft.emojis}
              onChange={(e) => setDraft((d) => ({ ...d, emojis: e.target.checked }))}
            />
            Mostrar emojis en los datos (🛒 💳 👤 📞 📍)
          </label>
          <small>
            El número de pedido, la lista de productos y las cuentas con el total se arman solos. Para poner algo en{" "}
            <b>negrita</b> escribilo entre asteriscos: *así*.
          </small>
          <div className="order-message-actions">
            <button
              type="button"
              className="button"
              onClick={() => setDraft({ ...DEFAULT_ORDER_MESSAGE })}
              disabled={saving}
            >
              Volver al original
            </button>
            <button type="button" className="button primary" onClick={save} disabled={saving || !dirty}>
              {saving ? "Guardando…" : "Guardar mensaje"}
            </button>
          </div>
          {message && <p className="system-sync-notice">{message}</p>}
          {error && <p className="admin-error">{error}</p>}
        </div>
        <div className="order-message-preview">
          <p className="field-label">Así te llega (pedido de ejemplo):</p>
          <div className="wa-chat">
            <div className="wa-bubble" dangerouslySetInnerHTML={{ __html: whatsAppPreviewHtml(preview) }} />
          </div>
        </div>
      </div>
    </CollapsibleSection>
  );
}
