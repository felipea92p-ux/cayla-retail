import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { isAuthRetryableFetchError } from "@supabase/supabase-js";
import { direccionDeSinBase, esFalloDeLaBase } from "@/lib/base-caida-reglas";
import type { Permiso } from "@/lib/menu";
import {
  accionesDeCompra,
  leerModulos,
  modulosDeHoy,
  permisosDeModulos,
  TIPOS_TERMINAL_LEGADO,
  type AccionesDeCompra,
  type ClaveModulo,
  type ModuloDeCuenta,
  type TipoTerminalLegado,
  veCostoDePrenda,
  veEstadosFinancierosDeTodo,
  veFinanzasDeTodo,
} from "@/lib/modulos";
import { respuestasDeLaSesion, type RespuestasDeIdentidad } from "@/lib/mi-sesion-reglas";
import { sedesSinPuerta } from "@/lib/vocabularios-copia";
import { funcionaEnVistaGlobal, modulosEnLaVista, NOMBRE_VISTA_GLOBAL, RUTA_ELEGIR_SEDE, VALOR_VISTA_GLOBAL, type Vista } from "@/lib/vista-global";

// Integración con Dynamic (2026-09-12): retail ya no tiene su propia
// tabla `personas` — Dynamic es dueño de esa identidad (rol, estado,
// sede) y retail solo la interpreta, vía `fn_persona_actual_resumen()`
// (supabase/migrations/0009_integracion_dynamic.sql). Una sola RPC en
// vez de una consulta cruzada de schema: retail no necesita ver las 37
// columnas de RRHH/planilla de `public.personas`, solo nombre/rol/sede.
export type PersonaActualV2 = {
  /** El nombre de la persona o, si la sesión es de una terminal (ADR-0162), el del APARATO («Terminal Ventas TRU»). */
  nombre: string;
  rol: "lider" | "integrante";
  ubicacionId: string;
  /** La sede donde TRABAJA la persona (su sede de partida, `fn_persona_actual_resumen`), aunque un líder esté mirando otra
   *  con el selector. Decide los avisos que son «de los líderes de esa sede» (ADR-0328 act. 17, decisión del 2026-10-04: el
   *  de 48 h sin respuesta va a los líderes de las DOS sedes del pedido, no a cualquier líder que se pare en una). */
  sedePropiaId: string;
  ubicacionEtiqueta: string;
  /** Producción (2026-09-15): `taller` deja de aplastarse a "tienda" — es el
   *  tipo que decide si la persona ve el módulo del Taller sin ser líder. */
  ubicacionTipo: "tienda" | "almacen" | "taller";
  /** Si puede usar el selector de ubicación del AppShell (Fase 2). Hoy es
   *  lo mismo que `rol === "lider"`, pero se guarda aparte para no atar el
   *  AppShell a esa igualdad — el día que "control total temporal"
   *  (0012_control_total_temporal.sql) se revierta, esto puede volver a
   *  distinguirse sin tocar el componente. */
  puedeCambiarUbicacion: boolean;
  /** ADR-0275: ¿está mirando CAYLA Global (toda la empresa) en vez de una sede? En «global», `ubicacionId`,
   *  `ubicacionTipo` y `personaId` siguen siendo los de la sede donde trabaja (nada que dependa de ellos se rompe), pero
   *  `ubicacionEtiqueta` dice «CAYLA Global» y `modulos` trae solo los que funcionan en esa vista: las pantallas de
   *  operación no están (el menú no las muestra y `exigirModulo` manda a elegir sede). */
  vista: Vista;
  /** ¿Puede elegir «CAYLA Global» en el selector? Quien ve el módulo `cayla_global` (al nacer, solo el Admin). */
  puedeVerGlobal: boolean;
  /** ¿Esta sesión es la de una TERMINAL (un aparato)? ES EL DATO que dice «esto es un aparato, no alguien»: desde el
   *  ADR-0162 una terminal es una cuenta de Auth SIN persona (`retail.terminales`), fija a una tienda y nunca líder. Con
   *  él, el pie del menú muestra el aparato y no una persona, «Mi perfil» no se ofrece (no hay perfil de RRHH que mostrar)
   *  y, si su rol ve el Punto de venta, aterriza en `/vender`. Ya NO tiene tipo (20260923040000): lo que ve y hace lo
   *  decide su ROL (`modulos`), igual que a una persona. Lo que hace lo FIRMA el responsable elegido (ADR-0161). */
  terminal: boolean;
  /** La persona de la sesión (`public.personas.id`), o `null` si es una terminal o la base no la pudo decir. Con ella el
   *  combo «Responsable» viene ya elegido con quien inició sesión (salvo en el Punto de venta): una terminal no tiene a
   *  quién proponer y sigue viniendo vacía. Sale de `fn_actor_persona_id(false)`, que para una persona devuelve su id. */
  personaId: string | null;
  /** ¿La sesión es de un ADMIN (ADR-0178, `fn_es_admin()`)? El Admin firma a su nombre sin marcar asistencia
   *  (20260924171300): en vez del combo «Responsable», la pantalla le dice que no necesita autorización. */
  esAdmin: boolean;
  /** ADR-0454 (temporal, hasta integrar Lima con Dynamic): si la sesión es una terminal con firma de respaldo
   *  (`terminales.firma_respaldo_id`: hoy Caja Lima y Almacén Lima), la persona a cuyo nombre firma SIEMPRE. Esa terminal no
   *  pide el combo «Responsable» en ningún módulo. `null` en una persona y en una terminal sin respaldo (pide responsable, como
   *  siempre). No da poderes: los permisos son de la cuenta. */
  firmaRespaldo: { personaId: string; nombre: string } | null;
  /** Lo que puede hacer además de operar su tienda, resuelto UNA vez desde sus módulos (`permisosDeModulos`).
   *  Las pantallas y los botones preguntan por un permiso (`puede`), no por «¿es líder?». */
  permisos: readonly Permiso[];
  /** Los módulos que ve esta cuenta según su ROL (ADR-0161 B2, `fn_mis_modulos()`): de acá salen el menú, `permisos` y
   *  la puerta `exigirModulo`. Si la base aún no tiene la función, son los de hoy (`modulosDeHoy`): nada cambia.
   *  Ya filtrados por la vista (ADR-0275, `modulosEnLaVista`): lo que la cuenta usa AHORA, parada donde está. */
  modulos: readonly ModuloDeCuenta[];
  // `tiendasCompra` (ADR-0184, `fn_compras_ubicaciones()`) se fue con ADR-0387 y su decisión 45 (Felipe 2026-10-12): quien tiene
  // un módulo de plata de Compras ve todas las tiendas y paga a nombre de la empresa, en Compras y en Finanzas, así que ninguna
  // pantalla pregunta ya «con qué tienda pagas» ni la pide (era una RPC y una lectura más en cada carga de quien no es líder).
  /** A qué módulo aterriza esta cuenta al abrir `/` (20260925220000): lo que su rol eligió, o `null` sin preferencia
   *  (la web calcula la primera pantalla que ve, `aterrizajeDe` en `lib/menu.ts`). `null` también si la base todavía
   *  no tiene `fn_mi_pantalla_principal()`: nada cambia, sigue como hoy. Ausente para una terminal (no participa). */
  pantallaPrincipal: string | null;
};

