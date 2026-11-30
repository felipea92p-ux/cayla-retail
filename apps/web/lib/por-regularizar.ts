// Lectura de la cola «Por regularizar» (ADR-0179): prendas vendidas en caja antes de estar en el
// sistema. RLS deja ver solo las sedes que la persona puede operar; el líder, todas.
// Rutas relativas (como `candidatas-alta-lector.ts`): vitest no resuelve `@/`, y esta lectura se prueba con un cliente simulado.
import { createClient } from "./supabase/server";
import { exigir, leerTodas } from "./resultado";
import { resueltasDesde, vencidasDesde } from "./por-regularizar-reglas";
import { textoDeMotivo } from "./prenda-sin-registrar-motivo";
// Reglas puras y relativas (no `./cuadre-piso`, que importa por alias `@/` y vitest no lo resuelve al probar este archivo).
import { RPC_ESTADO, leerEstadoCuadre } from "./cuadre-piso-reglas";
import type { CuadresPorSede } from "./cola-arranque-reglas";

export type FilaPorRegularizar = {
  id: string;
  /** La línea de venta que originó la fila: Historial llega aquí con ella (`?item=`) para abrir su hoja. */
  ventaItemId: string;
  descripcion: string;
  categoria: string;
  talla: string;
  color: string;
  /** Lo anotado por caja, como ids: con esto la hoja «Corregir lo anotado» (ADR-0369) arranca con lo que hay. */
  categoriaId: string;
  tallaId: string;
  colorCodigo: string;
  /** Si lo anotado se corrigió después de la venta (ADR-0369): cuántas veces, la última (cuándo y quién) y lo que anotó caja al vender.
   *  `null` = nunca se corrigió, o no se pudo leer (la pantalla sigue igual, sin esa línea). */
  correccion: { veces: number; ultimaEn: string; ultimaPor: string; original: string } | null;
  /** Lo que dibuja la prenda cuando la venta aún no tiene prenda real: el ícono de su categoría sobre su color (ADR-0333). Opcional: nulo = la percha. */
  colorHex: string | null;
  categoriaPrefijo: string | null;
  categoriaFamilia: string | null;
  precioCobrado: number;
  vendidoPor: string;
  vendidoEn: string;
  ubicacionId: string;
  sede: string;
  /** `cerrada_sin_prenda` (ADR-0334): se dio por hecha en el cierre de arranque, sin identificar la prenda ni mover stock. */
  estado: "pendiente" | "regularizada" | "anulada" | "cerrada_sin_prenda";
  /** Solo cerrada (o anulada después de cerrada): por qué se cerró y cuándo. */
  cierre: { motivo: string; cerradoEn: string } | null;
  /** Solo regularizada: el nombre de la prenda real («Short Lino Cayla»; su código si no tiene nombre) y la diferencia (cobrado − oficial). */
  prendaReal: string | null;
  forma: "ya_registrada" | "llego_nueva" | null;
  diferencia: number | null;
  /** Solo regularizada: cuál prenda fue (para dibujarla con su foto y compararla con lo anotado), el precio oficial que guardó la base, y
   *  quién y cuándo la identificó. `null` en lo demás. */
  regularizacion: { varianteId: string; precioOficial: number; en: string; por: string } | null;
  /** Por qué la caja la anotó a mano, dicho en palabras («La pistola no la lee»). `null`: venta de antes del 2026-11-06 o sin motivo. */
  motivo: string | null;
  /** El mismo motivo, como lo guarda la base (`sistema_sin_stock`, `pistola_no_lee`…): para las reglas, no para mostrar. */
  motivoClave: string | null;
};

const COLUMNAS = `id, venta_item_id, ubicacion_id, descripcion, categoria_id, talla_id, color_codigo, precio_cobrado, vendido_por, vendido_en, estado, forma, diferencia,
       variante_id, precio_oficial, regularizado_por, regularizado_en,
       categoria:categorias ( nombre, prefijo, familia ), talla:tallas ( valor ), color:colores ( nombre, hex ),
       ubicacion:ubicaciones ( nombre ), variante:variantes ( sku, producto:productos ( referencia ) ),
       cierre:cierres_cola_arranque!prendas_por_regularizar_cierre_fk ( motivo, cerrado_en )`;

