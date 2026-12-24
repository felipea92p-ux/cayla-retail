#!/usr/bin/env node
/**
 * Lo que el sistema mueve solo queda escrito como del sistema (ADR-0776, `20261224193000`), contra el Postgres LOCAL.
 *
 * EL PROBLEMA. Un apartado que vence se suelta solo: nadie lo hizo, así que su movimiento no lleva persona. En el libro se veía igual que un
 * movimiento que perdió a su autor, e INV-10 avisaba de los dos. Desde aquí, el proceso que mueve stock solo lo declara en
 * `retail.movimientos_automaticos`, y un movimiento sin persona y sin declarar es el que no se puede explicar.
 *
 * QUÉ PRUEBA
 *   A. Los tres procesos, por donde de verdad entran (los dos trabajos programados, y abrir Apartados en una terminal): el movimiento queda sin
 *      persona, declarado con su proceso, INV-10 no lo marca, la pantalla de Movimientos lo recibe como automático y la nota dice «el cliente».
 *   B. Al revés: INV-10 marca lo que no se explica, diga lo que diga su nota: con terminal o sin ella, un conteo de hoy, una persona que suelta
 *      desde una terminal sin elegir responsable. De la historia cerrada solo quedan fuera los conteos de antes de su fecha.
 *   C. Quién puede declarar: ni un movimiento con persona, ni uno de antes, ni un proceso que no existe; nadie de afuera, y no se edita.
 *   D. La historia: el bloque de la migración reconoce los que el sistema ya hizo y no los que se les parecen.
 *   E. Los caminos, leídos de la base: nadie que llame sin persona (los trabajos programados, la tienda web) llega a escribir en `movimientos` sin
 *      pasar por una función que lo declara, y ninguna función pasa «nadie» como persona sin declararlo. Un proceso nuevo sale rojo con su nombre.
 *   F. Volver atrás y volver a pegar: las siete funciones vuelven a su texto de antes, lo que pasó en medio se reconoce al pegar de nuevo, y la
 *      consulta de verificación da «ok». Solo mientras una migración posterior no las cambie.
 *
 * CONTROLES. Cada regla se rompe a propósito, y tiene que salir roja: un proceso que no declara (A), INV-10 con una regla que se conforma con el
 * tipo (B), una función que deja de declarar, un trabajo nuevo que no declara y un movimiento escrito sin la columna de la persona (E).
 *
 * CÓMO. Cada escenario en su transacción, terminada en ROLLBACK. `now()` no se mueve dentro de ella: el plazo se corre hacia atrás.
 *
 * USO
 *   pnpm pruebas:movimientos-automaticos     → necesita el stack local (`npx supabase start`)
 *   … --base <otra>                          → sobre otra base del mismo contenedor · RETAIL_CONTENEDOR_PG=<otro contenedor>
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { RUTAS_DE_CRON } from "../../apps/web/lib/rutas-cron.ts";
import { DESHACER_AUTOMATICOS, MIGRACION_AUTOMATICOS, REHACER_AUTOMATICOS, md5DeAutomaticos } from "./_deshacer_20261224193000.mjs";
import { lectorDeLlamadas } from "./_llamadas_de_cron.mjs";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const WEB = join(RAIZ, "apps", "web");
const CONTENEDOR = process.env.RETAIL_CONTENEDOR_PG ?? "supabase_db_cayla-retail";
const BASE = process.argv.includes("--base") ? process.argv[process.argv.indexOf("--base") + 1] : "postgres";
const FELIPE = "22222222-2222-4222-8222-000000000001"; // líder, del seed
const TERMINAL = "33333333-3333-4333-8333-0000000000c7"; // la cuenta de un aparato, creada en cada escenario

/** Corre el SQL en una transacción que siempre se deshace. Devuelve las líneas de su salida, o el error. */
function correr(sql) {
  try {
    const salida = execFileSync(
      "docker",
      ["exec", "-i", CONTENEDOR, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-At", "-F", "|", "-f", "-"],
      { input: `begin;\n${sql}\nrollback;\n`, encoding: "utf8", maxBuffer: 1 << 27, stdio: ["pipe", "pipe", "pipe"] },
    );
    return { ok: true, lineas: salida.split("\n").filter(Boolean) };
  } catch (e) {
    return { ok: false, lineas: [], error: `${e.stderr ?? ""}${e.stderr ? "" : e.message}`.trim().slice(0, 900) };
  }
}

let casos = 0;
let rojos = 0;
function esperar(que, bien, detalle = "") {
  casos++;
  if (!bien) rojos++;
  console.log(`${bien ? "✓" : "✗"} ${que}`);
  if (!bien && detalle) console.log(`    ${(typeof detalle === "string" ? detalle : JSON.stringify(detalle)).split("\n").slice(0, 12).join("\n    ")}`);
}
/** Corre un escenario cuya última línea es un JSON y lo entrega; si la base falla, lo dice como caso rojo y devuelve `null`. */
function escenario(que, sql) {
  const r = correr(sql);
  if (!r.ok) esperar(`${que}: el escenario corre`, false, r.error);
  return r.ok ? JSON.parse(r.lineas.at(-1)) : null;
}

// ============================== La escena ==============================
const SESION = (cuenta, encabezados = {}) => `reset role;
set local request.jwt.claim.sub = '${cuenta}';
set local request.jwt.claims = '{"sub":"${cuenta}","role":"authenticated"}';
set local request.headers = '${JSON.stringify(encabezados)}';
`;
/** Como llama un trabajo programado: con la llave de servicio y sin nadie detrás. */
const TRABAJO = (llamada) => `reset role;
set local request.jwt.claim.sub = '';
set local request.jwt.claims = '{"role":"service_role"}';
set local request.headers = '{}';
set local role service_role;
select ${llamada} as _trabajo \\gset
reset role;
`;
/** Una terminal puede soltar el combo de responsable: su movimiento queda sin persona aunque alguien sí lo hizo. */
const TERMINAL_SIN_RESPONSABLE = SESION(TERMINAL, { "x-responsable-omitido": "apartar_prenda" });

const ESCENA = `
create function pg_temp.intento(p_sql text) returns text language plpgsql as $f$
declare v_estado text; v_msg text; v_hint text;
begin
  execute p_sql;
  return 'SIN_ERROR';
exception when others then
  get stacked diagnostics v_estado = returned_sqlstate, v_msg = message_text, v_hint = pg_exception_hint;
  return coalesce(nullif(v_hint, ''), v_estado || ' ' || v_msg);
end $f$;
-- Lo que encuentra INV-10, con la consulta GUARDADA en la base: la misma que corre el vigía cada madrugada.
create function pg_temp.sin_explicar() returns uuid[] language plpgsql as $f$
declare v_ids uuid[];
begin
  execute format('select coalesce(array_agg(q.movimiento_id), array[]::uuid[]) from (%s) q', (select i.sql from retail.invariantes i where i.id = 'INV-10')) into v_ids;
  return v_ids;
end $f$;
${SESION(FELIPE)}
select id as yo from public.personas where auth_user_id = '${FELIPE}' \\gset
select id as ubic from retail.ubicaciones where nombre = 'Tienda Trujillo' \\gset
insert into retail.sububicaciones (ubicacion_id, nombre, tipo)
  select :'ubic', 'Piso de venta', 'piso_venta' where not exists (select 1 from retail.sububicaciones where ubicacion_id = :'ubic' and tipo = 'piso_venta');
insert into auth.users (id, aud, role, email) values ('${TERMINAL}', 'authenticated', 'authenticated', 'terminal-automaticos@prueba.local');
insert into retail.terminales (ubicacion_id, nombre, rol_id, auth_user_id)
  values (:'ubic', 'Terminal prueba automáticos', retail.fn_rol_por_clave('terminal_ventas'), '${TERMINAL}');
select (select count(*) from (select retail.cerrar_caja(id, 0) from retail.cajas where ubicacion_id = :'ubic' and estado = 'abierta') x) as _c \\gset
select retail.abrir_caja(:'ubic', 100.00, 'prueba de lo automático') as _caja \\gset
select id as v, precio::text as p_v from retail.variantes where sku = 'BLU-EMMA-NEG-M' \\gset
select v.id as w, v.precio::text as p_w from retail.variantes v
 where v.activo and v.precio > 0 and v.id not in (:'v', '22222222-2222-4222-8222-222222222222')
   and retail.fn_variante_permitida_en_sede(v.id, :'ubic')
   and not exists (select 1 from retail.fn_campanas_por_variante(retail.fn_hoy_lima(), 0, array[v.id]))
 order by v.id limit 1 \\gset
select retail.fn_sububicacion_por_defecto(:'ubic', 'venta') as piso \\gset
insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, usuario_id)
  values (:'v', :'ubic', :'piso', 'entrada', 30, 'colchón de prueba', :'yo') returning id as con_persona \\gset
insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, usuario_id)
  values (:'w', :'ubic', :'piso', 'entrada', 5, 'colchón de prueba', :'yo') returning id as con_persona_w \\gset
select retail.fn_aplicar_movimiento(:'con_persona') as _a, retail.fn_aplicar_movimiento(:'con_persona_w') as _b \\gset
`;

let celular = 987111000; // cada apartado es de otro cliente: hay un tope por persona
const apartadoConAdelanto = (como, dias) => `select retail.separar_prendas(p_ubicacion_id => :'ubic',
    p_items => jsonb_build_array(jsonb_build_object('variante_id', :'v', 'cantidad', 1, 'precio_unitario', :'p_v'::numeric)),
    p_pagos => jsonb_build_array(jsonb_build_object('metodo', 'yape', 'monto', :'p_v'::numeric)),
    p_clienta_nombres => 'Ana', p_clienta_apellidos => 'Prueba', p_clienta_celular => '${++celular}', p_devolucion_medio => 'yape') as ${como} \\gset
update retail.separaciones set vence_el = retail.fn_hoy_lima() - ${dias} where id = :'${como}';
`;
const apartadoSimple = (como, dias) => `select retail.apartar_stock(:'v', :'ubic', 1, 'Apartado simple', '${++celular}', retail.fn_hoy_lima(), 'prueba') as ${como} \\gset
update retail.apartados set vence_el = retail.fn_hoy_lima() - ${dias} where id = :'${como}';
`;
/** Un pedido web confirmado hace una hora más de lo que se espera el pago (el paso del tiempo apaga sus disparadores, como `pedidos_web_mas_tiempo.mjs`). */
const pedidoWebSinPagar = (como) => `insert into retail.clientas (nombre, telefono_whatsapp) values ('ZZ Cliente prueba automáticos', '${++celular}') returning id as cli \\gset
select (retail.crear_pedido_web(:'cli', :'ubic', jsonb_build_array(jsonb_build_object('variante_id', :'w', 'precio_lista', :'p_w'::numeric))) ->> 'pedido_id') as ${como} \\gset
select retail.confirmar_pedido_web(:'${como}', (select jsonb_agg(jsonb_build_object('linea_id', l.id, 'decision', 'reservar')) from retail.pedido_web_lineas l
  where l.pedido_id = :'${como}')) is not null as _conf \\gset
set constraints all immediate;
alter table retail.pedidos_web disable trigger pedidos_web_reglas;
update retail.pedidos_web set confirmado_en = now() - make_interval(hours => (select horas_aviso_sin_pagar from retail.fn_pedido_web_plazos()) + 1) where id = :'${como}';
alter table retail.pedidos_web enable trigger pedidos_web_reglas;
set constraints all deferred;
`;
const LOS_TRES = `${apartadoConAdelanto("sep", 3)}${apartadoSimple("ap", 3)}${pedidoWebSinPagar("ped")}`;
const TRABAJOS = `${TRABAJO("retail.fn_vencer_apartados_de_todas()")}${TRABAJO("retail.fn_cerrar_pedidos_web_sin_confirmar()")}`;
const cierreDeSeparacion = (sep) => `(select a.movimiento_cierre_id from retail.separacion_items i join retail.apartados a on a.id = i.apartado_id where i.separacion_id = :'${sep}')`;
const CIERRE_AP = (ap) => `(select movimiento_cierre_id from retail.apartados where id = :'${ap}')`;
const CIERRE_PED = `(select a.movimiento_cierre_id from retail.pedido_web_lineas l join retail.apartados a on a.id = l.apartado_id where l.pedido_id = :'ped')`;
const proceso = (id) => `(select proceso from retail.movimientos_automaticos where movimiento_id = ${id})`;
const marcado = (id) => `(${id} = any (pg_temp.sin_explicar()))`;
const json = (campos) => `select jsonb_build_object(${Object.entries(campos).map(([k, v]) => `'${k}', ${v}`).join(", ")});`;
/** La base devuelve las claves de un JSON en su propio orden: se comparan ordenadas. */
const enOrden = (x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, enOrden(x[k])])) : x);
const iguales = (a, b) => JSON.stringify(enOrden(a)) === JSON.stringify(enOrden(b));
/** Cada cierre de `LOS_TRES`: si lo firmó alguien, su proceso, si INV-10 lo marca. */
const RETRATO = {
  separacion: cierreDeSeparacion("sep"),
  simple: CIERRE_AP("ap"),
  web: CIERRE_PED,
};
const retrato = Object.fromEntries(
  Object.entries(RETRATO).map(([k, id]) => [
    k,
    `(select concat_ws('|', case when m.usuario_id is null then 'nadie' else 'alguien' end, coalesce(${proceso(id)}, 'sin declarar'), case when ${marcado(id)} then 'INV-10' else 'en paz' end)
        from retail.movimientos m where m.id = ${id})`,
  ]),
);

