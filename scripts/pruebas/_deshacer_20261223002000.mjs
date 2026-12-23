/**
 * 20261223002000 (ADR-0755) pasa a PL/pgSQL quince puertas de identidad y de permisos (`fn_es_lider`, `fn_tiene_acceso_retail`,
 * `fn_ve_modulo`, `fn_mi_sesion`…). Una prueba que vuelve a pegar una migración VIEJA con un candado sobre el cuerpo de una de ellas
 * (la de la puerta de lectura, `20260930050000`, compara el md5 de `fn_tiene_acceso_retail`) ya no encuentra el cuerpo que espera:
 * primero tiene que devolverlas a como estaban.
 *
 * `DESHACER_IDENTIDAD` pega las quince con su cuerpo de main (`_antes_20261223002000.sql`); las dos fichas quedan sin uso. Corre
 * como el dueño (empieza por `reset role`) y dentro de la transacción de quien la usa, que al deshacerse las deja como estaban.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const AQUI = dirname(fileURLToPath(import.meta.url));

export const DESHACER_IDENTIDAD = `reset role;\n${readFileSync(join(AQUI, "_antes_20261223002000.sql"), "utf8")}\n`;
