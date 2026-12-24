// Lo que leen las pantallas de `etiquetas`: Catálogo ▸ Insignias (con sus campañas, la billetera de pases) y la ficha de una campaña en
// Tienda web ▸ Campañas (ADR-0473). Vivía dentro de `productos/atributos/page.tsx`; se sacó aquí para que todas lean igual.
//
// PROMETE: las filas de la pantalla (las de su modo, por `esDelModo`, o todas), las categorías para elegir dónde rige, las prendas
//   con su precio más bajo entre tiendas y su costo (para el aviso «quedaría bajo su costo»), las prendas puestas a mano, la lectura
//   de Rotación si se pide y, con `conVitrina`, de qué modelo, color y categoría es cada prenda y su foto (la vitrina de cada pase).
//   las ofertas de cada campaña (`reglas`; sin la función o sin la llave, vacías y `reglasDisponibles: false`), y las insignias que una
//   oferta puede elegir (`insignias`, de todos los modos) con las que lleva cada prenda (`prendasConCosto[].insignias`).
//   Lanza si una lectura de la base falla (`exigir`), como lo hacía la página; las fotos, no: sin ellas la vitrina dibuja la prenda
//   sin foto (su categoría sobre su color).
// ASUME: que quien llama ya pasó la puerta del módulo; `puedeEditar` decide si se leen las prendas y el costo.

import { createClient } from "@/lib/supabase/server";
import { exigir, leerTodas, LECTURA_GRANDE } from "@/lib/resultado";
import { getCostosVariantes } from "@/lib/catalogo-v2";
import { getUbicaciones } from "@/lib/ubicaciones";
import { getLecturaRotacion } from "@/lib/etiqueta-rotacion-datos";
import { getPreciosDeLasTiendas } from "@/lib/precios-sede-datos";
import { precioMasBajoEnTiendas } from "@/lib/precio-sede-reglas";
import { dibujoElegido } from "@cayla-retail/shared/insignias-visual";
import { esRutaDeImagenDeInsignia } from "@cayla-retail/shared/insignia-imagen";
import { estiloConocido } from "@/lib/etiqueta-grupos";
import { esDelModo, type ModoEtiquetas } from "@/lib/sellos-campanas";
import { fotoDeVariante, type FotoCruda } from "@/lib/producto-fotos-reglas";
import type { TallaVitrina } from "@/lib/sellos-pases";
import { paresDeFilas, reglaDeFila, type FilaParQueChoca, type FilaRegla, type InsigniaDeOferta, type ParQueChoca } from "@/lib/campana-reglas";
import { leerDescuentos, type DescuentoDeLista } from "@/lib/rebaja-rapida-reglas";

/** «Ninguna tienda con precio propio»: lo que se usa cuando no hace falta leerlos (la forma de `getPreciosDeLasTiendas`). */
const sinPreciosDeTiendas = () => ({ nombres: new Map<string, string>(), porSede: {} as Record<string, Record<string, number>> });

