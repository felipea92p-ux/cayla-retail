#!/usr/bin/env node
/**
 * Toda función que llama un trabajo programado la puede ejecutar la llave de servicio, contra el Postgres LOCAL.
 *
 * POR QUÉ EXISTE. `/api/empresas/bajas` falló cada madrugada con `permission denied for function fn_aplicar_bajas_de_aliadas`: su migración le
 * quitó el permiso a todos y no se lo dio a `service_role`, el rol con que entra un cron (20261224170000). En `retail` una función nueva no
 * nace con ese permiso (0005 solo lo dejó por defecto para `authenticated`), y las pruebas no lo veían porque llaman como `postgres`, que es
 * el dueño y siempre puede.
 *
 * QUÉ PROMETE. Para cada ruta de `RUTAS_DE_CRON` (`apps/web/lib/rutas-cron.ts`):
 *   (a) está en `LLAMADAS`, con las funciones que llama. Una ruta nueva sin declarar sale roja, con la línea que hay que agregar;
 *   (b) la lista dice lo mismo que el código: se lee desde el `GET` de la ruta, siguiendo solo lo que ese `GET` alcanza
 *       (`_llamadas_de_cron.mjs`). Una llamada nueva sin declarar, o una declarada que ya no está, sale roja;
 *   (c) cada función existe en `retail` y `service_role` puede ejecutarla, en todas sus firmas. Si no, sale roja con la ruta y la función.
 *
 * POR QUÉ UNA LISTA, SI EL CÓDIGO SE LEE SOLO. Porque un lector que un día deja de ver una llamada no avisa: con la lista, sale roja. Y porque
 * la llave de servicio salta las reglas de fila: lo que un cron hace con ella se ve en el PR.
 *
 * LO QUE NO VE. (1) Un nombre que llega de los datos y no está escrito en el código (el que se arma con una plantilla sí sale rojo). (2) Lo que
 * pasa adentro: una función `security definer` corre como su dueño y puede todo; en una `security invoker`, `service_role` necesitaría además
 * permiso sobre lo que ella llama (hoy todas las de la lista son `security definer`). (3) Producción: corre sobre las migraciones del repo.
 *
 * CONTROL. Le quita el permiso a una función dentro de una transacción con ROLLBACK y exige que la MISMA comparación la nombre con su ruta.
 *
 * USO
 *   pnpm pruebas:permisos-de-los-cron     → necesita el stack local (`npx supabase start`)
 *   … --base <otra>                       → sobre otra base del mismo contenedor · RETAIL_CONTENEDOR_PG=<otro contenedor>
 */
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { RUTAS_DE_CRON } from "../../apps/web/lib/rutas-cron.ts";
import { lectorDeLlamadas } from "./_llamadas_de_cron.mjs";

const CONTENEDOR = process.env.RETAIL_CONTENEDOR_PG ?? "supabase_db_cayla-retail";
const BASE = process.argv.includes("--base") ? process.argv[process.argv.indexOf("--base") + 1] : "postgres";
const WEB = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "apps", "web");
const ESTE_ARCHIVO = "scripts/pruebas/permisos_de_los_cron.mjs";

/** Las funciones de `retail` que cada cron llama con la llave de servicio. */
const LLAMADAS = {
  "/api/lucode/reintentar": [
    "actualizar_transmision_comprobante", "actualizar_transmision_guia", "fn_confirmar_baja_sunat", "fn_emitir_notas_de_cambios_pendientes",
    "fn_marcar_reintento_transmision", "fn_tomar_comprobantes_para_consultar", "fn_tomar_comprobantes_para_reintento",
  ],
  "/api/club/conservacion": ["fn_club_anonimizar_inactivas"],
  "/api/inventario/frescura-vara-cayla": ["fn_frescura_sede", "guardar_frescura_vara_cayla"],
  "/api/inventario/espacio-piso": ["fn_registrar_espacio_piso"],
  "/api/pedidos-web/cerrar-vencidos": ["fn_cerrar_pedidos_web_sin_confirmar"],
  "/api/pedidos-web/avisar": ["fn_pedidos_web_push_marcar_enviado", "fn_pedidos_web_push_quitar_aparato", "fn_pedidos_web_push_reclamar"],
  "/api/apartados/vencer": ["fn_vencer_apartados_de_todas"],
  "/api/empresas/bajas": ["fn_aplicar_bajas_de_aliadas"],
  "/api/asistente/informe": ["fn_asistente_datos_informe", "fn_asistente_gasto_del_mes", "fn_asistente_informes", "guardar_informe_asistente"],
  "/api/sire/propuesta": ["guardar_propuesta_sire_api"],
  "/api/salud/invariantes": ["fn_correr_invariante", "fn_correr_invariantes", "fn_invariantes_abrir_ronda", "fn_invariantes_cerrar_ronda"],
  "/api/salud/rendimiento": ["fn_foto_rendimiento", "fn_invariantes_estado"],
  "/api/finanzas/foto-diario": ["rehacer_fotos_diario"],
  "/api/finanzas/foto-diario/todas": ["rehacer_fotos_diario"],
  "/api/fotos/medir-recortes": ["anotar_medida_ia", "recortes_sin_medida_ia"],
};

