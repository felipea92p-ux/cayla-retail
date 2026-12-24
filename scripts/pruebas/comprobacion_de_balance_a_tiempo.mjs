#!/usr/bin/env node
/**
 * La comprobación del Balance a tiempo (ADR-0777; `20261224194000_la_comprobacion_del_balance_a_tiempo.sql`): `fn_conciliacion_contable` pregunta por
 * conjunto y no fila por fila, y responde EXACTAMENTE lo mismo que antes. Es la que dice si el Balance cuadra: se compara todo, no una muestra.
 *
 * QUÉ PRUEBA
 *   · La comprobación entera da la misma respuesta, en el mismo orden, con la versión nueva y con la de antes: md5 de sus filas, caso por caso. Al corte de
 *     hoy, al cierre del mes, a mitad de mes, el día del punto de partida, el de antes y dos antes; con el líder, con quien tiene «Estados financieros»
 *     sin ser líder, con una terminal y sin cuenta.
 *   · En cinco situaciones: un descuadre en cada cuenta; todas las cuentas cuadran (ahí ya no se buscan causas); solo queda lo que se acepta («nota»); el
 *     punto de partida hace doce días; y sin saldos de arranque.
 *   · Las piezas que cambiaron, sueltas y más fino: las causas de mercadería DÍA POR DÍA (dos errores que se compensan en el total no se esconden), lo
 *     facturado que no llegó, la mercadería por prenda y sede, y el dinero. Y las otras lecturas que las usan: el Balance de cada sede, el general, la
 *     propuesta de saldos de arranque y el margen del Taller sin vender.
 *   · Nada se arma dos veces: el libro del dinero, una vez (antes tres); los activos, una por fecha; el IGV de las compras, una. Y el dueño y el costo de un
 *     movimiento ya no se preguntan fila por fila.
 *   · CONTROL (la prueba puede fallar): con una pieza rota a propósito, la comparación SÍ sale distinta. Si saliera igual, la escena no la ejercita.
 *   · La migración está aplicada y sus permisos son los de siempre.
 *
 * LA ESCENA (`_escena_comprobacion_balance.mjs`) se arma dentro de la transacción, con semilla fija y fechas relativas a hoy.
 *
 * CÓMO. Todo en UNA transacción con ROLLBACK. La versión de antes se arma deshaciendo los reemplazos de la propia migración
 * (`_deshacer_20261224194000.mjs`): llama de verdad a `fn_costo_en_al` y a `fn_dueno_del_movimiento`, así que si alguien cambia una de esas reglas y no la
 * cambia en la migración, esta prueba se pone roja.
 *
 * USO
 *   node scripts/pruebas/comprobacion_de_balance_a_tiempo.mjs                  → contra la base `postgres` del stack local
 *   node scripts/pruebas/comprobacion_de_balance_a_tiempo.mjs --base cayla_x   → contra otra base del mismo contenedor (una copia)
 *   … --tope 300                                                               → segundos que puede tardar una sentencia (120 si no se dice)
 *   … --tamano produccion                                                      → la escena grande (tarda minutos: la versión de antes es lenta)
 *   … --semilla 0.42 --dia 1                                                   → con otro azar, y como si hoy fuera ese día del mes
 */
import { execFileSync } from "node:child_process";
import { DESHACER_COMPROBACION, REHACER_COMPROBACION, md5DeAntes } from "./_deshacer_20261224194000.mjs";
import { CHICA, COMO_PRODUCCION, ayudantes, escena } from "./_escena_comprobacion_balance.mjs";

const CONTENEDOR = process.env.RETAIL_CONTENEDOR_PG ?? "supabase_db_cayla-retail";
const argumento = (nombre) => {
  const i = process.argv.indexOf(nombre);
  return i > 0 ? process.argv[i + 1] : null;
};
const BASE = argumento("--base") ?? "postgres";
const TOPE = Number(argumento("--tope") ?? 120);
const TAMANO = argumento("--tamano") === "produccion" ? COMO_PRODUCCION : CHICA;
const VARIANTE = { semilla: argumento("--semilla") ?? undefined, dia: argumento("--dia") };
const CUENTAS = {
  lider: "22222222-2222-4222-8222-000000000001", // Felipe (seed)
  integrante: "22222222-2222-4222-8222-000000000003", // de una tienda (seed); la escena le da «Estados financieros»
  terminal: "44444444-4444-4444-8444-0000000007c7", // se crea dentro: ve una sola sede
  nadie: "99999999-9999-4999-8999-999999999999", // una cuenta que no existe
};

