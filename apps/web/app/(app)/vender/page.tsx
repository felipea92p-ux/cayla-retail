import { Suspense } from "react";
import { exigirModulo, puede } from "@/lib/persona-actual";
import { accesosVisibles } from "@/lib/vender-accesos";
import { getCatalogoParaOfrecer } from "@/lib/catalogo-v2";
import { esEstampado } from "@/lib/color-estampado-reglas";
import { leerPreciosEnSede } from "@/lib/precio-sede-reglas";
import { getCajaAbierta, getUltimoCierre } from "@/lib/caja";
import { agruparStockPorSede } from "@/lib/stock-por-sede";
import { getDisponibleEnSede, leerStockDeLasSedes } from "@/lib/inventario-v2";
import { createClient } from "@/lib/supabase/server";
import { exigir, tolerar } from "@/lib/resultado";
import { leerColores, leerFamilias, leerSedes } from "@/lib/vocabularios";
import { sedesActivasDe } from "@/lib/vocabularios-reglas";
import { leerCampanasVigentes, leerOfertasDeGrupoVigentes, leerOfertasDeMontoVigentes } from "@/lib/campanas-vigentes";
import { leerPreciosPropiosDeSede } from "@/lib/precios-propios-de-sede";
import { PuntoDeVenta, type ProformaEnCobro } from "@/components/PuntoDeVenta";
import { TicketPorSede } from "@/components/punto-de-venta/TicketPorSede";
import { claveDelPuntoDeVenta } from "@/lib/vender-cambio-de-sede";
import { almacenDeLaSede, apartadoEnPiso, cantidadCobrable } from "@/lib/vender-stock-local";
import { getProformaParaCobrar } from "@/lib/proformas";
import { numeroDeProforma } from "@/lib/proformas-reglas";
import { confirmacionDeConversion } from "@/lib/facturacion-proformas-reglas";
import { lineasDelCarritoDesdeProforma } from "@/lib/proforma-al-carrito";
import { lineasDelCarritoDesdeVenta, type RepeticionDeVenta } from "@/lib/repetir-venta";
import { elegirComprobante, type VentaCruda } from "@/lib/ventas-historial-reglas";
import { diaLima } from "@/lib/fechas-lima";
import { leerNumerosDeAliadas } from "@/lib/cobro-por-dueno-reglas";
import { leerMaquinasDeCobro, tiposDeComprobanteDeLaSede, type CampanaLinea } from "@/lib/vender-reglas";
import { armarListasPrendaLibre, leerListasPrendaLibre } from "@/lib/prenda-sin-registrar-listas";
import { clubDeLaCaja } from "@/lib/club-caja-reglas";
import { sedesParaPedir } from "@/lib/pedidos-entre-sedes-reglas";
import { getPedidosConCliente } from "@/lib/pedidos-entre-sedes";
import { getEmpresasAqui } from "@/lib/empresas-de-sede";
import { getStockPorDueno } from "@/lib/stock-por-dueno";
import { tonosDeLasMezclas } from "@/lib/color-combinado";
import { ofertasDeGrupoDeFilas } from "@/lib/ofertas-de-grupo";

/**
 * Vender: la caja del día de la ubicación — abrir, vender, cerrar, y ver lo vendido hoy.
 * Reconciliado con V2 el 2026-09-12 (el corte V1→V2 llegó a `main` mientras se
 * construía esto): `PuntoDeVenta.tsx` reemplazó a `VenderFormV2.tsx`, la pantalla
 * mínima de V2 que fue explícitamente un placeholder ("no reemplaza a
 * RegistrarVentaModal... se retoma cuando Ventas entre de lleno al roadmap") y que
 * se retiró el 2026-09-15 tras quedar sin importadores — pero todavía llamaba a
 * `registrar_venta`. Vive dentro de `(app)` con el sidebar de AppShell,
 * sin el tope de ancho `max-w-5xl` (ver AppShell.tsx).
 */
