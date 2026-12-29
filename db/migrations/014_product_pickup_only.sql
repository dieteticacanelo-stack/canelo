-- Productos "solo retiro en el local": si están en el carrito no se puede elegir envío.
-- El servidor también crea la columna solo si falta (server/catalog.mjs).
ALTER TABLE products ADD COLUMN IF NOT EXISTS pickup_only boolean NOT NULL DEFAULT false;