/**
 * La cola entera: las PENDIENTES (las más antiguas arriba, sin tope ni ventana) y, después, lo ya resuelto de este mes y el
 * anterior (`resueltasDesde`), de lo más nuevo a lo más viejo.
 *
 * Antes era un solo `.limit(200)` por fecha descendente. Pasadas 200 filas lo primero que se perdía eran las pendientes más
 * viejas —las vencidas, que son las que hay que ver— y las cuatro cifras de la cabecera (`cifrasPorRegularizar`, que cuenta
 * lo que llega) salían de menos sin avisar, mientras el inicio (`contarVencidas`, con conteo exacto) decía otro número. Son tres
 * lecturas porque son tres cosas: la cola de trabajo no se corta nunca; el historial sí, por fecha y no por cantidad; y las cerradas sin prenda tampoco. Cada una
 * va por páginas (`leerTodas`): PostgREST corta en 1.000 filas sin dar error.
 */
export async function getPorRegularizar(ubicacionId: string | null, ahora: Date = new Date()): Promise<FilaPorRegularizar[]> {
  const supabase = await createClient();
  const ventana = resueltasDesde(ahora);
  // Lo normal es que cada lectura quepa en una página: en serie, la 2.ª solo se pide si la 1.ª vino llena.
  // Tres lecturas, porque son tres cosas: la COLA de trabajo (pendientes, sin ventana, la más vieja arriba), el HISTORIAL resuelto (por
  // fecha) y las CERRADAS sin prenda (ADR-0334), que van SIN ventana: son pocas, no crecen y el botón «Reabrir» solo existe en esta lista;
  // con la ventana del historial, una venta cerrada de hace más de un mes dejaría de poder reabrirse aunque la base lo permita.
  const leer = (cual: "pendientes" | "resueltas" | "cerradas") =>
    leerTodas(
      (desde, hasta) => {
        let consulta = supabase.from("prendas_por_regularizar").select(COLUMNAS);
        if (ubicacionId) consulta = consulta.eq("ubicacion_id", ubicacionId);
        if (cual === "pendientes") consulta = consulta.eq("estado", "pendiente");
        else if (cual === "cerradas") consulta = consulta.eq("estado", "cerrada_sin_prenda");
        else consulta = consulta.neq("estado", "pendiente").neq("estado", "cerrada_sin_prenda").gte("vendido_en", ventana);
        // `id` desempata: sin un orden único, dos páginas pueden repetir o saltarse filas.
        return consulta.order("vendido_en", { ascending: cual === "pendientes" }).order("id").range(desde, hasta);
      },
      { enParalelo: 1 },
    );
  const [pendientes, resueltas, cerradas] = await Promise.all([leer("pendientes"), leer("resueltas"), leer("cerradas")]);
  const yaResueltas = [...exigir(resueltas, "las prendas ya regularizadas"), ...exigir(cerradas, "las ventas cerradas sin prenda")].sort(
    (a, b) => Date.parse(b.vendido_en) - Date.parse(a.vendido_en) || a.id.localeCompare(b.id),
  );
  // Las lecturas no comparten foto de la base: una prenda que almacén regulariza (o alguien cierra) justo entre las lecturas saldría en
  // dos y se pintaría dos veces. Gana la resuelta, que es la más nueva. (En el sentido contrario, que no salga en ninguna, solo dura
  // hasta el siguiente refresco.)
  const idsResueltas = new Set(yaResueltas.map((f) => f.id));
  const filas = [...exigir(pendientes, "las prendas por regularizar").filter((f) => !idsResueltas.has(f.id)), ...yaResueltas];

  // Las correcciones de lo anotado (ADR-0369), solo de lo que todavía se puede corregir. Es lo accesorio: si la función no existe aún
  // en producción o falla, la lista sale igual, sin la línea «Corregido» (principio 9).
  const corregibles = filas.filter((f) => f.estado === "pendiente" || f.estado === "cerrada_sin_prenda").map((f) => f.id);
  const correcciones = new Map<string, { veces: number; ultimaEn: string; ultimaPor: string | null; antes: unknown }>();
  if (corregibles.length > 0) {
    const { data } = await supabase.rpc("fn_correcciones_prenda_sin_registrar", { p_ids: corregibles });
    // Vienen de la más nueva a la más vieja: la primera de cada venta es la última corrección.
    for (const c of data ?? []) if (!correcciones.has(c.prenda_id)) correcciones.set(c.prenda_id, { veces: c.veces, ultimaEn: c.ultima_en, ultimaPor: c.ultima_por, antes: c.antes });
  }

  // Por qué se anotó a mano (20261106233000). Es lo accesorio y va aparte: hasta que la migración esté en producción la columna no
  // existe, y meterla en `COLUMNAS` tumbaría la lista entera (principio 9). Solo las que lo tienen (las nuevas): son pocas.
  const motivos = new Map<string, { motivo: string | null; detalle: string | null }>();
  {
    let consulta = supabase.from("prendas_por_regularizar").select("id, motivo, motivo_detalle" as "id").not("motivo" as "id", "is", null);
    if (ubicacionId) consulta = consulta.eq("ubicacion_id", ubicacionId);
    const { data } = await consulta.range(0, 999);
    for (const m of (data ?? []) as unknown as { id: string; motivo: string | null; motivo_detalle: string | null }[]) motivos.set(m.id, { motivo: m.motivo, detalle: m.motivo_detalle });
  }

  // `personas` vive en `public` (Dynamic): PostgREST no la embebe; se nombra con la misma función que Historial.
  const ids = [
    ...new Set([
      ...filas.flatMap((f) => (f.vendido_por ? [f.vendido_por] : [])),
      ...filas.flatMap((f) => (f.regularizado_por ? [f.regularizado_por] : [])),
      ...[...correcciones.values()].flatMap((c) => (c.ultimaPor ? [c.ultimaPor] : [])),
    ]),
  ];
  const nombres = new Map<string, string>();
  if (ids.length > 0) {
    for (const n of exigir(await supabase.rpc("fn_nombres_personas", { p_ids: ids }), "quién vendió cada prenda")) nombres.set(n.id, n.nombre);
  }

  const aFila = (f: (typeof filas)[number]): FilaPorRegularizar => ({
    id: f.id,
    ventaItemId: f.venta_item_id,
    descripcion: f.descripcion,
    categoria: f.categoria?.nombre ?? "",
    talla: f.talla?.valor ?? "",
    color: f.color?.nombre ?? "",
    categoriaId: f.categoria_id,
    tallaId: f.talla_id,
    colorCodigo: f.color_codigo,
    correccion: aCorreccion(correcciones.get(f.id), nombres),
    colorHex: f.color?.hex ?? null,
    categoriaPrefijo: f.categoria?.prefijo ?? null,
    categoriaFamilia: f.categoria?.familia ?? null,
    precioCobrado: Number(f.precio_cobrado),
    vendidoPor: (f.vendido_por && nombres.get(f.vendido_por)) || "—",
    vendidoEn: f.vendido_en,
    ubicacionId: f.ubicacion_id,
    sede: f.ubicacion?.nombre ?? "",
    estado: f.estado as FilaPorRegularizar["estado"],
    cierre: f.cierre ? { motivo: f.cierre.motivo, cerradoEn: f.cierre.cerrado_en } : null,
    // Antes «referencia · sku»: con un sku vacío la pantalla decía «Short Lino Cayla · null» (Felipe 2026-11-30). El nombre basta.
    prendaReal: f.variante ? f.variante.producto?.referencia?.trim() || f.variante.sku || "Prenda sin nombre" : null,
    forma: f.forma as FilaPorRegularizar["forma"],
    diferencia: f.diferencia === null ? null : Number(f.diferencia),
    regularizacion:
      f.estado === "regularizada" && f.variante_id && f.regularizado_en
        ? {
            varianteId: f.variante_id,
            // La base exige el precio oficial en toda regularizada (`prendas_por_regularizar_completa`); si faltara, se deduce de la diferencia.
            precioOficial: f.precio_oficial === null ? Number(f.precio_cobrado) - Number(f.diferencia ?? 0) : Number(f.precio_oficial),
            en: f.regularizado_en,
            por: (f.regularizado_por && nombres.get(f.regularizado_por)) || "—",
          }
        : null,
    motivo: textoDeMotivo(motivos.get(f.id)?.motivo, motivos.get(f.id)?.detalle),
    motivoClave: motivos.get(f.id)?.motivo ?? null,
  });
  return filas.map(aFila);
}

