// Reglas puras de /colaboradores: sin base de datos ni React, para probarlas sin ninguno de los dos y
// para que el servidor y el navegador digan exactamente lo mismo (importable desde ambos lados).
import { diaLima } from "./fechas-lima";
import type {
  Colaborador,
  DynamicDisponible,
  EventoAcceso,
  RolColaborador,
  Terminal,
} from "./colaboradores";

// "colaborador" queda para siempre en esta tabla: `colaboradores_historial` es append-only y las filas viejas del
// historial de accesos van a seguir diciendo "colaborador" aunque la cuenta ya sea "integrante" hoy.
export const ETIQUETA_ROL: Record<RolColaborador, string> = { lider: "Líder", colaborador: "Integrante", integrante: "Integrante" };

/** Lo que dice la confirmación de Desactivar / Reactivar (textos del spike aprobado, pantalla 5). Desactivar corta la
 *  sesión del aparato en el acto: `fn_terminal_actual()` deja de devolverlo y con eso todas sus lecturas y escrituras. */
export function confirmacionTerminal(t: Pick<Terminal, "nombre" | "activo">): { titulo: string; texto: string; boton: string } {
  return t.activo
    ? {
        titulo: `Desactivar ${t.nombre}`,
        texto: "El aparato deja de funcionar al instante: su sesión ya no puede leer ni guardar nada. Su historial se conserva.",
        boton: "Desactivar",
      }
    : { titulo: `Reactivar ${t.nombre}`, texto: "El aparato vuelve a funcionar con su misma clave.", boton: "Reactivar" };
}

/** El aviso de éxito tras alternar: «Terminal Ventas TRU desactivada». `activoAntes` es el estado ANTES de la acción. */
export function avisoTerminal(nombre: string, activoAntes: boolean): string {
  return `${nombre} ${activoAntes ? "desactivada" : "reactivada"}`;
}

const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Para el buscador del modal de alta: nombre o correo. */
export function filtrarDisponibles(lista: readonly DynamicDisponible[], texto: string): DynamicDisponible[] {
  const q = sinTildes(texto.trim());
  return q === "" ? [...lista] : lista.filter((d) => sinTildes(d.nombre).includes(q) || sinTildes(d.correo).includes(q));
}

export const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Lo que puede hacer la fila del menú «⋯», en el orden en que se muestra. */
/* Colaboradores tiene DOS secciones (spike `docs/maquetas/colaboradores-ux-spike-2026-09/`, Felipe 2026-09-22): «Cuentas»
 * (personas y terminales, filtradas por estado) y «Roles y accesos». Antes eran 7 pestañas que mezclaban estados de una
 * misma lista, un tipo de cuenta, la configuración y un historial. Actividad se abre aparte: se consulta, no se trabaja ahí.
 * Vive aquí (y no en el panel, que es "use client") porque la página del servidor lee `?pestana=`. */
export type SeccionColaboradores = "cuentas" | "roles";
export type TipoCuenta = "personas" | "terminales";
export type EstadoCuenta = "activas" | "pendientes" | "suspendidas" | "inactivas";
export type VistaColaboradores = { seccion: SeccionColaboradores; tipo: TipoCuenta; estado: EstadoCuenta; actividad: boolean };

/** Los enlaces viejos (`?pestana=pendientes`, `?pestana=actividad`…) siguen llevando al mismo lugar. */
const VISTAS: Record<string, Partial<VistaColaboradores>> = {
  cuentas: {},
  activos: {},
  terminales: { tipo: "terminales" },
  roles: { seccion: "roles" },
  pendientes: { estado: "pendientes" },
  suspendidos: { estado: "suspendidas" },
  inactivas: { estado: "inactivas" },
  actividad: { actividad: true },
};

export function vistaDe(valor: string | undefined): VistaColaboradores {
  return { seccion: "cuentas", tipo: "personas", estado: "activas", actividad: false, ...VISTAS[valor ?? ""] };
}

/** `cambiar_rol` (ADR-0161 B): el rol decide qué módulos ve. Desde 2026-09-22 todo vale también entre líderes (se le
 *  baja o se sube a alguien a Líder, y se le cambia la ubicación: para un líder es la tienda donde arranca, no un límite);
 *  nunca a uno mismo. */
export type AccionFila = "cambiar_rol" | "cambiar_ubicacion" | "suspender" | "quitar";

export function accionesDeFila(c: Pick<Colaborador, "rol" | "es_yo">, soyAdmin = true, alcanzo = true): AccionFila[] {
  if (c.es_yo) return [];
  // «Solo alcanzas a quien está por debajo de ti» (ADR-0178, 20260923174500): a quien ve algo que tú no, o lo mismo, nada.
  if (!alcanzo) return [];
  // A un líder solo lo toca un ADMIN (ADR-0178, 20260923163000; antes, cualquier líder): quien no es admin no ve acciones.
  if (!soyAdmin && c.rol === "lider") return [];
  return ["cambiar_rol", "cambiar_ubicacion", "suspender", "quitar"];
}