// Mismo nombre que en app/actions/ubicacion.ts — no se comparte como
// constante porque ese archivo es "use server" y solo puede exportar
// funciones (mismo patrón que ya usaba V1 con COOKIE_SEDE).
const COOKIE_UBICACION = "cayla_ubicacion_activa";

// `ubicaciones.tipo` tiene check ('tienda','almacen','taller'); cualquier otra
// cosa (null de una RPC vieja) se lee como tienda, el caso más restrictivo.
function tipoUbicacion(tipo: string | null | undefined): PersonaActualV2["ubicacionTipo"] {
  return tipo === "almacen" || tipo === "taller" ? tipo : "tienda";
}

/** Trae la persona actual, resuelta contra Dynamic. Sin persona activa ahí
 *  (o sin ubicación de retail enlazada a su sede), no puede usar la app
 *  todavía — se manda a /login con el mismo mensaje de siempre.
 *
 *  Una TERMINAL (ADR-0162) no tiene persona, pero `fn_persona_actual_resumen()` le devuelve igual su fila (nombre del
 *  aparato, nunca líder, su tienda) y `fn_mi_terminal()` su nombre (antes, su tipo): por eso entra por el mismo camino.
 *  Solo cuando NO hay fila se mira si es una terminal desactivada, para decírselo con su propio mensaje. */