function psql(sql) {
  return execFileSync("docker", ["exec", "-i", CONTENEDOR, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-F", "|", "-f", "-"], {
    input: sql,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    stdio: ["pipe", "pipe", "pipe"],
  });
}

let casos = 0;
let fallas = 0;
function esperar(nombre, ok, detalle) {
  casos++;
  if (!ok) fallas++;
  console.log(`${ok ? "✓" : "✗"} ${nombre}${!ok && detalle ? `\n    ${String(detalle).slice(0, 1200)}` : ""}`);
}

if (!DESHACER_COMPROBACION) {
  console.error("✗ No encuentro supabase/migrations/20261224194000_la_comprobacion_del_balance_a_tiempo.sql: sin ella no hay versión de antes que comparar.");
  process.exit(1);
}

// ---- Las sedes de la base (se leen antes: cada caso es una sentencia con su sede escrita) -------------------------------------------------
let t1, t2, taller, aliada;
try {
  [t1, t2, taller, aliada] = psql(`
with t1 as (select c.ubicacion_asignada_id as id from retail.colaboradores c join public.personas p on p.id = c.persona_id where p.auth_user_id = '${CUENTAS.integrante}'),
-- La otra tienda y la aliada: donde ya opera, si la base lo dice; si no (una base recién sembrada), la escena la registra ahí.
al as (select u.id as ubicacion_id, m.id as empresa_id from retail.ubicaciones u cross join retail.empresas m
         left join retail.empresa_sedes es on es.ubicacion_id = u.id and es.empresa_id = m.id
        where m.id <> retail.fn_empresa_casa_id() and u.tipo = 'tienda' and u.activo and u.id <> (select id from t1)
        order by (es.empresa_id is null), u.nombre, m.nombre limit 1)
select (select id from t1), (select ubicacion_id from al), (select u.id from retail.ubicaciones u where u.tipo = 'taller' order by u.created_at limit 1), (select empresa_id from al);`)
    .trim()
    .split("|");
} catch (err) {
  console.error(`✗ No se pudieron leer las sedes de «${BASE}»:\n${String(err.stderr ?? err.message).slice(0, 2000)}`);
  process.exit(1);
}
if (!t1 || !t2 || !taller || !aliada) {
  console.error(`✗ La base «${BASE}» no tiene lo que la escena necesita: la tienda de la integrante del seed, otra tienda, una empresa aliada y un Taller.`);
  process.exit(1);
}

// ---- Las cinco situaciones ------------------------------------------------------------------------------------------------------------
const FASES = ["un descuadre en cada cuenta", "todas las cuentas cuadran", "solo queda lo que se acepta", "el punto de partida, hace doce días", "sin saldos de arranque"];
const SITUACIONES = `
create temp table saldos_sembrados as select * from retail.saldos_iniciales;
create temp table ajustes (fase int, cuenta text, neto numeric);
create function pg_temp.bal_fase(p_fase int) returns void language plpgsql as $f$
begin
  set local session_replication_role = replica; -- los saldos de arranque no se editan: cada situación los vuelve a sembrar
  delete from retail.saldos_iniciales;
  if p_fase < 4 then
    insert into retail.saldos_iniciales select * from saldos_sembrados;
  end if;
  if p_fase = 3 then
    update retail.saldos_iniciales set fecha = (select e.hoy - 12 from e);
  end if;
  -- Como lo corrige la pantalla: una fila nueva, con su motivo, que reemplaza a la vigente.
  insert into retail.saldos_iniciales (fecha, cuenta, debe, haber, origen, reemplaza_id, motivo)
  select v.fecha, v.cuenta, greatest(a.neto, 0), greatest(-a.neto, 0), 'manual', v.id, 'prueba balance'
    from ajustes a join retail.fn_saldos_iniciales_vigentes() v on v.cuenta = a.cuenta where a.fase = p_fase;
  set local session_replication_role = origin;
end $f$;
select pg_temp.bal_soy('lider');
-- Lo que hay que corregir en el arranque para que cada cuenta cuadre (1) o para que le quede solo lo que se acepta (2).
insert into ajustes
select f.fase, s.cuenta, (v.debe - v.haber) - s.signo * (x.diferencia - case f.fase when 2 then coalesce((select sum((c ->> 'monto')::numeric) from jsonb_array_elements(x.causas) c where (c ->> 'acepta')::boolean), 0) else 0 end)
  from retail.fn_conciliacion_contable((select e.hoy from e)) x
  join (values ('101', '101', 1), ('104', '104', 1), ('105', '105', 1), ('451', '451', -1), ('1413', '1413', 1), ('1419', '1419', 1), ('1689', '1689', 1), ('4698', '4698', -1), ('201', '201', 1),
               ('33', '335', 1), ('421', '421', -1), ('122', '122', -1)) s(clave, cuenta, signo) on s.clave = x.clave
  join retail.fn_saldos_iniciales_vigentes() v on v.cuenta = s.cuenta
  cross join (values (1), (2)) f(fase);
insert into ajustes
select 1, '50', -sum(coalesce(a.neto, v.debe - v.haber)) from retail.fn_saldos_iniciales_vigentes() v left join ajustes a on a.fase = 1 and a.cuenta = v.cuenta where v.cuenta <> '50';
`;

