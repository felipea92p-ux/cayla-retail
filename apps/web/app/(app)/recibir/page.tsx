import Link from "next/link";
import { redirect } from "next/navigation";
import type { CSSProperties } from "react";
import { accionesDeCompraDe, puede, requirePersonaActualV2, veModulo } from "@/lib/persona-actual";
import { getCatalogoDeLaSede } from "@/lib/catalogo-v2";
import { listarPorRecibir, getLineasCompra, getRecepcionesRecientes, filtrosDesdeParams, getProveedoresActivos, type ParamsCompras } from "@/lib/compras";
import type { CompraResumen } from "@/lib/compras-reglas";
import { getResumenRecepciones, listarRecepcionesCompras, listarRecepcionesSinComprobante } from "@/lib/compras-indicadores";
import { getComprasConNotaFaltante } from "@/lib/saldo-favor";
import { hoyLima, sumarDias } from "@/lib/fechas-lima";
import { filtrosRecibidasDesdeParams, hayFiltrosRecibidas, resultadoDesdeParam } from "@/lib/recibidas-filtros-reglas";
import { getEnviosDeLotes } from "@/lib/envio";
import { getTrasladosEnCurso, type TrasladoResumen } from "@/lib/traslados";
import { comprobanteSinMontos, kpisDeLaLista, lineaSinCosto, trasladosHaciaAca } from "@/lib/envio-reglas";
import { AvisoTrasladosEnCamino } from "@/components/AvisoTrasladosEnCamino";
import { valorPorRecibirDeMiTienda } from "@/lib/reparto-reglas";
import { RecepcionEnvio } from "@/components/RecepcionEnvio";
import { KpisRecibir } from "@/components/KpisRecibir";
import { RecepcionesCompraLista } from "@/components/RecepcionesCompraLista";
import { FiltrosRecibidas } from "@/components/FiltrosRecibidas";
import { Paginacion, leerCursor } from "@/components/Paginacion";
import { Volver } from "@/components/ui/Volver";
import { TarjetaCifra } from "@/components/ui/TarjetaCifra";
import { CifraQueCuenta } from "@/components/ui/CifraQueCuenta";
import { ID_CARGO_ESPECIAL } from "@/lib/cargo-especial";
import { codigoDeEtiqueta } from "@/lib/prenda-reglas";
import { getMarcasPorProveedor, getRubrosEnUso } from "@/lib/proveedores";
import { LlegoMercaderia } from "@/components/LlegoMercaderia";
import { TrabajoPorSede } from "@/components/ui/TrabajoPorSede";
import { claveDeLaRecepcion } from "@/lib/recibir-cambio-de-sede";
import { RecepcionesRecientes } from "@/components/RecepcionesRecientes";
import { FunnelX, PackageOpen, Receipt, Tag, TriangleAlert } from "lucide-react";
import { BotonVer } from "@/components/ui/BotonDescargar";
import { Vacio } from "@/components/ui/Vacio";
import { BotonEnlace } from "@/components/ui/campos";
import { AccionSinAviso, BotonSinAviso, SinAvisoProvider } from "@/components/recepcion-conteo/SinAvisoContexto";
import { EnviosParaRecibir } from "@/components/recepcion-envio/EnviosParaRecibir";
import { EnviosDeLaSede } from "@/components/recepcion-envio/EnviosDeLaSede";
import { getComprasPagadasHacia, getEnviosAMedias, getPorRecibirEnLaSede } from "@/lib/recepcion-envio";
import { diasAMedias, DIAS_PARA_RESALTAR, textoDeEnvioAMedias } from "@/lib/recepcion-salida-reglas";
import { getConteosDelEnvio, recibirContandoDisponible } from "@/lib/recepcion-conteo";
import { esEnvioSinAviso, marcasDelSinAviso, proveedoresDelSinAviso } from "@/lib/recepcion-conteo-reglas";
import { LlegoSinAviso } from "@/components/recepcion-conteo/LlegoSinAviso";
import { RecibidoEnLaSede } from "@/components/recepcion-conteo/RecibidoEnLaSede";
import { TERMINADOS_MAXIMO } from "@/lib/por-terminar-reglas";
import { TituloSeccion } from "@/components/ui/TituloSeccion";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";
import { getConsignantes } from "@/lib/consignacion";