export const requirePersonaActualV2 = cache(async (): Promise<PersonaActualV2> => {
  const supabase = await createClient();

  const { data: claims, error: errorDeSesion } = await supabase.auth.getClaims();
  // «No pude comprobar la sesión» no es «no hay sesión»: si el access token venció y renovarlo falló porque el servicio de Auth no
  // respondió, la persona sigue con su sesión abierta y se queda esperando aquí, no se la manda a escribir su contraseña (ADR-0450).
  if (!claims?.claims?.sub) {
    redirect(errorDeSesion && isAuthRetryableFetchError(errorDeSesion) ? await direccionSinBase() : "/login");
  }

  // Las seis respuestas de identidad, en un solo viaje (`fn_mi_sesion`, ADR-0657) o, si esa función aún no está, en las seis de siempre.
  const {
    resumen: { data, error, status: estadoDelResumen },
    terminal: { data: miTerminal, error: errorTerminal },
    modulos: { data: filasModulos, error: errorModulos },
    personaId: { data: miPersonaId, error: errorPersonaId },
    esAdmin: { data: soyAdmin },
    pantalla: { data: pantallaPrincipal, error: errorPantallaPrincipal },
  } = await leerIdentidad(supabase);

  // Un error de la base NO es «sin acceso» (2026-10-17: la base se cayó y a todos los mandó al login con «pide a un Líder que te dé de
  // alta»). Solo una respuesta de la base sin fila dice que la cuenta no entra; si la base no respondió, se espera (ADR-0450).
  if (error && esFalloDeLaBase({ error, status: estadoDelResumen })) redirect(await direccionSinBase());
  if (error || !data || !data.ubicacion_id) {
    redirect(`/login?error=${await motivoSinAcceso(supabase, claims.claims.sub)}`);
  }

  const textoTerminal = !errorTerminal && typeof miTerminal === "string" ? miTerminal.trim() : "";
  const terminal = textoTerminal !== "";
  // Sin `fn_mi_persona_id` todavía en esa base (PGRST202): la lectura de antes, para que la persona no pierda su propuesta en el combo.
  const personaPropia =
    errorPersonaId?.code === "PGRST202" ? await supabase.rpc("fn_actor_persona_id", { p_de_tienda: false }) : { data: miPersonaId, error: errorPersonaId };
  const rol = data.es_lider ? "lider" : "integrante";
  const firmaRespaldo = terminal ? await leerFirmaRespaldo(supabase) : null;
  const deLaBase = !errorModulos && Array.isArray(filasModulos);
  // Sin `fn_mis_modulos()` (base anterior a los roles): una terminal ve lo de su tipo viejo, si la base aún lo devuelve.
  const legado = (TIPOS_TERMINAL_LEGADO as readonly string[]).includes(textoTerminal) ? (textoTerminal as TipoTerminalLegado) : null;
  const modulosDeLaCuenta = deLaBase ? leerModulos(filasModulos) : modulosDeHoy(rol, terminal ? { legado } : null);
  // ADR-0275: CAYLA Global es un módulo como cualquiera, pero no una pantalla de sede: decide si el selector la ofrece.
  const puedeVerGlobal = !terminal && modulosDeLaCuenta.some((m) => m.clave === "cayla_global");

  let ubicacionId = data.ubicacion_id;
  let ubicacionEtiqueta = data.ubicacion_nombre ?? "";
  let ubicacionTipo: PersonaActualV2["ubicacionTipo"] = tipoUbicacion(data.ubicacion_tipo);

  // Selector de ubicación (Fase 2, pendiente desde app/(app)/layout.tsx):
  // la cookie solo cambia la PERSPECTIVA de la app — el permiso real de
  // cada operación lo vuelve a validar el servidor en cada RPC
  // (fn_puede_operar_ubicacion), esto nunca es la única puerta. Mismo
  // mecanismo que V1 (lib/persona.ts, cookie cayla_sede_activa).
  //
  // ADR-0275: la misma cookie guarda «global» cuando se eligió CAYLA Global. Vale solo si la cuenta HOY ve el módulo: si
  // se le quitó, vuelve sola a su sede (sin error: la cookie vieja solo deja de valer).
  const activa = (await cookies()).get(COOKIE_UBICACION)?.value;
  const vista: Vista = activa === VALOR_VISTA_GLOBAL && puedeVerGlobal ? "global" : "sede";
  if (vista === "global") {
    ubicacionEtiqueta = NOMBRE_VISTA_GLOBAL;
  } else if (data.es_lider) {
    if (activa && activa !== ubicacionId && activa !== VALOR_VISTA_GLOBAL) {
      // La sede elegida sale del vocabulario de sedes guardado (ADR-0765), no de una consulta más en cada pantalla. Aquí la cuenta ya
      // pasó la puerta (tiene fila y es líder), así que lee la copia directo. Si no se puede leer, queda parada en su sede, como antes.
      // relleno-a-proposito: sin la lista de sedes la cuenta queda parada en su propia sede; cada operación la vuelve a validar la base
      const sedes = await sedesSinPuerta().catch(() => null);
      const ubicacion = sedes?.find((u) => u.id === activa && u.activo);
      if (ubicacion) {
        ubicacionId = ubicacion.id;
        ubicacionEtiqueta = ubicacion.nombre;
        ubicacionTipo = tipoUbicacion(ubicacion.tipo);
      }
    }
  }

  // Los permisos salen de TODOS los módulos de la cuenta (un líder en CAYLA Global sigue siendo líder); lo que se usa
  // ahora, de los de la vista (ADR-0275).
  const permisos = permisosDeModulos(rol, modulosDeLaCuenta);
  const modulos = modulosEnLaVista(vista, modulosDeLaCuenta);

  return {
    nombre: data.nombre ?? "",
    rol,
    ubicacionId,
    sedePropiaId: data.ubicacion_id,
    ubicacionEtiqueta,
    ubicacionTipo,
    puedeCambiarUbicacion: !!data.es_lider,
    vista,
    puedeVerGlobal,
    terminal,
    personaId: !terminal && !personaPropia.error && typeof personaPropia.data === "string" ? personaPropia.data : null,
    esAdmin: !terminal && soyAdmin === true,
    firmaRespaldo,
    permisos,
    modulos,
    pantallaPrincipal: !terminal && !errorPantallaPrincipal && typeof pantallaPrincipal === "string" ? pantallaPrincipal : null,
  };
});