// ============================== A. Los tres procesos ==============================
console.log("— A. Lo que el sistema hace solo queda declarado —");
const enMovimientos = (id) => `(select es_sistema from retail.fn_movimientos(p_ubicacion_id => :'ubic', p_desde => retail.fn_hoy_lima(), p_hasta => retail.fn_hoy_lima(), p_limite => 100) where id = ${id})`;
const nota = (id) => `(select nota from retail.movimientos where id = ${id})`;
const a = escenario("los tres procesos", `${ESCENA}${LOS_TRES}${TRABAJOS}${SESION(FELIPE)}${json({
  ...retrato,
  pantalla: `jsonb_build_array(${Object.values(RETRATO).map(enMovimientos).join(", ")}, ${enMovimientos(":'con_persona'")})`,
  nota_separacion: nota(cierreDeSeparacion("sep")),
  nota_simple: nota(CIERRE_AP("ap")),
  nota_web: nota(CIERRE_PED),
  descuadres: "(select count(*) from retail.fn_verificar_apartados()) + (select count(*) from retail.fn_verificar_separaciones())",
})}`);
const DECLARADOS = { separacion: "nadie|apartado_vencido|en paz", simple: "nadie|apartado_vencido|en paz", web: "nadie|pedido_web_sin_pagar|en paz" };
if (a) {
  esperar("el trabajo de la madrugada suelta el apartado con adelanto que venció: sin persona, declarado, y INV-10 no lo marca", a.separacion === DECLARADOS.separacion, a);
  esperar("…y el apartado simple que venció, igual", a.simple === DECLARADOS.simple, a);
  esperar("el pedido web que nadie pagó se anula solo: sin persona, declarado, y INV-10 no lo marca", a.web === DECLARADOS.web, a);
  esperar("la pantalla de Movimientos los recibe como automáticos, y al que firmó una persona no", iguales(a.pantalla, [true, true, true, false]), a.pantalla);
  esperar("las notas nuevas dicen «el cliente», nunca «la clienta»", /el cliente no recogió/.test(a.nota_separacion) && /el cliente no recogió/.test(a.nota_simple) && ![a.nota_separacion, a.nota_simple, a.nota_web].some((n) => /clienta/i.test(n)));
  esperar("y los apartados siguen cuadrando con su stock", a.descuadres === 0, a);
}
const alAbrir = escenario("al abrir Apartados en una terminal", `${ESCENA}${apartadoConAdelanto("sep", 3)}${SESION(TERMINAL)}
select retail.fn_vencer_separaciones(:'ubic') as _n \\gset
reset role;
${json({ separacion: retrato.separacion, terminal: `(select terminal_id is not null from retail.movimientos where id = ${RETRATO.separacion})` })}`);
if (alAbrir) {
  esperar("si lo suelta la pantalla de Apartados al abrirse en una terminal, también es automático (queda el aparato, no una persona)",
    alAbrir.separacion === DECLARADOS.separacion && alAbrir.terminal === true, alAbrir);
}
const calla = escenario("un proceso que no declara", `${ESCENA}${LOS_TRES}
create function pg_temp.callar() returns trigger language plpgsql as $f$ begin return null; end $f$;
create trigger zz_callar before insert on retail.movimientos_automaticos for each row execute function pg_temp.callar();
${TRABAJOS}${json(retrato)}`);
if (calla) {
  esperar("CONTROL: si los procesos no declaran, INV-10 marca los tres", iguales(calla, { separacion: "nadie|sin declarar|INV-10", simple: "nadie|sin declarar|INV-10", web: "nadie|sin declarar|INV-10" }), calla);
}

