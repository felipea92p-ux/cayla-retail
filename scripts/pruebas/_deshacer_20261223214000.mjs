/**
 * 20261223214000 (ADR-0769, «el libro del dinero se arma una vez») mudó el cuerpo de siete funciones de Finanzas a una versión `_de` que recibe el
 * libro ya armado, y dejó a las de siempre como envoltorio. Las pruebas que vuelven a pegar migraciones viejas (CLAURE, aliadas, fondos,
 * planilla, pedidos web…) las parchan con reemplazos ANCLADOS: buscan un texto que ahora está en la `_de`, no lo encuentran y abortan; o peor,
 * un `replace` a secas no encuentra nada y la prueba sigue midiendo otra cosa sin decirlo.
 *
 * Igual que `_deshacer_20261114010000.mjs`, dentro de la transacción de la prueba (que se deshace):
 *   · `DESHACER_LIBRO_UNA_VEZ` devuelve las once funciones a su texto de `main` de antes y quita lo nuevo. Se arma LEYENDO la migración (cada
 *     reemplazo al revés), así no se desfasa, y comprueba el md5 de cada una contra el candado de la propia migración;
 *   · `REHACER_LIBRO_UNA_VEZ` vuelve a pegar la migración, para que la prueba mida la versión de hoy;
 *   · `PEGAR_DE_NUEVO_SIN_LIBRO(sql)` envuelve un pegado viejo con las dos.
 * `fn_dinero_libro` está en el candado de la migración, pero ella no lo toca: aquí no se pregunta por él. Así, el día que otra migración lo cambie, lo
 * dice `libro_del_dinero_una_vez.mjs` y no veinte pruebas que hablan de otra cosa.
 * En una rama sin la migración, o en una base donde todavía no está pegada, deshacer no hace nada.
 * 20261224171000 (ADR-0774) volvió a cambiar `fn_resumen_finanzas_partes`, y las tres internas de 20261224194000 (ADR-0777) reciben el libro armado:
 * deshacer el libro deshace antes esas dos, y rehacerlo las vuelve a poner al final.
 *
 * Es también la vuelta atrás de producción: `node scripts/pruebas/_deshacer_20261223214000.mjs --imprimir` escribe el SQL para pegar.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DESHACER_DIARIO_UNA_VEZ, REHACER_DIARIO_UNA_VEZ } from "./_deshacer_20261224171000.mjs";
import { DESHACER_COMPROBACION, REHACER_COMPROBACION } from "./_deshacer_20261224194000.mjs";

const MIGRACIONES = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "supabase", "migrations");
const leer = (archivo) => {
  try {
    return readFileSync(join(MIGRACIONES, archivo), "utf8");
  } catch {
    return ""; // Una rama sin la migración: no hay nada que deshacer ni rehacer.
  }
};
const MIGRACION = leer("20261223214000_libro_del_dinero_una_vez.sql");
const LIBRO = "retail.dinero_libro_armado";

const falta = (que) => {
  throw new Error(`_deshacer_20261223214000: ${que}; actualiza este archivo.`);
};

/** Lo que la migración muda: `{ de, a, cabecera, cambios: [[viejo, nuevo], …] }`, leído de ella. */
function mudanzasDelLibro() {
  return [...MIGRACION.matchAll(/select pg_temp\.libro_una_vez_mudar\('([^']+)',\s*\$cabecera\$([\s\S]*?)\$cabecera\$,\s*array\[([\s\S]*?)\n {2}\]\);/g)].map(([, de, cabecera, lista]) => {
    const textos = [...lista.matchAll(/\$([vn])\$([\s\S]*?)\$\1\$/g)].map((m) => m[2]);
    if (textos.length === 0 || textos.length % 2) falta(`no entiendo los cambios de ${de}`);
    const cambios = [];
    for (let i = 0; i < textos.length; i += 2) cambios.push([textos[i], textos[i + 1]]);
    const nombre = /function (retail\.\w+)\(/.exec(cabecera)?.[1] ?? falta(`la cabecera de ${de}`);
    // La firma nueva: la de siempre con el libro al final (salvo el Resumen, que cambia sin mudarse).
    const a = de.startsWith(`${nombre}(`) && !cabecera.includes("p_libro") ? de : `${nombre}(${de.slice(de.indexOf("(") + 1, -1)},${LIBRO})`;
    return { de, a, cabecera, cambios };
  });
}

