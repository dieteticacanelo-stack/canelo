import { useEffect, useMemo, useState } from "react";
import { PROVINCIAS, quoteShipping } from "../../shared/shipping.mjs";
import { formatPrice } from "../utils/whatsapp";

const EMPTY = {
  method: "pickup",
  name: "",
  phone: "",
  email: "",
  dni: "",
  province: "Córdoba",
  city: "",
  postalCode: "",
  street: "",
  apartment: "",
  notes: "",
};

const STORAGE_KEY = "canelo.checkout-data";

function loadSaved() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "{}");
    return { ...EMPTY, ...saved, notes: "" };
  } catch {
    return EMPTY;
  }
}

export function validateCheckout(data, { needsEmail }) {
  const errors = {};
  if (data.name.trim().length < 3) errors.name = "Poné tu nombre y apellido.";
  if (data.phone.replace(/\D/g, "").length < 8) errors.phone = "Poné un teléfono con código de área.";
  if (needsEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email.trim())) errors.email = "Poné un email válido.";
  if (data.method === "delivery") {
    if (!data.province) errors.province = "Elegí la provincia.";
    if (data.city.trim().length < 2) errors.city = "Poné la localidad.";
    if (data.postalCode.replace(/\D/g, "").length < 4) errors.postalCode = "Poné el código postal.";
    if (data.street.trim().length < 4) errors.street = "Poné calle y número.";
  }
  return errors;
}

