import Link from "next/link";
import { Suspense } from "react";
import { EsperaPantalla } from "@/components/ui/Espera";
import { getPendientesDeLaSede } from "@/lib/recepcion-conteo";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { BadgePercent, ClipboardCheck, LayoutGrid, PackagePlus, Plus, Rows3, SignpostBig } from "lucide-react";
import { exigirModulo, puede, veCostoDePrendaDe, veModulo } from "@/lib/persona-actual";
import { createClient } from "@/lib/supabase/server";
import {
  filtrosProductosDesdeParams,
  conSede,
  paginaProductosDesdeParams,
  leerListaYConteos,
  completarProductos,
  getExistenciasProductos,
  getTemporadasCatalogo,
  type ParamsProductosListado,
} from "@/lib/catalogo-v2";
import { leerCategorias, leerColores, leerMarcas, leerProveedores, leerTallas } from "@/lib/vocabularios";
import { activas as vigentes } from "@/lib/vocabularios-reglas";
import { getEmpresasAqui } from "@/lib/empresas-de-sede";
import { empresaDelListado, insigniaDeEmpresa, opcionesDeEmpresa } from "@/lib/empresas-de-sede-reglas";
import { ProductosTabla } from "@/components/ProductosTabla";
import { ProductosGrilla } from "@/components/ProductosGrilla";
import { SelectorTamanoGrilla } from "@/components/SelectorTamanoGrilla";
import { FiltrosProductos } from "@/components/FiltrosProductos";
import { PaginacionPaginas } from "@/components/Paginacion";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";
import { SegmentoEnlaces } from "@/components/ui/SegmentoEnlaces";
import { EXPLICACION_STOCK_TOTAL, mensajeSinResultados, muestraDescontinuadas } from "@/lib/productos-stock";
import { COOKIE_TAMANO_GRILLA, leerTamanoGrilla } from "@/lib/tamano-grilla";
import { limitesRedondeados } from "@/lib/productos-filtro-precio";
import { COOKIE_PANEL_FILTROS, leerPanelFiltros } from "@/lib/panel-filtros";
import { compararTallas } from "@/lib/tallas";
import { BotonEnlace } from "@/components/ui/campos";
import { urlRotulos } from "@/lib/rotulos-reglas";
import { PendienteDeCabecera } from "@/components/PendienteDeCabecera";
import { getPorRevisarResumen } from "@/lib/revisar-productos-datos";
import { getPosiblesDuplicados } from "@/lib/posibles-duplicados";
import { PosiblesDuplicados } from "@/components/fusionar-productos/PosiblesDuplicados";
import { getPreciosDeLasTiendas } from "@/lib/precios-sede-datos";
import { preciosDeTiendaPorProducto } from "@/lib/precio-sede-reglas";
import { variantesQueSeVenden } from "@/lib/productos-vista";
import { campanasQueCobra } from "@/lib/etiquetas-precio";
import { hoyLima } from "@/lib/fechas-lima";
import { tonosDeLasMezclas } from "@/lib/color-combinado";