// ============================== B. Lo que no se explica ==============================
console.log("— B. Lo que no se explica, INV-10 lo marca —");
/** Un movimiento escrito a mano, sin persona: `campos` pisa lo que el caso quiere. */
const suelto = (como, { tipo = "liberacion_apartado", motivo = "liberacion_apartado", hora = "now()", cuando = "null", texto = "Apartado de prueba liberado: venció y el cliente no recogió" } = {}) =>
  `insert into retail.movimientos (variante_id, ubicacion_id, sububicacion_id, tipo, cantidad, motivo, nota, created_at, terminal_id)
  values (:'v', :'ubic', :'piso', '${tipo}', 1, '${motivo}', '${texto}', ${hora}, ${cuando}) returning id as ${como} \\gset
`;
const APARATO = `(select id from retail.terminales where auth_user_id = '${TERMINAL}')`;
const CORTE = `(select substring(sql from 'timestamptz ''([^'']+)''')::timestamptz from retail.invariantes where id = 'INV-10')`;
const TRAMPAS = `${ESCENA}reset role;
set local request.jwt.claim.sub = '';
set local request.jwt.claims = '';
select ${CORTE} as corte \\gset
${suelto("sin_terminal")}${suelto("con_terminal", { cuando: APARATO })}
${suelto("conteo_hoy", { tipo: "ajuste", motivo: "conteo", cuando: APARATO, texto: "Conteo" })}
${suelto("conteo_viejo", { tipo: "ajuste", motivo: "conteo", cuando: APARATO, texto: "Conteo", hora: ":'corte'::timestamptz - interval '1 second'" })}
${suelto("conteo_del_corte", { tipo: "ajuste", motivo: "conteo", cuando: APARATO, texto: "Conteo", hora: ":'corte'::timestamptz" })}
${suelto("conteo_viejo_sin_terminal", { tipo: "ajuste", motivo: "conteo", texto: "Conteo", hora: ":'corte'::timestamptz - interval '1 day'" })}
${suelto("salida_vieja", { tipo: "salida", motivo: "venta", cuando: APARATO, texto: "Venta", hora: ":'corte'::timestamptz - interval '1 day'" })}
${apartadoConAdelanto("sep", -1).replace(/^/, SESION(FELIPE))}
${TERMINAL_SIN_RESPONSABLE}
select retail.liberar_separacion(:'sep', 'vencio') as _l \\gset
`;
const LAS_TRAMPAS = ["sin_terminal", "con_terminal", "conteo_hoy", "conteo_viejo", "conteo_del_corte", "conteo_viejo_sin_terminal", "salida_vieja", "con_persona"];
const b = escenario("lo que no se explica", `${TRAMPAS}${SESION(FELIPE)}${json({
  ...Object.fromEntries(LAS_TRAMPAS.map((t) => [t, marcado(`:'${t}'`)])),
  a_mano: marcado(cierreDeSeparacion("sep")),
  a_mano_firma: `(select usuario_id is null and terminal_id is not null from retail.movimientos where id = ${cierreDeSeparacion("sep")})`,
  pantalla: `jsonb_build_array(${enMovimientos(":'sin_terminal'")}, ${enMovimientos(cierreDeSeparacion("sep"))})`,
})}`);
if (b) {
  esperar("un movimiento sin persona y sin declarar sale en INV-10, aunque su nota diga que venció", b.sin_terminal === true && b.con_terminal === true, b);
  esperar("alguien marca «venció» en una terminal sin elegir responsable: no fue el sistema, y sale", b.a_mano_firma === true && b.a_mano === true, b);
  esperar("un conteo de hoy sin persona sale: la excepción terminó", b.conteo_hoy === true && b.conteo_del_corte === true, b);
  esperar("los conteos de terminal de antes de esa fecha son historia: no salen", b.conteo_viejo === false, b);
  esperar("…y esa fecha no tapa nada más: ni una salida vieja, ni un conteo viejo sin terminal", b.salida_vieja === true && b.conteo_viejo_sin_terminal === true, b);
  esperar("lo que firmó una persona no sale", b.con_persona === false, b);
  esperar("la pantalla de Movimientos no llama automático a lo que nadie declaró", iguales(b.pantalla, [false, false]), b.pantalla);
}
const lax = escenario("una regla que se conforma con el tipo", `${TRAMPAS}reset role;
update retail.invariantes set sql = replace(sql, 'where m.usuario_id is null', 'where m.usuario_id is null and m.tipo <> ''liberacion_apartado''') where id = 'INV-10';
${json({ sin_terminal: marcado(":'sin_terminal'"), a_mano: marcado(cierreDeSeparacion("sep")), conteo_hoy: marcado(":'conteo_hoy'") })}`);
if (lax) {
  esperar("CONTROL: con una INV-10 que da por buena toda liberación, las trampas pasan (y los casos de arriba saldrían rojos)",
    lax.sin_terminal === false && lax.a_mano === false && lax.conteo_hoy === true, lax);
}

