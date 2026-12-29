import React from "react";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import CheckoutForm from "./CheckoutForm";
import { DEFAULT_SHIPPING, sanitizeShipping } from "../../shared/shipping.mjs";

describe("CheckoutForm con productos solo retiro", () => {
  const props = { subtotal: 5000, shippingConfig: sanitizeShipping(DEFAULT_SHIPPING), onPayMercadoPago: () => {}, onWhatsApp: () => {} };

  it("avisa y bloquea el envío a domicilio", () => {
    const html = renderToStaticMarkup(<CheckoutForm {...props} pickupOnlyNames={["Yogurt griego casero CANELO"]} />);
    expect(html).toContain("Yogurt griego casero CANELO</strong> no se puede enviar: solo retiro por el local");
    expect(html).toContain('<input type="radio" disabled="" name="method"/>');
  });

  it("sin esos productos deja elegir envío", () => {
    const html = renderToStaticMarkup(<CheckoutForm {...props} />);
    expect(html).not.toContain("solo retiro por el local");
    expect(html).not.toContain('disabled="" name="method"');
  });
});