// ---- Los casos ------------------------------------------------------------------------------------------------------------------------
const e = (x) => `(select ${x} from e)`;
const total = { n: 0 };
const caso = (nombre, quien, enOrden, consulta) => {
  total.n++;
  return `select pg_temp.bal_tomar(:'fase', :'situacion' || ' · ${nombre}', '${quien}', ${enOrden}, $s$${consulta}$s$);`;
};
const comprobacion = (corte) => `select * from retail.fn_conciliacion_contable(${corte})`;
const DIA_POR_DIA = `select d.dia::date, c.* from generate_series(${e("arr - 3")}, ${e("hoy")}, interval '1 day') d(dia), lateral retail.fn_bal_causas_mercaderia(d.dia::date, d.dia::date) c`;
const UNAS_PRENDAS = "array(select p.id from prendas p where p.n % 3 = 0)";
const CASOS_DE_LA_PRIMERA = [
  ["COMPROBACIÓN hoy", "null"],
  ["COMPROBACIÓN al cierre del mes", e("fin_ant")],
  ["COMPROBACIÓN a mitad de mes", e("arr + 14")],
  ["COMPROBACIÓN el día del punto de partida", e("arr")],
  ["COMPROBACIÓN el día de antes", e("arr - 1")],
  ["COMPROBACIÓN dos días antes", e("arr - 2")],
]
  .map(([n, corte]) => caso(n, "lider", true, comprobacion(corte)))
  .concat(["integrante", "terminal", "nadie"].map((q) => caso("COMPROBACIÓN el día del punto de partida", q, true, comprobacion(e("arr")))))
  .concat([
    caso("PIEZA causas de mercadería, día por día", "lider", false, DIA_POR_DIA),
    caso("PIEZA causas de mercadería, antes del punto de partida", "lider", true, `select * from retail.fn_bal_causas_mercaderia(${e("arr - 60")}, ${e("arr - 1")})`),
    ...["hoy + 40", "hoy", "fin_ant", "arr + 14", "arr - 1", "arr - 9"].map((d) => caso(`PIEZA por recibir, ${d}`, "lider", true, `select retail.fn_bal_por_recibir(${e(d)})`)),
    ...["hoy + 40", "hoy", "fin_ant", "arr - 1"].map((d) => caso(`PIEZA mercadería por prenda y sede, ${d}`, "lider", false, `select * from retail.fn_bal_stock_lineas(${e(d)}, null)`)),
    caso("PIEZA mercadería de unas prendas", "lider", false, `select * from retail.fn_bal_stock_lineas(${e("arr - 1")}, ${UNAS_PRENDAS})`),
    ...["hoy + 40", "hoy", "fin_ant", "arr - 1"].map((d) => caso(`PIEZA dinero, ${d}`, "lider", false, `select * from retail.fn_bal_dinero(${e(d)})`)),
    caso("PIEZA causas del dinero, semana por semana", "lider", false,
      `select d.dia::date, c.* from generate_series(${e("arr")}, ${e("hoy")}, interval '7 days') d(dia), lateral retail.fn_bal_causas_dinero(d.dia::date, d.dia::date + 6) c`),
    caso("PIEZA el otro camino", "lider", false, `select * from retail.fn_bal_otro_camino(${e("fin_ant")})`),
    ...["lider", "terminal"].map((q) => caso("OTRA el Balance de cada sede", q, true, `select * from retail.fn_balance_por_tienda(${e("fin_ant")})`)),
    caso("OTRA el Balance general", "integrante", true, `select * from retail.fn_balance_general(${e("fin_ant")}, null)`),
    caso("OTRA la propuesta de saldos de arranque", "lider", false, `select * from retail.fn_saldos_iniciales_propuesta(${e("arr")})`),
    caso("OTRA el margen del Taller sin vender", "lider", false, `select * from retail.fn_margen_sin_vender_al(${e("fin_ant")})`),
  ]);