/** El candado de la migración: el md5 que tenía en `main` cada función que ella cambia. */
export function md5DeAntes() {
  const lista = /do \$candado\$([\s\S]*?)\$candado\$;/.exec(MIGRACION)?.[1] ?? "";
  const md5 = Object.fromEntries([...lista.matchAll(/\('(retail\.[^']+\))', '([0-9a-f]{32})', '[0-9a-f]{32}'\)/g)].map((m) => [m[1], m[2]]));
  const real = /not in \('([0-9a-f]{32})', '[0-9a-f]{32}'\)/.exec(lista)?.[1];
  if (real) md5["retail.fn_flujo_caja_real_de(date,date,numeric,numeric,numeric)"] = real;
  delete md5["retail.fn_dinero_libro(date)"];
  return md5;
}

/** La cabecera que tenía la de siempre: la de su envoltorio, con el lenguaje de su cuerpo. */
function cabeceraDeAntes({ de, a, cabecera }) {
  if (de === a) return cabecera;
  const lenguaje = /language (\w+)/.exec(cabecera)?.[1] ?? falta(`el lenguaje de ${de}`);
  const nombre = de.slice(0, de.indexOf("("));
  if (nombre === "retail.fn_flujo_caja_real_de") {
    // La interna de cinco datos no tiene envoltorio: es la de seis sin el libro, y era `security definer`.
    return cabecera.replace(`, p_libro ${LIBRO}`, "").replace("stable set", "stable security definer set");
  }
  const envoltorio = new RegExp(`create or replace function ${nombre.replace(".", "\\.")}\\([\\s\\S]*?\\nas \\$\\$`).exec(MIGRACION)?.[0] ?? falta(`el envoltorio de ${de}`);
  return envoltorio.replace(/\nas \$\$$/, "").replace("language sql", `language ${lenguaje}`);
}

/** Una función entera, con su cuerpo de antes, de la migración que la escribió. */
function enteraDe(archivo, nombre) {
  const m = new RegExp(`create or replace function retail\\.${nombre}\\([\\s\\S]*?\\bas \\$\\$[\\s\\S]*?\\$\\$;`).exec(leer(archivo));
  return m?.[0] ?? falta(`no encuentro ${nombre} en ${archivo}`);
}

function deshacer() {
  if (!MIGRACION) return "";
  const mudanzas = mudanzasDelLibro();
  const antes = md5DeAntes();
  if (mudanzas.length !== 7 || Object.keys(antes).length !== 11) falta(`esperaba 7 mudanzas y 11 md5, y leí ${mudanzas.length} y ${Object.keys(antes).length}`);
  const volver = (nombre) => {
    const m = mudanzas.find((x) => x.de.startsWith(`retail.${nombre}(`)) ?? falta(`la mudanza de ${nombre}`);
    return `  v_cuerpo := (select p.prosrc from pg_proc p where p.oid = '${m.a}'::regprocedure);
${[...m.cambios].reverse().map(([viejo, nuevo]) => `  v_cuerpo := replace(v_cuerpo, $n$${nuevo}$n$, $v$${viejo}$v$);`).join("\n")}
  execute $c$${cabeceraDeAntes(m)}$c$ || ' as ' || quote_literal(v_cuerpo);`;
  };
  const entera = (archivo, nombre) => `  execute $e$${enteraDe(archivo, nombre)}$e$;`;
  return `reset role;
do $deshacer_libro$
declare
  v_cuerpo text;
  v record;
begin
  -- Una base donde la migración no está pegada: no hay nada que deshacer.
  if to_regprocedure('retail.fn_dinero_libro_al(date,${LIBRO})') is null then
    return;
  end if;
${volver("fn_cuentas_dinero_saldos")}
${entera("20260925160000_finanzas_flujo_de_caja.sql", "fn_flujo_disponible")}
${entera("20261107165000_fondo_de_compras_sale_al_gastarse.sql", "fn_flujo_por_volver")}
${volver("fn_flujo_lineas")}
${volver("fn_flujo_antes_del_arranque")}
${volver("fn_dinero_sin_cuenta")}
${volver("fn_flujo_caja_proyeccion")}
${volver("fn_flujo_caja_real_de")}
  revoke all on function retail.fn_flujo_caja_real_de(date, date, numeric, numeric, numeric) from public, anon, authenticated;
${entera("20261114010000_movimientos_en_una_lectura.sql", "fn_flujo_caja_real")}
${entera("20261114010000_movimientos_en_una_lectura.sql", "fn_flujo_caja_real_dias")}
${volver("fn_resumen_finanzas_partes")}
  drop function retail.fn_flujo_caja_real_de(date, date, numeric, numeric, numeric, ${LIBRO});
  drop function retail.fn_flujo_caja_proyeccion_de(integer, ${LIBRO});
  drop function retail.fn_dinero_sin_cuenta_de(date, date, ${LIBRO});
  drop function retail.fn_flujo_antes_del_arranque_de(date, date, ${LIBRO});
  drop function retail.fn_flujo_lineas_de(date, date, ${LIBRO});
  drop function retail.fn_flujo_saldos_al(date, ${LIBRO});
  drop function retail.fn_cuentas_dinero_saldos_de(date, uuid, ${LIBRO});
  drop function retail.fn_dinero_libro_al(date, ${LIBRO});
  drop function retail.fn_dinero_libro_armar(date, ${LIBRO});
  drop type ${LIBRO};
  drop type retail.fila_dinero_libro;
  for v in select * from (values
${Object.entries(antes)
  .map(([firma, md5]) => `    ('${firma}', '${md5}')`)
  .join(",\n")}
  ) as t(firma, de_antes) loop
    if (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure(v.firma)) is distinct from v.de_antes then
      raise exception '_deshacer_20261223214000: % no volvió a su texto de antes. Si una migración posterior la cambió, deshaz primero la suya.', v.firma;
    end if;
  end loop;
end
$deshacer_libro$;
`;
}

function rehacer() {
  if (!MIGRACION) return "";
  const sin = (sql, texto, que) => (texto.test(sql) ? sql.replace(texto, "") : falta(`no encuentro ${que} en la migración`));
  // Sin su «QUEDÓ BIEN» final (las pruebas leen sus salidas por posición y esa fila de más las correría) y sin preguntar por `fn_dinero_libro`.
  let sql = sin(MIGRACION, /^select '20261223214000 · QUEDÓ BIEN[^\n]*\n?/m, "su mensaje final");
  sql = sin(sql, /^ *\('retail\.fn_dinero_libro\(date\)', '[0-9a-f]{32}', '[0-9a-f]{32}'\),\n/m, "fn_dinero_libro en el candado");
  // Y callada: sus `select` no devuelven filas útiles.
  sql = sql.replace(/^select pg_temp\.libro_una_vez_mudar\(([\s\S]*?\n {2}\])\);/gm, "do $mudar$ begin perform pg_temp.libro_una_vez_mudar($1); end $mudar$;");
  return `reset role;\n${sql}\nreset lock_timeout;\n`;
}

export const DESHACER_LIBRO_UNA_VEZ = MIGRACION ? `${DESHACER_COMPROBACION}${DESHACER_DIARIO_UNA_VEZ}${deshacer()}` : "";
export const REHACER_LIBRO_UNA_VEZ = MIGRACION ? `${rehacer()}${REHACER_DIARIO_UNA_VEZ}${REHACER_COMPROBACION}` : "";
export const PEGAR_DE_NUEVO_SIN_LIBRO = (sql) => `${DESHACER_LIBRO_UNA_VEZ}${sql}\n${REHACER_LIBRO_UNA_VEZ}`;

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv.includes("--imprimir")) {
  console.log(`set search_path = retail, public, extensions;\nset lock_timeout = '3s';\n${DESHACER_LIBRO_UNA_VEZ.replace(/^reset role;\n/, "")}reset lock_timeout;\nselect '20261223214000 · DESHECHA: las once funciones volvieron a su texto de antes' as resultado;`);
}