// ============================== La base ==============================
/** Todas las funciones de `retail` (menos los disparadores, que nadie llama por nombre): nombre → [{ firma, puede }]. `antes` corre primero,
 *  en la misma transacción, que siempre termina en ROLLBACK. */
function permisosDeLaBase(antes = "") {
  const sql = `begin;
${antes}
select p.proname || '|' || (p.oid::regprocedure)::text || '|' || has_function_privilege('service_role', p.oid, 'execute')
  from pg_proc p
 where p.pronamespace = 'retail'::regnamespace and p.prokind = 'f' and p.prorettype <> 'trigger'::regtype
 order by 1;
rollback;`;
  const salida = execFileSync("docker", ["exec", "-i", CONTENEDOR, "psql", "-q", "-U", "postgres", "-d", BASE, "-v", "ON_ERROR_STOP=1", "-At", "-f", "-"], {
    input: sql, encoding: "utf8", maxBuffer: 1 << 26,
  });
  const permisos = new Map();
  for (const linea of salida.split("\n").filter(Boolean)) {
    const [nombre, firma, puede] = linea.split("|");
    permisos.set(nombre, [...(permisos.get(nombre) ?? []), { firma, puede: puede === "true" }]);
  }
  return permisos;
}

// ============================== La comparación (la misma para la prueba y sus controles) ==============================
const lista = (nombres) => nombres.map((n) => `"${n}"`).join(", ");

/** Lo que está mal, una frase por problema; vacío si todo está bien. */
function problemas({ rutas, declaradas, leer, permisos }) {
  const mal = [];
  for (const ruta of Object.keys(declaradas)) if (!rutas.includes(ruta)) mal.push(`${ruta}: está en LLAMADAS y ya no es un cron. Quítala.`);
  for (const ruta of rutas) {
    const leido = leer(ruta);
    if (!leido) {
      mal.push(`${ruta}: no encontré su \`GET\` en app${ruta}/route.ts.`);
      continue;
    }
    for (const i of leido.ilegibles) mal.push(`${ruta}: ${i} arma el nombre al correr y no se puede revisar. Escribe el nombre entero.`);
    const llama = [...new Set([...leido.deRpc, ...leido.textos.filter((t) => t.startsWith("fn_") || permisos.has(t))])].sort();
    const escritas = new Set([...leido.deRpc, ...leido.textos]);
    const suyas = declaradas[ruta];
    if (!suyas) mal.push(`${ruta}: cron sin declarar. Agrega a LLAMADAS de ${ESTE_ARCHIVO}:  "${ruta}": [${lista(llama)}],`);
    else {
      const faltan = llama.filter((f) => !suyas.includes(f));
      const sobran = suyas.filter((f) => !escritas.has(f));
      if (faltan.length) mal.push(`${ruta}: el código llama a ${lista(faltan)} y LLAMADAS no lo dice. Agrégala en ${ESTE_ARCHIVO}.`);
      if (sobran.length) mal.push(`${ruta}: LLAMADAS dice ${lista(sobran)} y el código ya no la llama. Quítala de ${ESTE_ARCHIVO}.`);
    }
    for (const f of new Set([...(suyas ?? []), ...llama])) {
      const firmas = permisos.get(f);
      if (!firmas) mal.push(`${ruta}: ${f} no existe en \`retail\`.`);
      for (const { firma } of (firmas ?? []).filter((x) => !x.puede)) {
        mal.push(`${ruta}: \`service_role\` no puede ejecutar ${firma}; el cron fallaría con «permission denied». En su migración: grant execute on function ${firma} to service_role;`);
      }
    }
  }
  return mal;
}

// ============================== Las pruebas ==============================
let casos = 0, rojos = 0;
function esperar(que, bien, detalle = []) {
  casos++;
  if (!bien) rojos++;
  console.log(`${bien ? "✓" : "✗"} ${que}`);
  if (!bien) for (const d of detalle) console.log(`    ${d}`);
}

const lector = lectorDeLlamadas(WEB);
const leidas = new Map(RUTAS_DE_CRON.map((ruta) => [ruta, lector(join(WEB, "app", ruta, "route.ts"))]));
const real = { rutas: [...RUTAS_DE_CRON], declaradas: LLAMADAS, leer: (ruta) => leidas.get(ruta), permisos: permisosDeLaBase() };

const hoy = problemas(real);
const funciones = new Set(Object.values(LLAMADAS).flat());
esperar(`las ${RUTAS_DE_CRON.length} rutas de cron llaman a ${funciones.size} funciones, y \`service_role\` puede ejecutarlas todas`, hoy.length === 0, hoy);