const CASOS = FASES.map(
  (nombre, i) => `\\set situacion '${nombre}'\nselect pg_temp.bal_fase(${i});\n${(i === 0 ? CASOS_DE_LA_PRIMERA : [caso("COMPROBACIÓN hoy", "lider", true, comprobacion("null"))]).join("\n")}`,
).join("\n");
const COMPARACIONES = total.n;

// ---- Cuántas veces se arma cada cosa ----------------------------------------------------------------------------------------------------
// Cada función se cambia, dentro de la transacción, por una que cuenta y llama a la de verdad.
const CONTADAS = [
  [{ fn_dinero_libro: "date", fn_bal_activos: "date", fn_impuestos_compras: "date,date" }, `retail.fn_conciliacion_contable(${e("arr + 14")})`],
  // Las dos piezas que preguntaban fila por fila, solas: el diario también llama a `fn_costo_en_al`, y no cambió.
  [{ fn_dueno_del_movimiento: "uuid,uuid,uuid", fn_costo_en_al: "uuid,uuid,timestamp with time zone" }, `(select c.monto from retail.fn_bal_causas_mercaderia(${e("arr")}, ${e("hoy")}) c
  union all select s.cantidad from retail.fn_bal_stock_lineas(${e("arr - 1")}, null) s)`],
];
const CONTADOR = `
create function pg_temp.bal_contar(p_firma text) returns void language plpgsql as $f$
declare f record;
begin
  select p.proname as nombre, pg_get_function_arguments(p.oid) as args, pg_get_function_result(p.oid) as da, p.proretset as filas,
         (select string_agg('$' || i, ', ') from generate_series(1, p.pronargs) i) as con into f from pg_proc p where p.oid = p_firma::regprocedure;
  execute format('create temp sequence %I', f.nombre || '_n');
  execute format('grant usage on sequence %I to public', f.nombre || '_n');
  execute format('alter function %s rename to %I', p_firma, f.nombre || '_contada');
  execute format('create function retail.%I(%s) returns %s language plpgsql as $x$ begin perform nextval(%L); %s retail.%I(%s); end $x$', f.nombre, f.args, f.da, 'pg_temp.' || f.nombre || '_n',
                 case when f.filas then 'return query select * from' else 'return' end, f.nombre || '_contada', f.con);
end $f$;
`;
const CONTAR = (version) => `
select pg_temp.bal_fase(0);
select pg_temp.bal_soy('lider');
${CONTADAS.map(
  ([firmas, lectura]) => `savepoint contar;
${Object.entries(firmas).map(([n, args]) => `select pg_temp.bal_contar('retail.${n}(${args})');`).join("\n")}
select md5(string_agg(x::text, ',')) as _leido from ${lectura} x \\gset
${Object.keys(firmas).map((n) => `select 'VECES|${version}|${n}|' || (nextval('pg_temp.${n}_n') - 1);`).join("\n")}
rollback to savepoint contar;`,
).join("\n")}
`;