/** La línea «Corregido» de una venta: lo que anotó caja al vender sale de la primera foto «antes». */
function aCorreccion(c: { veces: number; ultimaEn: string; ultimaPor: string | null; antes: unknown } | undefined, nombres: Map<string, string>): FilaPorRegularizar["correccion"] {
  if (!c) return null;
  const antes = (c.antes ?? {}) as { descripcion?: unknown };
  return { veces: c.veces, ultimaEn: c.ultimaEn, ultimaPor: (c.ultimaPor && nombres.get(c.ultimaPor)) || "—", original: typeof antes.descripcion === "string" ? antes.descripcion : "" };
}

/** Para el aviso del inicio: pendientes que ya pasaron el plazo. Solo lo pide el líder. null = no se pudo leer. */
export async function contarVencidas(): Promise<number | null> {
  const supabase = await createClient();
  const { count, error } = await supabase
    .from("prendas_por_regularizar")
    .select("id", { count: "exact", head: true })
    .eq("estado", "pendiente")
    .lte("vendido_en", vencidasDesde());
  // Nunca lanza: si no se puede leer, el inicio lo dice en la tarjeta en vez de dibujar un 0.
  return error ? null : (count ?? 0);
}

/**
 * Hasta cuándo cada tienda puede cerrar su cola de arranque (ADR-0334): `ubicacion_id → AAAA-MM-DD`. RLS deja ver solo las tiendas que la
 * persona opera. Una tienda sin fila no tiene plazo, y sin plazo la pantalla no ofrece el cierre.
 * Nunca lanza: si no se puede leer, devuelve `{}` y la pantalla sigue entera, solo sin ese botón (principio 9: lo accesorio no tumba lo
 * principal). La base vuelve a exigir el plazo al cerrar.
 */