/** Un control pasa si el cambio agrega exactamente esos problemas a los de hoy: uno por cada lista de trozos que tiene que traer. */
function control(que, cambio, esperados) {
  const nuevos = problemas({ ...real, ...cambio }).filter((p) => !hoy.includes(p));
  const bien = nuevos.length === esperados.length && esperados.every((trozos) => nuevos.some((p) => trozos.every((t) => p.includes(t))));
  esperar(`CONTROL: ${que}`, bien, [`se esperaba: ${esperados.map((t) => t.join(" + ")).join(" · ")}`, ...(nuevos.length ? nuevos.map((p) => `salió: ${p}`) : ["no salió nada"])]);
}
/** Deja la función sin permiso para la llave de servicio, también el que le llegaría por PUBLIC. */
const sinPermiso = (firma) => ({ permisos: permisosDeLaBase(`revoke execute on function ${firma} from public, service_role;`) });

control("sin el permiso, sale roja con su ruta y su función (la que está escrita en la ruta)", sinPermiso("retail.fn_club_anonimizar_inactivas()"),
  [["/api/club/conservacion", "service_role", "fn_club_anonimizar_inactivas()"]]);
control("…la que llaman dos rutas desde una librería, con las dos", sinPermiso("retail.rehacer_fotos_diario(boolean)"),
  [["/api/finanzas/foto-diario:", "rehacer_fotos_diario(boolean)"], ["/api/finanzas/foto-diario/todas:", "rehacer_fotos_diario(boolean)"]]);
control("…y la que viaja como argumento", sinPermiso("retail.fn_invariantes_abrir_ronda()"), [["/api/salud/invariantes", "fn_invariantes_abrir_ronda()"]]);
esperar("CONTROL: el ROLLBACK devolvió los permisos", JSON.stringify([...permisosDeLaBase()]) === JSON.stringify([...real.permisos]));

const { "/api/club/conservacion": _una, ...sinUna } = LLAMADAS;
control("un cron sin declarar sale rojo y dice qué agregar", { declaradas: sinUna }, [["/api/club/conservacion", "sin declarar", "fn_club_anonimizar_inactivas"]]);
control("una llamada que la lista no dice", { declaradas: { ...LLAMADAS, "/api/salud/rendimiento": ["fn_foto_rendimiento"] } },
  [["/api/salud/rendimiento", "el código llama", "fn_invariantes_estado"]]);
control("una declarada que el código ya no llama", { declaradas: { ...LLAMADAS, "/api/apartados/vencer": ["fn_vencer_apartados_de_todas", "rehacer_fotos_diario"] } },
  [["/api/apartados/vencer", "ya no la llama", "rehacer_fotos_diario"]]);
control("una función que la base no tiene", { permisos: new Map([...real.permisos].filter(([n]) => n !== "guardar_propuesta_sire_api")) },
  [["/api/sire/propuesta", "no existe", "guardar_propuesta_sire_api"]]);

// El lector, con una ruta inventada: qué sigue y qué no.
const INVENTADA = {
  "/w/app/api/x/route.ts": `
    import { deLaLibreria } from "@/lib/libreria";
    import { reexportada } from "@/lib/puente";
    import type { SoloTipo } from "@/lib/solo-tipo";
    const CONSTANTE = "por_constante";
    // supabase.rpc("en_un_comentario")
    export async function GET() {
      await supabase.rpc("en_la_ruta" as never);
      await supabase.rpc(CONSTANTE);
      await supabase.rpc(si ? "rama_uno" : "rama_dos");
      await deLaLibreria((nombre) => supabase.rpc(nombre));
      await reexportada();
      const { perezosa } = await import("@/lib/perezosa");
      await supabase.rpc(\`fn_\${cual}\`);
    }
    export async function POST() { await supabase.rpc("solo_del_post"); }`,
  "/w/lib/libreria.ts": `export async function deLaLibreria(llamar) { return ayudante(llamar); }
    const ayudante = (llamar) => llamar("como_argumento", {});
    export const otra = () => supabase.rpc("de_otra_funcion");`,
  "/w/lib/puente.ts": `export { original as reexportada } from "./original";`,
  "/w/lib/original.ts": `export function original() { return supabase.rpc("tras_el_puente"); }`,
  "/w/lib/perezosa.ts": `export const perezosa = () => supabase.rpc("con_import_perezoso");`,
  "/w/lib/solo-tipo.ts": `export type SoloTipo = "un_tipo"; export const x = () => supabase.rpc("de_un_tipo");`,
};
const inventada = lectorDeLlamadas("/w", (ruta) => INVENTADA[ruta] ?? null)("/w/app/api/x/route.ts");
const vistas = [...new Set([...inventada.deRpc, ...inventada.textos])].sort();
const DEBE_VER = ["como_argumento", "con_import_perezoso", "en_la_ruta", "por_constante", "rama_dos", "rama_uno", "tras_el_puente"];
esperar("CONTROL: el lector sigue lo que el GET alcanza (librería, argumento, constante, puente, import perezoso) y no el POST, un comentario, un tipo ni lo demás del archivo",
  JSON.stringify(vistas) === JSON.stringify(DEBE_VER) && inventada.ilegibles.length === 1,
  [`se esperaba: ${DEBE_VER.join(", ")}`, `leyó: ${vistas.join(", ")}`, `ilegibles: ${inventada.ilegibles.join(" · ") || "ninguno"} (se esperaba uno, la plantilla)`]);

console.log(`\n${casos - rojos} de ${casos}`);
process.exit(rojos ? 1 : 0);
