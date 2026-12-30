#!/usr/bin/env node
/**
 * Una venta descartada deja registro, y tres permisos que sobraban (`20261230194000`, ADR-0780 act. 2026-12-30), contra el Postgres LOCAL.
 *
 * QUÉ PRUEBA.
 *   · Descartar anota UNA línea en Actividad con la hora de la venta, el total, las prendas, los medios, el rechazo, quién vendió y quién descartó;
 *     y no crea venta, movimiento ni plata.
 *   · El mismo toque dos veces no la repite; si la venta ya había entrado, lo dice y no anota nada.
 *   · En una terminal sin responsable elegido no se frena: queda sin persona y con su terminal. Una venta incompleta sí se rechaza.
 *   · Una cuenta que no es del equipo no puede, ni quien opera otra tienda.
 *   · La web ya no puede escribir directo en `venta_pagos`, `cajas` ni `comprobantes` (falta el permiso, no solo la regla de fila), y abrir una caja
 *     por su función sigue andando. Las clases de avío no las lee ni las crea una cuenta ajena; el líder, sí.
 * Cada caso termina en ROLLBACK.
 *
 * USO: pnpm pruebas:venta-descartada [--base <otra>] · RETAIL_CONTENEDOR_PG=<otro contenedor>
 */
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";

const CONTENEDOR = process.env.RETAIL_CONTENEDOR_PG ?? "supabase_db_cayla-retail";
const BASE = process.argv.includes("--base") ? process.argv[process.argv.indexOf("--base") + 1] : "postgres";
const LIDER = "22222222-2222-4222-8222-000000000001";
const AJENA = "99999999-9999-4999-8999-999999999999";

/** Corre `sql` como `authenticated` con esa cuenta y devuelve la última línea, o el error. `antes` corre como dueño, en la misma transacción. */
function correr(cuenta, sql, antes = "") {
  const entrada = `begin;
${antes}
select set_config('request.jwt.claim.sub', '${cuenta}', true), set_config('request.jwt.claims', '{"sub":"${cuenta}","role":"authenticated"}', true) \\g /dev/null
set local role authenticated;
${sql}
rollback;`;
  try {
    const salida = execFileSync("docker", ["exec", "-i", CONTENEDOR, "psql", "-q", "-X", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-At", "-f", "-"], {
      input: entrada, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"],
    });
    return salida.trim().split("\n");
  } catch (e) {
    return [`ERROR ${String(e.stderr).match(/ERROR:\s+(.*)/)?.[1] ?? e.message}`];
  }
}

const TOKEN = "abababab-0000-4000-8000-00000000d001";
const SEDE = "(select id from retail.ubicaciones where tipo = 'tienda' order by nombre limit 1)";
const VENDEDORA = "(select id from public.personas order by id limit 1)";
const descartar = ({ token = TOKEN, sede = SEDE, total = "159.80", prendas = `[{"variante_id":null,"cantidad":2,"precio":79.9,"descuento":0}]` } = {}) =>
  `select retail.descartar_venta_guardada(${sede}, '${token}', now() - interval '3 hours', ${total}, '${prendas}', '[{"metodo":"efectivo","monto":159.8}]', 'No hay stock en el piso', ${VENDEDORA});`;
const LINEA = `reset role; select count(*), max(descripcion), max(persona_id::text) is not null, max(terminal_id::text) is not null,
  max(detalle ->> 'total'), max(detalle ->> 'vendio') is not null, max(detalle -> 'pagos' -> 0 ->> 'metodo') from retail.actividad where registro_id = '${TOKEN}';`;
const HUELLA = "(select count(*) from retail.ventas) || '/' || (select count(*) from retail.movimientos) || '/' || (select count(*) from retail.venta_pagos)";

let total = 0;
const caso = (nombre, prueba) => {
  total++;
  try {
    prueba();
    console.log(`✓ ${nombre}`);
  } catch (e) {
    process.exitCode = 1;
    console.log(`✗ ${nombre}\n    ${String(e.message).split("\n").slice(0, 6).join("\n    ")}`);
  }
};

