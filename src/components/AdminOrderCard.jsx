import { useState } from "react";
import { formatPrice } from "../utils/whatsapp";
import { visiblePresentation } from "../utils/sizeLabel";

const fmtDni = (d) => (String(d ?? "").replace(/\D/g, "") ? Number(String(d).replace(/\D/g, "")).toLocaleString("es-AR") : "");
const PAY_ICON = { efectivo: "💵", transferencia: "🏦", qr: "📱", débito: "💳", debito: "💳", crédito: "💳", credito: "💳", "mercado pago": "💳" };

function waPhone(phone) {
  let n = String(phone ?? "").replace(/\D/g, "");
  if (!n) return "";
  if (n.startsWith("54")) return n;
  n = n.replace(/^0/, "");
  return `549${n.replace(/^(\d{2,4})15/, "$1")}`;
}

export function orderLines(order) {
  return (order.items ?? []).map((item) => {
    const size = visiblePresentation(item.presentationLabel, item.productName);
    return { ...item, name: `${item.productName}${size ? ` ${size}` : ""}`, lineTotal: (item.unitPrice || 0) * (item.quantity || 0) };
  });
}

// Cuentas del pedido: subtotal, descuento o recargo por medio de pago, envío y total
export function orderMath(order) {
  const pay = order.shipping?.payment ?? null;
  const subtotal = Number(order.subtotal) || orderLines(order).reduce((s, l) => s + l.lineTotal, 0);
  const shippingCost = Number(order.shippingCost) || 0;
  const discount = Number(pay?.discount) || 0;
  const surcharge = Number(pay?.surcharge) || 0;
  const total = Number(order.total) || subtotal - discount + surcharge + shippingCost;
  return { pay, subtotal, shippingCost, discount, surcharge, total };
}

