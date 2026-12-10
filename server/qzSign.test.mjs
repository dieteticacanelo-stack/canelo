import { describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "crypto";
import { _createCertificateForTests } from "./qzSign.mjs";

describe("firma de la ticketera (QZ Tray)", () => {
  it("crea un certificado de Canelo y la firma se puede verificar con él", () => {
    const { cert, key } = _createCertificateForTests();
    assert.match(cert, /BEGIN CERTIFICATE/);
    const x509 = new crypto.X509Certificate(cert);
    assert.match(x509.subject, /Canelo Tienda Saludable/);
    const firma = crypto.createSign("RSA-SHA512").update("pedido de prueba").sign(key, "base64");
    assert.ok(crypto.createVerify("RSA-SHA512").update("pedido de prueba").verify(x509.publicKey, firma, "base64"));
  });
});
