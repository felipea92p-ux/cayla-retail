// Contra qué corren las pruebas de punta a punta de los caminos del dinero (ADR-0723), con sus candados.
//
// Estas pruebas ESCRIBEN de verdad: venden, devuelven, trasladan y cierran la caja, por la pantalla y en la base. Por eso solo
// corren contra un ERP en localhost y una base desechable con el seed (datos inventados). En el CI la base es la del runner, que
// muere con él. En una máquina, una base AISLADA (e2e/README.md), nunca la base local compartida: restaurarla después desharía
// también lo que otras sesiones escribieron.

/** El ERP que se prueba. En el CI, el `next start` del job; en local, el `next dev` que apunta a la base aislada. */
export const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

/** El contenedor de Postgres de esa misma base: de aquí se lee lo que la pantalla escribió. */
export const CONTENEDOR = process.env.E2E_DB_CONTENEDOR ?? "supabase_db_cayla-retail";

/**
 * El Lucode FALSO (ADR-0378) que recibe las boletas y notas de crédito en lugar de SUNAT. El ERP tiene que correr con
 * `LUCODE_TOKEN=falso` y `LUCODE_URL_LOCAL` apuntando aquí (e2e/README.md); sin eso, el comprobante queda sin enviar y la prueba lo dice.
 */
export const LUCODE_FALSO = process.env.E2E_LUCODE_URL ?? "http://127.0.0.1:4790";

/** `chrome` usa el Chrome que trae el runner de GitHub (no se baja nada); vacío, el Chromium de Playwright. */
export const CANAL = process.env.E2E_NAVEGADOR_CANAL || undefined;

/** La clave de las cuentas del seed (`supabase/seed.sql`). Es de la base local, a propósito obvia. */
export const CLAVE_DEL_SEED = "cayla-local";

/**
 * Las cuentas del seed que usan las pruebas. Felipe es Admin y Líder: firma sin la lista de turno (que en la base local no existe,
 * porque es de Dynamic) y registra y aprueba una devolución en un paso. Una prueba que necesite otra cuenta la suma aquí.
 */
export const CUENTAS = {
  felipe: { correo: "felipe@cayla.local", authId: "22222222-2222-4222-8222-000000000001" },
} as const;
export type Cuenta = keyof typeof CUENTAS;

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/;

/** ¿Esta dirección es de esta máquina? Lo demás se corta en el navegador (fixtures.ts). */
export const esLocal = (host: string) => LOCAL.test(host);

/** La base compartida de la máquina: las pruebas escriben, y ahí escriben también otras sesiones. */
const BASE_COMPARTIDA = "supabase_db_cayla-retail";

/** Se niega a correr si el ERP no es local o si la base no es desechable. Lo llama el arranque, antes de entrar a nada. */
export function exigirBaseDesechable() {
  const { hostname } = new URL(BASE_URL);
  if (!esLocal(hostname)) throw new Error(`Las pruebas del dinero solo corren contra un ERP local: «${BASE_URL}» no lo es.`);
  if (!/^supabase_db_[A-Za-z0-9_.-]+$/.test(CONTENEDOR)) throw new Error(`E2E_DB_CONTENEDOR=«${CONTENEDOR}» no es un contenedor de base local (supabase_db_…).`);
  if (CONTENEDOR === BASE_COMPARTIDA && process.env.CI !== "true") {
    throw new Error(
      "Esa es la base local compartida: estas pruebas venden y cierran la caja de verdad, y ahí escriben también otras sesiones. " +
        "Levanta una base aislada y apunta E2E_DB_CONTENEDOR a ella (e2e/README.md).",
    );
  }
}