/** Quién es la cuenta, en UN viaje: `fn_mi_sesion()` (ADR-0657) devuelve las seis respuestas de abajo con la identidad calculada una
 *  vez. Si la base todavía no tiene la función (web publicada antes de pegar 20261113200000: PGRST202), o falla por algo que no es «la
 *  base no responde», se preguntan las seis como antes: nadie se queda afuera por la función nueva (principio 9). */
async function leerIdentidad(supabase: Awaited<ReturnType<typeof createClient>>): Promise<RespuestasDeIdentidad> {
  const sesion = await supabase.rpc("fn_mi_sesion");
  return respuestasDeLaSesion(sesion) ?? (await leerLasSeis(supabase));
}

/** Las seis preguntas de antes de ADR-0657, en paralelo.
 *  «¿Es un aparato?» (`fn_mi_terminal()`) devuelve el nombre del aparato (una base vieja, su tipo); vacío o error = una persona. Falla
 *  cerrado (principio 9). Los módulos del rol (ADR-0161): si la función aún no existe (web publicada antes de pegar 20260923030000), la
 *  cuenta ve lo de hoy, ni más ni menos. Quién es la persona de la sesión (para proponerla en el combo «Responsable»): `fn_mi_persona_id`
 *  (ADR-0533) devuelve el id propio y NULL en una terminal, sin rechazar (antes se leía con `fn_actor_persona_id(false)`, que a una
 *  terminal la rechazaba y llenaba el registro de Postgres: 4 258 errores al día); sin ella (base anterior a 20261027140000), el marco
 *  usa esa lectura de antes. ¿Admin? Un error = no es admin (falla cerrado: se le pide el combo como a todos). */