// ============================== C. Quién puede declarar ==============================
console.log("— C. Quién puede decir «fue automático» —");
const declarar = (id, p = "apartado_vencido") => `pg_temp.intento(format('insert into retail.movimientos_automaticos (movimiento_id, proceso) values (%L, %L)', ${id}, '${p}'))`;
const DE_AFUERA = ["anon", "authenticated", "service_role"];
const c = escenario("quién declara", `${ESCENA}reset role;
set local request.jwt.claim.sub = '';
set local request.jwt.claims = '';
${suelto("de_ahora")}${suelto("de_antes", { hora: "now() - interval '1 second'" })}
${json({
  con_persona: declarar(":'con_persona'"),
  de_antes: declarar(":'de_antes'"),
  proceso_inventado: declarar(":'de_ahora'", "otro_proceso"),
  el_suyo: declarar(":'de_ahora'"),
  editar: `pg_temp.intento(format('update retail.movimientos_automaticos set proceso = %L where movimiento_id = %L', 'pedido_web_sin_pagar', :'de_ahora'))`,
  afuera: `(select count(*) from unnest(array[${DE_AFUERA.map((r) => `'${r}'`).join(", ")}]) r cross join unnest(array['select', 'insert', 'update', 'delete']) p
     where has_table_privilege(r, 'retail.movimientos_automaticos', p))`,
})}`);
if (c) {
  esperar("un movimiento que firmó una persona no se puede declarar automático", c.con_persona === "movimiento_automatico_ajeno", c);
  esperar("uno de antes, tampoco: solo en la operación que lo escribe", c.de_antes === "movimiento_automatico_ajeno", c);
  esperar("un proceso que no existe se rechaza", /movimientos_automaticos_proceso_check/.test(c.proceso_inventado), c);
  esperar("el proceso, al escribir el suyo, sí; y después no se edita", c.el_suyo === "SIN_ERROR" && c.editar === "movimiento_automatico_fijo", c);
  esperar("nadie de afuera la lee ni la escribe (anon, authenticated, service_role)", c.afuera === 0, c);
}

