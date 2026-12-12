-- Número de pedido correlativo para los pedidos web (#1001, #1002...).
-- El servidor también lo crea solo si falta (server/orders.mjs).
CREATE SEQUENCE IF NOT EXISTS orders_number_seq START WITH 1001;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS order_number BIGINT;