// ---- Los controles: cada pieza rota a propósito, y la lectura que tiene que notarlo ---------------------------------------------------------
const POR_RECIBIR = ["retail.fn_bal_por_recibir(date)", `select retail.fn_bal_por_recibir(${e("arr + 14")})`];
const STOCK = ["retail.fn_bal_stock_lineas(date,uuid[])", `select * from retail.fn_bal_stock_lineas(${e("arr - 1")}, null)`];
const CAUSAS = ["retail.fn_bal_causas_mercaderia(date,date)", `select * from retail.fn_bal_causas_mercaderia(${e("arr")}, ${e("hoy")})`];
const ENTERA = ["retail.fn_conciliacion_contable(date)", comprobacion(e("arr + 14"))];
const CONTROLES = [
  ["contando lo que llegó después del corte, lo que falta llegar SÍ sale distinto", POR_RECIBIR, "where m.compra_item_id is not null and m.tipo = 'entrada' and m.created_at < fin.t", "where m.compra_item_id is not null and m.tipo = 'entrada'"],
  ["y lo que llegó después con el comprobante completado, también", POR_RECIBIR, "where m.compra_item_id is null and m.tipo = 'entrada' and m.created_at < fin.t", "where m.compra_item_id is null and m.tipo = 'entrada'"],
  ["sin las prendas que llegaron dañadas, también", POR_RECIBIR, "(values (r.movimiento_id), (r.movimiento_danada_id)) e(", "(values (r.movimiento_id)) e("],
  ["contando dos veces una misma entrada, también", POR_RECIBIR, "\n            union\n", "\n            union all\n"],
  ["y contando por su recepción la que ya dice su línea, también", POR_RECIBIR, "where m.compra_item_id is null and m.tipo = 'entrada'", "where m.tipo = 'entrada'"],
  ["mirando solo de quién es la prenda y no de quién es el movimiento, la mercadería SÍ sale distinta", STOCK, "coalesce(m.empresa_id, p.empresa_id,", "coalesce(p.empresa_id,"],
  ["mirando solo el dueño sellado, también", STOCK, "coalesce(m.empresa_id, p.empresa_id,", "coalesce(m.empresa_id,"],
  ["y preguntando el dueño en sedes de una sola empresa, también", STOCK, "m.ubicacion_id in (select d.id from de_dos d)", "true"],
  ["mirando solo de quién es la prenda, las causas SÍ salen distintas", CAUSAS, "coalesce(m.empresa_id, p.empresa_id,", "coalesce(p.empresa_id,"],
  ["sin el costo sellado con la entrada, también", CAUSAS, "coalesce((select h.costo_unitario_nuevo from retail.costo_historial h where h.movimiento_id = m.id),", "coalesce(null::numeric,"],
  ["sin el costo propio del Taller, también", CAUSAS, "case when u.tipo = 'taller' then", "case when false then"],
  ["con el último costo por su fecha y no por su orden, también", CAUSAS, "h.created_at <= m.created_at order by h.orden desc limit 1),", "h.created_at <= m.created_at order by h.created_at desc, h.orden desc limit 1),"],
  ["sin el costo de antes de la primera compra, también", CAUSAS, "h.created_at > m.created_at order by h.orden asc limit 1)", "false order by h.orden asc limit 1)"],
  ["dejando fuera una salida que sí hay que explicar, también", CAUSAS, "coalesce(m.motivo, '') in ('venta', 'cambio', 'traslado_salida', 'reversion_produccion')", "coalesce(m.motivo, '') in ('venta', 'cambio', 'traslado_salida', 'reversion_produccion', 'correccion_recepcion')"],
  ["y dejando fuera también lo que entra con uno de esos motivos, también", CAUSAS, "and not (m.tipo = 'salida' and coalesce(m.motivo, '') in", "and not (coalesce(m.motivo, '') in"],
  ["leyendo el libro del dinero sin cortarlo en su fecha, la comprobación SÍ sale distinta", ["retail.fn_dinero_libro_al(date,retail.dinero_libro_armado)", ENTERA[1]], "from unnest((p_libro).filas) l where l.fecha <= p_hasta", "from unnest((p_libro).filas) l"],
  ["mirando lo que había al arrancar un día después, también", ENTERA, "retail.fn_bal_otro_camino_de(v_arr - 1, v_libro)", "retail.fn_bal_otro_camino_de(v_arr, v_libro)"],
  ["sin buscar las causas de una mercadería que no cuadra, también", ENTERA, "elsif r.clave = '201' and abs(v_dif) >= 0.005 then", "elsif r.clave = '201' and abs(v_dif) < 0.005 then"],
  ["con todo el IGV de compras como si fuera del Taller, también", ENTERA, "from compras c where c.origen = 'taller'", "from compras c"],
  ["y con lo que costaron los activos en vez de lo depreciado, también", ["retail.fn_bal_otro_camino_de(date,retail.dinero_libro_armado)", ENTERA[1]], "sum(a.depreciacion) from activos a", "sum(a.costo) from activos a"],
].map(([nombre, [firma, consulta], de, a]) => ({ nombre, firma, consulta, de, a }));
const romper = ({ firma, de, a }) => `do $romper$
declare v_def text := pg_get_functiondef('${firma}'::regprocedure);
begin
  if (length(v_def) - length(replace(v_def, $q$${de}$q$, ''))) <> length($q$${de}$q$) then
    raise exception 'El control no encuentra una vez el texto que rompe en ${firma}: actualiza comprobacion_de_balance_a_tiempo.mjs.';
  end if;
  insert into sanas (def) values (v_def);
  execute replace(v_def, $q$${de}$q$, $q$${a}$q$);
end $romper$;`;
// Vuelve la función al texto que tenía justo antes de romperla.
const ARREGLAR = "do $arreglar$ begin execute (select s.def from sanas s order by s.n desc limit 1); end $arreglar$;";
const LECTURAS = [...new Set(CONTROLES.map((c) => c.consulta))];
const tomarControl = (fase, clave, consulta) => `select pg_temp.bal_tomar('${fase}', '${clave}', 'lider', false, $s$${consulta}$s$);`;
const LOS_CONTROLES = [
  "select pg_temp.bal_fase(0);",
  ...LECTURAS.map((l, i) => tomarControl("sana", `lectura ${i}`, l)),
  ...CONTROLES.map((c, i) => `${romper(c)}\n${tomarControl("rota", `control ${i}`, c.consulta)}\n${ARREGLAR}`),
].join("\n");