// ============================== D. La historia ==============================
console.log("— D. Lo que ya estaba escrito se reconoce por lo que dejó la operación —");
const HISTORIA = /do \$historia\$[\s\S]*?\$historia\$;/.exec(MIGRACION_AUTOMATICOS)?.[0];
const PARECIDOS = `${apartadoConAdelanto("por_persona", 3)}select retail.liberar_separacion(:'por_persona', 'vencio') as _1 \\gset
${apartadoConAdelanto("sin_vencer", 0)}${apartadoConAdelanto("desistio", 3)}${apartadoSimple("simple_a_mano", 3)}
${TERMINAL_SIN_RESPONSABLE}
select retail.liberar_separacion(:'sin_vencer', 'vencio') as _2, retail.liberar_separacion(:'desistio', 'clienta_desistio') as _3 \\gset
select retail.liberar_apartado(:'simple_a_mano', 'clienta_no_vino') as _4 \\gset
${SESION(FELIPE)}`;
const LOS_PARECIDOS = { por_persona: cierreDeSeparacion("por_persona"), sin_vencer: cierreDeSeparacion("sin_vencer"), desistio: cierreDeSeparacion("desistio"), simple_a_mano: CIERRE_AP("simple_a_mano") };
const parecidos = Object.fromEntries(Object.entries(LOS_PARECIDOS).map(([k, id]) => [k, `concat_ws('|', coalesce(${proceso(id)}, 'sin declarar'), case when ${marcado(id)} then 'INV-10' else 'en paz' end)`]));
const d = HISTORIA && escenario("la historia", `${ESCENA}${PARECIDOS}${LOS_TRES}${TRABAJOS}
-- Como estaba antes de la migración: nada declarado.
alter table retail.movimientos_automaticos disable trigger movimientos_automaticos_solo_al_escribir;
delete from retail.movimientos_automaticos;
${json(retrato).replace("select ", "select 'antes' as _que, ").replace(";", " as antes \\gset")}
${HISTORIA}
${json({ antes: ":'antes'::jsonb", ...retrato, ...parecidos })}`);
esperar("la migración trae su bloque de historia", Boolean(HISTORIA));
if (d) {
  esperar("(antes) sin declarar, INV-10 marcaba los tres", Object.values(d.antes).every((x) => x === "nadie|sin declarar|INV-10"), d.antes);
  esperar("se reconocen los tres, cada uno con su proceso", iguales({ separacion: d.separacion, simple: d.simple, web: d.web }, DECLARADOS), d);
  esperar("no el que soltó una persona (tiene su firma)", d.por_persona === "sin declarar|en paz", d);
  esperar("ni lo que alguien soltó en una terminal sin responsable: «venció» sin haber vencido, «desistió», ni el simple", [d.sin_vencer, d.desistio, d.simple_a_mano].every((x) => x === "sin declarar|INV-10"), d);
}