/** «16/09/2026», en hora de Lima (mismo día en servidor y navegador); un instante que no se lee, «—». */
export function fechaLima(iso: string): string {
  const dia = diaLima(iso);
  if (!dia) return "—";
  const [a, m, d] = dia.split("-");
  return `${d}/${m}/${a}`;
}

export type FraseEvento = {
  etiqueta: string;
  tono: "verde" | "ambar" | "neutro";
  /** Partes de la frase: `fuerte` va en negrita (nombres). */
  partes: { texto: string; fuerte?: boolean }[];
  detalle: string | null;
};

const R = (texto: string, fuerte = false) => ({ texto, fuerte });
const como = (rol: RolColaborador | null) => (rol ? ETIQUETA_ROL[rol] : "Integrante");

/** El motivo con que la base anota el alta de quien llega solo de Dynamic al marcar asistencia
 *  (`retail.fn_sincronizar_personas_de_dynamic`, ADR-0746). Es el MISMO texto que escribe la migración
 *  `20261215203000`: `colaboradores-reglas.test.ts` los ata, para que uno no cambie sin el otro. */
export const MOTIVO_ALTA_DE_DYNAMIC = "Llegó de Dynamic al marcar asistencia";

/** Lo que dice la etiqueta de una alta que espera el ok de un líder: quién la pidió o, si nadie (llegó sola de Dynamic), eso.
 *  Sin autor y pendiente solo pasa con las que trae la sincronización: `agregar_colaborador` siempre deja a quien la pidió. */
export function origenDeAltaPendiente(propuestoPor: string | null, propuestoEn: string): string {
  const cuando = fechaLima(propuestoEn);
  return propuestoPor ? `Lo pidió ${propuestoPor} el ${cuando}` : `${MOTIVO_ALTA_DE_DYNAMIC} el ${cuando}`;
}

/** La frase de una línea del historial. `por_nombre` nulo pasa con las altas sembradas y con las que trae solas la sincronización con Dynamic. */
export function fraseEvento(e: Pick<EventoAcceso, "accion" | "persona_nombre" | "por_nombre" | "rol" | "ubicacion_anterior" | "ubicacion_nueva" | "motivo">): FraseEvento {
  const quien = e.por_nombre ?? "Alguien";
  const persona = e.persona_nombre ?? "una persona";
  switch (e.accion) {
    case "alta":
      // Sin autor y con el motivo exacto de la sincronización: no la dio un líder ni «ya tenía acceso», llegó sola (ADR-0746).
      if (e.por_nombre === null && e.motivo === MOTIVO_ALTA_DE_DYNAMIC) {
        return {
          etiqueta: "Alta",
          tono: "verde",
          partes: [R(persona, true), R(" llegó de Dynamic al marcar asistencia.")],
          detalle: e.ubicacion_nueva ? `Ubicación: ${e.ubicacion_nueva}` : null,
        };
      }
      if (e.por_nombre === null) {
        return {
          etiqueta: "Alta",
          tono: "verde",
          partes: [R(persona, true), R(` ya tenía acceso como ${como(e.rol)} cuando se empezó a llevar este historial.`)],
          detalle: e.ubicacion_nueva ? `Ubicación: ${e.ubicacion_nueva}` : null,
        };
      }
      return {
        etiqueta: "Alta",
        tono: "verde",
        partes: [R(quien, true), R(" dio acceso a "), R(persona, true), R(` como ${como(e.rol)}.`)],
        detalle: e.ubicacion_nueva ? `Ubicación fija: ${e.ubicacion_nueva}` : null,
      };
    case "baja":
      return {
        etiqueta: "Baja",
        tono: "neutro",
        partes: [R(quien, true), R(" quitó el acceso a "), R(persona, true), R(".")],
        detalle: e.ubicacion_anterior ? `Estaba en: ${e.ubicacion_anterior}` : null,
      };
    case "suspension":
      return {
        etiqueta: "Suspensión",
        tono: "ambar",
        partes: [R(quien, true), R(" suspendió el acceso a "), R(persona, true), R(".")],
        detalle: e.motivo ? `Motivo: ${e.motivo}` : null,
      };
    case "reactivacion":
      return {
        etiqueta: "Reactivación",
        tono: "neutro",
        partes: [R(quien, true), R(" reactivó el acceso a "), R(persona, true), R(".")],
        detalle: e.ubicacion_nueva ? `Vuelve a: ${e.ubicacion_nueva}` : null,
      };
    case "aprobacion":
      return {
        etiqueta: "Aprobación",
        tono: "verde",
        partes: [R(quien, true), R(" aprobó el alta de "), R(persona, true), R(` como ${como(e.rol)}.`)],
        detalle: e.ubicacion_nueva ? `Ubicación: ${e.ubicacion_nueva}` : null,
      };
    case "ubicacion":
      return {
        etiqueta: "Ubicación",
        tono: "neutro",
        partes: [
          R(quien, true),
          R(" cambió la ubicación de "),
          R(persona, true),
          R(` de ${e.ubicacion_anterior ?? "—"} a `),
          R(e.ubicacion_nueva ?? "—", true),
          R("."),
        ],
        detalle: null,
      };
  }
}