async function leerLasSeis(supabase: Awaited<ReturnType<typeof createClient>>): Promise<RespuestasDeIdentidad> {
  const [resumen, terminal, modulos, personaId, esAdmin, pantalla] = await Promise.all([
    supabase.rpc("fn_persona_actual_resumen").maybeSingle(),
    supabase.rpc("fn_mi_terminal"),
    supabase.rpc("fn_mis_modulos"),
    supabase.rpc("fn_mi_persona_id"),
    supabase.rpc("fn_es_admin"),
    supabase.rpc("fn_mi_pantalla_principal"),
  ]);
  return {
    resumen: { data: resumen.data, error: resumen.error, status: resumen.status },
    terminal: { data: terminal.data, error: terminal.error },
    modulos: { data: modulos.data, error: modulos.error },
    personaId: { data: personaId.data, error: personaId.error },
    esAdmin: { data: esAdmin.data },
    pantalla: { data: pantalla.data, error: pantalla.error },
  };
}

/** ADR-0454: ¿esta terminal firma a nombre de una persona de respaldo? Solo se pregunta cuando la sesión ES una terminal (una persona
 *  no suma una espera). Falla CERRADO (principio 9): si la función aún no existe (web publicada antes de pegar 20261019185000) o la
 *  base no responde, la terminal sigue pidiendo el combo como siempre; nunca se supone un respaldo que la base no confirmó. */
async function leerFirmaRespaldo(supabase: Awaited<ReturnType<typeof createClient>>): Promise<PersonaActualV2["firmaRespaldo"]> {
  const { data, error } = await supabase.rpc("fn_terminal_firma_respaldo");
  const fila = !error && Array.isArray(data) ? data[0] : undefined;
  return fila?.persona_id ? { personaId: fila.persona_id, nombre: fila.nombre ?? "" } : null;
}

/** A `/sin-base`, con la pantalla de la que se salió (la anota `proxy.ts` en `x-cayla-ruta`) para volver a ella cuando la base responda. */
async function direccionSinBase(): Promise<string> {
  return direccionDeSinBase((await headers()).get("x-cayla-ruta"));
}

/** Por qué una cuenta sin fila en `fn_persona_actual_resumen()` no entra. Una terminal desactivada (ADR-0162) se ve a sí
 *  misma en `retail.terminales` (RLS: `auth_user_id = auth.uid()`, activa o no) y merece un aviso que diga qué pasó —«pide
 *  a un líder que te dé de alta» no le sirve a un aparato—. Solo corre en el camino del rechazo: no suma nada a la carga
 *  normal. Si la tabla aún no existe o la lectura falla, cae al mensaje de siempre (falla cerrado: igual no entra). */
async function motivoSinAcceso(supabase: Awaited<ReturnType<typeof createClient>>, authUserId: string): Promise<"sin_persona" | "terminal_desactivada"> {
  const { data, error } = await supabase.from("terminales").select("activo").eq("auth_user_id", authUserId).maybeSingle();
  return !error && data && !data.activo ? "terminal_desactivada" : "sin_persona";
}

/** ¿Esta cuenta tiene el permiso? Es lo que preguntan las pantallas y los botones en vez de «¿es líder?» (ADR-0160):
 *  así una terminal cierra caja o ajusta stock sin ser líder, y el líder sigue pasando por todo. */
export function puede(persona: Pick<PersonaActualV2, "permisos">, permiso: Permiso): boolean {
  return persona.permisos.includes(permiso);
}

/** La puerta de pantalla por permiso: quien no lo tiene vuelve al inicio. Igual que `exigirLider`, cada `page.tsx` la
 *  repite —un layout no vuelve a ejecutarse al navegar entre sus hijas— y el candado real sigue estando en la base. */
export async function exigirPermiso(permiso: Permiso): Promise<PersonaActualV2> {
  const persona = await requirePersonaActualV2();
  if (!puede(persona, permiso)) redirect("/");
  return persona;
}

/** ¿Esta cuenta ve el módulo? (su rol lo incluye; el líder ve todos). Visibilidad: el candado real sigue en la base. */
export function veModulo(persona: Pick<PersonaActualV2, "modulos">, clave: ClaveModulo): boolean {
  return persona.modulos.some((m) => m.clave === clave);
}

/** ¿Ve el costo de una prenda? Quien fija su precio (Productos, Recibir o Campañas) o ve el dinero de Compras (ADR-0668, A3).
 *  La base dice lo mismo (`fn_ve_costo_de_prenda`): la pantalla solo decide si dibuja las columnas. */