// Fase UI 1 (2026-09-11): pantalla nueva, no una migración de
// `inventario/producto` (V1) — esa ruta es un formulario de alta que depende
// de `marca`, `foto_url` y `categorias.tallas_sugeridas` (ninguno existe en
// V2). Esta es solo lectura del catálogo V2: producto, categoría, variante
// (SKU/talla/color/precio/costo) y sus códigos de barra. Alta de producto
// queda para Fase 2 (requiere decidir con Felipe el flujo, no solo el CRUD).
//
// Fase UI 2 (2026-09-14): la tabla plana (una fila por variante) se vuelve
// ilegible con más de ~20 filas. `ProductosAgrupados` la reemplaza por el
// patrón de `trix/catalogo-vocabulario` (V1) — un producto, expandible a sus
// variantes — sin traer con él el stock que V1 mostraba ahí: en V2 eso es
// `/inventario`, a propósito separado de "qué existe".
//
// 2026-09-28 (ADR-0254): `ProductosAgrupados` pasa a `ProductosTabla` (planilla con foto, colores, margen y
// ficha de variantes, tarjetas en el celular), la cabecera es la de Ventas (`EncabezadoPagina`) y los filtros
// son los plegables de la Grilla en las dos vistas.
//
// Fase UI 3 (2026-09-15): de filtrar/paginar TODO el catálogo en memoria del
// cliente (`getCatalogo()`) a filtros en la URL + Postgres
// (`fn_productos`/`fn_productos_resumen`; desde 2026-10-02 `fn_productos_listado`/`fn_productos_facetas`, ADR-0308), mismo patrón que Movimientos —
// ver `20260915160000_productos_listado_filtros.sql` para las decisiones
// (paginado por número de página, por qué el stock entra acá ahora).
// `getCatalogo()` sigue existiendo para quien necesite el catálogo entero
// sin filtrar (el escáner de Vender).
//
// Fase 2 (2026-09-15): alta de producto con matriz talla×color, en
// `/productos/nuevo` — RPC `crear_producto_con_variantes`, candado real de
// Líder o terminal administrativa ahí (ADR-0160); `puede(persona, "editarCatalogo")` de acá solo decide si el botón se
// MUESTRA. Editar un producto ya existente sigue en `ProductoForm`
// (`/productos/[id]/editar`): la matriz es para crear varias variantes de
// una sola vez, no tiene sentido para una que ya existe.
//
// 2026-11-10 (ADR-0628, act.): la página se dibuja en dos tiempos. Felipe: «cuando le doy clic a Productos desde otro módulo no me deja
// ingresar y después de unos segundos recién entra». La lista hace 16 lecturas (~2,6 s medidos en producción) y esta carpeta no tiene
// `loading.tsx`: al llegar desde una pantalla de Catálogo (Marcas, Categorías…) o con «Volver» desde una ficha, Next no tenía nada que
// mostrar y dejaba la pantalla anterior quieta hasta el final. Ahora la página responde al instante con el esqueleto y la lista entra
// cuando están sus datos. El límite va AQUÍ y no en un `productos/loading.tsx`: ese envolvería también la ranura `@modal`, y abrir el
// historial de una prenda dibujaría un esqueleto de pantalla entera debajo de la lista. Cambiar un filtro no lo muestra: React deja la
// lista a la vista mientras llega la nueva (el buscador tiene su «Buscando…»).
export default function ProductosPage({ searchParams }: { searchParams: Promise<ParamsProductosListado> }) {
  return (
    <Suspense fallback={<EsperaPantalla />}>
      <ListaDeProductos searchParams={searchParams} />
    </Suspense>
  );
}