export default function CheckoutForm({ subtotal, shippingConfig, mpEnabled, onPayMercadoPago, onWhatsApp, busy, error }) {
  const [data, setData] = useState(loadSaved);
  const [errors, setErrors] = useState({});
  const set = (patch) => setData((d) => ({ ...d, ...patch }));

  useEffect(() => {
    const { notes, ...rest } = data;
    void notes;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(rest));
    } catch {
      // sin almacenamiento: no pasa nada
    }
  }, [data]);

  const pickupEnabled = shippingConfig?.pickup?.enabled !== false;
  useEffect(() => {
    if (!pickupEnabled && data.method === "pickup") set({ method: "delivery" });
  }, [pickupEnabled, data.method]);

  const quote = useMemo(
    () =>
      shippingConfig
        ? quoteShipping(shippingConfig, {
            method: data.method,
            postalCode: data.postalCode,
            province: data.province,
            subtotal,
          })
        : null,
    [shippingConfig, data.method, data.postalCode, data.province, subtotal]
  );

  const shippingCost = quote?.ok ? quote.cost : 0;
  const total = subtotal + shippingCost;
  const freeFrom = shippingConfig?.freeShippingFrom ?? 0;
  const missingForFree =
    data.method === "delivery" && quote?.ok && !quote.free && quote.zone?.freeEligible && freeFrom > subtotal
      ? freeFrom - subtotal
      : 0;

  const submit = (kind) => {
    const errs = validateCheckout(data, { needsEmail: kind === "mp" });
    if (kind === "mp" && data.method === "delivery" && quote && !quote.ok) errs.postalCode = "El envío a esta dirección se coordina por WhatsApp: usá el botón de WhatsApp.";
    setErrors(errs);
    if (Object.keys(errs).length) {
      const first = document.querySelector(`#checkout-${Object.keys(errs)[0]}`);
      first?.focus();
      return;
    }
    const shippingCoordinate = data.method === "delivery" && !quote?.ok;
    const payload = {
      ...data,
      shippingCost,
      total,
      shippingCoordinate,
      shippingLabel: shippingCoordinate ? "a coordinar por WhatsApp" : quote?.label ?? "",
      shippingDays: quote?.days ?? "",
    };
    if (kind === "mp") onPayMercadoPago(payload);
    else onWhatsApp(payload);
  };

  const field = (key, label, props = {}) => (
    <label className={`checkout-field ${errors[key] ? "has-error" : ""}`} htmlFor={`checkout-${key}`}>
      <span>{label}</span>
      <input
        id={`checkout-${key}`}
        value={data[key]}
        onChange={(e) => set({ [key]: e.target.value })}
        {...props}
      />
      {errors[key] && <small className="checkout-error">{errors[key]}</small>}
    </label>
  );

  return (
    <div className="checkout">
      <fieldset className="checkout-block">
        <legend>¿Cómo lo recibís?</legend>
        {pickupEnabled && (
          <label className={`checkout-option ${data.method === "pickup" ? "selected" : ""}`}>
            <input type="radio" name="method" checked={data.method === "pickup"} onChange={() => set({ method: "pickup" })} />
            <div>
              <span className="checkout-option-title">
                <strong>Retiro en el local</strong> <span className="checkout-tag">Gratis</span>
              </span>
              <small>{shippingConfig?.pickup?.address}</small>
            </div>
          </label>
        )}
        <label className={`checkout-option ${data.method === "delivery" ? "selected" : ""}`}>
          <input type="radio" name="method" checked={data.method === "delivery"} onChange={() => set({ method: "delivery" })} />
          <div>
            <strong>Envío a domicilio</strong>
            <small>Poné tu código postal para ver el costo. Si no está en nuestra zona, lo coordinamos por WhatsApp.</small>
          </div>
        </label>
      </fieldset>

      {data.method === "delivery" && (
        <fieldset className="checkout-block">
          <legend>¿A dónde lo enviamos?</legend>
          <div className="checkout-row">
            <label className={`checkout-field ${errors.province ? "has-error" : ""}`} htmlFor="checkout-province">
              <span>Provincia</span>
              <select id="checkout-province" value={data.province} onChange={(e) => set({ province: e.target.value })}>
                {PROVINCIAS.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </label>
            {field("postalCode", "Código postal", { inputMode: "numeric", placeholder: "5186", autoComplete: "postal-code", maxLength: 8 })}
          </div>
          {field("city", "Localidad", { placeholder: "Alta Gracia", autoComplete: "address-level2" })}
          {field("street", "Calle y número", { placeholder: "España 353", autoComplete: "address-line1" })}
          {field("apartment", "Piso / depto (opcional)", { autoComplete: "address-line2" })}

          {data.postalCode.replace(/\D/g, "").length >= 4 && quote && (
            <div className={`checkout-quote ${quote.ok ? "" : "coordinate"}`}>
              {quote.ok ? (
                <>
                  <span>
                    {quote.zone?.name}
                    {quote.days ? ` · ${quote.days}` : ""}
                  </span>
                  <strong>{quote.free ? "¡Gratis!" : formatPrice(quote.cost)}</strong>
                </>
              ) : (
                <span>El envío a esta dirección se coordina por WhatsApp.</span>
              )}
            </div>
          )}
          {missingForFree > 0 && (
            <p className="checkout-hint">🚚 Te faltan <strong>{formatPrice(missingForFree)}</strong> para el envío gratis.</p>
          )}
        </fieldset>
      )}

      <fieldset className="checkout-block">
        <legend>Tus datos</legend>
        {field("name", "Nombre y apellido", { autoComplete: "name" })}
        <div className="checkout-row">
          {field("phone", "Teléfono / WhatsApp", { inputMode: "tel", autoComplete: "tel", placeholder: "351 1234567" })}
          {data.method === "delivery" && field("dni", "DNI (opcional)", { inputMode: "numeric", maxLength: 10 })}
        </div>
        {field("email", "Email (para el comprobante)", { type: "email", inputMode: "email", autoComplete: "email" })}
        <label className="checkout-field" htmlFor="checkout-notes">
          <span>Notas (opcional)</span>
          <textarea id="checkout-notes" rows={2} value={data.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="Horario para recibir, aclaraciones…" />
        </label>
      </fieldset>

      <div className="cart-summary">
        <div className="summary-row">
          <span>Subtotal</span>
          <strong>{formatPrice(subtotal)}</strong>
        </div>
        <div className="summary-row">
          <span>{data.method === "pickup" ? "Retiro en el local" : "Envío"}</span>
          <strong>
            {data.method === "pickup" || quote?.free
              ? "Gratis"
              : data.postalCode.replace(/\D/g, "").length < 4
                ? "—"
                : quote?.ok
                  ? formatPrice(shippingCost)
                  : "A coordinar"}
          </strong>
        </div>
        <div className="summary-row total">
          <span>Total</span>
          <strong>{formatPrice(total)}</strong>
        </div>
      </div>

      {error && <p className="checkout-error checkout-error-main">{error}</p>}

      <div className="checkout-actions">
        {mpEnabled && (
          <>
            <button type="button" className="button mercadopago" disabled={busy} onClick={() => submit("mp")}>
              {busy ? "Abriendo Mercado Pago…" : "Pagar con Mercado Pago"}
            </button>
            <small className="checkout-pay-note">Tarjeta de crédito, débito o dinero en cuenta.</small>
          </>
        )}
        <button type="button" className="button whatsapp" disabled={busy} onClick={() => submit("whatsapp")}>
          Pedir por WhatsApp (efectivo o transferencia)
        </button>
      </div>
    </div>
  );
}