export function veCostoDePrendaDe(persona: Pick<PersonaActualV2, "modulos" | "permisos">): boolean {
  return veCostoDePrenda(persona.modulos, puede(persona, "verDineroCompras"));
}

/** Qué puede hacer esta cuenta con un comprobante de compra, módulo por módulo (ADR-0161 P1): facturas, pagos, notas. */
export function accionesDeCompraDe(persona: Pick<PersonaActualV2, "rol" | "modulos">): AccionesDeCompra {
  return accionesDeCompra(persona.rol, persona.modulos);
}

/** ¿Ve las finanzas de todas las tiendas y de la empresa? La única pregunta de alcance de Finanzas (`veFinanzasDeTodo`, G16).
 *  `persona.modulos` ya viene filtrado por la vista (en la de sede se quita CAYLA Global), pero la base no mira la vista: quien tiene
 *  CAYLA Global ve todo estando donde esté, y eso lo dice `puedeVerGlobal`. */
export function veFinanzasDeTodoDe(persona: Pick<PersonaActualV2, "rol" | "modulos" | "puedeVerGlobal">): boolean {
  return veFinanzasDeTodo(persona.rol, persona.modulos) || persona.puedeVerGlobal;
}

/** ¿Ve los Estados financieros de CAYLA entera? (ADR-0585, `fn_ve_estados_financieros_de_todo`): el flujo, el Balance entero y todas
 *  las sedes. Solo mirar. */
export function veEstadosFinancierosDeTodoDe(persona: Pick<PersonaActualV2, "rol" | "modulos" | "terminal">): boolean {
  return veEstadosFinancierosDeTodo(persona.rol, persona.modulos, persona.terminal);
}

/** El alcance de las lecturas del diario (`fn_ve_diario_de_todo`, ADR-0585): quien ve las finanzas de todo o los Estados financieros
 *  de todo. Lo usan las pantallas de Estados financieros para repartir columnas por sede. */
export function veDiarioDeTodoDe(persona: Pick<PersonaActualV2, "rol" | "modulos" | "puedeVerGlobal" | "terminal">): boolean {
  return veFinanzasDeTodoDe(persona) || veEstadosFinancierosDeTodoDe(persona);
}

/** La puerta de pantalla por MÓDULO (ADR-0161 B2): quien llega por URL directa a un módulo que su rol no ve, cae en
 *  «Sin acceso» en vez de ver una pantalla que después falla al guardar. No reemplaza a `exigirPermiso` (que sigue
 *  valiendo para lo que exige un poder, como Facturación): se suman. Va en el `layout.tsx` del módulo o en su página. */
export async function exigirModulo(clave: ClaveModulo, ...alternos: ClaveModulo[]): Promise<PersonaActualV2> {
  const persona = await requirePersonaActualV2();
  // `alternos`: otros módulos que también abren esta pantalla (Atributos se abre con Etiquetas, que vive en una pestaña).
  if (![clave, ...alternos].some((c) => veModulo(persona, c))) {
    // ADR-0275: en CAYLA Global una pantalla de operación no es «sin acceso»: trabaja en una sede. Se ofrece elegirla.
    // (La barrera de rutas de `proxy.ts` ya manda ahí casi siempre; esto cubre lo que llegue por otro camino.)
    if (persona.vista === "global" && !funcionaEnVistaGlobal(clave)) redirect(`${RUTA_ELEGIR_SEDE}?modulo=${clave}`);
    redirect(`/sin-acceso?modulo=${clave}`);
  }
  return persona;
}

/** Pantallas de líder (Facturación, Códigos de descuento…): un integrante vuelve al inicio.
 *  Es la primera de las tres capas —pantalla, RPC, RLS— y cada `page.tsx` la repite: un
 *  layout no vuelve a ejecutarse al navegar entre sus hijas, así que no puede ser la única
 *  puerta. `requirePersonaActualV2` va con `cache`, así que layout y página comparten la
 *  misma lectura de la persona. */
export async function exigirLider(): Promise<PersonaActualV2> {
  const persona = await requirePersonaActualV2();
  if (persona.rol !== "lider") redirect("/");
  return persona;
}