async function ListaDeProductos({ searchParams }: { searchParams: Promise<ParamsProductosListado> }) {
  const persona = await exigirModulo("productos"); // ADR-0161: URL directa sin el módulo en su rol → «Sin acceso»
  const params = await searchParams;
  // «Hay en …» y «Sin stock en …» miran la sede elegida arriba; en CAYLA Global no hay una (ADR-0275) y no se aplican.
  const enSede = persona.vista !== "global";
  // relleno-a-proposito: ADR-0505: CLAURE solo existe donde opera (Lima). En una sede con una sola empresa la lista pide solo esa, aunque la URL diga
  // otra; en Lima y en CAYLA Global, la elegida en «Tienda». Va antes de la lista porque la decide. Sin respuesta, como antes.
  const empresasAqui = await getEmpresasAqui(enSede ? persona.ubicacionId : null).catch(() => null);
  const desdeUrl = filtrosProductosDesdeParams(params);
  const filtros = conSede({ ...desdeUrl, empresaId: empresaDelListado(desdeUrl.empresaId, empresasAqui) }, enSede ? persona.ubicacionId : null);
  const pagina = paginaProductosDesdeParams(params);
  const vista = params.vista === "tabla" ? "tabla" : "grilla";
  // El tamaño de las tarjetas que esta máquina dejó la última vez (Felipe, 2026-09-29): cookie leída acá para que la primera
  // pintura ya salga con las columnas correctas (ver `lib/tamano-grilla.ts`).
  const galletas = await cookies();
  const tamanoGrilla = leerTamanoGrilla(galletas.get(COOKIE_TAMANO_GRILLA)?.value);
  // Si el panel de filtros nace abierto o cerrado en este equipo (Felipe, 2026-10-02: abierto, salvo que aquí se cerró).
  const panelFiltros = leerPanelFiltros(galletas.get(COOKIE_PANEL_FILTROS)?.value);
  const supabase = await createClient();

  // Grilla ⇄ tabla (ADR-0077): reconstruye la URL con todos los filtros vigentes, solo
  // cambia `vista`. Grilla es el default, así que no ensucia la URL.
  function hrefConVista(v: "grilla" | "tabla") {
    const p = new URLSearchParams();
    for (const [k, val] of Object.entries(params)) if (val && k !== "vista") p.set(k, val);
    if (v !== "grilla") p.set("vista", v);
    const qs = p.toString();
    return qs ? `/productos?${qs}` : "/productos";
  }

  const editaCatalogo = puede(persona, "editarCatalogo");
  // «Eliminar» en la tarjeta y en la tabla (ADR-0252, act. 2026-10-03): quien edita el catálogo, igual que la base
  // (`fn_puede_editar_catalogo`). Antes, solo Líder: la cuenta de almacén creaba productos y no podía deshacer un error.
  const [activas, todasLasCategorias, coloresLeidos, todasLasMarcas, todosLosProveedores, todasLasTallas, temporadas, porRevisar, recibidoPorCrear, posiblesDuplicados] = await Promise.all([
    // La lista y, con sus mismos filtros, cuántas hay en cada opción, el rango real del precio y sus tramos (ADR-0308), en UN viaje a la
    // base (ADR-0756: antes eran dos, y cada uno calculaba el mismo filtro). Sin conteos (`null`, si fallan): opciones sin número.
    leerListaYConteos(filtros, pagina),
    // Las listas de los filtros salen de los vocabularios guardados (ADR-0765): con la copia al día, ninguna consulta. Vienen enteras (también
    // lo desactivado) y por nombre; abajo cada una se queda con lo suyo y con las columnas que usa.
    leerCategorias(),
    // La carta entera, también la desactivada: un color apagado sigue siendo el acompañante de una mezcla y su punto se parte con él
    // (ADR-0643). El filtro de colores ofrece solo los activos.
    leerColores(),
    // Marcas y proveedores, para los filtros (ADR-0109).
    leerMarcas(),
    leerProveedores(),
    leerTallas(),
    // relleno-a-proposito: La lista cerrada de temporadas, para su filtro. `null` si no se pudo: la píldora no aparece, el resto sigue.
    getTemporadasCatalogo().catch(() => null),
    // ADR-0371: cuántas prendas propuestas esperan que alguien las apruebe. Solo a quien puede revisarlas; `null` si no se pudo saber
    // (la función aún no está en la base): sin número no se avisa nada, nunca un «0» que diga que no hay.
    editaCatalogo ? getPorRevisarResumen() : Promise.resolve(null),
    // ADR-0393 (decisión 4): lo nuevo que llegó a la sede y todavía no existe en el catálogo («por crear»). `null` si la base no lo sabe.
    getPendientesDeLaSede(persona.ubicacionId),
    // ADR-0650 (decisión 3): las fichas que parecen la misma prenda, para fusionarlas. Solo a quien edita el catálogo; `null` si no se pudo.
    editaCatalogo ? getPosiblesDuplicados() : Promise.resolve(null),
  ]);
  // ADR-0467 + ADR-0505: la píldora «Tienda» solo donde conviven dos empresas (Lima, Global); en Trujillo no hay nada que elegir.
  const empresas = opcionesDeEmpresa(empresasAqui);

  // Lo escrito solo existe entre las descontinuadas: se vuelve a pedir la lista sin el filtro de Estado (y sus conteos, o las
  // píldoras saldrían vacías). Va antes de mirar la página: la 2 de esa lista existe aunque la de activas esté vacía.
  const soloDescontinuadas = muestraDescontinuadas(filtros, activas.facetas?.facetas.estado);
  const conTodos = { ...filtros, estado: undefined };
  const { lista, facetas } = soloDescontinuadas ? await leerListaYConteos(conTodos, pagina) : activas;

  // Lo de la sede elegida arriba para cada producto de esta página (ADR-0270): la misma cifra que Existencias. Va después de la
  // lista. «A quién pedirle» se quitó el 2026-10-07 (Felipe): repetía Disponibilidad ▸ «Pedir a proveedor» + Proveedor.
  // Una página que ya no existe (se descontinuó lo único que había en la 2, se volvió con «← Productos» a una página vieja):
  // a la primera, con los mismos filtros. Sin esto la pantalla decía «0 productos», escondía la paginación y avisaba de
  // descontinuadas aunque hubiera activas en la página 1.
  if (lista.productos.length === 0 && pagina > 1) {
    const p = new URLSearchParams();
    for (const [k, val] of Object.entries(params)) if (val && k !== "pagina") p.set(k, val);
    redirect(p.size > 0 ? `/productos?${p.toString()}` : "/productos");
  }

  // Si la lista de activas sale vacía, cuántas descontinuadas sí calzan: ya lo trae el conteo de «Estado» (con los demás
  // filtros puestos). Sin conteos, no se avisa.
  const descontinuadas =
    lista.totalProductos === 0 && filtros.estado === "activo" ? (facetas?.facetas.estado?.descontinuado ?? 0) : 0;
  const [resultado, existencias, preciosTiendas, campanas] = await Promise.all([
    // Lo que el listado no trae (descripción, tejido, patrón, empresa, rasgos, la foto general), solo para la lista que se va a dibujar
    // y a la vez que lo demás que se lee por prenda. Devuelve la misma página, ya completa.
    completarProductos(lista),
    getExistenciasProductos(
      lista.productos.map((p) => p.productoId),
      persona.ubicacionId
    ),
    // «2 precios» (Felipe 2026-10-09): qué tiendas venden cada prenda a otro precio. Si no se puede leer, no hay insignia.
    getPreciosDeLasTiendas(),
    // relleno-a-proposito: Lo que cobra la caja HOY con su campaña (ADR-0472, Felipe 2026-10-21): la misma lectura que la etiqueta de papel. Si no responde,
    // las tarjetas muestran el precio de lista, como antes de esto: la lista no se cae por una campaña.
    campanasQueCobra(supabase, hoyLima(), lista.productos.flatMap((p) => p.variantes.map((v) => v.varianteId))).catch(() => null),
  ]);
  const campanasHoy = campanas ? Object.fromEntries(campanas) : undefined;
  // El precio de cada prenda en CADA tienda (para «2 precios»: cuenta precios distintos, no tiendas), y el de la tienda elegida arriba
  // para el precio grande de la tarjeta y la fila (Felipe 2026-10-10: en TRU, FAL-0008 decía S/ 79.90 y la caja cobraba 69.90). En
  // CAYLA Global no hay tienda: el de la prenda.
  const preciosTienda = preciosDeTiendaPorProducto(
    // Cada talla que se vende y su precio de la prenda: el precio de una tienda se arma talla por talla (una excepción por combinación, 2026-10-28).
    resultado.productos.map((p) => ({
      productoId: p.productoId,
      precios: Object.fromEntries(variantesQueSeVenden(p.variantes).filter((v) => v.precio > 0).map((v) => [v.varianteId, v.precio])),
    })),
    preciosTiendas.porSede,
    preciosTiendas.nombres,
  );
  const preciosAqui = enSede ? preciosTiendas.porSede[persona.ubicacionId] : undefined;

  const categoriasLeidas = vigentes(todasLasCategorias);
  const categoriasOpciones = categoriasLeidas.map((c) => ({ id: c.id, nombre: c.nombre }));
  // Cada producto lleva el prefijo y la familia de su categoría (de la misma lectura de arriba, sin otra consulta): de ahí sale el
  // ícono de su miniatura cuando no tiene foto (ADR-0333). Una categoría desactivada no está en la lectura: esa prenda dibuja la percha.
  const categoriaPorId = new Map(categoriasLeidas.map((c) => [c.id, c] as const));
  const tonosPorNombre = tonosDeLasMezclas(coloresLeidos, "nombre");
  // Y la insignia de su empresa donde conviven dos (ADR-0505): «CLAURE» en Lima y en Global; nada en Trujillo ni para CAYLA.
  const productos = resultado.productos.map((p) => {
    const c = p.categoriaId ? categoriaPorId.get(p.categoriaId) : undefined;
    const empresa = insigniaDeEmpresa(p.empresaId, empresasAqui);
    // Una mezcla («Hueso con azul») lleva sus tonos: la grilla, la tabla y la vista rápida parten su punto (ADR-0643).
    const variantes = p.variantes.map((v) => (v.color && tonosPorNombre[v.color] ? { ...v, colorTonos: tonosPorNombre[v.color] } : v));
    return { ...p, variantes, ...(c ? { categoriaPrefijo: c.prefijo, categoriaFamilia: c.familia } : {}), empresa };
  });
  const coloresOpciones = coloresLeidos.filter((c) => c.activo).map((c) => ({ id: c.codigo, nombre: c.nombre, hex: c.hex, familia: c.familia_color, tipo: c.tipo, tonos: tonosPorNombre[c.nombre] ?? null }));
  // En su orden de curva (S · M · L, 28 · 30 · 32), no alfabético (L, M, S).
  const tallasOpciones = vigentes(todasLasTallas)
    .map((t) => ({ id: t.id, nombre: t.valor }))
    .sort((a, b) => compararTallas(a.nombre, b.nombre));

  // Lo que la frase no alcanza a decir: en el globo del «?», un paso más abajo (ronda 18 de /unificar, 2026-10-30).
  const ayudaProductos = (
    <>
      <span className="block">
        Aquí está todo el catálogo. Desde aquí creas una prenda nueva, corriges sus datos, la descontinúas o imprimes sus etiquetas.
      </span>
      <span className="mt-2 block">{EXPLICACION_STOCK_TOTAL}</span>
      <span className="mt-2 block">
        El detalle por talla y sede está en{" "}
        <Link href="/inventario" className="underline underline-offset-2 hover:no-underline">
          Existencias
        </Link>
        .
      </span>
    </>
  );

  return (
    <div className="space-y-6">
      {/* La cabecera de Ventas e Inventario (ADR-0220), pedida por Felipe para Productos el 2026-09-28 (ADR-0254). */}
      <EncabezadoPagina
        sede={persona.ubicacionEtiqueta}
        titulo="Productos"
        subtitulo="Cada prenda del catálogo con sus colores, tallas, precios y cuántas hay en tu sede."
        ayuda={ayudaProductos}
        accionesLlenan
        acciones={
          <>
            {/* Grilla o Tabla muestran el mismo catálogo de otra forma: el segmento de modo del sistema, con su icono y su
                palabra (ADR-0358). */}
            <SegmentoEnlaces
              etiquetaAccesible="Cómo ver el catálogo"
              activo={vista}
              reemplazar={false}
              guia="productos.vista"
              opciones={[
                { valor: "grilla", etiqueta: "Grilla", href: hrefConVista("grilla"), icono: <LayoutGrid aria-hidden />, guia: "productos.vista-grilla" },
                { valor: "tabla", etiqueta: "Tabla", href: hrefConVista("tabla"), icono: <Rows3 aria-hidden />, guia: "productos.vista-tabla" },
              ]}
              soloIconoEnCelular
            />
            {/* Rótulos de anaquel (ADR-0366) a la vista sin marcar nada (Felipe, 2026-10-09: «no encuentro el botón»): abre su buscador
                y «Volver» regresa a esta misma vista. Con prendas marcadas, la barra de abajo los lleva ya elegidos. */}
            {/* En el celular todas las acciones van en UNA fila de íconos (2026-10-09; desde el 2026-11-17 también «Nuevo producto»,
                Felipe): cada una conserva su palabra para el lector de pantalla, al pasar el mouse y desde 640 px. «Nuevo producto» parte
                de 44 px, como los demás, y se estira hasta el margen con lo que sobre en cada teléfono (`max-sm:grow` + `accionesLlenan`):
                4 px en uno de 350, 29 en uno de 375, 84 en uno de 430. Con un ancho fijo de 58 px se caía solo a otra fila a 350 px. */}
            <BotonEnlace href={urlRotulos([], { productos: hrefConVista(vista) }) ?? "/rotulos"} peso="fantasma" title="Rótulos" className="max-sm:min-w-11 max-sm:!px-3" data-guia="productos.rotulos">
              <SignpostBig aria-hidden className="h-4 w-4" />
              <span className="max-sm:sr-only">Rótulos</span>
            </BotonEnlace>
            {/* ADR-0641: las prendas cuyo precio conviene mirar, con su costo y sus parecidas; la IA propone, la persona aplica. */}
            {editaCatalogo && veCostoDePrendaDe(persona) && (
              <BotonEnlace href="/productos/revisar-precios" peso="fantasma" title="Revisar precios" className="max-sm:min-w-11 max-sm:!px-3" data-guia="productos.revisar-precios">
                <BadgePercent aria-hidden className="h-4 w-4" />
                <span className="max-sm:sr-only">Revisar precios</span>
              </BotonEnlace>
            )}
            {/* Lo pendiente del catálogo (Felipe 2026-11-17): un botón con su número y su latido por cada cosa, no una tarjeta de
                aviso bajo la cabecera. Cada uno desaparece solo cuando no queda nada. */}
            {/* ADR-0371: una prenda que se creó en un conteo o desde el Taller espera que quien edita el catálogo la apruebe o la
                rechace; mientras tanto se puede vender. Vive aquí y no en la ficha (Felipe 2026-10-02). */}
            {porRevisar !== null && porRevisar > 0 && (
              <PendienteDeCabecera
                guia="productos.por-revisar"
                icono={<ClipboardCheck aria-hidden className="h-4 w-4" />}
                palabra="Por revisar"
                titulo={porRevisar === 1 ? "1 prenda por revisar" : `${porRevisar.toLocaleString("es-PE")} prendas por revisar`}
                n={porRevisar}
                href="/productos/por-revisar"
              />
            )}
            {/* Las fichas que parecen repetidas (ADR-0650). */}
            {posiblesDuplicados && posiblesDuplicados.length > 0 && <PosiblesDuplicados pares={posiblesDuplicados} />}
            {/* ADR-0393 (decisión 4): lo que llegó y se contó como «nuevo» espera su ficha. Se crea desde Recibir («Crear ahora»),
                con las tallas y colores que llegaron: así la prenda nace con su stock contado. */}
            {recibidoPorCrear && recibidoPorCrear.porCrear > 0 && (
              <PendienteDeCabecera
                guia="productos.por-crear"
                icono={<PackagePlus aria-hidden className="h-4 w-4" />}
                palabra="Por crear"
                titulo={
                  recibidoPorCrear.porCrear === 1
                    ? "1 prenda recibida por crear: se crea desde Recibir"
                    : `${recibidoPorCrear.porCrear.toLocaleString("es-PE")} prendas recibidas por crear: se crean desde Recibir`
                }
                n={recibidoPorCrear.porCrear}
                href="/recibir"
              />
            )}
            {editaCatalogo && (
              <BotonEnlace href="/productos/nuevo" peso="primario" title="Nuevo producto" className="max-sm:min-w-11 max-sm:grow max-sm:!px-3" data-guia="productos.nuevo">
                <Plus aria-hidden className="h-3.5 w-3.5 max-sm:h-4 max-sm:w-4" />
                <span className="max-sm:sr-only">Nuevo producto</span>
              </BotonEnlace>
            )}
          </>
        }
      />


      {/* Las prendas sin temporada ya no tienen aviso propio (Felipe 2026-11-13: ocupaba mucho para lo que decía): se filtran
          con «Por completar ▸ Sin temporada», junto a lo demás que le falta a la ficha. Se completan de a varias en Atributos ▸
          Temporadas ▸ Por completar. */}
      <FiltrosProductos
        categorias={categoriasOpciones}
        colores={coloresOpciones}
        tallas={tallasOpciones}
        marcas={vigentes(todasLasMarcas).map(({ id, nombre }) => ({ id, nombre }))}
        proveedores={vigentes(todosLosProveedores).map(({ id, nombre }) => ({ id, nombre }))}
        totalProductos={resultado.totalProductos}
        soloDescontinuadas={soloDescontinuadas}
        limitesPrecio={limitesRedondeados(facetas?.precio ?? null)}
        facetas={facetas}
        veCosto={puede(persona, "verDineroCompras")}
        panelInicial={panelFiltros}
        sede={enSede ? persona.ubicacionEtiqueta : null}
        temporadas={temporadas ? temporadas.lista.map((t) => ({ id: t.clave, nombre: t.nombre })) : null}
        empresas={empresas}
        // El tamaño de las tarjetas, al final de la fila del conteo (2026-10-09): en el celular era una fila más entre el orden y las
        // prendas. Solo en la Grilla: la Tabla no tiene tarjetas. La `key` es porque `FiltrosProductos` lo dibuja entre hermanos y React
        // pide key a un elemento que llega del servidor (aviso «unique key prop» en la consola, 2026-10-10).
        junto={vista === "grilla" && resultado.totalProductos > 0 ? <SelectorTamanoGrilla key="tamano-grilla" inicial={tamanoGrilla} /> : null}
      />

      {/* `data-resultados`: se atenúa mientras el buscador espera a la base (useBusquedaEnUrl). */}
      <div data-resultados className="space-y-6">
        {vista === "grilla" ? (
          <ProductosGrilla
            productos={productos}
            existencias={existencias}
            veExistencias={veModulo(persona, "existencias")}
            veMovimientos={veModulo(persona, "movimientos")}
            ubicacionId={persona.ubicacionId}
            sede={persona.ubicacionEtiqueta}
            puedeEditar={editaCatalogo}
            puedeEliminar={editaCatalogo}
            mensajeVacio={mensajeSinResultados(filtros, { descontinuadas })}
            hrefLimpiar="/productos"
            tamanoInicial={tamanoGrilla}
            preciosTienda={preciosTienda}
            preciosAqui={preciosAqui}
            campanasHoy={campanasHoy}
          />
        ) : (
          <ProductosTabla
            productos={productos}
            existencias={existencias}
            ubicacionId={persona.ubicacionId}
            sede={persona.ubicacionEtiqueta}
            puedeEditar={editaCatalogo}
            veExistencias={veModulo(persona, "existencias")}
            puedeEliminar={editaCatalogo}
            veDinero={puede(persona, "verDineroCompras")}
            mensajeVacio={mensajeSinResultados(filtros, { descontinuadas })}
            hrefLimpiar="/productos?vista=tabla"
            preciosTienda={preciosTienda}
            preciosAqui={preciosAqui}
            campanasHoy={campanasHoy}
          />
        )}

        <div data-guia="productos.paginacion">
        <PaginacionPaginas
          pagina={resultado.pagina}
          totalPaginas={resultado.totalPaginas}
          totalItems={resultado.totalProductos}
          params={{ ...params, pagina: undefined }}
          pathname="/productos"
          sustantivo={["producto", "productos"]}
        />
        </div>
      </div>
    </div>
  );
}
