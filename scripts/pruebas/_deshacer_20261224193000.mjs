/**
 * 20261224193000 (ADR-0776, «lo que el sistema mueve solo queda escrito como del sistema») cambia con reemplazos anclados siete funciones: las tres
 * que sueltan prendas solas, dos notas, la lectura de Movimientos y el borrado de un producto con su historia.
 *
 * Es la vuelta atrás de producción: `node scripts/pruebas/_deshacer_20261224193000.mjs --imprimir` escribe el SQL para pegar. Y sirve a las pruebas
 * que vuelven a pegar una migración vieja sobre alguna de esas funciones, dentro de su transacción:
 *   · `DESHACER_AUTOMATICOS` devuelve las siete a su texto de `main` de antes. Se arma LEYENDO la migración (cada reemplazo al revés), así no se
 *     desfasa, y comprueba el md5 de cada una contra el candado de la propia migración. La tabla y la regla de INV-10 se quedan: la tabla guarda lo
 *     que pasó. El disparador que impide declarar después queda apagado, para que volver a pegar la migración reconozca lo de en medio;
 *   · `REHACER_AUTOMATICOS` vuelve a pegar la migración entera, sin imprimir nada.
 * `PEGAR_DE_NUEVO_AUTOMATICOS(migracion)` envuelve un pegado viejo con las dos. Hoy lo pide 20261028153000 (el dueño de cada movimiento), que
 * comprueba el md5 de `fn_movimientos` antes de parcharla.
 * En una rama sin la migración, o en una base donde todavía no está pegada, deshacer no hace nada.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ARCHIVO = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "supabase", "migrations", "20261224193000_lo_que_mueve_el_sistema_queda_escrito.sql");
export const MIGRACION_AUTOMATICOS = existsSync(ARCHIVO) ? readFileSync(ARCHIVO, "utf8") : "";

const falta = (que) => {
  throw new Error(`_deshacer_20261224193000: ${que}; actualiza este archivo.`);
};

/** Los cambios de la migración, en su orden: `{ firma, cambios: [[viejo, nuevo], …] }`. */
export function cambiosDeAutomaticos() {
  const llamadas = MIGRACION_AUTOMATICOS.match(/^select pg_temp\.automaticos_cambiar\(/gm) ?? [];
  const lista = [...MIGRACION_AUTOMATICOS.matchAll(/^select pg_temp\.automaticos_cambiar\('([^']+)',\s*array\[([\s\S]*?)\n {2}\]\);/gm)].map(([, firma, textos]) => {
    const t = [...textos.matchAll(/\$([vn])\$([\s\S]*?)\$\1\$/g)].map((m) => m[2]);
    if (t.length === 0 || t.length % 2) falta(`no entiendo los cambios de ${firma}`);
    const cambios = [];
    for (let i = 0; i < t.length; i += 2) cambios.push([t[i], t[i + 1]]);
    return { firma, cambios };
  });
  if (lista.length !== llamadas.length) falta(`la migración hace ${llamadas.length} cambios y leí ${lista.length}`);
  return lista;
}

/** El candado de la migración: `{ firma: { antes, nueva } }`, el md5 de cada función en `main` y el que le deja ella. */
export function md5DeAutomaticos() {
  const candado = /do \$candado\$([\s\S]*?)\$candado\$;/.exec(MIGRACION_AUTOMATICOS)?.[1] ?? "";
  return Object.fromEntries([...candado.matchAll(/\('(retail\.[^']+\))', '([0-9a-f]{32})', '([0-9a-f]{32})'\)/g)].map((m) => [m[1], { antes: m[2], nueva: m[3] }]));
}

function deshacer() {
  if (!MIGRACION_AUTOMATICOS) return "";
  const lista = cambiosDeAutomaticos();
  const md5 = md5DeAutomaticos();
  if (lista.length !== 7 || Object.keys(md5).length !== 7) falta(`esperaba 7 cambios y 7 md5, y leí ${lista.length} y ${Object.keys(md5).length}`);
  const alReves = (cambios) => [...cambios].reverse().map(([viejo, nuevo]) => `  v_cuerpo := replace(v_cuerpo, $n$${nuevo}$n$, $v$${viejo}$v$);`).join("\n");
  const unaPorUna = lista
    .map(({ firma, cambios }) => `  v_viejo := (select p.prosrc from pg_proc p where p.oid = '${firma}'::regprocedure);
  v_cuerpo := v_viejo;
${alReves(cambios)}
  execute replace(pg_get_functiondef('${firma}'::regprocedure), v_viejo, v_cuerpo);`)
    .join("\n");
  const huellas = Object.entries(md5).map(([firma, m]) => `    ('${firma}', '${m.antes}')`).join(",\n");
  return `do $deshacer_automaticos$
declare
  v_viejo text;
  v_cuerpo text;
  v record;
begin
  -- Una base donde la migración no está pegada: no hay nada que deshacer.
  if to_regclass('retail.movimientos_automaticos') is null then
    return;
  end if;
${unaPorUna}
  for v in select * from (values
${huellas}
  ) as t(firma, de_antes) loop
    if (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure(v.firma)) is distinct from v.de_antes then
      raise exception '_deshacer_20261224193000: % no volvió a su texto de antes. Si una migración posterior la cambió, deshaz primero la suya.', v.firma;
    end if;
  end loop;
  alter table retail.movimientos_automaticos disable trigger movimientos_automaticos_solo_al_escribir;
end
$deshacer_automaticos$;
`;
}

function rehacer() {
  if (!MIGRACION_AUTOMATICOS) return "";
  // Callada: las pruebas leen sus salidas por posición. Los `select` que cambian funciones van dentro de un `do`, y el resumen del final no se pide.
  const [cuerpo, resumen] = MIGRACION_AUTOMATICOS.split(/^-- Cuántos declaró el sistema y cuántos quedan sin explicar/m);
  if (resumen === undefined) falta("no encuentro el resumen del final de la migración");
  return cuerpo.replace(/^select pg_temp\.automaticos_cambiar\(([\s\S]*?\n {2}\])\);/gm, "do $cambiar$ begin perform pg_temp.automaticos_cambiar($1); end $cambiar$;");
}

export const DESHACER_AUTOMATICOS = deshacer();
export const REHACER_AUTOMATICOS = rehacer();
export const PEGAR_DE_NUEVO_AUTOMATICOS = (migracion) => `${DESHACER_AUTOMATICOS}\n${migracion}\n${REHACER_AUTOMATICOS}\n`;

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv.includes("--imprimir")) {
  console.log(`set search_path = retail, public, extensions;
set lock_timeout = '3s';
${DESHACER_AUTOMATICOS}reset lock_timeout;
select '20261224193000 · DESHECHA: las siete funciones volvieron a su texto de antes' as resultado;`);
}