caso("descartar anota una sola línea con todo lo que hace falta, y no toca ventas, stock ni plata", () => {
  const r = correr(LIDER, `reset role; create temp table h on commit drop as select ${HUELLA} as x; grant select on h to authenticated; set local role authenticated;\n${descartar()}\n${descartar()}\n${LINEA}\nselect (select x from h) = ${HUELLA};`);
  assert.equal(r[0], "descartada");
  assert.equal(r[1], "ya_descartada", "el mismo toque dos veces");
  const [n, dicho, persona, , plata, vendio, medio] = r[2].split("|");
  assert.equal(n, "1");
  assert.match(dicho, /^descartó una venta sin conexión de S\/\s159\.80 \(2 prendas, cobrada el \d\d\/\d\d a las \d\d:\d\d\) que no pudo entrar: No hay stock en el piso$/);
  assert.deepEqual([persona, plata, vendio, medio], ["t", "159.80", "t", "efectivo"]);
  assert.equal(r[3], "t", "ninguna venta, movimiento ni pago nuevo");
});

caso("si la venta ya había entrado, lo dice y no anota nada", () => {
  const r = correr(LIDER, `${descartar()}\n${LINEA}`, `update retail.ventas set token_cliente = '${TOKEN}' where id = (select id from retail.ventas order by id limit 1);`);
  assert.equal(r[0], "ya_registrada");
  assert.equal(r[1].split("|")[0], "0");
});

caso("sin responsable elegido no se frena: queda anotada sin persona", () => {
  const r = correr(LIDER, `${descartar()}\n${LINEA}`,
    "create or replace function retail.fn_actor_persona_id(p_de_tienda boolean default true) returns uuid language plpgsql stable security definer set search_path = retail, public as $f$ begin raise exception 'Elige quién hace esta operación' using errcode = '42501', hint = 'responsable_requerido'; end $f$;");
  assert.equal(r[0], "descartada");
  assert.deepEqual([r[1].split("|")[0], r[1].split("|")[2]], ["1", "f"]);
});

caso("una venta incompleta se rechaza", () => {
  for (const malo of [{ prendas: "[]" }, { total: "-1" }, { total: "null" }, { prendas: `{"a":1}` }, { total: "'NaN'" }])
    assert.match(correr(LIDER, descartar(malo)).at(-1), /llegó incompleta/, JSON.stringify(malo));
});

caso("no puede quien no es del equipo, ni quien no opera esa tienda", () => {
  assert.match(correr(AJENA, descartar()).at(-1), /No puedes descartar/);
  assert.match(correr(LIDER, descartar({ sede: "gen_random_uuid()" }),
    "create or replace function retail.fn_puede_operar_ubicacion(p_ubicacion_id uuid) returns boolean language sql stable as $f$ select false $f$;").at(-1), /No puedes descartar/);
});

caso("la web ya no escribe directo en pagos, cajas ni comprobantes; sus funciones, sí", () => {
  for (const tabla of ["venta_pagos", "cajas", "comprobantes"])
    for (const orden of [`insert into retail.${tabla} default values;`, `update retail.${tabla} set id = id;`, `delete from retail.${tabla};`])
      assert.match(correr(LIDER, orden).at(-1), new RegExp(`permission denied for table ${tabla}`), orden);
  const r = correr(LIDER, `select count(*) from (select retail.cerrar_caja(id, 0) from retail.cajas where estado = 'abierta' and ubicacion_id = ${SEDE}) x;\nselect retail.abrir_caja(${SEDE}, 100, 'prueba') is not null;`);
  assert.equal(r.at(-1), "t", r.at(-1));
});

caso("las clases de avío: la cuenta ajena no las lee ni las crea, el líder sí", () => {
  assert.equal(correr(AJENA, "select count(*) from retail.avio_clases;").at(-1), "0");
  assert.notEqual(correr(LIDER, "select count(*) from retail.avio_clases;").at(-1), "0");
  const copiar = `insert into retail.avio_clases select (jsonb_populate_record(null::retail.avio_clases, to_jsonb(c) || jsonb_build_object('id', gen_random_uuid(), 'nombre', 'Clase de prueba', 'clave', 'clase_de_prueba', 'prefijo', 'ZZZ', 'orden', 999))).* from c returning 'creada';`;
  const fila = "create temp table c on commit drop as select * from retail.avio_clases order by orden limit 1; grant select on c to authenticated;";
  assert.match(correr(AJENA, copiar, fila).at(-1), /row-level security/);
  assert.equal(correr(LIDER, copiar, fila).at(-1), "creada");
});

console.log(process.exitCode ? "\n✗ venta_descartada: hay casos en rojo." : `\n✓ venta_descartada: ${total} de ${total}.`);
