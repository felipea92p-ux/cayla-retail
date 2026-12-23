import "server-only";
import postgres from "postgres";

// La puerta angosta (ADR-0408): la tienda habla con la base del ERP SOLO por funciones `retail.tienda_*`, con un usuario
// que hereda el rol `tienda_web`. Ese rol no tiene permiso sobre ninguna tabla y nunca es la llave de servicio del ERP.
// En producción la conexión pasa por el pooler de Supabase en modo SESIÓN (puerto 5432): en modo transacción (6543) las consultas
// que la página manda a la vez se quedaban colgadas (medido el 2026-10-15: 5 de 10). `prepare: false` no estorba en ninguno de los dos.
//
// Cada tema lee la base desde su propio `lib/<tema>-servidor.ts` (portada, cuentas, catálogo…), siempre con `base()` o
// `leerConRespaldo()` de aquí. Lo vigila lib/candados.test.ts.
//
// `fetch_types: false` (ADR-0760, 2026-12-22). De fábrica, `postgres.js` abre CADA conexión preguntándole al catálogo de Postgres por todos
// los tipos de arreglo (888 filas en producción), para saber leer y escribir arreglos. La tienda abre unas 5.450 conexiones al día (cada
// instancia de Vercel las suyas, y se cierran a los 20 s sin uso) y no lee ninguno: todas sus funciones devuelven jsonb, texto, número, sí/no
// o nada. Sin esa pregunta, la primera consulta de cada conexión sale un viaje antes y la base no arma 888 filas que nadie mira.
// LO QUE SE PIERDE, a propósito: el driver ya no sabe mandar un arreglo de JavaScript como parámetro (lo escribiría `a,b` y Postgres lo
// rechaza) ni leer una columna de arreglo (llegaría como el texto `{a,b}`). Una lista se manda como texto JSON y la base la convierte
// (las claves de los avisos, en lib/avisos-tienda-servidor.ts). Lo vigilan lib/candados.test.ts (ninguna consulta manda `::tipo[]`) y
// scripts/pruebas/tienda_hay_probador.mjs (ninguna función que la tienda llama devuelve un arreglo).
let conexion: postgres.Sql | null = null;

export function base() {
  const url = process.env.TIENDA_DB_URL;
  if (!url) throw new Error("Falta TIENDA_DB_URL: la conexión de la tienda a la base (usuario del rol tienda_web).");
  conexion ??= postgres(url, { prepare: false, fetch_types: false, max: 3, idle_timeout: 20, connect_timeout: 5, connection: { application_name: "cayla-tienda" } });
  return conexion;
}

/** Una lectura que no puede tumbar la página: si la base no responde, anota el fallo y devuelve `respaldo` (principio 9). */
export async function leerConRespaldo<T>(evento: string, leer: (db: postgres.Sql) => Promise<T>, respaldo: T): Promise<T> {
  try {
    return await leer(base());
  } catch (error) {
    console.error(JSON.stringify({ evento, mensaje: error instanceof Error ? error.message : String(error) }));
    return respaldo;
  }
}