// ---- La corrida -------------------------------------------------------------------------------------------------------------------------
const INTERNAS = ["fn_bal_dinero_de", "fn_bal_causas_dinero_de", "fn_bal_otro_camino_de", "fn_bal_dinero", "fn_bal_causas_dinero", "fn_bal_otro_camino", "fn_bal_por_recibir", "fn_bal_stock_lineas", "fn_bal_causas_mercaderia"];
const TODAS = [...INTERNAS, "fn_conciliacion_contable"].map((n) => `'${n}'`).join(", ");
const HUELLA = `(select md5(string_agg(p.oid::regprocedure::text || md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text, '-'), ',' order by p.oid::regprocedure::text)) from pg_proc p
  where p.pronamespace = 'retail'::regnamespace and p.proname in (${TODAS}, 'fn_dinero_libro_al'))`;
const MERCADERIA = ["venta_sin_prenda", "recepcion_sin_factura", "recibido_antes", "otras_entradas", "sobrantes_sin_asiento", "faltantes_sin_asiento", "otras_salidas", "costo_del_dia", "redondeo", "notas_credito", "subtotal_distinto", "cerradas_sin_recibir"];
const DINERO = ["sin_cuenta", "sin_clasificar", "no_es_gasto", "apartados", "ingreso_sin_origen", "primera_apertura", "devoluciones", "cuenta_nueva"];
const lista = (xs) => xs.map((x) => `'${x}'`).join(", ");
const GUION = `
set statement_timeout = '${TOPE}s';
set lock_timeout = '10s';
set jit = off; -- compilar cada lectura tarda más que leerla, y no cambia ninguna cifra
begin;
set local search_path = retail, public, extensions;
select 'ESTRUCTURA|aplicada|' || (to_regprocedure('retail.fn_bal_otro_camino_de(date,retail.dinero_libro_armado)') is not null);
select 'ESTRUCTURA|internas cerradas|' || (count(*) = ${INTERNAS.length} and not bool_or(p.prosecdef or has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute')))
  from pg_proc p where p.pronamespace = 'retail'::regnamespace and p.proname in (${lista(INTERNAS)});
select 'ESTRUCTURA|la de siempre|' || (count(*) = 1 and bool_and(p.prosecdef and has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute')))
  from pg_proc p where p.pronamespace = 'retail'::regnamespace and p.proname = 'fn_conciliacion_contable';
create temp table huella_nueva as select ${HUELLA} as h;
create temp table sanas (n serial, def text);
${ayudantes(CUENTAS)}
${escena({ t1, t2, taller, aliada }, CUENTAS.terminal, TAMANO, VARIANTE)}
${SITUACIONES}
${CONTADOR}
\\set fase nueva
${CASOS}
${CONTAR("nueva")}
${LOS_CONTROLES}
select 'ESTRUCTURA|tras los controles|' || ((select h from huella_nueva) = ${HUELLA});
-- Que la escena ejercita cada cuenta y cada causa, y que cada situación es la que dice ser.
select pg_temp.bal_soy('lider');
${[0, 1, 2]
  .map(
    (f) => `select pg_temp.bal_fase(${f});
