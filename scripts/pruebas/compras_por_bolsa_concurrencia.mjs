#!/usr/bin/env node
/**
 * Prueba de concurrencia de `apuntar_bolsas` (ADR-0721, `20261128171000_compras_por_bolsa_apuntar.sql`) con dos conexiones reales y COMMIT.
 *
 * POR QUÉ APARTE. `compras_por_bolsa_apuntar.mjs` corre todo en ROLLBACK, y así no se ve el choque: una transacción sin commit es invisible
 * para la otra, así que las dos pasan la revisión de «¿ya existe?» y la segunda tropieza recién con el índice único. El caos de la semilla 721
 * (2026-11-28) lo encontró así: la segunda persona veía el error crudo de Postgres (23505). Esta prueba SÍ commitea, y por eso solo corre en
 * una base desechable: aborta sin `BASE_DESECHABLE=1`. No va en el CI (`lib/ci-paridad.test.ts`). No limpia lo que deja: cada corrida usa su
 * propio proveedor, ids y stickers al azar, solo mira sus filas y, al terminar, deja sus bolsas anuladas (no «por salir»).
 *
 * QUÉ CUBRE
 *   C1 dos compras distintas con el MISMO sticker a la vez → una se guarda; la otra recibe `bolsa_sticker_repetido` con su frase, y su papel
 *      no queda guardado a medias.
 *   C2 la MISMA compra (mismo id) desde dos conexiones a la vez → las dos responden con la misma bolsa; un solo papel y una sola bolsa.
 *   C3 la misma compra a la vez pero con otros datos → la segunda recibe `compra_rapida_otros_datos`, no el error crudo.
 *
 * USO
 *   BASE_DESECHABLE=1 pnpm pruebas:compras-por-bolsa-concurrencia                         → contra el Postgres local (supabase_db_cayla-retail)
 *   BASE_DESECHABLE=1 node scripts/pruebas/compras_por_bolsa_concurrencia.mjs --contenedor <otro>
 */
import { execFileSync, spawn } from "node:child_process";
import { randomInt, randomUUID } from "node:crypto";

if (process.env.BASE_DESECHABLE !== "1") {
  console.error(
    "Esta prueba COMMITEA compras de verdad. Córrela solo contra un Postgres desechable:\n" +
      "  BASE_DESECHABLE=1 pnpm pruebas:compras-por-bolsa-concurrencia"
  );
  process.exit(1);
}

