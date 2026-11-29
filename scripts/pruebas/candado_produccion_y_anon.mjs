#!/usr/bin/env node
/**
 * Prueba de `20261128233000_produccion_pide_el_modulo_y_anon_sin_funciones.sql` (ADR-0722; auditoría 2026-11-28, N.º 21, 22
 * y 33). Tres candados de permisos que solo se ven por la API:
 *
 *   1. Sin sesión (`anon`) solo se ejecutan las 5 funciones de `retail` públicas a propósito, las mismas que producción. Es
 *      la prueba de catálogo que pidió la auditoría: una función nueva que nazca abierta pone esto en rojo. Se arregla en su
 *      migración con `revoke execute on function retail.<fn>(<tipos>) from public, anon;` (o, si de verdad es pública,
 *      dándole EXECUTE a `anon` por nombre y sumándola a `PUBLICAS`).
 *   2. Las dos funciones viejas de abrir una orden (`abrir_produccion`, `abrir_produccion_con_modelo_nuevo`) ya no se llaman
 *      con sesión: abrían órdenes sin fases y sin pedir el módulo. La web abre por `abrir_orden_produccion`, que sigue abierta.
 *   3. Las siete funciones que operan una orden o los insumos del Taller piden el módulo Producción: una colaboradora parada
 *      en el Taller, con un rol SIN Producción, recibe «necesita el módulo «Producción»» en todas. Con el módulo, sigue
 *      pudiendo (control positivo). Y el CONTROL que deshace el reemplazo de una de ellas (leído del archivo de la
 *      migración) muestra el hueco: sin el arreglo, la misma llamada pasa.
 *
 * Cada caso corre en una transacción que termina en ROLLBACK: la base no cambia. Las llamadas de la colaboradora van con
 * `set local role authenticated`, para que los permisos de EXECUTE apliquen como desde la web.
 *
 * USO: node scripts/pruebas/candado_produccion_y_anon.mjs   (necesita el stack local: `npx supabase start`)
 *      CONTENEDOR_PG=<contenedor> para correrla contra otra base local.
 */

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const CONTENEDOR_LOCAL = process.env.CONTENEDOR_PG ?? "supabase_db_cayla-retail";
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const MIGRACION = readFileSync(
  join(RAIZ, "supabase/migrations/20261128233000_produccion_pide_el_modulo_y_anon_sin_funciones.sql"),
  "utf8"
);

const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder del seed
const MICAELA = "22222222-2222-4222-8222-000000000003"; // colaboradora del seed

/** Las únicas de `retail` que se ejecutan sin sesión (las mismas que producción el 2026-11-28; ver la migración). */
const PUBLICAS = ["fn_club_pagina", "fn_club_puntos_vigentes", "fn_club_textos_legales", "fn_salud", "huellas_catalogo"];