export async function getPlazosColaArranque(): Promise<Record<string, string>> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("cola_arranque_plazo").select("ubicacion_id, hasta");
  if (error || !data) return {};
  return Object.fromEntries(data.map((p) => [p.ubicacion_id, p.hasta]));
}

/**
 * Cuándo se guardó el último cuadre del piso de cada tienda con ventas pendientes (`fn_cuadre_piso_estado.cuadrado_en`; ADR-0334 act.
 * 2026-10-14, A6): cerrar la cola en bloque exige uno posterior a la última venta que se cierra. `null` = nunca se cuadró. Una tienda
 * cuyo estado no se pudo leer NO entra al mapa: la pantalla no la juzga y la base vuelve a exigirlo al cerrar. Nunca lanza.
 */
export async function getUltimoCuadrePorSede(ubicacionIds: readonly string[]): Promise<CuadresPorSede> {
  const unicas = [...new Set(ubicacionIds)];
  if (unicas.length === 0) return {};
  const supabase = await createClient();
  const lecturas = await Promise.all(unicas.map((id) => supabase.rpc(RPC_ESTADO as never, { p_ubicacion_id: id } as never).then((r) => r, () => ({ data: null, error: { message: "sin leer" } }))));
  const cuadres: Record<string, string | null> = {};
  unicas.forEach((id, i) => {
    const { data, error } = lecturas[i]! as { data: unknown; error: unknown };
    const estado = error ? null : leerEstadoCuadre(data);
    if (estado) cuadres[id] = estado.cuadradoEn;
  });
  return cuadres;
}