const arg = (nombre, porDefecto) => {
  const i = process.argv.indexOf(nombre);
  return i > 0 ? process.argv[i + 1] : porDefecto;
};
const CONTENEDOR = arg("--contenedor", process.env.RETAIL_CONTENEDOR_PG || "supabase_db_cayla-retail");
const SANDRA = "22222222-2222-4222-8222-000000000005"; // líder de la semilla: compra en Gamarra
const ARGS = ["exec", "-i", CONTENEDOR, "psql", "-q", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"];

const lee = (sql) => execFileSync("docker", ARGS, { input: sql, encoding: "utf8" }).trim();
function psqlAsync(sql) {
  return new Promise((resolve) => {
    const p = spawn("docker", ARGS, { stdio: ["pipe", "pipe", "pipe"] });
    let salida = "";
    p.stdout.on("data", (d) => (salida += d));
    p.stderr.on("data", (d) => (salida += d));
    p.on("close", () => resolve(salida.trim()));
    p.stdin.end(sql);
  });
}
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

const como = `set local request.jwt.claim.sub = '${SANDRA}';
set local request.jwt.claims = '{"sub":"${SANDRA}","role":"authenticated"}';
select set_config('request.headers', '{"x-responsable-omitido":"compra_rapida"}', true) \\g /dev/null
set local role authenticated;
`;

// Lo que ve la pantalla: la bolsa guardada, o la pista y la frase del error.
const ATRAPA = `
create function pg_temp.apunta(p_id uuid, p_prov uuid, p_monto numeric, p_bolsas jsonb) returns text language plpgsql as $f$
declare v_estado text; v_msg text; v_hint text;
begin
  return 'OK:' || (retail.apuntar_bolsas(p_id, p_prov, null, 'boleta', p_monto, null, 0, null, p_bolsas) -> 'bolsas' -> 0 ->> 'sticker');
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate, v_msg = message_text, v_hint = pg_exception_hint;
  return 'ERROR:' || v_estado || ':' || coalesce(nullif(v_hint, ''), '-') || ':' || v_msg;
end;
$f$;
grant execute on function pg_temp.apunta(uuid, uuid, numeric, jsonb) to authenticated;
`;

const prov = lee(`insert into retail.proveedores (nombre) values ('Concurrencia Bolsas ${randomUUID().slice(0, 8)}') returning id;`).split("\n")[0];
const tru = lee(`select id from retail.ubicaciones where nombre = 'Tienda Trujillo';`);
lee(`insert into retail.compra_rondas (persona_id, abierta_por)
select c.persona_id, c.persona_id from retail.colaboradores c join public.personas p on p.id = c.persona_id
 where p.auth_user_id = '${SANDRA}'
   and not exists (select 1 from retail.compra_rondas r where r.persona_id = c.persona_id and r.cerrada_en is null);`);

// La primera conexión guarda y se queda 1,5 s sin confirmar; la segunda entra a los 0,3 s y espera su candado.
const apunta = (id, sticker, monto, demora) =>
  `begin;\n${ATRAPA}${como}select pg_temp.apunta('${id}', '${prov}', ${monto}, jsonb_build_array(jsonb_build_object('destino_id', '${tru}', 'prendas', 24, 'monto', ${monto}, 'sticker', ${sticker})));\n` +
  `${demora ? "select pg_sleep(1.5) \\g /dev/null\n" : ""}commit;\n`;
const aLaVez = (a, b) => Promise.all([psqlAsync(a), dormir(300).then(() => psqlAsync(b))]);

let fallas = 0;
function esperar(nombre, ok, detalle) {
  if (!ok) fallas++;
  console.log(`${ok ? "✓" : "✗"} ${nombre}`);
  if (!ok) console.log(`    ${detalle.replace(/\n/g, "\n    ")}`);
}
const stickerNuevo = () => 800000 + randomInt(0, 199999);

{
  const s = stickerNuevo();
  const [id1, id2] = [randomUUID(), randomUUID()];
  const [r1, r2] = await aLaVez(apunta(id1, s, 360, true), apunta(id2, s, 360, false));
  const papel2 = lee(`select count(*) from retail.compra_papeles where id = '${id2}';`);
  esperar(
    "C1 · el mismo sticker en dos compras a la vez: una se guarda y la otra oye «ya está en otra bolsa», sin papel a medias",
    r1 === `OK:${s}` && r2.startsWith("ERROR:P0001:bolsa_sticker_repetido:") && r2.includes("ya está en otra bolsa") && papel2 === "0",
    `primera: ${r1}\nsegunda: ${r2}\npapeles de la segunda: ${papel2}`
  );
}
{
  const s = stickerNuevo();
  const id = randomUUID();
  const [r1, r2] = await aLaVez(apunta(id, s, 360, true), apunta(id, s, 360, false));
  const filas = lee(`select (select count(*) from retail.compra_papeles where id = '${id}') || '|' || (select count(*) from retail.compra_bolsas where papel_id = '${id}');`);
  esperar(
    "C2 · la misma compra desde dos conexiones a la vez: las dos ven la misma bolsa, un papel y una bolsa",
    r1 === `OK:${s}` && r2 === `OK:${s}` && filas === "1|1",
    `primera: ${r1}\nsegunda: ${r2}\npapeles|bolsas: ${filas}`
  );
}
{
  const s = stickerNuevo();
  const id = randomUUID();
  const [r1, r2] = await aLaVez(apunta(id, s, 360, true), apunta(id, s, 300, false));
  esperar(
    "C3 · la misma compra a la vez con otro total: la segunda oye «ya se guardó con otros datos»",
    r1 === `OK:${s}` && r2.startsWith("ERROR:P0001:compra_rapida_otros_datos:"),
    `primera: ${r1}\nsegunda: ${r2}`
  );
}

// Sus bolsas quedan anuladas (no se borra nada): así no se cuelan, como «por salir», en las pruebas que corran después en esta base.
lee(`update retail.compra_bolsas b set estado = 'anulada' from retail.compra_papeles c where c.id = b.papel_id and c.proveedor_id = '${prov}';`);

console.log(fallas ? `\n${fallas} de 3 casos fallaron.` : "\nLos 3 casos pasan.");
process.exit(fallas ? 1 : 0);