function psql(sql) {
  return execFileSync(
    "docker",
    ["exec", "-i", CONTENEDOR_LOCAL, "psql", "-q", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"],
    { input: sql, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 }
  );
}

function correr(sql) {
  try {
    return { ok: true, salida: psql(sql).trim() };
  } catch (e) {
    return { ok: false, mensaje: `${e.stderr ?? ""}${e.message ?? ""}` };
  }
}

const CAMBIA_A = (uid) => `set local request.jwt.claim.sub = '${uid}';\n`;
const AUTENTICADO = "set local role authenticated;\n";
const ROL_DE_MICAELA = `(select c.rol_id from retail.colaboradores c where c.persona_id = (select id from public.personas where auth_user_id = '${MICAELA}'))`;
const MICAELA_AL_TALLER = `update retail.colaboradores set ubicacion_asignada_id = :'taller' where persona_id = (select id from public.personas where auth_user_id = '${MICAELA}');\n`;
const SIN_PRODUCCION = `delete from retail.rol_modulos where modulo = 'produccion' and rol_id = ${ROL_DE_MICAELA};\n`;
const CON_PRODUCCION = `insert into retail.rol_modulos (rol_id, modulo) select ${ROL_DE_MICAELA}, 'produccion' on conflict do nothing;\n`;

/** El Taller con un insumo de 100 m y una orden en proceso con 30 m consumidos (como el líder, sin `role authenticated`). */
const PREPARAR = `
begin;
${CAMBIA_A(FELIPE)}select id as taller from retail.ubicaciones where tipo = 'taller' and activo limit 1 \\gset
select id as v1, producto_id as prod from retail.variantes where sku = 'BLU-EMMA-NEG-M' \\gset
insert into retail.insumos (codigo, nombre, tipo, unidad_medida) values ('T-CPA-LINO', 'Lino de prueba', 'tela', 'metro') returning id as ins \\gset
select retail.recibir_insumo(:'ins', :'taller', 100, 2000, 'L-A') as _l \\gset
select retail.abrir_produccion(:'taller', :'prod', jsonb_build_array(jsonb_build_object('variante_id', :'v1', 'cantidad', 10))) as ord \\gset
select retail.registrar_consumo_insumo(:'ord', :'ins', 30) as _c \\gset
${MICAELA_AL_TALLER}`;

/** Las siete funciones del N.º 22, cada una con una llamada que pasa sus validaciones previas al chequeo de permisos. */
const SIETE = [
  ["cerrar_produccion", `select retail.cerrar_produccion(:'ord', jsonb_build_array(jsonb_build_object('variante_id', :'v1', 'cantidad', 10)), 0, 0, 0);`],
  ["anular_produccion", `select retail.anular_produccion(:'ord', 'prueba');`],
  ["revertir_produccion", `select retail.revertir_produccion(:'ord');`],
  ["set_etapa_produccion", `select retail.set_etapa_produccion(:'ord', 'corte', 'hecho');`],
  ["registrar_consumo_insumo", `select retail.registrar_consumo_insumo(:'ord', :'ins', 1);`],
  ["devolver_insumo_de_produccion", `select retail.devolver_insumo_de_produccion(:'ord', :'ins', 1);`],
  ["recibir_insumo", `select retail.recibir_insumo(:'ins', :'taller', 1, 20, 'L-B');`],
];

// El reemplazo de `registrar_consumo_insumo`, al revés (el texto nuevo vuelve a ser el ancla), leído de la migración.
const [, VIEJO_CONSUMO, NUEVO_CONSUMO] = MIGRACION.match(
  /'retail\.registrar_consumo_insumo\(uuid, uuid, numeric, text\)',\n  \$v\$([\s\S]*?)\$v\$,\n  \$n\$([\s\S]*?)\$n\$\n\);/
);
const DESHACER_CONSUMO = `
do $d$ declare v text := pg_get_functiondef('retail.registrar_consumo_insumo(uuid, uuid, numeric, text)'::regprocedure);
begin execute replace(v, $b$${NUEVO_CONSUMO}$b$, $b$${VIEJO_CONSUMO}$b$); end $d$;
`;