create temp table vista_${f} as select x.* from retail.fn_conciliacion_contable(null) x;`,
  )
  .join("\n")}
select 'ESCENA|descuadres|' || (count(*) filter (where v.orden between 10 and 50 and v.estado = 'no_cuadra') = 12 and count(*) filter (where v.clave = '4011' and v.estado = 'revisar') = 1) from vista_0 v;
select 'ESCENA|causas de mercadería|' || (count(distinct c ->> 'clave') filter (where c ->> 'clave' in (${lista(MERCADERIA)})) = ${MERCADERIA.length}) from vista_0 v, jsonb_array_elements(v.causas) c where v.clave = '201';
select 'ESCENA|causas del dinero|' || (count(distinct c ->> 'clave') filter (where c ->> 'clave' in (${lista(DINERO)})) = ${DINERO.length}) from vista_0 v, jsonb_array_elements(v.causas) c where v.orden between 10 and 13;
select 'ESCENA|IGV del Taller|' || (count(*) = 1) from vista_0 v, jsonb_array_elements(v.causas) c where v.clave = '4011' and c ->> 'clave' = 'igv_taller';
select 'ESCENA|todas cuadran|' || (count(*) filter (where v.orden between 10 and 50 and v.estado = 'ok' and v.causas = '[]') = 12 and count(*) filter (where v.clave = 'arranque' and v.estado = 'ok') = 1) from vista_1 v;
select 'ESCENA|queda en nota|' || (count(*) filter (where v.clave in ('101', '104', '105', '201') and v.estado = 'nota') >= 2 and count(*) filter (where v.clave = '201' and v.estado = 'nota') = 1) from vista_2 v;
select 'DETALLE|' || string_agg(v.clave || ':' || v.estado, ' ' order by v.orden) from (select * from vista_0 union all select * from vista_1 union all select * from vista_2) v;
${DESHACER_COMPROBACION}
select 'ESTRUCTURA|deshecha|' || (to_regprocedure('retail.fn_bal_otro_camino_de(date,retail.dinero_libro_armado)') is null);
\\set fase vieja
${CASOS}
${CONTAR("vieja")}
${REHACER_COMPROBACION}
select 'ESTRUCTURA|rehecha|' || ((select h from huella_nueva) = ${HUELLA});
select 'CASO|' || n.caso || '|' || n.quien || '|' || (n.huella = v.huella) || '|' || n.filas || '|' || left(n.huella, 70) || '|' || left(v.huella, 70)
  from huellas n join huellas v on v.fase = 'vieja' and v.caso = n.caso and v.quien = n.quien where n.fase = 'nueva' order by n.caso, n.quien;
select 'CONTROL|' || r.caso || '|' || (r.huella <> s.huella) || '|' || r.filas || '|' || left(r.huella, 70)
  from (values ${CONTROLES.map((c, i) => `('control ${i}', 'lectura ${LECTURAS.indexOf(c.consulta)}')`).join(", ")}) k(control, lectura)
  join huellas r on r.fase = 'rota' and r.caso = k.control join huellas s on s.fase = 'sana' and s.caso = k.lectura;
select 'TIEMPO|' || h.fase || '|' || round(max(h.ms)) from huellas h where h.caso = '${FASES[0]} · COMPROBACIÓN hoy' and h.fase in ('nueva', 'vieja') group by h.fase;
rollback;
`;

let salida;
try {
  salida = psql(GUION);
} catch (err) {
  console.error(`✗ La corrida se cortó en «${BASE}»:\n${String(err.stderr ?? err.message).split("\n").filter((l) => !/NOTICE/.test(l)).join("\n").slice(0, 3000)}`);
  process.exit(1);
}
const lineas = salida.split("\n").filter((l) => /^(ESCENA|ESTRUCTURA|CASO|VECES|CONTROL|DETALLE|TIEMPO)\|/.test(l)).map((l) => l.split("|"));
const de = (tipo) => lineas.filter((l) => l[0] === tipo);
const dice = (tipo, clave) => de(tipo).find((l) => l[1] === clave)?.[2] === "true";

console.log(`La comprobación del Balance a tiempo (20261224194000) · base: ${BASE}\n`);
esperar("la migración está aplicada", dice("ESTRUCTURA", "aplicada"), "Aplícala antes: sin ella se compararía la función consigo misma.");
esperar(`las ${INTERNAS.length} de uso interno están cerradas para la API`, dice("ESTRUCTURA", "internas cerradas"));
esperar("la comprobación sigue abierta solo a quien tiene sesión", dice("ESTRUCTURA", "la de siempre"));
for (const [clave, nombre] of [
  ["descuadres", "la escena descuadra las doce cuentas y el IGV"],
  ["causas de mercadería", `y toca las ${MERCADERIA.length} causas de la mercadería`],
  ["causas del dinero", `y las ${DINERO.length} del dinero`],
  ["IGV del Taller", "y el IGV de las facturas del Taller"],
  ["todas cuadran", "con el arranque corregido, las doce cuentas cuadran y no muestran causas"],
  ["queda en nota", "y con lo que se acepta, la mercadería y el dinero quedan en nota"],
])
  esperar(nombre, dice("ESCENA", clave), JSON.stringify(de("DETALLE")));