export async function cargarEtiquetasPantalla({
  modo,
  puedeEditar,
  conRotacion,
  esLider,
  conVitrina = false,
  sedeId = null,
}: {
  /** Las filas de una pantalla (`esDelModo`) o, en Catálogo ▸ Insignias, todas. */
  modo: ModoEtiquetas | "todas";
  /** Crear, editar y configurar (con o sin descuento, ADR-0293): lee las prendas, las puestas a mano y el costo. */
  puedeEditar: boolean;
  /** Unidades y ventas de 30 días de cada talla (ADR-0441): solo quien puede analizar (la puerta de `fn_analisis_sede`). */
  conRotacion: boolean;
  esLider: boolean;
  /** Modelo, color, categoría y foto de cada prenda a la venta (la vitrina de cada pase de Catálogo ▸ Insignias). */
  conVitrina?: boolean;
  /** La tienda de la cabecera: en Campañas, los descuentos que rigen ahí (ADR-0677). */
  sedeId?: string | null;
}) {
  const supabase = await createClient();
  // El costo, por la puerta que revisa el permiso (20260923193700). Sin él (no ve el dinero), `costo` 0 nunca queda «por debajo».
  const cargaCostos = puedeEditar ? getCostosVariantes() : Promise.resolve(null);
  // Los precios propios de cada tienda (ADR-0370), para el aviso de costo: una campaña vale en TODAS las tiendas y la caja de
  // cada una cobra su precio, así que el peor caso es el más bajo. Solo si el aviso puede salir. Nunca lanza.
  const cargaPreciosTiendas = puedeEditar
    ? cargaCostos.then((c) => (c === null ? sinPreciosDeTiendas() : getPreciosDeLasTiendas()))
    : Promise.resolve(sinPreciosDeTiendas());
  // Rotación: nunca lanza ni hace esperar más de 4 s; sin lectura, las tarjetas se ven como antes.
  const cargaRotacion = modo !== "campanas" && conRotacion ? getLecturaRotacion(esLider) : Promise.resolve(null);
  const cargaVitrina = conVitrina && puedeEditar ? leerVitrina(supabase) : Promise.resolve(null);

  // Las tiendas donde rige cada campaña (ADR-0486; sin filas = todas) y las tiendas para elegir. Si la función aún no existe en esa base
  // (PGRST202, la migración sin pegar), ninguna campaña está limitada y la hoja de Configurar no ofrece sedes.
  const cargaSedes = supabase.rpc("campanas_sedes");
  // Las ofertas de cada campaña («Tres preguntas», migración 20261023232000). Sin la función en esa base (PGRST202) o sin la llave, la
  // lista queda vacía y la hoja de Configurar no ofrece ofertas: la campaña sigue con su descuento de siempre.
  // De qué empresa es cada prenda (ADR-0463): para que el conteo de una oferta no cuente las de Claurè, que ninguna oferta alcanza salvo a propósito.
  // Sin la función (una base vieja) nadie es de Claurè: el conteo es el de antes.
  const cargaEmpresas = puedeEditar ? supabase.rpc("fn_empresas") : Promise.resolve({ data: null, error: null });
  // ADR-0683: qué aliadas entran a las campañas. Sin la lectura (base sin 20261121171000), la regla de antes: solo CLAURE se distingue.
  const cargaAliadas = puedeEditar
    ? (supabase.rpc("fn_aliadas_en_campanas" as never) as unknown as PromiseLike<{ data: { id: string; nombre: string; entra: boolean }[] | null; error: unknown }>)
    : Promise.resolve({ data: null, error: null });
  const cargaReglas = supabase.rpc("campana_reglas" as never) as unknown as PromiseLike<{ data: FilaRegla[] | null; error: { message: string } | null }>;
  // «Anunciar en la portada» de cada campaña (ADR-0655, 20261113234000), en su propia lectura: sin la columna en esa base todas se anuncian,
  // como antes, y la pantalla no se cae por una columna que todavía no está.
  const cargaAnuncios = supabase.from("etiquetas").select("id, anunciar_en_portada" as never) as unknown as PromiseLike<{
    data: { id: string; anunciar_en_portada: boolean }[] | null;
    error: { message: string } | null;
  }>;
  const cargaTiendas = getUbicaciones().then((u) => u.filter((x) => x.tipo === "tienda").map((x) => ({ id: x.id, nombre: x.nombre })));
  // El aviso de Campañas (ADR-0655, decisión 2 de Felipe): qué ofertas comparten prendas sin resolver. Solo en Campañas y para quien las
  // edita; sin la función en esa base (o si falla) no hay aviso: la caja ya cobra la que más le ahorra al cliente.
  const cargaChoques: PromiseLike<ParQueChoca[] | null> =
    modo === "campanas" && puedeEditar
      ? (supabase.rpc("campanas_ofertas_que_chocan" as never) as unknown as PromiseLike<{ data: FilaParQueChoca[] | null; error: unknown }>).then(
          (r) => (r.error ? null : paresDeFilas(r.data)),
          () => null,
        )
      : Promise.resolve(null);
  // Los descuentos de Campañas (ADR-0677, 20261118001000): los cajones de «Poner un %», que van arriba de las campañas y no se repiten como
  // campaña guardada. Sin la función en esa base (la web sale antes que el pegado) o si falla, `null`: la lista se dibuja como antes.
  const cargaDescuentos: PromiseLike<DescuentoDeLista[] | null> =
    modo === "campanas"
      ? (supabase.rpc("campanas_descuentos" as never, { p_ubicacion_id: sedeId } as never) as unknown as PromiseLike<{ data: unknown; error: unknown }>).then(
          (r) => (r.error ? null : leerDescuentos(r.data)),
          () => null,
        )
      : Promise.resolve(null);

  const [resEtiquetas, resCategorias, resEtiquetaCategorias, resFamilias, resPrendas, resManuales, preciosTiendas, resSedes, tiendas, resReglas, resEmpresas, resAnuncios, resAliadas] = await Promise.all([
    supabase.from("etiquetas").select("id, nombre, activo, notas, estado, estilo, icono, icono_imagen, icono_imagen_silueta, vigente_desde, vigente_hasta, descuento_pct").order("nombre"),
    supabase.from("categorias").select("id, nombre, prefijo, familia").eq("activo", true).order("nombre"),
    supabase.from("etiqueta_categorias").select("etiqueta_id, categoria_id"),
    supabase.from("familias").select("codigo, nombre"),
    puedeEditar
      ? leerTodas((desde, hasta) =>
          supabase
            .from("variantes")
            .select("id, sku, precio, color_codigo, talla:tallas ( valor ), producto:productos!inner ( id, referencia, categoria_id, empresa_id )")
            .eq("activo", true)
            .eq("producto.estado", "activo")
            .order("id")
            .range(desde, hasta),
          LECTURA_GRANDE,
        )
      : Promise.resolve({ data: [], error: null }),
    puedeEditar
      ? leerTodas((desde, hasta) =>
          supabase.from("variante_etiquetas").select("etiqueta_id, variante_id").order("variante_id").order("etiqueta_id").range(desde, hasta),
          LECTURA_GRANDE,
        )
      : Promise.resolve({ data: [], error: null }),
    cargaPreciosTiendas,
    cargaSedes,
    cargaTiendas,
    cargaReglas,
    cargaEmpresas,
    cargaAnuncios,
    cargaAliadas,
  ]);
  const sinAnuncio = new Set((resAnuncios.error ? [] : (resAnuncios.data ?? [])).filter((f) => f.anunciar_en_portada === false).map((f) => f.id));
  const idClaure = (resEmpresas.data ?? []).find((e) => e.clave === "claure")?.id ?? null;
  const aliadas = new Map(
    resAliadas.error || !resAliadas.data
      ? idClaure
        ? [[idClaure, { nombre: (resEmpresas.data ?? []).find((e) => e.id === idClaure)?.nombre ?? "CLAURE", entra: true }]]
        : []
      : resAliadas.data.map((a) => [a.id, { nombre: a.nombre, entra: a.entra }] as const),
  );

  const sedesDeCampana = new Map<string, string[]>();
  // Una lectura que falla deja todas las campañas «en todas las sedes»: lo que se ve es lo de siempre, y guardar no pisa nada que no se vio.
  for (const f of resSedes.error ? [] : (resSedes.data ?? [])) {
    sedesDeCampana.set(f.etiqueta_id, [...(sedesDeCampana.get(f.etiqueta_id) ?? []), f.ubicacion_id]);
  }
  const sedesDisponibles = !resSedes.error;
  const reglasDisponibles = !resReglas.error;
  // ¿La base ya guarda una oferta por talla y color (ADR-0682, 20261118232000)? Lo dice la columna `variantes` de `campana_reglas()`: con
  // ofertas se ve en sus filas; sin ninguna se le pregunta. Sin ella, la hoja no ofrece elegir tallas sueltas (la base ignoraría el dato).
  const filasDeReglas = reglasDisponibles ? (resReglas.data ?? []) : [];
  const ofertasPorVariante =
    reglasDisponibles &&
    (filasDeReglas.length > 0
      ? filasDeReglas.some((f) => "variantes" in f)
      : !(await (supabase.rpc("campana_reglas" as never) as unknown as { select: (c: string) => { limit: (n: number) => PromiseLike<{ error: unknown }> } }).select("variantes").limit(1)).error);
  const reglas = reglasDisponibles ? (resReglas.data ?? []).map(reglaDeFila) : [];

  const etiquetaCategorias = new Map<string, string[]>();
  for (const f of exigir(resEtiquetaCategorias, "las categorías de cada etiqueta")) {
    etiquetaCategorias.set(f.etiqueta_id, [...(etiquetaCategorias.get(f.etiqueta_id) ?? []), f.categoria_id]);
  }
  const todasLasEtiquetas = exigir(resEtiquetas, "las etiquetas del vocabulario").map((e) => ({
      id: e.id,
      nombre: e.nombre,
      activo: e.activo,
      notas: e.notas,
      estado: e.estado as "pendiente" | "aprobado" | "rechazado",
      estilo: estiloConocido(e.estilo),
      icono: dibujoElegido(e.icono),
      imagen: esRutaDeImagenDeInsignia(e.icono_imagen) ? e.icono_imagen : null,
      imagenSilueta: esRutaDeImagenDeInsignia(e.icono_imagen) && e.icono_imagen_silueta === true,
      vigenteDesde: e.vigente_desde,
      vigenteHasta: e.vigente_hasta,
      descuentoPct: e.descuento_pct,
      categoriaIds: (etiquetaCategorias.get(e.id) ?? []) as string[],
      sedeIds: sedesDeCampana.get(e.id) ?? [],
      anunciarEnPortada: !sinAnuncio.has(e.id),
    }));
  const etiquetas = todasLasEtiquetas.filter((e) => modo === "todas" || esDelModo(e.estilo, modo));
  // Las insignias que una oferta puede elegir (ADR-0655, por insignia): todas las que no son campaña, con sus categorías. `activa` dice si se
  // ofrece para elegir; una ya elegida que se desactivó sigue a la vista para poder quitarla.
  const insignias: InsigniaDeOferta[] = todasLasEtiquetas
    .filter((e) => e.estilo !== "campana")
    .map((e) => ({ id: e.id, nombre: e.nombre, activa: e.activo && e.estado === "aprobado", categoriaIds: e.categoriaIds }));
  const costos = await cargaCostos;
  // Qué insignias lleva cada prenda: marcada a mano o por una categoría de la insignia (la regla de la base,
  // `fn_oferta_alcanza_variante_con_insignias`). Lo cuenta la hoja de la oferta al elegir insignias. Solo las vivas (activas y aprobadas):
  // una oferta no llega a las prendas de una insignia desactivada (ADR-0655, Felipe 2026-11-14), y la hoja cuenta lo mismo que la caja.
  const manualesPorPrenda = new Map<string, string[]>();
  const vivas = insignias.filter((i) => i.activa);
  const idsInsignias = new Set(vivas.map((i) => i.id));
  for (const f of exigir(resManuales, "las prendas puestas a mano")) {
    if (idsInsignias.has(f.etiqueta_id)) manualesPorPrenda.set(f.variante_id, [...(manualesPorPrenda.get(f.variante_id) ?? []), f.etiqueta_id]);
  }
  const insigniasPorCategoria = new Map<string, string[]>();
  for (const i of vivas) for (const c of i.categoriaIds) insigniasPorCategoria.set(c, [...(insigniasPorCategoria.get(c) ?? []), i.id]);
  const prendasConCosto = exigir(resPrendas, "las prendas para el aviso de costo").map((v) => {
    // El precio más bajo al que se cobra en cualquier tienda (el de la prenda o el propio de una), y cuál tienda lo fija.
    const bajo = precioMasBajoEnTiendas(Number(v.precio), v.id, preciosTiendas.porSede, preciosTiendas.nombres);
    return {
      id: v.id,
      categoriaId: v.producto?.categoria_id ?? null,
      precio: bajo.precio,
      enSede: bajo.sede,
      costo: costos?.get(v.id) ?? 0,
      nombre: `${v.producto?.referencia ?? "Prenda"} (${v.sku})`,
      // Una prenda es un modelo en un color, con la misma clave que el pase de Insignias (`prendasDelSello`): la hoja y el pase cuentan igual.
      modelo: `${v.producto?.id ?? v.id}·${v.color_codigo ?? ""}`,
      // El modelo elegible uno por uno en una oferta (ADR-0655): el producto, con todas sus tallas y colores, y su nombre.
      productoId: v.producto?.id ?? undefined,
      referencia: v.producto?.referencia ?? undefined,
      // Su talla: la hoja de una oferta deja elegir tallas sueltas de un modelo (ADR-0682).
      talla: v.talla?.valor ?? null,
      ...duenaEnCampanas(v.producto?.empresa_id ? aliadas.get(v.producto.empresa_id) : undefined),
      insignias: [...new Set([...(manualesPorPrenda.get(v.id) ?? []), ...(v.producto?.categoria_id ? (insigniasPorCategoria.get(v.producto.categoria_id) ?? []) : [])])],
    };
  });
  const variantesManuales: Record<string, string[]> = {};
  for (const f of exigir(resManuales, "las prendas puestas a mano")) {
    (variantesManuales[f.etiqueta_id] ??= []).push(f.variante_id);
  }
  const nombreFamilia = new Map(exigir(resFamilias, "las familias").map((f) => [f.codigo, f.nombre]));
  const categorias = exigir(resCategorias, "las categorías").map((c) => ({
    id: c.id,
    nombre: c.nombre,
    familia: (c.familia && nombreFamilia.get(c.familia)) || "Sin familia",
    // El ícono de la categoría en la etiqueta de la hoja «Configuración» (ADR-0488): `SinFoto` lo decide por el prefijo y el código de familia.
    prefijo: c.prefijo,
    familiaCodigo: c.familia,
  }));
  const vitrina = await cargaVitrina;
  const prendasVitrina: TallaVitrina[] | null = vitrina
    ? exigir(resPrendas, "las prendas para el aviso de costo").map((v) => {
        const categoria = v.producto?.categoria_id ? vitrina.categorias.get(v.producto.categoria_id) ?? null : null;
        const color = v.color_codigo ? vitrina.colores.get(v.color_codigo) : undefined;
        return {
          id: v.id,
          categoriaId: v.producto?.categoria_id ?? null,
          productoId: v.producto?.id ?? v.id,
          referencia: v.producto?.referencia ?? "Prenda",
          colorCodigo: v.color_codigo,
          colorNombre: color?.nombre ?? null,
          colorHex: color?.hex ?? null,
          categoria,
          fotoUrl: v.producto?.id ? fotoDeVariante(vitrina.fotos.get(v.producto.id) ?? [], v.color_codigo) : null,
        };
      })
    : null;
  return {
    etiquetas,
    insignias,
    categorias,
    prendasConCosto,
    variantesManuales,
    rotacion: await cargaRotacion,
    prendasVitrina,
    tiendas: sedesDisponibles ? tiendas : [],
    reglas,
    reglasDisponibles,
    ofertasPorVariante,
    // El nombre de cada campaña (de todos los modos): Catálogo ▸ Insignias nombra la campaña de una oferta que usa la insignia que se
    // desactiva (ADR-0655).
    choquesAbiertos: await cargaChoques,
    descuentos: await cargaDescuentos,
    nombresDeCampanas: Object.fromEntries(todasLasEtiquetas.filter((e) => e.estilo === "campana").map((e) => [e.id, e.nombre])) as Record<string, string>,
  };
}

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Lo que una prenda dice de su dueña para una oferta (ADR-0683): de una aliada que entra (solo si la oferta la incluye) o que no entra (nunca). */
function duenaEnCampanas(a: { nombre: string; entra: boolean } | undefined): { deClaure?: boolean; fueraDeCampanas?: boolean; aliada?: string } {
  if (!a) return {};
  return a.entra ? { deClaure: true, aliada: a.nombre } : { fueraDeCampanas: true, aliada: a.nombre };
}

