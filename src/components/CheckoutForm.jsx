import { useEffect, useMemo, useState } from "react";
import { PROVINCIAS, quoteShipping } from "../../shared/shipping.mjs";
import { formatPrice } from "../utils/whatsapp";
import { noDeliveryToday } from "./VacationNotice.jsx";
import { MEDIOS_PAGO, descuentoPromo, mediosTexto, promoParaMedio, recargoMonto } from "../../shared/paymentPromos.mjs";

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
  payment: "",
};

const STORAGE_KEY = "canelo.checkout-data";

function loadSaved() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "{}");
    return { ...EMPTY, ...saved, notes: "", payment: "" };
  } catch {
    return EMPTY;
  }
}

export function validateCheckout(data, { needsEmail, needsPayment = false }) {
  const errors = {};
  if (needsPayment && !data.payment) errors.payment = "Elegí cómo vas a pagar.";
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

export default function CheckoutForm({ subtotal, pickupOnlyNames = [], shippingConfig, promos = [], recargos = {}, mpEnabled, onPayMercadoPago, onWhatsApp, busy, error }) {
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
  // algún producto del carrito es "solo retiro en el local": no se puede elegir envío
  const sinEnvioHoy = noDeliveryToday();
  const soloRetiro = pickupOnlyNames.length > 0 || sinEnvioHoy;
  useEffect(() => {
    if (soloRetiro) {
      if (data.method !== "pickup") set({ method: "pickup" });
    } else if (!pickupEnabled && data.method === "pickup") set({ method: "delivery" });
  }, [pickupEnabled, soloRetiro, data.method]);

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
  // Descuento por medio de pago (promos del sistema del local, ej. 5% en efectivo o transferencia)
  const promo = data.payment ? promoParaMedio(promos, data.payment, subtotal) : null;
  const paymentDiscount = descuentoPromo(subtotal, promo);
  const reachable = promos.filter((p) => (p.minMonto || 0) <= subtotal);
  const bestPromo = reachable.reduce((b, p) => (!b || p.pct > b.pct ? p : b), null);
  // promo que todavía no alcanza por monto: la de menor mínimo
  const nextPromo = promos
    .filter((p) => (p.minMonto || 0) > subtotal && (!bestPromo || p.pct > bestPromo.pct))
    .reduce((b, p) => (!b || p.minMonto < b.minMonto ? p : b), null);
  // Recargo por medio de pago (ej. crédito +10%): se suma después del descuento, sin contar el envío
  const recargoPct = data.payment ? recargos[data.payment] ?? 0 : 0;
  const paymentSurcharge = recargoMonto(subtotal - paymentDiscount, recargoPct);
  const total = subtotal - paymentDiscount + paymentSurcharge + shippingCost;
  const freeFrom = quote?.zone?.freeFrom ?? 0;
  const missingForFree = data.method === "delivery" && quote?.zone && !quote.free && freeFrom > subtotal ? freeFrom - subtotal : 0;

  const submit = (kind) => {
    const errs = validateCheckout(data, { needsEmail: kind === "mp", needsPayment: kind === "whatsapp" });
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
      total: kind === "mp" ? subtotal + shippingCost : total,
      shippingCoordinate,
      paymentLabel: kind === "mp" ? "Mercado Pago" : MEDIOS_PAGO.find((m) => m.id === data.payment)?.label ?? "",
      paymentDiscount: kind === "mp" ? 0 : paymentDiscount,
      paymentSurcharge: kind === "mp" ? 0 : paymentSurcharge,
      paymentSurchargePct: kind === "mp" ? 0 : recargoPct,
      paymentPromo: kind !== "mp" && promo ? `${promo.pct}% pagando con ${mediosTexto(promo.medios)}` : "",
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
        onChange={(e) => {
          set({ [key]: e.target.value });
          if (errors[key]) setErrors((er) => ({ ...er, [key]: undefined }));
        }}
        {...props}
      />
      {errors[key] && <small className="checkout-error">{errors[key]}</small>}
    </label>
  );

  return (
    <div className="checkout">
      <fieldset className="checkout-block">
        <legend>¿Cómo lo recibís?</legend>
        {(pickupEnabled || soloRetiro) && (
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
        <label className={`checkout-option ${data.method === "delivery" ? "selected" : ""} ${soloRetiro ? "disabled" : ""}`.trim()} style={soloRetiro ? { opacity: 0.55, cursor: "not-allowed" } : undefined}>
          <input type="radio" name="method" checked={data.method === "delivery"} disabled={soloRetiro} onChange={() => set({ method: "delivery" })} />
          <div>
            <strong>Envío a domicilio</strong>
            <small>Poné tu código postal para ver el costo. Si no está en nuestra zona, lo coordinamos por WhatsApp.</small>
          </div>
        </label>
        {sinEnvioHoy && (
          <p className="checkout-pickup-only" role="note">
            ⚠️ <strong>Hoy no hacemos envíos:</strong> solo retiro por el local (España 353) hasta las 13 h.
          </p>
        )}
        {!sinEnvioHoy && soloRetiro && (
          <p className="checkout-pickup-only" role="note">
            ⚠️ <strong>{pickupOnlyNames.join(", ")}</strong> no se puede enviar: solo retiro por el local. Si querés envío, sacalo del carrito.
          </p>
        )}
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

      <fieldset className={`checkout-block ${errors.payment ? "has-error" : ""}`} id="checkout-payment" tabIndex={-1}>
        <legend>¿Cómo vas a pagar?</legend>
        <div className="checkout-pay-options">
          {MEDIOS_PAGO.map((m) => {
            const p = promoParaMedio(promos, m.id, subtotal);
            return (
              <label key={m.id} className={`checkout-pay-option ${data.payment === m.id ? "selected" : ""}`}>
                <input type="radio" name="payment" checked={data.payment === m.id} onChange={() => { set({ payment: m.id }); setErrors((e) => ({ ...e, payment: undefined })); }} />
                <span className="checkout-pay-label">
                  <span aria-hidden="true">{m.icon}</span> {m.label}
                </span>
                {p && <span className="checkout-tag">-{p.pct}%</span>}
                {recargos[m.id] > 0 && <span className="checkout-tag surcharge">+{recargos[m.id]}%</span>}
              </label>
            );
          })}
        </div>
        <small className="checkout-pay-note">Pagás al retirar o al recibir el pedido (la transferencia te la pasamos por WhatsApp).</small>
        {errors.payment && <small className="checkout-error">{errors.payment}</small>}
      </fieldset>

      <fieldset className="checkout-block">
        <legend>Tus datos</legend>
        {field("name", "Nombre y apellido", { autoComplete: "name" })}
        <div className="checkout-row">
          {field("phone", "Teléfono / WhatsApp", { inputMode: "tel", autoComplete: "tel", placeholder: "351 1234567" })}
          {data.method === "delivery" && field("dni", "DNI (opcional)", { inputMode: "numeric", maxLength: 10 })}
        </div>
        {field("email", mpEnabled ? "Email (opcional; necesario si pagás con Mercado Pago)" : "Email (opcional)", { type: "email", inputMode: "email", autoComplete: "email" })}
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
        {paymentDiscount > 0 && (
          <div className="summary-row discount">
            <span>Descuento {promo.pct}% ({MEDIOS_PAGO.find((m) => m.id === data.payment)?.label.toLowerCase()})</span>
            <strong>-{formatPrice(paymentDiscount)}</strong>
          </div>
        )}
        {paymentSurcharge > 0 && (
          <div className="summary-row surcharge">
            <span>Recargo {recargoPct}% ({MEDIOS_PAGO.find((m) => m.id === data.payment)?.label.toLowerCase()})</span>
            <strong>+{formatPrice(paymentSurcharge)}</strong>
          </div>
        )}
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
          {busy ? "Preparando tu pedido…" : "Pedir por WhatsApp"}
        </button>
      </div>
    </div>
  );
}