export default async function VenderPage({ searchParams }: { searchParams: Promise<{ proforma?: string; repetir?: string }> }) {
  const { proforma, repetir } = await searchParams;
  return (
    <Suspense fallback={<p className="label-cayla text-xs text-tinta/50">Cargando caja…</p>}>
      <Caja proformaId={proforma ?? null} repetirVentaId={!proforma && repetir && /^[0-9a-f-]{36}$/i.test(repetir) ? repetir : null} />
    </Suspense>
  );
}

async function Caja({ proformaId, repetirVentaId }: { proformaId: string | null; repetirVentaId: string | null }) {
  const persona = await exigirModulo("vender"); // ADR-0161: URL directa sin el módulo en su rol → «Sin acceso»
  const supabase = await createClient();
  // Dos lecturas de stock con dos preguntas distintas:
  // · «¿cuánto puedo cobrar AQUÍ ya?» → `getDisponibleEnSede`, la misma regla que la
  //   pantalla de Inventario: una venta descuenta el PISO, nunca el almacén en silencio
  //   (`inventario_piso_almacen.sql`), así que el tope que ve la cajera es el piso; en una
  //   ubicación sin piso/almacén (Taller, `piso === null`) sigue siendo el total.
  // · «¿dónde más hay?» → `fn_stock_por_sede()` (20260914220001, security definer), no
  //   `stock` directo: `stock_select` solo deja ver las sedes que la persona puede OPERAR,
  //   así que una colaboradora con sede fija leía la tabla y recibía SOLO su propia sede —
  //   `otrasSedes` le llegaba vacío. La RPC expone las cantidades por sede a cualquiera con
  //   acceso a retail, sin ampliar esa policy. Sumadas por sede (piso + almacén: para un
  //   traslado importa lo que la otra tienda tiene, no lo que exhibe — decisión de Felipe,
  //   2026-09-14). Ver `lib/stock-por-sede.ts`.
  // Lo que antes se esperaba EN FILA después de este lote (cuatro idas más a la base en cada apertura) ahora corre dentro de él:
  // de quién es el stock aquí (empresas → reparto), la proforma o la venta que se quiere cobrar otra vez, y el último cierre
  // cuando no hay caja (`getCajaAbierta` tiene `cache()`: es la misma lectura de la caja, no otra). Mismos datos, mismas reglas.
  const ahora = new Date();
  // «Llevar varias y pagar menos» (ADR-0655): la oferta de grupo de hoy por prenda. Secundario como las campañas: si no carga (o la función
  // todavía no está), la caja vende igual sin grupos y `registrar_venta` exige lo que corresponda.
  const cargaOfertasGrupo = leerOfertasDeGrupoVigentes(supabase, persona.ubicacionId);
  // «Gastar un monto y ahorrar» (actividad 8): los montos de hoy, con sus escalones. Igual de secundario: sin ellos, la caja vende igual.
  const cargaOfertasMonto = leerOfertasDeMontoVigentes(supabase, persona.ubicacionId);
  // Las sedes, los colores y las familias salen de los vocabularios guardados (ADR-0765): con la copia al día no le cuestan ninguna
  // consulta a la base. Antes eran cinco en cada apertura de la caja (las sedes, el WhatsApp de la tienda, los colores dos veces y las familias).
  const [variantes, caja, resStock, sedes, stockAqui, resCampanas, listasLeidas, resVentasHoy, resTextosClub, resQr, resRedondeo, resOpcionesApartados, pedidosConCliente, resPreciosSede, coloresDeLaCarta, familias, resSeries, resMaquinas, repartoDeStock, proformaLeida, resRepetir, ultimoCierre, resTicketsCompartidos, resNumerosAliadas] = await Promise.all([
    // Lo que se puede vender AQUÍ (ADR-0505): sin las prendas de CLAURE fuera de Lima, y en Lima con su insignia.
    getCatalogoParaOfrecer(persona.ubicacionId),
    getCajaAbierta(persona.ubicacionId),
    leerStockDeLasSedes(),
    // Todas las sedes (activas o no), con su WhatsApp y su meta: de aquí salen «dónde más hay», a quién pedirle y el WhatsApp del club.
    leerSedes(),
    getDisponibleEnSede(persona.ubicacionId),
    // La campaña de mayor % que rige HOY (Lima) por prenda — la elige la base y la vuelve
    // a verificar `registrar_venta`. Es un dato secundario: si no carga, se vende sin
    // ella y se AVISA (abajo), en vez de tumbar la caja. Mientras la función no exista en
    // producción (PGRST202) no hay campañas que aplicar: sin aviso.
    // Por páginas: una campaña de todas las categorías pasa de las 1.000 filas que PostgREST entrega (2.518 en TRU el 2026-10-23).
    leerCampanasVigentes(supabase, persona.ubicacionId),
    // Listas cerradas del modal «Prenda sin registrar» (ADR-0179), las mismas que usa Ventas sin registrar al corregir (ADR-0369).
    // Si alguna no carga, la caja sigue vendiendo: esa lista sale vacía y el modal no deja agregar la prenda.
    leerListasPrendaLibre(),
    // Las ventas de hoy de esta sede: la píldora «Hoy» de la cabecera y su lista (spike 2026-09-26). Secundario: si
    // falla, la caja vende igual y la lista lo dice. Siempre esta sede, no un consolidado (para eso está Facturación).
    supabase.rpc("fn_ventas_del_dia", { p_ubicacion_id: persona.ubicacionId }),
    // El club (ADR-0288, tanda 1b): el texto que la asesora lee al invitar y los mensajes de los QR (el WhatsApp de esta tienda sale
    // de `sedes`). Secundario: si falla (o la migración no está en producción), Cobrar no invita ni imprime QR y vende igual.
    supabase.rpc("fn_club_textos_vigentes"),
    // ¿La base ya acepta el QR como medio de una venta? (20261002130000). Si la función no existe todavía, el error deja
    // la hoja de cobro con los cinco medios de siempre.
    supabase.rpc("fn_acepta_pago_qr"),
    // ¿La base ya recibe el redondeo del efectivo a S/ 0.10, hacia abajo? (20261003140000, ADR-0311). Si la función no existe todavía o
    // dice false, la caja cobra exacto como siempre: nunca manda algo que la base rechazaría.
    supabase.rpc("fn_acepta_redondeo_efectivo"),
    // «Pedir y apartar para este cliente» (ADR-0328 act. 17): respeta el interruptor «Pedir a otra sede» de las opciones de
    // Apartados de esta sede. Si la lectura falla, la opción se ofrece (la base decide igual en cada pedido).
    supabase.rpc("fn_opciones_apartados", { p_ubicacion_id: persona.ubicacionId }),
    // Lo que esta tienda pidió para un cliente y llegó o no va a llegar: la franja de los clientes por avisar. Secundario: vacío si falla.
    getPedidosConCliente(persona.ubicacionId),
    // Precio propio de esta tienda (Felipe 2026-10-09): las prendas que aquí se venden a otro precio. Si la lectura falla, se
    // muestra el general y `registrar_venta` rechaza el cobro («el precio cambió») antes de cobrar mal: nunca un cobro equivocado.
    leerPreciosPropiosDeSede(supabase, persona.ubicacionId),
    // Los colores, para saber cuáles son estampados (la tarjeta lo dibuja con su foto) y cuáles son mezclas («Hueso con azul», ADR-0643:
    // su punto se parte). Toda la carta, también lo desactivado: un color apagado sigue siendo el acompañante de una mezcla. Secundario
    // y chico (~100 filas): si falla, ningún color se marca y se vende igual. La misma lista que usa «Prenda sin registrar» (una lectura).
    // relleno-a-proposito: sin la carta de colores ningún color se marca como estampado ni como mezcla, y la caja vende igual
    leerColores().catch(() => null),
    // Las familias fuera de los motores: de ahí salen las bolsas de «Agregar bolsa» (Bolsas de despacho, 2026-10-10). Pocas filas.
    // relleno-a-proposito: sin las familias ninguna prenda se marca como bolsa (solo falta el botón «Agregar bolsa»), y la caja vende igual
    leerFamilias().catch(() => null),
    // Las series activas de esta sede: la hoja de cobro solo ofrece los comprobantes que la sede puede emitir (/chaos 2026-10-13,
    // «Nota de venta» sin serie). Secundario: si falla, se ofrecen los tres como antes y cobrar dice qué falta.
    supabase.from("series_comprobantes").select("tipo").eq("ubicacion_id", persona.ubicacionId).is("archivada_at", null),
    // Las máquinas de cobro de esta tienda (ADR-0429, 20261016173000): con tarjeta o QR el pago nace con la de defecto y, donde hay dos
    // (Vendemás e Izipay para la tarjeta en TRU y AQP), la hoja deja cambiarla con un toque. Si la función no existe todavía o falla,
    // la hoja no pregunta y la base sella la máquina por defecto sola.
    supabase.rpc("fn_pos_maquinas_de_sede" as never, { p_ubicacion_id: persona.ubicacionId } as never),
    // De quién son las unidades de cada prenda aquí (ADR-0542): solo donde conviven dos empresas (Lima). La cajera elige de cuál sale cuando hay
    // de las dos. Dato secundario: si la base no responde por las empresas, no se pregunta y la base decide (rechaza si de verdad hay duda).
    getEmpresasAqui(persona.ubicacionId)
      .catch(() => null) // relleno-a-proposito: sin las empresas no se pregunta y la base decide (lo dice arriba)
      .then((empresasAqui) => getStockPorDueno(persona.ubicacionId, empresasAqui)),
    proformaId ? getProformaParaCobrar(proformaId, ahora.getTime()) : Promise.resolve(null),
    repetirVentaId
      ? supabase
          .from("ventas")
          .select(
            `created_at, venta_items ( variante_id, cantidad, variante:variantes ( talla:tallas ( valor ), color:colores ( nombre ), producto:productos ( referencia ) ) ),
         comprobantes ( tipo, serie, numero, estado, created_at )`
          )
          .eq("id", repetirVentaId)
          .maybeSingle()
      : Promise.resolve(null),
    // Sin caja (ADR-0186): lo que dejó el último cierre, para que el modal «Abrir caja» pida contar el cajón.
    getCajaAbierta(persona.ubicacionId).then((c) => (c ? null : getUltimoCierre(persona.ubicacionId))),
    // Tickets compartidos (ADR-0701): ¿la base ya los tiene? Si la función no existe todavía (la web se publicó antes de pegar el SQL),
    // o la sede no es una tienda, «Mandar a la caja» no se dibuja y Vender sigue como siempre.
    supabase.rpc("fn_tickets_compartidos" as never, { p_ubicacion_id: persona.ubicacionId } as never),
    // ADR-0683: los Yape, Plin y cuentas de las empresas aliadas de esta tienda, para que la hoja de cobro ofrezca el número de cada dueña. Sin
    // respuesta, la hoja no lo pregunta y el pago se sella en CAYLA, como antes.
    supabase.rpc("fn_cuentas_de_aliadas_en_sede" as never, { p_ubicacion_id: persona.ubicacionId } as never),
  ]);
  const ubicaciones = sedesActivasDe(sedes);
  const coloresLeidos = coloresDeLaCarta ?? [];
  const coloresActivos = coloresLeidos.filter((c) => c.activo).map((c) => ({ codigo: c.codigo, tipo: c.tipo }));
  const tonosPorCodigo = tonosDeLasMezclas(coloresLeidos, "codigo");
  const estampados = new Set(coloresActivos.filter(esEstampado).map((c) => c.codigo));
  const preciosDeEstaSede = leerPreciosEnSede(resPreciosSede.data);
  const campanasNoCargaron = resCampanas.error !== null && resCampanas.error.code !== "PGRST202";
  // Las dos lecturas de ofertas, a la vez (una consulta de Supabase sale recién al esperarla).
  const [resOfertasGrupo, resOfertasMonto] = await Promise.all([cargaOfertasGrupo, cargaOfertasMonto]);
  const ofertasGrupo = resOfertasGrupo.error ? {} : ofertasDeGrupoDeFilas(resOfertasGrupo.data);
  const filasMonto = resOfertasMonto.error ? [] : (resOfertasMonto.data ?? []);
  const campanaPorVariante = new Map<string, CampanaLinea>(
    (resCampanas.data ?? []).map((c) => [c.variante_id, { etiquetaId: c.etiqueta_id, nombre: c.etiqueta_nombre, pct: Number(c.descuento_pct) }]),
  );
  const filasStock = exigir(resStock, "el stock de las sedes");
  const stockPorVariante = agruparStockPorSede(filasStock, ubicaciones, persona.ubicacionId);
  // Lo APARTADO para una clienta sigue en el piso pero no se puede cobrar: el tope es lo DISPONIBLE
  // (ADR-0141). La base lo rechazaría igual (`fn_aplicar_movimiento`); esto evita ofrecerlo.
  const pisoPorVariante = new Map([...stockAqui].map(([id, c]) => [id, cantidadCobrable(c)]));

  // Las familias que quedaron fuera de los motores (bolsas, cajas, empaque): sus prendas son las que ofrece «Agregar bolsa». Si la lectura
  // falla, ninguna se marca y la caja vende igual (solo falta el botón); nunca tumba la pantalla.
  const familiasFueraDeMotores = new Set((familias ?? []).filter((f) => !f.entra_a_motores).map((f) => f.codigo));
  const duenosPorVariante = repartoDeStock ? Object.fromEntries(repartoDeStock) : null;
  const variantesParaVenta = variantes
    .filter((v) => v.activo)
    .map((v) => ({
      varianteId: v.varianteId,
      productoId: v.productoId,
      sku: v.sku,
      codigo: v.codigo,
      referencia: v.referencia,
      talla: v.talla,
      color: v.color,
      colorHex: v.colorHex ?? null,
      colorEstampado: v.colorCodigo ? estampados.has(v.colorCodigo) : false,
      colorCodigo: v.colorCodigo ?? null,
      ...(v.colorCodigo && tonosPorCodigo[v.colorCodigo] ? { colorTonos: tonosPorCodigo[v.colorCodigo] } : {}),
      // Con el color, la llave de «¿Es alguna de estas?» en Prenda sin registrar (`prendasPosibles`).
      tallaId: v.tallaId ?? null,
      categoriaId: v.categoriaId ?? null,
      categoria: v.categoria,
      categoriaPrefijo: v.categoriaPrefijo ?? null,
      categoriaFamilia: v.categoriaFamilia ?? null,
      fueraDeMotores: v.categoriaFamilia ? familiasFueraDeMotores.has(v.categoriaFamilia) : false,
      marca: v.marca,
      empresa: v.empresa ?? null,
      precio: preciosDeEstaSede.get(v.varianteId) ?? v.precio,
      precioDeSede: preciosDeEstaSede.has(v.varianteId),
      campana: campanaPorVariante.get(v.varianteId) ?? null,
      fotoUrl: v.fotoUrl,
      codigosBarras: v.codigosBarras,
      stockAqui: pisoPorVariante.get(v.varianteId) ?? 0,
      // Del MISMO mapa, sin otra lectura: lo guardado en el almacén de esta sede. No se cobra (la venta descuenta el
      // piso), pero con el piso en 0 la caja dice «está en el almacén» en vez de «agotada» (D-40).
      almacenAqui: almacenDeLaSede(stockAqui.get(v.varianteId)),
      // Del MISMO mapa: lo apartado para clientas en el piso. Con el piso y el almacén en 0 distingue «apartada para un
      // cliente» de «agotada» (`motivoNoCobrable`).
      apartadoAqui: apartadoEnPiso(stockAqui.get(v.varianteId)),
      stockOtrasSedes: stockPorVariante.get(v.varianteId)?.otrasSedes ?? [],
    }));

  // «Cobrar» desde Proformas (ADR-0167): la proforma entra como carrito si es de esta tienda y sigue vigente.
  let proformaEnCobro: ProformaEnCobro | null = null;
  let avisoProforma: string | null = null;
  if (proformaId) {
    const p = proformaLeida;
    if (!p) avisoProforma = "No se encontró esa proforma.";
    else if (p.estado !== "vigente") avisoProforma = `${numeroDeProforma(p.numero)} ya no está vigente (está ${p.estado}).`;
    else if (p.ubicacion_id !== persona.ubicacionId) avisoProforma = `${numeroDeProforma(p.numero)} es de otra tienda: cóbrala desde esa sede.`;
    else {
      const { lineas, faltan, faltanEnAlmacen, prometidas } = lineasDelCarritoDesdeProforma(p, variantesParaVenta);
      proformaEnCobro = {
        id: p.id,
        numero: numeroDeProforma(p.numero),
        cliente: p.cliente_nombre,
        clienteDoc: p.cliente_num_doc,
        lineas,
        faltan,
        faltanEnAlmacen,
        prometidas,
        confirmacion: confirmacionDeConversion(p, ahora),
      };
    }
  }

  // «Volver a vender» desde Ventas ▸ Historial (ADR-0230): las prendas de esa venta entran al ticket al precio de HOY. La
  // RLS de `ventas` decide si esta cuenta la ve (una integrante, solo las de su tienda); si no, se avisa y el ticket va vacío.
  let repeticion: RepeticionDeVenta | null = null;
  let avisoRepeticion: string | null = null;
  if (repetirVentaId) {
    const res = resRepetir!;
    if (res.error || !res.data) avisoRepeticion = "No se encontró esa venta para volver a venderla.";
    else {
      const v = res.data as unknown as {
        created_at: string;
        venta_items: { variante_id: string; cantidad: number; variante: { talla: { valor: string } | null; color: { nombre: string } | null; producto: { referencia: string } | null } | null }[];
        comprobantes: VentaCruda["comprobantes"];
      };
      const comprobante = elegirComprobante(v.comprobantes);
      const [, mes, dia] = (diaLima(v.created_at) ?? "").split("-");
      const prendas = v.venta_items.map((i) => ({
        varianteId: i.variante_id,
        cantidad: i.cantidad,
        descripcion: [i.variante?.producto?.referencia ?? "Prenda", i.variante?.talla?.valor, i.variante?.color?.nombre].filter(Boolean).join(" · "),
      }));
      repeticion = { origen: comprobante?.numero ?? `la venta del ${Number(dia)}/${Number(mes)}`, ...lineasDelCarritoDesdeVenta(prendas, variantesParaVenta) };
    }
  }

  // El último cierre (leído en el lote, solo sin caja) le dice al cartel «Cerrado» desde cuándo y quién cerró (ADR-0301).
  const fondoUltimoCierre = ultimoCierre?.montoFondo ?? null;
  // «Prenda sin registrar» (ADR-0179): listas cerradas del modal. El uso de colores por categoría sale del mismo
  // catálogo que ya carga la caja (sin otra consulta): los usados en esa categoría se ofrecen primero.
  const listasPrendaLibre = armarListasPrendaLibre(listasLeidas, variantes);

  const ventasHoy = tolerar(resVentasHoy, "las ventas de hoy");
  const club = clubDeLaCaja(resTextosClub.error ? null : resTextosClub.data, sedes.find((u) => u.id === persona.ubicacionId)?.whatsapp_numero);
  const modulos = persona.modulos.map((m) => m.clave);
  // Proformas vive en Facturación, que además de su módulo pide el poder «facturar» (`exigirPermiso`).
  const puedeProforma = puede(persona, "facturar");

  return (
    // El ticket es de su sede (Felipe, 2026-10-11): cambiar de sede con el selector no cambia la ruta, y con la misma key
    // React conservaba el ticket armado en una tienda dentro de la caja de otra. La sede va en la key y `TicketPorSede`
    // (sin key, sobrevive al cambio) deja lo que estaba armado en la espera de la sede que se deja.
    <TicketPorSede ubicacionId={persona.ubicacionId}>
      <PuntoDeVenta
        // Otra sede, otra proforma (u otra vez la misma tras soltarla) arranca un ticket nuevo: el carrito se arma al montar.
        key={claveDelPuntoDeVenta({ ubicacionId: persona.ubicacionId, proformaId: proformaEnCobro?.id, repetirVentaId: repeticion ? repetirVentaId : null })}
        proforma={proformaEnCobro}
        avisoProforma={avisoProforma ?? avisoRepeticion}
        repeticion={repeticion}
        ubicacionId={persona.ubicacionId}
        // Solo decide qué se muestra (el campo «Código» del descuento): la regla de quién
        // descuenta la aplica `registrar_venta` (20260914215103_codigos_descuento.sql).
        puedeCerrarCaja={puede(persona, "gestionarCaja")}
        ubicacionEtiqueta={persona.ubicacionEtiqueta}
        cajaId={caja?.id ?? null}
        fondoUltimoCierre={fondoUltimoCierre}
        cierreAnterior={ultimoCierre ? { cerradaEn: ultimoCierre.cerradaEn, cerradaPorNombre: ultimoCierre.cerradaPorNombre, montoFondo: ultimoCierre.montoFondo } : null}
        variantes={variantesParaVenta}
        duenosPorVariante={duenosPorVariante}
        listasPrendaLibre={listasPrendaLibre}
        campanasNoCargaron={campanasNoCargaron}
        ofertasGrupo={ofertasGrupo}
        filasMonto={filasMonto}
        ventasHoy={{ inicial: ventasHoy.datos ?? [], fallo: ventasHoy.fallo }}
        metaVentaDiaria={ubicaciones.find((u) => u.id === persona.ubicacionId)?.metaVentaDiaria ?? null}
        // Solo las puertas que su rol abre (ADR-0161): Caja, Apartados, Cambios… y las acciones del ticket que llevan allí.
        accesos={accesosVisibles(modulos).filter((a) => a.modulo !== "facturacion" || puedeProforma)}
        puedeApartar={modulos.includes("apartados") && persona.ubicacionTipo === "tienda"}
        // La libreta de clientas es del módulo «Clientas» (ADR-0249, 2026-09-28): sin él, el ticket no ofrece buscarla.
        puedeBuscarClienta={modulos.includes("clientas")}
        // A5 (auditoría 2026-10-14): el enlace a la mesa de Ventas sin registrar, que vive en Existencias (ADR-0306).
        verMesaRegularizar={modulos.includes("existencias")}
        club={club}
        qrDisponible={resQr.data === true}
        numerosAliadas={leerNumerosDeAliadas(resNumerosAliadas.error ? [] : ((resNumerosAliadas.data ?? []) as Record<string, unknown>[]))}
        maquinasCobro={leerMaquinasDeCobro(resMaquinas.error ? [] : ((resMaquinas.data ?? []) as Record<string, unknown>[]))}
        tiposComprobante={tiposDeComprobanteDeLaSede(resSeries.error ? null : (resSeries.data ?? null))}
        redondeoEfectivoDisponible={resRedondeo.data === true}
        ticketsCompartidos={resTicketsCompartidos.error === null}
        pedirAOtraSede={
          (resOpcionesApartados.data ?? []).includes("otra_sede") || sedesParaPedir(ubicaciones, persona.ubicacionId).length === 0
            ? null
            : { tiendas: sedesParaPedir(ubicaciones, persona.ubicacionId) }
        }
        pedidosConCliente={pedidosConCliente}
        ahoraIso={new Date().toISOString()}
      />
    </TicketPorSede>
  );
}
