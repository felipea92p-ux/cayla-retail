/**
 * El escenario con que se miden las pantallas (ADR-0767): quién entra y qué hay en la base de mentira.
 *
 * EL ESCENARIO. Una líder (no Admin) parada en su tienda, con la caja abierta y la de ayer cerrada, un miércoles a las 10 de la mañana
 * de Lima. Es el del informe del 2026-12-22 («un líder, una tienda con caja abierta»). Todo lo demás está VACÍO: sin productos, sin
 * ventas, sin traslados. Con eso se cuenta lo que cada pantalla pide SIEMPRE, con solo entrar. Las lecturas que dependen de filas
 * (el detalle de cada venta del turno, las fotos de cada producto) no entran en la cuenta: una tienda de verdad pide algunas más.
 *
 * QUÉ VA AQUÍ. Lo mínimo para que cada pantalla tome su camino de siempre: la identidad, las sedes, las dos cajas, y la respuesta
 * de las funciones que devuelven un objeto (con `null` la pantalla se niega a dibujarse, y hace bien). Lo que no está aquí responde
 * vacío por su forma (`base.mjs`). Ningún dato es de verdad: los ids son de adorno.
 *
 * CUÁNDO SE TOCA. Cuando una pantalla deja de poder armarse con estos datos (la medida falla y dice con qué), o cuando se quiere
 * que el candado vea una lectura que solo ocurre con filas (así entró la caja de ayer: con ella Caja lee quién cerró y con cuánto).
 * Una fila tiene que traer las columnas que lean TODAS las pantallas que consultan esa tabla. Agregar una cambia el número de esas
 * pantallas: se acepta con `node scripts/rendimiento/consultas.mjs --aceptar`, mirando por qué cambió.
 */

/** El momento en que se mide: miércoles 17 de junio de 2026, 10:00 en Lima. Fijo, para que el número no dependa del día. */
export const AHORA = Date.parse("2026-06-17T15:00:00Z");
const HOY = "2026-06-17";
const AYER = "2026-06-16";

/** La dirección de la base de mentira. No existe: todo `fetch` lo atiende `base.mjs`. */
export const URL_DE_LA_BASE = "http://base.test";

const CUENTA = "00000000-0000-4000-8000-000000000001";
const PERSONA = "00000000-0000-4000-8000-000000000002";
const TIENDA = "00000000-0000-4000-8000-0000000000a1";
const OTRA_TIENDA = "00000000-0000-4000-8000-0000000000a2";
const ALMACEN = "00000000-0000-4000-8000-0000000000a3";
const TALLER = "00000000-0000-4000-8000-0000000000a4";
const CAJA = "00000000-0000-4000-8000-0000000000c1";
const CAJA_DE_AYER = "00000000-0000-4000-8000-0000000000c2";

const base64url = (objeto) => Buffer.from(JSON.stringify(objeto)).toString("base64url");

