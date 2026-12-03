-- Productos del sistema del local (lista_precios.html) sincronizados con la web.
-- Cada fila es un producto del sistema; si está vinculado, apunta a un producto
-- de la web y (opcionalmente) a una presentación (tamaño) y/o un sabor.
CREATE TABLE IF NOT EXISTS system_items (
  id TEXT PRIMARY KEY,
  nombre TEXT NOT NULL DEFAULT '',
  en_venta BOOLEAN NOT NULL DEFAULT false,
  en_venta_since TIMESTAMPTZ,
  stock_qty NUMERIC NOT NULL DEFAULT 0,
  sin_stock BOOLEAN NOT NULL DEFAULT false,
  precio NUMERIC,
  oferta JSONB,
  product_id TEXT REFERENCES products (id) ON DELETE SET NULL ON UPDATE CASCADE,
  presentation_label TEXT,
  variant_id TEXT,
  ignored BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS system_items_product_id_idx ON system_items (product_id);

-- Ajustes generales de la web (por ahora: si se aplica la regla "solo se ve lo que tiene NP")
CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