// Recibir mercadería (ADR-0330, 2026-10-04): la LLEGADA manda y la factura se une después. `/recibir` abre en «Llegó
// mercadería» (`LlegoMercaderia`, motor `recibir_lote`): ¿de quién? y ¿qué llegó?, en la sede de la cabecera. Recibir contra una
// factura ya registrada (ADR-0113, `RecepcionEnvio`: un envío con comprobantes de varios proveedores, reparto, faltantes) es la
// vista `?vista=factura` —también `?compra=` y `?prov=`, que traen los enlaces de Compras—.
//
// ADR-0299 (2026-10-01): lo que manda OTRA SEDE de CAYLA (un traslado) ya no se recibe acá. Se cuenta y se
// confirma en Traslados, donde además se elige piso o almacén. Esta pantalla solo AVISA que hay traslados en camino
// hacia la sede que se mira y lleva a Traslados (`AvisoTrasladosEnCamino`).
//
// Vive en `/recibir`, NO bajo `/compras`: el layout de Compras es solo de líder (montos, pagos, notas de
// crédito) y aquí cuenta CUALQUIER colaborador de la sede (Felipe, 2026-09-18, como en Traslados). Quien
// no ve el dinero de Compras recibe la misma pantalla SIN dinero: los montos ni siquiera salen del servidor. `/compras/recibir`
// redirige acá (next.config.ts) para que los enlaces y las maquetas de antes sigan funcionando.
//
// ADR-0161 P2 (Felipe, 2026-09-22, 20260923140000): los MONTOS los ve quien ya ve el dinero de Compras (`verDineroCompras`:
// Facturas de compra, Por pagar o Notas de crédito), no solo el líder — la base ya se los entrega (vistas compras_resumen y
// compra_items_resumen con fn_puede_ver_dinero_de_compras). ADR-0387 (Felipe 2026-10-12, «el módulo es la llave»): las
// decisiones sobre lo que faltó son de quien recibe, el aviso de la nota por reclamar de quien tiene Notas de crédito y el
// enlace a los comprobantes con faltante de quien tiene Facturas de proveedor; ya nada de eso es solo del líder.
//
// Los cuatro indicadores (ADR-0111) ya no van arriba: se dibujan DEBAJO de «¿Qué llegó?» —lo que se mira
// mientras no hay nada marcado— y desaparecen apenas se marca un comprobante, para dejarle toda la pantalla
// a quien cuenta. Se arman acá (servidor) y entran al formulario como un nodo.
//
// ADR-0362 (fase 4, 2026-10-12): arriba de «Llegó mercadería», los envíos de órdenes de compra en camino a esta sede (y las órdenes
// «directo» que llegaron sin guía), cada uno con su «Recibir» → `/recibir/envio/[id]`. Solo sale si hay algo; si la lectura falla, no sale.
//
// `?vista=recibidas`: lo que ya se recibió contra comprobante, con su resultado y su demora. Sus filtros
// (`?q=&prov=&desde=&hasta=`) son el buscador y las dos pastillas en línea de la maqueta 06
// (`FiltrosRecibidas`); el servidor los limpia con `filtrosRecibidasDesdeParams` antes de llamar a la base.
type ParamsRecibir = ParamsCompras & { compra?: string; vista?: string; nueva?: string; res?: string; ubicacion?: string };
type VistaRecibir = "llegada" | "factura" | "recibidas";