/** Los nombres y tonos de colores, todas las categorías (con su prefijo, que decide el ícono) y las fotos de cada producto. Los colores
 *  y las categorías incluyen los desactivados: una prenda vieja puede tener uno. Las fotos no lanzan: sin ellas, la prenda sin foto. */
async function leerVitrina(supabase: Supabase) {
  const [resColores, resCategorias, resFotos] = await Promise.all([
    supabase.from("colores").select("codigo, nombre, hex"),
    supabase.from("categorias").select("id, nombre, prefijo, familia"),
    leerTodas((desde, hasta) => supabase.from("producto_fotos").select("producto_id, url, color_codigo, orden, es_principal").order("id").range(desde, hasta), LECTURA_GRANDE),
  ]);
  const colores = new Map(exigir(resColores, "los colores").map((c) => [c.codigo, { nombre: c.nombre, hex: c.hex }]));
  const categorias = new Map(exigir(resCategorias, "las categorías de las prendas").map((c) => [c.id, { nombre: c.nombre, prefijo: c.prefijo, familia: c.familia }]));
  const fotos = new Map<string, FotoCruda[]>();
  if (resFotos.error) console.error("fotos de la vitrina de Insignias:", resFotos.error.message);
  for (const f of resFotos.data ?? []) {
    const lista = fotos.get(f.producto_id) ?? [];
    lista.push({ url: f.url, orden: f.orden, es_principal: f.es_principal, color_codigo: f.color_codigo });
    fotos.set(f.producto_id, lista);
  }
  return { colores, categorias, fotos };
}
