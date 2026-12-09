import { neon } from "@neondatabase/serverless";

let sql;

export function getSql() {
  // pruebas locales: se puede inyectar una base en memoria
  if (globalThis.__CANELO_TEST_SQL__) return globalThis.__CANELO_TEST_SQL__;
  const url = process.env.DATABASE_URL;
  if (!url?.trim()) {
    throw new Error("DATABASE_URL no está definida");
  }
  if (!sql) sql = neon(url.trim());
  return sql;
}