const CASOS = [
  {
    nombre: "1. sin sesión (anon) solo se ejecutan las 5 funciones públicas de retail",
    tipo: "exito",
    sql: `select coalesce(string_agg(p.proname, ',' order by p.proname) filter (where p.proname <> all (array['${PUBLICAS.join("','")}'])), '-'),
       count(*) filter (where p.proname = any (array['${PUBLICAS.join("','")}']))
from pg_proc p where p.pronamespace = 'retail'::regnamespace and has_function_privilege('anon', p.oid, 'execute');`,
    verificar: (c) => c[0] === "-" && Number(c[1]) === PUBLICAS.length,
  },
  {
    nombre: "2. las dos funciones viejas de abrir no se ejecutan con sesión; abrir_orden_produccion sí",
    tipo: "exito",
    sql: `select has_function_privilege('authenticated', 'retail.abrir_produccion(uuid, uuid, jsonb, numeric, numeric, numeric, boolean, date, text, uuid)'::regprocedure, 'execute'),
       has_function_privilege('authenticated', 'retail.abrir_produccion_con_modelo_nuevo(uuid, text, uuid, jsonb, numeric, numeric, numeric, numeric, boolean, date, text, boolean, uuid)'::regprocedure, 'execute'),
       has_function_privilege('authenticated', 'retail.abrir_orden_produccion(jsonb, jsonb, jsonb)'::regprocedure, 'execute');`,
    verificar: (c) => c[0] === "f" && c[1] === "f" && c[2] === "t",
  },
  {
    nombre: "2b. la colaboradora del Taller, con el módulo, no abre una orden sin fases por abrir_produccion",
    tipo: "error",
    contiene: "permission denied for function abrir_produccion",
    sql: `${PREPARAR}${CON_PRODUCCION}${CAMBIA_A(MICAELA)}${AUTENTICADO}
select retail.abrir_produccion(:'taller', :'prod', jsonb_build_array(jsonb_build_object('variante_id', :'v1', 'cantidad', 100)));
rollback;`,
  },
  ...SIETE.map(([fn, llamada], i) => ({
    nombre: `3.${i + 1}. sin el módulo Producción, ${fn} se rechaza`,
    tipo: "error",
    contiene: "necesita el módulo «Producción»",
    sql: `${PREPARAR}${SIN_PRODUCCION}${CAMBIA_A(MICAELA)}${AUTENTICADO}${llamada}\nrollback;`,
  })),
  {
    nombre: "4. con el módulo Producción, la misma colaboradora anota tela de la orden (el candado no apaga la pantalla)",
    tipo: "exito",
    sql: `${PREPARAR}${CON_PRODUCCION}${CAMBIA_A(MICAELA)}${AUTENTICADO}
select retail.registrar_consumo_insumo(:'ord', :'ins', 1) is not null;
rollback;`,
    verificar: (c) => c[0] === "t",
  },
  {
    nombre: "5. CONTROL: sin el reemplazo, la colaboradora sin el módulo anota tela (el hueco del N.º 22)",
    tipo: "exito",
    sql: `${PREPARAR}${SIN_PRODUCCION}${DESHACER_CONSUMO}${CAMBIA_A(MICAELA)}${AUTENTICADO}
select retail.registrar_consumo_insumo(:'ord', :'ins', 1) is not null;
rollback;`,
    verificar: (c) => c[0] === "t",
  },
  {
    nombre: "6. la migración se vuelve a pegar sin romper nada (idempotente)",
    tipo: "exito",
    sql: `begin;
${MIGRACION}
select count(*) from pg_proc p where p.pronamespace = 'retail'::regnamespace and has_function_privilege('anon', p.oid, 'execute');
rollback;`,
    verificar: (c) => Number(c[0]) === PUBLICAS.length,
  },
];

function main() {
  try {
    execFileSync("docker", ["exec", CONTENEDOR_LOCAL, "true"]);
  } catch {
    console.error(`No se pudo hablar con el contenedor ${CONTENEDOR_LOCAL}. Levanta el stack local con \`npx supabase start\` y vuelve a intentar.`);
    process.exit(1);
  }

  let fallos = 0;
  for (const caso of CASOS) {
    const resultado = correr(caso.sql);
    if (caso.tipo === "error") {
      if (resultado.ok) {
        fallos++;
        console.log(`✗ ${caso.nombre}\n    se esperaba un error ("${caso.contiene}") y no hubo ninguno`);
      } else if (!resultado.mensaje.includes(caso.contiene)) {
        fallos++;
        console.log(`✗ ${caso.nombre}\n    se esperaba un error con "${caso.contiene}", salió:\n    ${resultado.mensaje.trim().split("\n").join("\n    ")}`);
      } else {
        console.log(`✓ ${caso.nombre}`);
      }
    } else if (!resultado.ok) {
      fallos++;
      console.log(`✗ ${caso.nombre}\n    se esperaba éxito, falló:\n    ${resultado.mensaje.trim().split("\n").join("\n    ")}`);
    } else {
      const filas = resultado.salida.split("\n").filter((l) => l.trim() !== "" && !/^(ROLLBACK|BEGIN|DO|CREATE FUNCTION)$/i.test(l.trim()));
      const columnas = filas[filas.length - 1].split("|");
      if (!caso.verificar(columnas)) {
        fallos++;
        console.log(`✗ ${caso.nombre}\n    valores inesperados: ${JSON.stringify(columnas)}`);
      } else {
        console.log(`✓ ${caso.nombre}`);
      }
    }
  }

  console.log(`\n${CASOS.length - fallos}/${CASOS.length} pruebas en verde.`);
  process.exit(fallos > 0 ? 1 : 0);
}

main();