export function orderText(order) {
  const { pay, subtotal, shippingCost, discount, surcharge, total } = orderMath(order);
  const sh = order.shipping;
  const out = [`Pedido ${order.orderNumber ? `#${order.orderNumber}` : ""} · ${new Date(order.createdAt).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" })}`.trim()];
  out.push(`Cliente: ${order.customerName || "Sin nombre"}${order.customerPhone ? ` · ${order.customerPhone}` : ""}${order.customerDni ? ` · DNI ${fmtDni(order.customerDni)}` : ""}`);
  if (sh?.method === "delivery") {
    out.push(`Envío${sh.zone || sh.label ? ` (${sh.zone || sh.label})` : ""}: ${[sh.street, sh.apartment].filter(Boolean).join(", ")} — ${sh.city} (${sh.postalCode}), ${sh.province}`);
  } else if (sh) out.push("Retira en el local");
  if (order.notes) out.push(`Nota: ${order.notes}`);
  out.push("");
  orderLines(order).forEach((l) => out.push(`${l.quantity} × ${l.name} — ${formatPrice(l.lineTotal)}`));
  out.push("");
  out.push(`Subtotal: ${formatPrice(subtotal)}`);
  if (discount) out.push(`Descuento${pay?.promo ? ` (${pay.promo})` : ""}: −${formatPrice(discount)}`);
  if (surcharge) out.push(`Recargo${pay?.surchargePct ? ` ${pay.surchargePct}%` : ""}: +${formatPrice(surcharge)}`);
  if (sh?.method === "delivery") out.push(`Envío: ${sh.coordinate ? "a coordinar" : shippingCost ? formatPrice(shippingCost) : "gratis"}`);
  out.push(`Total: ${formatPrice(total)}${pay?.label ? ` · Paga con ${pay.label}` : ""}`);
  return out.join("\n");
}

export default function AdminOrderCard({ order, StatusBadge }) {
  const [copied, setCopied] = useState(false);
  const { pay, subtotal, shippingCost, discount, surcharge, total } = orderMath(order);
  const sh = order.shipping;
  const lines = orderLines(order);
  const isMp = order.paymentMethod === "mercadopago";
  const payLabel = isMp ? "Mercado Pago" : pay?.label || "";
  const phone = waPhone(order.customerPhone);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(orderText(order));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* sin permiso de portapapeles */
    }
  };
  return (
    <li className="admin-order-item order-card">
      <div className="admin-order-header">
        <strong className="order-card-total">
          {order.orderNumber ? <span className="admin-order-number">#{order.orderNumber}</span> : null}
          {formatPrice(total)}
        </strong>
        <span>{new Date(order.createdAt).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" })}</span>
      </div>
      <p className="admin-order-meta">
        {StatusBadge ? <StatusBadge order={order} /> : null}
        <b>{order.customerName || "Sin nombre"}</b>
        {order.customerPhone ? ` · ${order.customerPhone}` : ""}
        {order.customerEmail ? ` · ${order.customerEmail}` : ""}
        {order.customerDni ? ` · DNI ${fmtDni(order.customerDni)}` : ""}
      </p>

      {(sh || order.notes) && (
        <div className="order-card-block">
          <div className="order-card-title">Entrega</div>
          {sh?.method === "delivery" ? (
            <>
              <div>
                🚚 <b>Envío a domicilio</b>
                {sh.zone || sh.label ? ` · ${sh.zone || sh.label}` : ""}
                {sh.days ? `, ${sh.days}` : ""}
                {sh.coordinate ? " · a coordinar por WhatsApp" : ""}
              </div>
              <div className="order-card-muted">
                {[sh.street, sh.apartment].filter(Boolean).join(", ")} — {sh.city} ({sh.postalCode}), {sh.province}
              </div>
            </>
          ) : sh ? (
            <div>
              🏪 <b>Retira en el local</b>
            </div>
          ) : null}
          {order.notes && <div className="order-card-note">📝 {order.notes}</div>}
        </div>
      )}

      <div className="order-card-block">
        <div className="order-card-title">Productos</div>
        {lines.map((l, i) => (
          <div key={`${order.id}-${i}`} className="order-card-line">
            <span>
              {l.quantity} × {l.name}
              {l.quantity > 1 && <small> ({formatPrice(l.unitPrice)} c/u)</small>}
            </span>
            <b>{formatPrice(l.lineTotal)}</b>
          </div>
        ))}
      </div>

      <div className="order-card-block">
        <div className="order-card-title">Pago</div>
        {payLabel ? (
          <span className="order-card-pay">
            {PAY_ICON[payLabel.toLowerCase()] ?? "💳"} {payLabel}
            {pay?.promo ? ` · Promo ${pay.promo.replace(/ pagando con .*/i, "")}` : ""}
            {pay?.surchargePct ? ` · Recargo ${pay.surchargePct}%` : ""}
          </span>
        ) : (
          <span className="order-card-muted">Medio de pago: no quedó guardado (pedido anterior al cambio)</span>
        )}
        <div className="order-card-sum">
          <div>
            <span>Subtotal productos</span>
            <span>{formatPrice(subtotal)}</span>
          </div>
          {discount > 0 && (
            <div className="is-green">
              <span>Descuento{pay?.promo ? ` ${pay.promo.replace(/ pagando con /i, " ")}` : ""}</span>
              <span>− {formatPrice(discount)}</span>
            </div>
          )}
          {surcharge > 0 && (
            <div className="is-orange">
              <span>Recargo{pay?.surchargePct ? ` ${pay.surchargePct}%` : ""}</span>
              <span>+ {formatPrice(surcharge)}</span>
            </div>
          )}
          {sh?.method === "delivery" && (
            <div>
              <span>Envío</span>
              <span>{sh.coordinate ? "a coordinar" : shippingCost ? formatPrice(shippingCost) : "gratis"}</span>
            </div>
          )}
          <div className="is-total">
            <span>{isMp ? "Total" : "Total a cobrar"}</span>
            <span>{formatPrice(total)}</span>
          </div>
        </div>
      </div>

      <div className="order-card-actions">
        {phone && (
          <a className="order-card-btn is-filled" href={`https://wa.me/${phone}`} target="_blank" rel="noreferrer">
            💬 Escribirle por WhatsApp
          </a>
        )}
        <button type="button" className="order-card-btn" onClick={copy}>
          {copied ? "✔ Copiado" : "📋 Copiar pedido"}
        </button>
      </div>
    </li>
  );
}
