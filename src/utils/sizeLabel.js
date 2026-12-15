// ¿La etiqueta del tamaño es un peso o volumen (500gr, 1kg, 250cc, 1L)? Esas se muestran aunque haya un solo tamaño.
export function isMeasureLabel(label) {
  return /\d\s*(g|gr|grs|gramos|kg|kgs|kilo|kilos|cc|ml|l|lt|lts|litro|litros)\b/i.test(String(label ?? ""));
}