const comparaciones = de("CASO").map(([, c, quien, igual, filas, nueva, vieja]) => ({ caso: c, quien, igual: igual === "true", filas: Number(filas), nueva, vieja }));
for (const [clave, nombre] of [
  ["COMPROBACIÓN ", "la comprobación entera"],
  ["PIEZA ", "las piezas que cambiaron"],
  ["OTRA ", "las demás lecturas que las usan"],
]) {
  const suyos = comparaciones.filter((c) => c.caso.includes(` · ${clave}`));
  const malos = suyos.filter((c) => !c.igual);
  const conFilas = suyos.filter((c) => c.filas > 0).length;
  esperar(
    `${nombre}: ${suyos.length} comparaciones, igual que antes (${conFilas} con filas, ${suyos.filter((c) => c.filas < 0).length} con el mismo error)`,
    conFilas > 0 && malos.length === 0,
    malos.slice(0, 8).map((c) => `${c.caso} [${c.quien}]: ${c.nueva} ≠ ${c.vieja}`).join("\n    "),
  );
}
esperar("ningún caso quedó sin su pareja", comparaciones.length === COMPARACIONES, `${comparaciones.length} de ${COMPARACIONES}`);
const conError = comparaciones.filter((c) => c.filas < 0);
esperar("los únicos errores son los de quien no puede verla", conError.length > 0 && conError.every((c) => c.quien !== "lider" && c.nueva.startsWith("ERROR 42501")), conError.map((c) => `${c.caso} [${c.quien}]: ${c.nueva}`).join("\n    "));

const veces = (version, n) => Number(de("VECES").find((l) => l[1] === version && l[2] === n)?.[3]);
const contado = JSON.stringify(de("VECES").map((l) => l.slice(1).join(" ")));
esperar("el libro del dinero se arma una vez (antes, tres)", veces("nueva", "fn_dinero_libro") === 1 && veces("vieja", "fn_dinero_libro") === 3, contado);
esperar("los activos se leen una vez por fecha (antes, dos)", veces("nueva", "fn_bal_activos") === 2 && veces("vieja", "fn_bal_activos") === 4, contado);
esperar("el IGV de las compras se lee una vez (antes, dos)", veces("nueva", "fn_impuestos_compras") === 1 && veces("vieja", "fn_impuestos_compras") === 2, contado);
for (const [n, que] of [["fn_dueno_del_movimiento", "de quién es"], ["fn_costo_en_al", "cuánto costaba"]])
  esperar(`${que} cada movimiento ya no se pregunta fila por fila (antes, ${veces("vieja", n)} veces; ahora, ${veces("nueva", n)})`, veces("nueva", n) * 10 < veces("vieja", n) && veces("vieja", n) > 300, contado);

const controles = new Map(de("CONTROL").map(([, c, distinta, filas, huella]) => [c, { distinta: distinta === "true", filas: Number(filas), huella }]));
CONTROLES.forEach(({ nombre }, i) => {
  const c = controles.get(`control ${i}`);
  esperar(`CONTROL · ${nombre}`, c?.distinta === true && c.filas > 0, JSON.stringify(c));
});
esperar("la versión de antes se pudo armar, y al rehacerla queda al byte como la dejó la migración", dice("ESTRUCTURA", "deshecha") && dice("ESTRUCTURA", "rehecha") && dice("ESTRUCTURA", "tras los controles"));
esperar("el candado de la migración cuida las siete funciones", Object.keys(md5DeAntes()).length === 7);

const ms = (version) => de("TIEMPO").find((l) => l[1] === version)?.[2];
console.log(`\n${casos - fallas} de ${casos} · ${comparaciones.length} comparaciones · en esta escena, la comprobación de hoy tardó ${ms("nueva")} ms (antes, ${ms("vieja")}) · base: ${BASE}`);
process.exit(fallas ? 1 : 0);