// La sesión, como la guarda `@supabase/ssr` en su cookie. El token va firmado «a mano» (HS256, sin llave): con esa firma supabase-js
// no la revisa en local y le pregunta a Auth, que aquí es `base.mjs` y siempre dice que sí.
const cuenta = { id: CUENTA, aud: "authenticated", role: "authenticated", email: "lider@cayla.test", app_metadata: {}, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
const token = [base64url({ alg: "HS256", typ: "JWT" }), base64url({ sub: CUENTA, role: "authenticated", aud: "authenticated", exp: 4102444800 }), Buffer.from("firma-de-mentira").toString("base64url")].join(".");
const sesion = { access_token: token, refresh_token: "de-mentira", token_type: "bearer", expires_in: 3600, expires_at: 4102444800, user: cuenta };

/** Las cookies con que llega la petición: solo la sesión (sin sede elegida a mano: la líder mira la suya). */
export const COOKIES = [{ name: `sb-${new URL(URL_DE_LA_BASE).hostname.split(".")[0]}-auth-token`, value: `base64-${base64url(sesion)}` }];

/** Las columnas de `cajas` que leen las pantallas, con lo que tiene una caja recién abierta. */
const CAJA_VACIA = { ubicacion_id: TIENDA, es_prueba: false, monto_apertura: 200, abierta_por: PERSONA, cerrada_en: null, cerrada_por: null, monto_cierre_sistema: null, monto_cierre_real: null, diferencia: null, nota: null };

/**
 * Una fila de cada vocabulario guardado (ADR-0765), con todas sus columnas (`lib/vocabularios-reglas.ts`). Una lista vacía no se guarda
 * nunca (puede ser la de una sesión sin acceso), así que con el escenario vacío estas listas se leerían en cada visita: algo que en una
 * base de verdad, que siempre tiene tallas y proveedores, no pasa.
 */
const VOCABULARIOS = {
  categorias: [{ id: "00000000-0000-4000-8000-0000000000d1", nombre: "Categoría de prueba", prefijo: "PRU", familia: "prueba", activo: true, categoria_padre_id: null, temporada: null, notas: null }],
  colores: [{ codigo: "PRU", nombre: "Color de prueba", hex: "#777777", familia_color: "Gris", tipo: "solido", componentes: null, activo: true, orden: 1, sinonimos: [], pantone_tcx: null, descripcion: null, estado: "aprobado", notas: null }],
  familias: [{ codigo: "prueba", nombre: "Familia de prueba", activo: true, orden: 1, exige_tejido_patron: false, entra_a_motores: true }],
  marcas: [{ id: "00000000-0000-4000-8000-0000000000d2", nombre: "Marca de prueba", activo: true }],
  proveedores: [{ id: "00000000-0000-4000-8000-0000000000d3", nombre: "Proveedor de prueba", ruc: null, rubros: ["prendas"], tipo: "prendas", activo: true, contacto: null, telefono: null, forma_pago_preferida: null, plazo_credito_dias: null }],
  tallas: [{ id: "00000000-0000-4000-8000-0000000000d4", valor: "M", activo: true, estado: "aprobado", notas: null }],
  sububicaciones: [{ id: "00000000-0000-4000-8000-0000000000d5", ubicacion_id: TIENDA, nombre: "Piso", tipo: "piso_venta", lugar: null }],
  categoria_tallas: [{ categoria_id: "00000000-0000-4000-8000-0000000000d1", talla_id: "00000000-0000-4000-8000-0000000000d4", habitual: true }],
};

const sede = (id, nombre, tipo) => ({ id, nombre, tipo, activo: true, meta_venta_diaria: tipo === "tienda" ? 1500 : null, hora_cierre: tipo === "tienda" ? "21:00:00" : null, whatsapp_numero: null, created_at: "2026-01-01T00:00:00Z" });

/** Arma el escenario. `modulos`: las claves de `lib/modulos.ts` (la líder los ve todos). */
export function armarEscenario({ modulos }) {
  return {
    cuenta,
    tablas: {
      ...VOCABULARIOS,
      ubicaciones: [sede(TIENDA, "Tienda de prueba", "tienda"), sede(OTRA_TIENDA, "Otra tienda", "tienda"), sede(ALMACEN, "Almacén de prueba", "almacen"), sede(TALLER, "Taller de prueba", "taller")],
      cajas: [
        // La caja de hoy, abierta a las 8:30 de Lima.
        { ...CAJA_VACIA, id: CAJA, estado: "abierta", abierta_en: `${HOY}T13:30:00+00:00` },
        // La de ayer, cerrada y cuadrada: una tienda siempre tiene historia, y con ella Caja lee quién cerró y con cuánto.
        { ...CAJA_VACIA, id: CAJA_DE_AYER, estado: "cerrada", abierta_en: `${AYER}T13:30:00+00:00`, cerrada_en: `${HOY}T02:10:00+00:00`, cerrada_por: PERSONA, monto_cierre_sistema: 850, monto_cierre_real: 850, diferencia: 0 },
      ],
    },
    funciones: {
      // Quién entra (ADR-0657): una líder de la tienda, con todos los módulos, que no es Admin ni una terminal.
      fn_mi_sesion: {
        resumen: [{ nombre: "Líder de prueba", es_lider: true, ubicacion_id: TIENDA, ubicacion_nombre: "Tienda de prueba", ubicacion_tipo: "tienda" }],
        terminal: null,
        modulos: modulos.map((clave) => ({ clave, completo: true })),
        persona_id: PERSONA,
        es_admin: false,
        pantalla_principal: null,
      },
      fn_nombres_personas: (a) => (a.p_ids ?? []).map((id) => ({ id, nombre: "Líder de prueba" })),
      fn_horas_de_cierre: [TIENDA, OTRA_TIENDA].map((ubicacion_id) => ({ ubicacion_id, hora_cierre: "21:00:00", tiene_horario: true })),
      // La versión del catálogo: con ella las lecturas del catálogo se guardan entre visitas (`lib/copia-por-version.ts`).
      fn_catalogo_version: 7,
      // Funciones que devuelven un jsonb: la forma que tienen con la tienda vacía.
      fn_stock_por_sede_json: [],
      fn_resumen_caja: { ventas_efectivo: 0, ventas_otros: 0, redondeo: 0, ingresos: 0, egresos: 0, reembolsos_efectivo: 0, cambios_efectivo: 0, esperado: 200, por_metodo: {}, por_hora: [] },
      // Catálogo ▸ Productos en un viaje (ADR-0756): la página y sus conteos en un sobre. Sin esta forma la pantalla lo toma por una
      // base que todavía no tiene la función y pide las dos de antes (una consulta de más que en producción no ocurre).
      fn_productos_pagina: { listado: [], facetas: { total: 0, facetas: {}, precio: { min: null, max: null }, tramos: [] } },
    },
  };
}