export default async function RecibirPage({ searchParams }: { searchParams: Promise<ParamsRecibir> }) {
  const persona = await requirePersonaActualV2();
  const acciones = accionesDeCompraDe(persona); // ADR-0387: cada acción, de su módulo (ya no del líder)
  const verMontos = puede(persona, "verDineroCompras"); // P2: los montos, a quien ve el dinero de Compras
  const puedeAgregarProveedor = puede(persona, "editarCuentasProveedor"); // dar de alta un proveedor: el módulo Proveedores (fn_puede_gestionar_proveedores)
  const params = await searchParams;
  // ADR-0330: las ventas sin registrar se mudaron a Existencias; el enlace viejo (avisos, marcadores) llega a su lugar nuevo.
  if (params.vista === "por-regularizar") redirect("/inventario/por-regularizar");
  const vista: VistaRecibir =
    params.vista === "recibidas"
      ? params.vista
      : params.vista === "factura" || params.compra || params.prov
        ? "factura"
        : "llegada";

  // ADR-0139 + ADR-0330: Recibir es POR TIENDA y la tienda es la de la cabecera (el selector de sede de arriba). Una factura puede
  // traer mercadería para varias tiendas y cada una recibe lo suyo desde su sede. Hasta el 2026-10-04 el líder tenía además
  // «Recibiendo en» (`?ubicacion=`): dos reglas para lo mismo, y la recepción sin factura ya usaba la sede de la cuenta.
  const ubicacionMirada = persona.ubicacionId;
  const nombreMirada = persona.ubicacionEtiqueta;
  // ADR-0751: las prendas de un dueño en consignación (hoy BHKM) se etiquetan en `/recibir/consignacion`, solo en una tienda. Se lee ya, a
  // la par del resto; es secundario.
  // relleno-a-proposito: si la base no responde (o todavía no tiene la consignación), Recibir sigue igual, sin el botón «Prendas de BHKM».
  const consignantesP = persona.ubicacionTipo === "tienda" ? getConsignantes().catch(() => null) : Promise.resolve(null);

  // Sin pestañas (ADR-0330): la puerta es UNA. Recibir contra una factura y el historial se abren desde ella y vuelven a ella.
  // La cabecera de todo el ERP menos Finanzas (ADR-0358, Felipe 2026-10-14): la sede donde se recibe en la línea de arriba.
  // `fraseLlegada` reemplaza la frase de «Llegó mercadería» cuando se recibe contando (ADR-0393).
  const consignantes = await consignantesP;
  const entradaConsignacion =
    vista === "llegada" && consignantes && consignantes.length > 0 ? (
      <span data-guia="recibir.consignacion" className="inline-flex">
        <BotonEnlace href="/recibir/consignacion">
          <Tag aria-hidden className="h-4 w-4" />
          {consignantes.length === 1 ? `Prendas de ${consignantes[0]!.sigla}` : "Prendas en consignación"}
        </BotonEnlace>
      </span>
    ) : null;
  const conEncabezado = (fraseLlegada?: string) => (
    <EncabezadoPagina
      sede={nombreMirada}
      volver={
        vista !== "llegada" && (
          <span data-guia="recibir.volver" className="inline-flex">
            <Volver href="/recibir" a="Llegó mercadería" />
          </span>
        )
      }
      titulo="Recibir mercadería"
      acciones={entradaConsignacion}
      subtitulo={
        vista === "llegada"
          ? (fraseLlegada ?? `Escanea lo que llegó y recíbelo: entra al almacén de ${nombreMirada}. Si no tiene factura todavía, igual se recibe.`)
          : vista === "factura"
            ? `Marca la factura con la que vino la mercadería, cuenta lo que llegó y recibe. Solo ves lo que le toca a ${nombreMirada}; lo de otras tiendas lo recibe cada una.`
            : `Todo lo que llegó a ${nombreMirada}: sin factura y contra factura.`
      }
    />
  );
  const encabezado = conEncabezado();

  // ------------------------------------------------------------------ Recibidas
  if (vista === "recibidas") {
    const filtrosRecibidas = filtrosRecibidasDesdeParams(params);
    const LIMITE_RECIBIDAS = 30;
    const [resumen, recepciones, recientes, proveedores, sinFactura, costosSinFactura] = await Promise.all([
      getResumenRecepciones(),
      listarRecepcionesCompras({ busqueda: filtrosRecibidas.busqueda, proveedorId: filtrosRecibidas.proveedorId, desde: filtrosRecibidas.desde, hasta: filtrosRecibidas.hasta, limite: LIMITE_RECIBIDAS }),
      getRecepcionesRecientes({ conFactura: true, limite: 40 }),
      getProveedoresActivos(),
      // ADR-0330: lo que entra por «Llegó mercadería» sin factura (antes, la lista de «Ingreso sin comprobante»), de esta sede.
      getRecepcionesRecientes({ conFactura: false, ubicacionId: persona.ubicacionId, limite: 30 }),
      costosDeLotes(verMontos, persona.ubicacionId),
    ]);
    // A qué envío pertenece cada guía: las filas de una misma llegada de varios proveedores salen bajo una cabecera.
    const envios = await getEnviosDeLotes(recepciones.map((r) => r.loteId));
    // Detalle prenda por prenda y quién recibió, por guía (de la misma lectura que ya resuelve los nombres).
    const detalles = Object.fromEntries(recientes.map((r) => [r.loteId, r.detalle]));
    const nombres = Object.fromEntries(recientes.flatMap((r) => (r.recibidoPor ? [[r.loteId, r.recibidoPor] as const] : [])));
    const hayFiltros = hayFiltrosRecibidas(filtrosRecibidas);
    const pctCompletas = resumen.comprobantesRecibidos > 0 ? Math.round((resumen.entregasCompletas / resumen.comprobantesRecibidos) * 100) : null;

    return (
      <div className="space-y-6">
        {encabezado}

        <section data-guia="recibidas.sin-factura" className="space-y-2">
          <TituloSeccion>Sin factura · {nombreMirada}</TituloSeccion>
          <RecepcionesRecientes recepciones={sinFactura} costos={costosSinFactura} vacio={`Todavía no llegó nada sin factura a ${nombreMirada}.`} />
        </section>

        {/* `space-y-6` deja 24 px como margen INFERIOR del título (Tailwind 4): `mb-3` los baja a 12. Con `-mb-3` el título quedaba
            12 px debajo de las tarjetas y se veía cortado por la mitad. */}
        <TituloSeccion className="mb-3">Contra factura</TituloSeccion>
        {/* Cuatro cifras en fila las decide el ancho de la pantalla (`@container`), no el de la ventana: a 768 px con el menú abierto
            quedaban ~100 px por tarjeta, bajo el piso de `TarjetaCifra`. Desde 640 px (4 × 148 + huecos) caben; bajo eso, 2 × 2. */}
        <div className="@container">
          <div data-guia="recibidas.cifras" className="grid grid-cols-2 gap-3 @min-[640px]:grid-cols-4">
            <TarjetaCifra className="anim-entra" style={{ "--i": 0 } as CSSProperties} punto="neutro" etiqueta="Unidades recibidas" valor={<CifraQueCuenta valor={resumen.unidadesRecibidas} alMontar />}>
              últimos 90 días · {resumen.recepciones.toLocaleString("es-PE")} {resumen.recepciones === 1 ? "recepción" : "recepciones"}
            </TarjetaCifra>
            {resumen.diasEntregaPromedio != null ? (
              <TarjetaCifra className="anim-entra" style={{ "--i": 1 } as CSSProperties} punto="neutro" etiqueta="Tiempo de entrega" valor={<CifraQueCuenta valor={resumen.diasEntregaPromedio} formato="dias" alMontar />}>
                emisión → llegada · promedio de {resumen.comprobantesRecibidos}
              </TarjetaCifra>
            ) : (
              <TarjetaCifra className="anim-entra" style={{ "--i": 1 } as CSSProperties} etiqueta="Tiempo de entrega" valor={null}>
                Aparece con la primera recepción
              </TarjetaCifra>
            )}
            {pctCompletas != null ? (
              <TarjetaCifra className="anim-entra" style={{ "--i": 2 } as CSSProperties} punto="verde" detalleTono="text-verde-profundo" etiqueta="Entregas completas" valor={<CifraQueCuenta valor={pctCompletas} formato="porcentaje" alMontar />}>
                {resumen.entregasCompletas} de {resumen.comprobantesRecibidos} {resumen.comprobantesRecibidos === 1 ? "comprobante llegó completo" : "comprobantes llegaron completos"}
              </TarjetaCifra>
            ) : (
              <TarjetaCifra className="anim-entra" style={{ "--i": 2 } as CSSProperties} etiqueta="Entregas completas" valor={null}>
                Aparece con la primera recepción
              </TarjetaCifra>
            )}
            <TarjetaCifra
              className="anim-entra"
              style={{ "--i": 3 } as CSSProperties}
              punto={resumen.faltanteUnidades > 0 ? "ambar" : "verde"}
              vivo={resumen.faltanteUnidades > 0}
              tono={resumen.faltanteUnidades > 0 ? "text-ambar-profundo" : undefined}
              detalleTono={resumen.faltanteUnidades > 0 ? "text-ambar-profundo" : undefined}
              etiqueta="Faltante abierto"
              valor={<CifraQueCuenta valor={resumen.faltanteUnidades} alMontar />}
              unidad={resumen.faltanteUnidades === 1 ? "unidad" : "unidades"}
              // La lista de comprobantes con faltante es de Facturas de proveedor: a quien no tiene ese módulo no se le ofrece un enlace
              // que lo devuelve al Inicio (ADR-0387; antes, solo al líder).
              href={acciones.facturas && resumen.faltanteUnidades > 0 ? "/compras?recep=parcial" : undefined}
            >
              {resumen.faltanteUnidades > 0
                ? `${resumen.faltanteComprobantes} ${resumen.faltanteComprobantes === 1 ? "comprobante" : "comprobantes"} · cerrar o reclamar`
                : "Nada por reclamar"}
            </TarjetaCifra>
          </div>
        </div>

        {/* En la maqueta 06 los filtros van a 14 px de la tabla (más pegados que el ritmo de la página): son sus controles. */}
        <div className="space-y-3.5">
          <FiltrosRecibidas proveedores={proveedores.map((p) => ({ id: p.id, nombre: p.nombre }))} filtros={filtrosRecibidas} hoy={hoyLima()} resultado={resultadoDesdeParam(params.res)} />
          {/* `data-resultados`: se atenúa mientras el buscador espera a la base (useBusquedaEnUrl). */}
          <div data-resultados data-guia="recibidas.lista">
            <RecepcionesCompraLista
              recepciones={recepciones}
              detalles={detalles}
              nombres={nombres}
              envios={envios}
              limite={LIMITE_RECIBIDAS}
              destacarNueva={params.nueva === "1"}
              resultado={resultadoDesdeParam(params.res)}
              enlaceAlComprobante={verMontos}
              vacio={hayFiltros ? "Ninguna recepción coincide con esos filtros." : `Todavía no se recibió nada contra un comprobante en ${persona.ubicacionEtiqueta}.`}
            />
          </div>
        </div>
      </div>
    );
  }

  // ------------------------------------------------------------------ Llegó mercadería (ADR-0330)
  if (vista === "llegada") {
    // «Llegó esta semana»: lo recibido en ESTA sede los últimos 7 días (hoy incluido, en días de Lima), con o sin factura.
    const haceUnaSemana = sumarDias(hoyLima(), -6);
    const [catalogo, proveedores, marcas, rubrosEnUso, trasladosDeLaSede, porRecibir, recientes, costos, deOrdenes, contando, recibidos] = await Promise.all([
      // Lo que se puede recibir AQUÍ (ADR-0505): en Trujillo no se sugiere la blusa de CLAURE que se parece a la de CAYLA.
      getCatalogoDeLaSede(persona.ubicacionId),
      getProveedoresActivos(),
      // Las marcas de cada proveedor ordenan las sugerencias del buscador; si no se pudieron leer, la puerta funciona igual.
      getMarcasPorProveedor(),
      // Los rubros que ya usan los proveedores: los botones de «Agregar proveedor». Solo si la cuenta puede agregar; secundaria.
      puedeAgregarProveedor ? getRubrosEnUso() : Promise.resolve([] as string[]),
      getTrasladosEnCurso(persona.ubicacionId).catch((e: unknown) => {
        console.error("Aviso de traslados en Recibir mercadería:", e);
        return [] as TrasladoResumen[];
      }),
      // Las facturas que le faltan a ESTA sede: si el proveedor elegido tiene, la puerta pregunta si viene con una (ADR-0330).
      // Es secundaria: si la lectura falla, la puerta recibe igual, sin la pregunta.
      listarPorRecibir({}, null, { sinMontos: true, ubicacionId: persona.ubicacionId }).catch((e: unknown) => {
        console.error("Facturas pendientes en Llegó mercadería:", e);
        return { filas: [] as CompraResumen[], siguiente: null };
      }),
      // Secundaria como las dos de arriba: sin ella la puerta recibe igual, sin la lista ni el aviso de la misma caja.
      getRecepcionesRecientes({ ubicacionId: persona.ubicacionId, desde: haceUnaSemana, limite: 20 }).catch((e: unknown) => {
        console.error("Llegó esta semana en Recibir mercadería:", e);
        return [];
      }),
      costosDeLotes(verMontos, persona.ubicacionId, TERMINADOS_MAXIMO),
      // Lo que viene de una orden de compra (ADR-0362, fase 4). Secundario: si falla, la tarjeta no sale y la puerta recibe igual.
      getPorRecibirEnLaSede(persona.ubicacionId).catch((e: unknown) => {
        console.error("Envíos de órdenes de compra en Recibir mercadería:", e);
        return null;
      }),
      // ADR-0393: si la base ya cuenta primero (llega con sus migraciones), la puerta es «Llegó sin aviso» y avisa lo que quedó por terminar.
      recibirContandoDisponible(persona.ubicacionId),
      // «Lo recibido» (Terminados): lo que ya entró a esta sede, lo más reciente primero y paginado de 10 en 10 sobre las últimas 50 (Felipe
      // 2026-10-28); lo demás, en «Ver todo lo recibido». No es la lista de la semana de arriba: esa alimenta el aviso de «este proveedor ya entró hoy» y no se toca.
      getRecepcionesRecientes({ ubicacionId: persona.ubicacionId, limite: TERMINADOS_MAXIMO }).catch((e: unknown) => {
        console.error("Lo recibido en Recibir mercadería:", e);
        return [];
      }),
    ]);
    const facturasDeLaSede = porRecibir.filas.map((c) => ({
      id: c.id,
      proveedorId: c.proveedorId,
      documento: c.documento,
      fechaEmision: c.fechaEmision,
      // Lo que le falta a ESTA sede (ADR-0139), ya sin lo recibido ni lo cerrado por faltante.
      pendientes: c.pendienteAqui ?? Math.max(0, c.facturadoCantidad - c.recibidoCantidad - c.cerradoCantidad),
    }));
    // De quién es cada envío sin aviso que alguien dejó abierto (suelen ser uno o dos): la lista de Compras no lo trae. Si no se lee, la
    // fila dice lo de siempre.
    const aMedias = contando.disponible ? await getEnviosAMedias(persona.ubicacionId) : [];
    // ADR-0636: las compras ya pagadas que vienen a esta sede. La puerta «sin aviso» las nombra antes de abrir, para que no entren dos veces.
    const comprasPagadas = contando.disponible ? await getComprasPagadasHacia(persona.ubicacionId) : [];
    const sinAvisoAbiertos = contando.disponible ? (deOrdenes?.envios ?? []).filter(esEnvioSinAviso) : [];
    const conteosSinAviso = new Map(await Promise.all(sinAvisoAbiertos.map(async (e) => [e.id, (await getConteosDelEnvio(e.id)).conteos] as const)));
    const proveedoresSinAviso = Object.fromEntries([...conteosSinAviso].map(([id, c]) => [id, proveedoresDelSinAviso(c)] as const));
    // La marca bajo el proveedor (Felipe 2026-11-07): la base la manda por las líneas del envío; uno sin aviso no tiene líneas, así que se
    // toma de lo que ya se contó.
    const porRecibirEnLaSede = deOrdenes && {
      ...deOrdenes,
      envios: deOrdenes.envios.map((e) => (conteosSinAviso.has(e.id) ? { ...e, marcas: marcasDelSinAviso(conteosSinAviso.get(e.id) ?? null) } : e)),
    };
    // Lo recibido en la sede es la misma tarjeta en las dos caras de la puerta (la de ADR-0393 y la de «Llegó mercadería»); «Por terminar» solo
    // existe si la base ya cuenta lo que quedó por terminar (la cara de ADR-0393).
    const loRecibido = (
      <RecibidoEnLaSede
        sede={persona.ubicacionEtiqueta}
        pendientes={contando.disponible ? contando.pendientes : null}
        recibidos={recibidos}
        costos={costos}
        vacio={`Todavía no llegó nada a ${persona.ubicacionEtiqueta}.`}
        // Cada envío sale una sola vez (Felipe 2026-11-17): lo que se sigue recibiendo y lo que quedó por terminar no se repite en «Terminados».
        enviosSinTerminar={[
          ...(deOrdenes?.envios ?? []).filter((e) => e.estado === "abierto").map((e) => e.id),
          ...(contando.disponible ? (contando.pendientes?.envios ?? []).map((e) => e.despachoId) : []),
        ]}
      />
    );
    if (contando.disponible) {
      // Los envíos a medias que no tienen fila en la tarjeta de esta sede (ver el comentario del aviso, más abajo).
      const aMediasSinFila = aMedias.filter((e) => !(porRecibirEnLaSede?.envios ?? []).some((x) => x.id === e.id));
      return (
        <div className="space-y-6">
          {conEncabezado(`Abre un fardo y cuenta cuántas llegaron de cada tipo de prenda. Qué modelo es cada una lo puedes decir ahora o después. Entra al almacén de ${nombreMirada}.`)}
          {/* Los avisos pasan a la fila (Felipe 2026-11-17, ADR-0676): un envío a medias de ESTA sede ya lo dice en su fila de la tarjeta (cuánto
              entró, y en ámbar si lleva días), y lo que quedó por terminar también es una fila. Aquí queda solo lo que no tiene fila: el envío
              viejo de OTRA sede que `fn_envios_a_medias` le muestra al líder, o los de esta si la lista no se pudo leer. Van juntos (8 px entre
              ellos). */}
          {/* Sin frase (Felipe 2026-12-21: «se ven horrible y quitan demasiado espacio; algo más simple, que no desvíe la atención»): un botón
              chico por envío, con su número y la flecha que lleva a seguir recibiéndolo. El ícono en ámbar dice que lleva días. Lo que antes se
              leía («6 de 12 ya en stock, desde hace 4 días») lo dice el lector de pantalla y, con el mouse, su globo. En el teléfono, una fila que se desliza. */}
          {aMediasSinFila.length > 0 && (
            <nav aria-label="Envíos que se siguen recibiendo" className="pildoras-desliza gap-2 sm:flex-wrap" suppressHydrationWarning>
              {aMediasSinFila.map((e) => {
                const texto = textoDeEnvioAMedias(e, undefined, persona.ubicacionEtiqueta);
                const lleva = diasAMedias(e.desde) >= DIAS_PARA_RESALTAR;
                return (
                  <BotonVer key={e.id} href={`/recibir/envio/${e.id}`} chico className="shrink-0" etiqueta={`${texto}. Seguir recibiendo`} title={texto}>
                    {lleva ? <TriangleAlert aria-hidden className="h-4 w-4 shrink-0 text-ambar-profundo" /> : <PackageOpen aria-hidden className="h-4 w-4 shrink-0" />}
                    <span className="tabular-nums">{e.numero}</span>
                  </BotonVer>
                );
              })}
            </nav>
          )}
          <AvisoTrasladosEnCamino traslados={trasladosHaciaAca(trasladosDeLaSede, persona.ubicacionId)} sedeNombre={persona.ubicacionEtiqueta} veTraslados={veModulo(persona, "traslados")} />
          <SinAvisoProvider>
          {/* Una sola tarjeta (Felipe 2026-11-17, propuesta «C · Índice»): lo que falta recibir, lo que quedó por terminar y lo terminado, cada
              envío una vez. Si los envíos por recibir no se pudieron leer, la tarjeta lo dice y muestra lo demás. Con la tarjeta angosta,
              «Sin aviso» deja el título y va en la fila de herramientas, sin su pregunta (`accionCelular`). */}
          <EnviosDeLaSede
            envios={porRecibirEnLaSede?.envios ?? []}
            ordenes={deOrdenes?.ordenes ?? []}
            sinLeerPorRecibir={!deOrdenes}
            sede={persona.ubicacionEtiqueta}
            proveedoresSinAviso={proveedoresSinAviso}
            aMedias={Object.fromEntries(aMedias.map((e) => [e.id, { enStock: e.enStock, contadas: e.contadas }]))}
            pendientes={contando.pendientes}
            recibidos={recibidos}
            costos={costos}
            hoy={hoyLima()}
            accionTitulo={<AccionSinAviso />}
            accionCelular={<BotonSinAviso />}
          />
          <LlegoSinAviso
            key={claveDeLaRecepcion(persona.ubicacionId)}
            ubicacionId={persona.ubicacionId}
            ubicacionEtiqueta={persona.ubicacionEtiqueta}
            proveedores={proveedores.map((p) => ({ id: p.id, nombre: p.nombre, ruc: p.ruc, rubros: p.rubros, marcas: marcas?.[p.id] ?? [] }))}
            facturas={facturasDeLaSede}
            comprasPagadas={comprasPagadas}
            hayListaArriba={(deOrdenes?.envios.length ?? 0) + (deOrdenes?.ordenes.length ?? 0) > 0}
          />
          </SinAvisoProvider>
        </div>
      );
    }
    return (
      // Lo escaneado es de su sede (Felipe, 2026-10-11): el selector de la cabecera cambia de sede con `router.refresh()`, sin
      // cambiar la ruta, y con la misma key React conservaba lo escaneado en una sede y lo recibía en la otra. La sede va en la key
      // y `TrabajoPorSede` (que no cambia con la sede) guarda lo de la sede que se deja para retomarlo al volver.
      <TrabajoPorSede key="llegada" ubicacionId={persona.ubicacionId}>
        <div className="space-y-6">
          {encabezado}
          {/* Si lo que llegó es de otra sede de CAYLA, no se recibe aquí: se cuenta en Traslados (ADR-0299). */}
          <AvisoTrasladosEnCamino traslados={trasladosHaciaAca(trasladosDeLaSede, persona.ubicacionId)} sedeNombre={persona.ubicacionEtiqueta} veTraslados={veModulo(persona, "traslados")} />
          {deOrdenes && <EnviosParaRecibir envios={deOrdenes.envios} ordenes={deOrdenes.ordenes} sede={persona.ubicacionEtiqueta} />}
          <LlegoMercaderia
            key={claveDeLaRecepcion(persona.ubicacionId)}
            ubicacionId={persona.ubicacionId}
            ubicacionEtiqueta={persona.ubicacionEtiqueta}
            verMontos={verMontos}
            veExistencias={veModulo(persona, "existencias")}
            guiaEnEspera={Boolean(deOrdenes && (deOrdenes.envios.some((e) => !e.creadoPorMi) || deOrdenes.ordenes.some((o) => !o.creadaPorMi)))}
            proveedores={proveedores.map((p) => ({ id: p.id, nombre: p.nombre, ruc: p.ruc, rubros: p.rubros, marcas: marcas?.[p.id] ?? [] }))}
            rubrosEnUso={rubrosEnUso}
            puedeAgregarProveedor={puedeAgregarProveedor}
            facturas={facturasDeLaSede}
            recientes={recientes.map((r) => ({ proveedorId: r.proveedorId, fecha: r.fecha, unidades: r.unidades, recibidoPor: r.recibidoPor }))}
            prendas={catalogo
              .filter((v) => v.activo && v.varianteId !== ID_CARGO_ESPECIAL)
              .map((v) => ({
                varianteId: v.varianteId,
                productoId: v.productoId,
                // El código de la etiqueta (`sku` es NULL en casi todas): es lo que lee la pistola.
                sku: codigoDeEtiqueta(v),
                referencia: v.referencia,
                talla: v.talla,
                color: v.color,
                marca: v.marca ?? null,
                codigosBarras: v.codigosBarras,
                colorHex: v.colorHex,
                fotoUrl: v.fotoUrl,
                // La categoría dibuja la miniatura de la prenda sin foto (ADR-0333).
                categoria: v.categoria,
                categoriaPrefijo: v.categoriaPrefijo,
                categoriaFamilia: v.categoriaFamilia,
              }))}
          />
          {loRecibido}
        </div>
      </TrabajoPorSede>
    );
  }

  // ------------------------------------------------------------------ Contra una factura ya registrada (ADR-0113)
  const { compra } = params;
  const filtros = filtrosDesdeParams(params);
  const cursor = leerCursor(params.cursor);
  const hayFiltros = Object.values(filtros).some(Boolean);

  const [{ filas: comprasCompletas, siguiente }, catalogo, proveedores] = await Promise.all([
    // ADR-0126: quien no ve el dinero lee los comprobantes por `listar_compras_operativo`, que no trae un solo monto (las
    // tablas de dinero quedan cerradas para él en la base). Quien lo ve (P2) recibe además los montos de `compras_resumen`.
    // ADR-0139: solo los comprobantes que aún le faltan a ESTA tienda, con las cifras de ella.
    listarPorRecibir(filtros, cursor, { sinMontos: !verMontos, ubicacionId: ubicacionMirada }),
    // Lo que se ofrece AQUÍ (ADR-0505): sin las prendas de CLAURE fuera de Lima.
    getCatalogoDeLaSede(ubicacionMirada),
    getProveedoresActivos(),
  ]);
  // Quien cuenta sin ver el dinero de Compras no ve montos: la base ya no se los entrega (ADR-0126) y, por si esa lectura
  // cayera al camino de antes (la app desplegada antes que la migración), aquí se vuelve a tachar: no salen del servidor.
  const compras = verMontos ? comprasCompletas : comprasCompletas.map(comprobanteSinMontos);
  // ADR-0139: se recibe en la tienda desde la que se mira (un líder cambia de tienda con «Recibiendo en»): los topes y
  // las cifras de cada línea son de ELLA, así que el formulario no ofrece recibir en otra.
  const ubicacionesPermitidas = [{ id: ubicacionMirada, nombre: nombreMirada }];

  // Las líneas se traen solo para los comprobantes de ESTA página (≤ 50).
  const [lineasCompletas, comprasConNotaFaltante, trasladosDeLaSede] = await Promise.all([
    getLineasCompra(compras.map((c) => c.id), { sinMontos: !verMontos, ubicacionId: ubicacionMirada }),
    acciones.notas ? getComprasConNotaFaltante(compras.map((c) => c.id)) : Promise.resolve([] as string[]),
    // El aviso de traslados es secundario: si esta lectura falla, Recibir sigue funcionando sin el aviso (nunca se cae por él).
    getTrasladosEnCurso(ubicacionMirada).catch((e: unknown) => {
      console.error("Aviso de traslados en Recibir mercadería:", e);
      return [] as TrasladoResumen[];
    }),
  ]);
  const avisoTraslados = (
    <AvisoTrasladosEnCamino traslados={trasladosHaciaAca(trasladosDeLaSede, ubicacionMirada)} sedeNombre={nombreMirada} veTraslados={veModulo(persona, "traslados")} />
  );
  const lineas = verMontos ? lineasCompletas : lineasCompletas.map(lineaSinCosto);
  // Los indicadores de abajo son de ESTA tienda: salen de su lista (que ya trae sus cifras) y, para quien ve el dinero, de
  // lo que le falta a ella a su costo. Los de toda la empresa siguen en Compras.
  const kpis = { ...kpisDeLaLista(comprasCompletas), valorPorRecibir: verMontos ? valorPorRecibirDeMiTienda(comprasCompletas, lineasCompletas) : (null as number | null) };

  return (
    // Lo contado es de su sede (Felipe, 2026-10-11): ver «Llegó mercadería» arriba. Aquí la sede vivía además en un `useState` de
    // `RecepcionEnvio` que nunca se ponía al día, y `recibir_envio` salía con la sede ANTERIOR. El guardián va por encima del «no
    // hay nada pendiente»: si la sede nueva no tiene facturas, lo guardado de la otra no se pierde con él.
    <TrabajoPorSede key="factura" ubicacionId={ubicacionMirada}>
      <div className="space-y-6">
        {encabezado}
        {avisoTraslados}

        {compras.length === 0 && !cursor ? (
          <div className="card-cayla">
            {hayFiltros ? (
              <Vacio
                icono={<FunnelX />}
                titulo="Ningún comprobante con esos filtros"
                acciones={<BotonEnlace href="/recibir?vista=factura" peso="fantasma">Limpiar filtros</BotonEnlace>}
              >
                Ningún comprobante pendiente de recibir coincide con esos filtros. Si llegó mercadería sin factura,{" "}
                <Link href="/recibir" className="btn-enlace">recíbela sin factura</Link>.
              </Vacio>
            ) : (
              <Vacio icono={<Receipt />} titulo="No hay nada pendiente de recibir">
                No hay comprobantes con mercadería pendiente de recibir. Si llegó mercadería sin factura,{" "}
                <Link href="/recibir" className="btn-enlace">recíbela sin factura</Link>.
              </Vacio>
            )}
          </div>
        ) : (
          <RecepcionEnvio
            key={claveDeLaRecepcion(ubicacionMirada)}
            compras={compras}
            lineas={lineas}
            variantes={catalogo
              .filter((v) => v.activo)
              .map((v) => ({
                varianteId: v.varianteId,
                // El código de la etiqueta (`sku` es NULL en casi todas): es la llave con que el escáner y la sugerencia
                // de texto de «Recibir» encuentran la prenda (`RecepcionEnvio`: `escanear(sugerencias[0].sku)`); con `""`
                // escribir «blusa negra» + Enter no encontraba nada.
                sku: codigoDeEtiqueta(v),
                talla: v.talla,
                color: v.color,
                productoId: v.productoId,
                referencia: v.referencia,
                codigosBarras: v.codigosBarras,
                colorHex: v.colorHex,
                fotoUrl: v.fotoUrl,
                // La categoría dibuja la miniatura de la prenda sin foto (ADR-0333).
                categoria: v.categoria,
                categoriaPrefijo: v.categoriaPrefijo,
                categoriaFamilia: v.categoriaFamilia,
              }))}
            proveedores={proveedores.map((p) => ({ id: p.id, nombre: p.nombre }))}
            ubicaciones={ubicacionesPermitidas.map((u) => ({ id: u.id, nombre: u.nombre }))}
            ubicacionInicialId={ubicacionMirada}
            compraInicialId={compra ?? null}
            puedeReclamar={acciones.notas}
            verMontos={verMontos}
            comprasConNotaFaltante={comprasConNotaFaltante}
            veTraslados={veModulo(persona, "traslados")}
            resumen={
              <KpisRecibir
                {...kpis}
                idMasAtrasada={comprasCompletas.find((c) => c.documento === kpis.documentoMasAtrasada && c.proveedorNombre === kpis.proveedorMasAtrasado)?.id ?? null}
              />
            }
          />
        )}

        <Paginacion mostradas={compras.length} siguiente={siguiente} hayCursor={!!cursor} params={{ ...params, vista: "factura" }} pathname="/recibir" />
      </div>
    </TrabajoPorSede>
  );
}

/**
 * El costo de cada llegada sin factura, solo para quien ve el dinero de Compras (ADR-0126): una prenda que entra sin costo deja el
 * margen sin dato hasta que llegue su factura (ADR-0330, fase 2), y quien paga tiene que verlo. A los demás, ni la columna
 * (`undefined`). Secundario: si no se puede leer, la lista sale igual, sin costos.
 */
async function costosDeLotes(verMontos: boolean, ubicacionId: string, limite = 30): Promise<Record<string, { costo: number | null; sinCosto: boolean }> | undefined> {
  if (!verMontos) return undefined;
  try {
    const filas = await listarRecepcionesSinComprobante({ ubicacionId, limite });
    return Object.fromEntries(filas.map((r) => [r.loteId, { costo: r.costoUnitarioPromedio, sinCosto: r.sinCosto }]));
  } catch (e) {
    console.error("Costos de las llegadas sin factura:", e);
    return undefined;
  }
}
