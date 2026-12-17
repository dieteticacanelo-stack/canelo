// ¿La etiqueta del tamaño es un peso o volumen (500gr, 1kg, 250cc, 1L)? Esas se muestran aunque haya un solo tamaño.
export function isMeasureLabel(label) {
  return /\d\s*(g|gr|grs|gramos|kg|kgs|kilo|kilos|cc|ml|l|lt|lts|litro|litros)\b/i.test(String(label ?? ""));
}

// Precio por kilo o por litro a partir del tamaño ("413gr" → por kilo). null si no es peso/volumen o si ya es 1 kg / 1 L.
export function unitPriceFromLabel(label, price) {
  const m = String(label ?? "").replace(",", ".").match(/(\d+(?:\.\d+)?)\s*(g|gr|grs|gramos|kg|kgs|kilo|kilos|cc|ml|l|lt|lts|litro|litros)\b/i);
  const p = Number(price);
  if (!m || !(p > 0)) return null;
  const n = Number(m[1]);
  const u = m[2].toLowerCase();
  let qty, unit;
  if (/^(g|gr|grs|gramos)$/.test(u)) [qty, unit] = [n / 1000, "kilo"];
  else if (/^(kg|kgs|kilo|kilos)$/.test(u)) [qty, unit] = [n, "kilo"];
  else if (/^(cc|ml)$/.test(u)) [qty, unit] = [n / 1000, "litro"];
  else [qty, unit] = [n, "litro"];
  if (!(qty > 0) || Math.abs(qty - 1) < 1e-9) return null;
  return { price: Math.round(p / qty), unit };
}

// Tamaño que vale la pena mostrar junto al nombre en pedidos: no "1", "1u", "x1", "unidad", ni si ya está en el nombre.
export function visiblePresentation(label, name = "") {
  const t = String(label ?? "").trim();
  if (!t) return "";
  if (/^(x\s*)?1\s*(u|un|und|unid|unidad|unidades)?\.?$/i.test(t) || /^(u|un|unidad)$/i.test(t)) return "";
  const norm = (x) => String(x ?? "").toLowerCase().replace(/\s+/g, "");
  if (norm(name).includes(norm(t))) return "";
  return t;
}
