-- Productos "por encargo": la web muestra "Encargar" y deja pedirlos aunque no haya stock.
-- El servidor también crea la columna solo si falta (server/catalog.mjs).
ALTER TABLE products ADD COLUMN IF NOT EXISTS by_order boolean NOT NULL DEFAULT false;