// ============================== E. Los caminos ==============================
console.log("— E. Ningún camino automático escribe sin declararse —");
const ESCRIBE = /insert\s+into\s+(?:only\s+)?(?:retail\.)?movimientos\b/gi;
const DECLARA = /insert\s+into\s+(?:only\s+)?(?:retail\.)?movimientos_automaticos\b/gi;
const PARAMETRO_PERSONA = /^p_(persona|usuario|actor|responsable)(_id)?$/;
const NADIE = /^null(\s*::\s*[a-z_.]+)?$/i;
const sinComentarios = (sql) => sql.replace(/'(?:[^']|'')*'|--[^\n]*|\/\*[\s\S]*?\*\//g, (x) => (x[0] === "'" ? x : " "));

/** Los argumentos del paréntesis que abre en `i`, separados por sus comas de afuera, y dónde termina. */
function argumentos(t, i) {
  const lista = [];
  let nivel = 0, comilla = false, actual = "";
  for (let j = i; j < t.length; j++) {
    const x = t[j];
    if (x === "'") comilla = !comilla;
    else if (!comilla && (x === "(" || x === "[") && nivel++ === 0) continue;
    else if (!comilla && (x === ")" || x === "]") && --nivel === 0) return { lista: [...lista, actual.trim()], fin: j + 1 };
    else if (!comilla && x === "," && nivel === 1) {
      lista.push(actual.trim());
      actual = "";
      continue;
    }
    actual += x;
  }
  return { lista, fin: t.length };
}

/** Las funciones de `retail` y sus disparadores. `antes` corre primero, en la misma transacción que se deshace. */
function catalogo(antes = "") {
  const r = correr(`${antes}
select json_build_object(
  'funciones', (select json_agg(json_build_object('nombre', p.proname, 'args', coalesce(p.proargnames[1:p.pronargs], '{}'), 'cuerpo', p.prosrc,
       'sin_persona', has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('tienda_web', p.oid, 'execute')))
     from pg_proc p where p.pronamespace = 'retail'::regnamespace and p.prokind in ('f', 'p')),
  'disparadores', (select json_agg(json_build_object('tabla', c.relname, 'funcion', p.proname, 'tipo', t.tgtype))
     from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_proc p on p.oid = t.tgfoid
    where c.relnamespace = 'retail'::regnamespace and not t.tgisinternal),
  'procesos', (select json_agg(m[1] order by m[1]) from pg_constraint k, regexp_matches(pg_get_constraintdef(k.oid), '''([a-z_]+)''', 'g') m
    where k.conrelid = to_regclass('retail.movimientos_automaticos') and k.conname = 'movimientos_automaticos_proceso_check'));`);
  if (!r.ok) throw new Error(r.error);
  const x = JSON.parse(r.lineas.at(-1));
  return { ...x, funciones: x.funciones.map((f) => ({ ...f, cuerpo: sinComentarios(f.cuerpo) })) };
}

