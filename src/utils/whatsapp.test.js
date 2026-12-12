import { describe, expect, it } from "vitest";
import {
  buildWhatsAppLink,
  buildWhatsAppMessage,
  encodeWhatsAppText,
  formatPrice,
} from "./whatsapp";

describe("whatsapp utils", () => {
  it("formats ARS prices", () => {
    expect(formatPrice(1500)).toContain("1");
    expect(formatPrice(1500)).toContain("500");
  });

  it("arma el pedido con número, ticket alineado y datos", () => {
    const message = buildWhatsAppMessage({
      orderNumber: 1001,
      date: new Date("2026-12-12T12:49:00Z"),
      storeAddress: "España 353, Alta Gracia, Córdoba",
      customer: {
        name: "Juan Cruz",
        phone: "3547 53-2289",
        method: "pickup",
        paymentLabel: "Transferencia",
        paymentDiscount: 1815,
        paymentPromo: "5% pagando con efectivo o transferencia",
        total: 34485,
      },
      items: [
        { name: "Arándanos", presentation: "250 g", quantity: 1, unitPrice: 7300 },
        { name: "Almendras californianas", presentation: "500 g", quantity: 1, unitPrice: 15400 },
      ],
      totals: { total: 22700 },
    });

    expect(message).toBe(
      [
        "¡Hola! Les mando el pedido que armé en la web de Canelo 🧡:",
        "",
        "🛒 *Pedido web #1001 · Canelo*",
        "_Sáb 12/12 · 9:49_",
        "```--------------------------------",
        " 1 Arándanos 250g         $7.300",
        " 1 Almendras",
        "   californianas 500g    $15.400",
        "--------------------------------",
        "   Subtotal              $22.700",
        "   Desc. 5% transf.      -$1.815",
        "   Retiro en local        Gratis",
        "================================",
        "   TOTAL                 $34.485",
        "================================```",
        "",
        "💳 *Pago:* transferencia",
        "👤 *Cliente:* Juan Cruz",
        "📞 3547 53-2289",
        "📍 *Retira en:* España 353, Alta Gracia",
        "",
        "¡Gracias! Les escribo para confirmar 🙌",
      ].join("\n")
    );
    for (const line of message.split("```")[1].split("\n")) expect(line.length).toBeLessThanOrEqual(32);
  });

  it("sin número de pedido, sin emojis y con saludo propio", () => {
    const message = buildWhatsAppMessage({
      config: { greeting: "Hola Canelo", closing: "", emojis: false },
      customer: { name: "Ana", phone: "351", method: "delivery", street: "Belgrano 120", city: "Villa María", postalCode: "5900", province: "Córdoba", shippingCost: 6500, total: 8500, dni: "30111222" },
      items: [{ name: "Almendra", presentation: "500g", quantity: 2, unitPrice: 1000, listPrice: 1250, discountPercent: 20 }],
      totals: { total: 2000 },
    });
    expect(message.startsWith("Hola Canelo\n\n*Pedido web · Canelo*")).toBe(true);
    expect(message).toContain("   20% OFF");
    expect(message).toContain("   Envío                  $6.500");
    expect(message).toContain("*Teléfono:* 351");
    expect(message).toContain("*DNI:* 30111222");
    expect(message).toContain("*Envío a:* Belgrano 120, Villa María (5900), Córdoba");
    expect(message).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(message.trimEnd().endsWith("Córdoba")).toBe(true);
  });

  it("encodes text as UTF-8 percent escapes", () => {
    expect(encodeWhatsAppText("→")).toBe("%E2%86%92");
    expect(encodeWhatsAppText("♥")).toBe("%E2%99%A5");
  });

  it("uses whatsapp protocol on mobile", () => {
    const link = buildWhatsAppLink({
      phoneNumber: "5491122334455",
      message: "Hola →",
      client: "mobile",
    });

    expect(link.startsWith("whatsapp://send?phone=5491122334455&text=")).toBe(true);
    expect(decodeURIComponent(link.split("text=")[1])).toBe("Hola →");
    expect(link).not.toContain("wa.me");
  });

  it("uses web.whatsapp.com on desktop", () => {
    const message = "Hola ♥";
    const link = buildWhatsAppLink({
      phoneNumber: "5491122334455",
      message,
      client: "desktop",
    });

    expect(link).toBe(
      `https://web.whatsapp.com/send?phone=5491122334455&text=${encodeWhatsAppText(message)}`
    );
  });
});

describe("envío a coordinar", () => {
  it("avisa que el envío se coordina y que el total es sin envío", () => {
    const msg = buildWhatsAppMessage({
      customer: { method: "delivery", name: "Ana", phone: "3511234567", street: "San Martín 10", city: "Anisacate", postalCode: "5189", province: "Córdoba", shippingCoordinate: true, total: 5000 },
      items: [{ name: "Maní", presentation: "500gr", quantity: 1, unitPrice: 5000 }],
      totals: { total: 5000 },
    });
    expect(msg).toContain("   Envío             a coordinar");
    expect(msg).toContain("   TOTAL s/envío          $5.000");
  });
});
