// Firma para QZ Tray: así la ticketera puede recordar el permiso ("Remember this decision" + Allow).
// La primera vez se crea un certificado propio de Canelo y su clave privada, que quedan guardados
// en la base (nunca en el código). La clave privada no sale del servidor: el navegador pide la firma.
import crypto from "crypto";
import forge from "node-forge";
import { getSql } from "./db.mjs";

let cache = null;

function createCertificate() {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = "01" + crypto.randomBytes(8).toString("hex");
  cert.validity.notBefore = new Date();
  cert.validity.notAfter = new Date();
  cert.validity.notAfter.setFullYear(cert.validity.notBefore.getFullYear() + 20);
  const attrs = [
    { name: "commonName", value: "Canelo Tienda Saludable" },
    { name: "organizationName", value: "Canelo Tienda Saludable" },
    { name: "localityName", value: "Alta Gracia" },
    { name: "countryName", value: "AR" },
  ];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  return { cert: forge.pki.certificateToPem(cert), key: forge.pki.privateKeyToPem(keys.privateKey) };
}

async function getQzKeys() {
  if (cache) return cache;
  const sql = getSql();
  const [row] = await sql`SELECT value FROM app_settings WHERE key = 'qz_signing' LIMIT 1`;
  if (row?.value?.cert && row?.value?.key) {
    cache = row.value;
    return cache;
  }
  const created = createCertificate();
  // si otra instancia lo creó al mismo tiempo, se queda la primera
  await sql`
    INSERT INTO app_settings (key, value, updated_at) VALUES ('qz_signing', ${JSON.stringify(created)}::jsonb, now())
    ON CONFLICT (key) DO NOTHING
  `;
  const [saved] = await sql`SELECT value FROM app_settings WHERE key = 'qz_signing' LIMIT 1`;
  cache = saved.value;
  return cache;
}

export async function getQzCertificate() {
  return (await getQzKeys()).cert;
}

export async function signQzRequest(toSign) {
  const text = String(toSign ?? "");
  if (!text || text.length > 20000) throw new Error("Nada para firmar.");
  const { key } = await getQzKeys();
  return crypto.createSign("RSA-SHA512").update(text).sign(key, "base64");
}

export { createCertificate as _createCertificateForTests };