/** Lo que está mal, una frase por problema. `raices` = las que llaman sin persona. */
function problemas({ funciones, disparadores }, raices) {
  const porNombre = new Map();
  for (const f of funciones) porNombre.set(f.nombre, [...(porNombre.get(f.nombre) ?? []), f]);
  const porTabla = new Map();
  for (const t of disparadores) porTabla.set(t.tabla, [...(porTabla.get(t.tabla) ?? []), t]);
  const cuerpo = new Map([...porNombre].map(([n, fs]) => [n, fs.map((f) => f.cuerpo).join("\n")]));
  const veces = (texto, patron) => [...texto.matchAll(patron)].length;
  // A quién llama cada una: por su nombre, y por el disparador de cada tabla que escribe.
  const llamadas = new Map();
  for (const [n, t] of cuerpo) {
    const suyas = new Set([...t.matchAll(/\b([a-z_][a-z0-9_]*)\s*\(/g)].map((m) => m[1]).filter((x) => x !== n && porNombre.has(x)));
    for (const [, orden, tabla] of t.matchAll(/\b(insert\s+into|update|delete\s+from)\s+(?:only\s+)?(?:retail\.)?([a-z_][a-z0-9_]*)/gi)) {
      const bit = { i: 4, u: 16, d: 8 }[orden[0].toLowerCase()];
      for (const d of porTabla.get(tabla) ?? []) if (d.tipo & bit) suyas.add(d.funcion);
    }
    llamadas.set(n, suyas);
  }
  const escribe = new Set([...cuerpo].filter(([, t]) => veces(t, ESCRIBE) > 0).map(([n]) => n));
  const declara = (n) => veces(cuerpo.get(n), DECLARA);
  const mal = [];

  // 1. Desde quien llama sin persona, ningún camino llega a escribir sin pasar por una función que declara.
  for (const raiz of [...raices].sort()) {
    if (!porNombre.has(raiz)) continue;
    const vengo = new Map([[raiz, null]]);
    const cola = [raiz];
    while (cola.length) {
      const n = cola.shift();
      if (declara(n)) continue;
      if (escribe.has(n)) {
        const camino = [];
        for (let x = n; x; x = vengo.get(x)) camino.unshift(x);
        mal.push(`${raiz} corre sin persona y escribe en \`movimientos\` sin declararlo: ${camino.join(" → ")}`);
        continue;
      }
      for (const x of llamadas.get(n)) if (!vengo.has(x)) vengo.set(x, n), cola.push(x);
    }
  }

  // Las que terminan escribiendo, ellas o a quien llaman.
  const mueve = new Set(escribe);
  for (let crecio = true; crecio; ) {
    crecio = false;
    for (const [n, suyas] of llamadas) if (!mueve.has(n) && [...suyas].some((x) => mueve.has(x))) mueve.add(n), (crecio = true);
  }
  const lugarDeLaPersona = new Map();
  for (const n of mueve) {
    const k = Math.max(...porNombre.get(n).map((f) => f.args.findIndex((x) => PARAMETRO_PERSONA.test(x))));
    if (k >= 0) lugarDeLaPersona.set(n, k);
  }
  for (const [n, t] of cuerpo) {
    let sinNadie = 0;
    // 2. Pasar «nadie» como persona a quien mueve stock.
    for (const [g, k] of lugarDeLaPersona) {
      if (g === n) continue;
      for (const m of t.matchAll(new RegExp(`\\b${g}\\s*\\(`, "g"))) {
        const { lista } = argumentos(t, m.index + m[0].length - 1);
        const conNombre = lista.map((x) => /^([a-z_][a-z0-9_]*)\s*(?:=>|:=)\s*([\s\S]*)$/i.exec(x)).filter(Boolean);
        const dicho = conNombre.find(([, p]) => PARAMETRO_PERSONA.test(p))?.[2] ?? (conNombre.length ? "null" : (lista[k] ?? "null"));
        if (NADIE.test(dicho.trim())) sinNadie++;
      }
    }
    // 3. Escribir el movimiento sin la columna de la persona, o con «nadie» en ella.
    for (const m of t.matchAll(ESCRIBE)) {
      const abre = /^\s*\(/.exec(t.slice(m.index + m[0].length));
      const columnas = abre ? argumentos(t, m.index + m[0].length + abre[0].length - 1) : null;
      const k = columnas ? columnas.lista.findIndex((x) => x.toLowerCase() === "usuario_id") : -1;
      const valores = columnas && /^\s*(values\s*\(|select\s)/i.exec(t.slice(columnas.fin));
      const desde = valores ? columnas.fin + valores[0].length - 1 : 0;
      const lista = !valores ? [] : /values/i.test(valores[1]) ? argumentos(t, desde).lista : argumentos(`(${t.slice(desde).split(/\sfrom\s/i)[0]})`, 0).lista;
      if (k < 0 || NADIE.test(lista[k] ?? "")) sinNadie++;
    }
    if (sinNadie > declara(n)) mal.push(`${n} mueve stock sin persona ${sinNadie} ${sinNadie === 1 ? "vez" : "veces"} y lo declara ${declara(n)}`);
  }
  return mal;
}

const real = catalogo();
const nombres = new Set(real.funciones.map((f) => f.nombre));
const lector = lectorDeLlamadas(WEB);
const programados = new Set(
  RUTAS_DE_CRON.flatMap((ruta) => {
    const leido = lector(join(WEB, "app", ruta, "route.ts"));
    return leido ? [...leido.deRpc, ...leido.textos].filter((x) => nombres.has(x)) : [];
  }),
);
const raices = new Set([...programados, ...real.funciones.filter((f) => f.sin_persona).map((f) => f.nombre)]);
const COMO_SE_ARREGLA = `Si de verdad lo hace el sistema, esa función inserta en \`retail.movimientos_automaticos\` en la misma sentencia (ADR-0776) y su proceso entra al
check \`movimientos_automaticos_proceso_check\` y al bloque A de esta prueba. Si lo hace una persona, que firme: \`retail.fn_actor_persona_id(true)\`.`;

esperar("se leen los trabajos programados y las funciones de la tienda web", programados.has("fn_vencer_apartados_de_todas") && programados.has("fn_cerrar_pedidos_web_sin_confirmar") && raices.has("tienda_separar"), [...raices].join(", "));
const hoy = problemas(real, raices);
esperar(`de las ${raices.size} funciones que corren sin persona, ninguna mueve stock sin declararlo; y nadie pasa «nadie» como persona sin declararlo`, hoy.length === 0, [...hoy, COMO_SE_ARREGLA].join("\n"));
const vistos = a ? [...new Set([a.separacion, a.simple, a.web].map((x) => x.split("|")[1]))].sort() : [];
esperar("cada proceso que la base acepta tiene su caso en el bloque A", iguales(real.procesos, vistos), { base: real.procesos, casos: vistos });

/** Un control pasa si el cambio agrega exactamente esos problemas a los de hoy. */
function control(que, cambiado, esperados, conRaices = raices) {
  const nuevos = problemas({ ...real, funciones: cambiado }, conRaices).filter((x) => !hoy.includes(x));
  const bien = nuevos.length === esperados.length && esperados.every((trozos) => nuevos.some((x) => trozos.every((t) => x.includes(t))));
  esperar(`CONTROL: ${que}`, bien, nuevos.length ? nuevos.join("\n") : "no salió nada");
}
const sinDeclarar = (nombre) => real.funciones.map((f) => (f.nombre === nombre ? { ...f, cuerpo: f.cuerpo.replace(DECLARA, "insert into retail.otra_tabla") } : f));
control("si el barrido de la madrugada deja de declarar, sale con su camino", sinDeclarar("fn_vencer_apartados_de_todas"), [
  ["fn_vencer_apartados_de_todas corre sin persona", "fn_vencer_apartados_de_todas → fn_cerrar_apartado_de_separacion"],
  ["fn_vencer_apartados_de_todas mueve stock sin persona 1 vez y lo declara 0"],
]);
control("…el pedido web sin pagar, que está dos llamadas más abajo", sinDeclarar("fn_anular_pedidos_web_sin_pagar"), [
  ["fn_cerrar_pedidos_web_sin_confirmar → fn_anular_pedidos_web_sin_pagar → fn_pedido_web_soltar"],
  ["fn_anular_pedidos_web_sin_pagar mueve stock sin persona 1 vez y lo declara 0"],
]);
control("…y lo que se suelta al abrir Apartados, que no es un trabajo programado", sinDeclarar("fn_vencer_separaciones_resumen"), [["fn_vencer_separaciones_resumen mueve stock sin persona 1 vez y lo declara 0"]]);
const nueva = (nombre, cuerpo) => [...real.funciones, { nombre, args: [], cuerpo, sin_persona: false }];
control("un trabajo nuevo que mueve stock sin declararlo", nueva("fn_zz_barrido", "begin perform retail.fn_cerrar_apartado_de_separacion(p_apartado_id => v, p_motivo => 'otro', p_persona => null::uuid); end"), [
  ["fn_zz_barrido corre sin persona", "fn_zz_barrido → fn_cerrar_apartado_de_separacion"],
  ["fn_zz_barrido mueve stock sin persona 1 vez y lo declara 0"],
], new Set([...raices, "fn_zz_barrido"]));
control("un movimiento escrito sin la columna de la persona, y otro con «nadie» en ella",
  nueva("fn_zz_directo", "begin insert into movimientos (variante_id, tipo, cantidad) values (v, 'salida', 1); insert into retail.movimientos (variante_id, usuario_id, tipo) select x.id, null, 'salida' from t x; end"),
  [["fn_zz_directo mueve stock sin persona 2 veces y lo declara 0"]]);

// ============================== F. Volver atrás y volver a pegar ==============================
console.log("— F. Volver atrás y volver a pegar —");
const md5 = md5DeAutomaticos();
const firmas = Object.keys(md5);
const HUELLAS = `(select jsonb_object_agg(f, (select md5(p.prosrc) from pg_proc p where p.oid = to_regprocedure(f))) from unnest(array[${firmas.map((f) => `'${f}'`).join(", ")}]) f)`;
const vivas = escenario("las huellas de las siete funciones", json({ huellas: HUELLAS }))?.huellas ?? {};
const cambiadas = firmas.filter((f) => vivas[f] !== md5[f].nueva);
if (cambiadas.length) {
  // Una migración posterior ya cambió alguna: su vuelta atrás empieza por la suya, y esta migración ya no se vuelve a pegar.
  console.log(`· no aplica: una migración posterior cambió ${cambiadas.join(", ")}`);
} else {
  const VERIFICAR = readFileSync(join(RAIZ, "supabase", "migrations", "verificar-20261224193000.sql"), "utf8").trim().replace(/;$/, "");
  const disparador = `(select tgenabled::text from pg_trigger where tgrelid = 'retail.movimientos_automaticos'::regclass and tgname = 'movimientos_automaticos_solo_al_escribir')`;
  const foto = (como) => `select ${json({ ...retrato, huellas: HUELLAS, disparador }).replace(/^select /, "").replace(/;$/, "")} as ${como} \\gset\n`;
  const f = escenario("volver atrás y volver a pegar", `${ESCENA}${LOS_TRES}reset role;
${DESHACER_AUTOMATICOS}${TRABAJOS}${foto("atras")}
${REHACER_AUTOMATICOS}${foto("pegada")}
${REHACER_AUTOMATICOS}${foto("dos_veces")}
${json({
  atras: ":'atras'::jsonb", pegada: ":'pegada'::jsonb", dos_veces: ":'dos_veces'::jsonb",
  verificar: `(select jsonb_object_agg(q.n, q.resultado) from (${VERIFICAR}) q)`,
  restos: "cardinality(pg_temp.sin_explicar())",
})}`);
  if (f) {
    const son = (x, cual) => firmas.every((k) => x.huellas[k] === md5[k][cual]);
    esperar("la vuelta atrás devuelve las siete funciones a su texto de antes, y con ellas lo automático vuelve a quedar sin explicar", son(f.atras, "antes") && [f.atras.separacion, f.atras.simple, f.atras.web].every((x) => x === "nadie|sin declarar|INV-10"), f.atras);
    esperar("al pegar de nuevo, las siete quedan como se probaron y se reconoce lo que pasó en medio", son(f.pegada, "nueva") && f.pegada.disparador === "O" && iguales({ separacion: f.pegada.separacion, simple: f.pegada.simple, web: f.pegada.web }, DECLARADOS), f.pegada);
    esperar("pegarla dos veces deja lo mismo", iguales(f.dos_veces, f.pegada), f.dos_veces);
    // La 7 y la 8 miran datos que solo tiene producción (la línea base de las otras reglas y los 4 de noviembre y diciembre). La 10 («ninguno
    // sin explicar») se compara con lo que la base ya traía: en una base usada quedan movimientos sin persona de otras pruebas.
    const mal = ["1", "2", "3", "4", "5", "6", "9"].filter((n) => f.verificar[n] !== "ok");
    esperar("la consulta de verificación da «ok» en todo lo que se puede mirar aquí", mal.length === 0 && f.verificar["10"] === (f.restos === 0 ? "ok" : "FALTA"), { ...f.verificar, restos: f.restos });
  }
}
console.log(`\n${casos - rojos} de ${casos}`);
process.exit(rojos ? 1 : 0);
