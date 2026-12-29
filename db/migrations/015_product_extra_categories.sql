-- Otras categorías donde también aparece el producto (además de la principal).
-- El servidor también crea la columna solo si falta (server/catalog.mjs).
ALTER TABLE products ADD COLUMN IF NOT EXISTS extra_categories jsonb NOT NULL DEFAULT '[]'::jsonb;
