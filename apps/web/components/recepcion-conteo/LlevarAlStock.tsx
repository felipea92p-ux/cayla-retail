"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Maximize2, PackageCheck, Shirt, Tag } from "lucide-react";
import { AvisoCostoAtipico } from "@/components/AvisoCostoAtipico";
import { ComboResponsable } from "@/components/ComboResponsable";
import { CampoGuiado, PieGuia } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { enterNoGuarda } from "@/components/ui/enterNoGuarda";
import { Aviso } from "@/components/ui/Aviso";
import { avisar } from "@/components/ui/Avisos";
import { BotonImprimir } from "@/components/ui/BotonImprimir";
import { Chip } from "@/components/ui/Chip";
import { HojaEtiquetasPrecio, ID_HOJA_ETIQUETAS, modoDeEtiquetasGuardado } from "@/components/impresion/HojaEtiquetasPrecio";
import { AvisoAyudanteMac, useImpresionBrother } from "@/components/impresion/useImpresionBrother";
import { pedirAlAlmacen, usePedidoAlAlmacen } from "@/components/impresion/colaDelAlmacen";
import { useSedeActiva } from "@/components/SedeActiva";
import { Boton, BotonEnlace, CampoTexto } from "@/components/ui/campos";
import { Modal } from "@/components/ui/Modal";
import { Punto } from "@/components/alta-producto/Punto";
import { FotoQueSeAgranda } from "@/components/alta-producto/FotoQueSeAgranda";
import { LineaDeDatos } from "@/components/ui/LineaDeDatos";
import { ParDato, Pares } from "@/components/ui/ParDato";
import { SinFoto } from "@/components/ui/PrendaCelda";
import { TituloGrupo } from "@/components/ui/TituloSeccion";
import type { ColorAlta } from "@/lib/alta-producto";
import { compararTallas } from "@/lib/tallas";
import { hayQueElegirDueno } from "@/lib/dueno-reglas";
import { useEmpresasDeSede } from "@/lib/useEmpresasDeSede";
import { DuenoDeLoQueEntra } from "./DuenoDeLoQueEntra";
import { PrecioDePrenda } from "./PrecioDePrenda";
import { useReferenciasDeCosto } from "./useReferenciasDeCosto";
import { useUltimaCompra } from "./useUltimaCompra";
import { costoDeAntes } from "@/lib/costo-de-antes-reglas";
import { dudaDeCosto } from "@/lib/referencia-de-costo";
import { usePreciosDeVenta } from "./usePreciosDeVenta";
import { esFalloDeRed } from "@/lib/error-escritura";
import { cambiarPreciosEnRecepcion, corregirSalida, llevarAlStock } from "@/lib/recepcion-conteo-acciones";
import { ALCANCE_DE_FABRICA, cambioDePrecioDeVenta, hoyDelPrecio, leerPrecioNuevo, mensajeAlGuardar, costoComoTexto, costoDePrendaEnLinea, leerCostoCierre, type LineaParaContar } from "@/lib/recepcion-conteo-reglas";
import { atipicosPorLinea, leerCostoAtipicoRecepcion, type CostoAtipicoRecepcion } from "@/lib/recepcion-envio-reglas";
import { argsLlevarAlStock, textoDeImprimirTanda, urlBajarDeLaTanda, urlEtiquetasDeLaTanda, type ResultadoDeSalida, type SalidaDelEnvio } from "@/lib/recepcion-salida-reglas";
import { AVISO_ETIQUETAS, MAXIMO_DETALLE, costoQueSeSolto, motivoParaLaBase, OPCIONES_DE_CORRECCION, subtituloDeCorregir, type QueQuedoMal } from "@/lib/recepcion-correccion-reglas";
import { expandir } from "@/lib/etiqueta-precio-reglas";
import { useEtiquetasDeLaTanda } from "@/lib/useEtiquetasDeLaTanda";
import { caraDelPedido, imprimirEnElAlmacen, unidadesDeLaHoja } from "@/lib/etiquetas-en-el-almacen";
import type { ControlResponsable } from "@/lib/useResponsable";

// «Llevar al stock ahora» (ADR-0393, act. 2026-11-03; Felipe: «debe quedar absolutamente perfecto»): un modelo sale a la venta sin cerrar el envío. Sale lo repartido;
// lo demás se sigue contando. Es dinero y stock: una hoja pregunta lo justo (costo, quién) antes de escribir. El token nace con la hoja: un doble clic o un reintento
// no meten dos veces. La base manda (`llevar_al_stock_ahora`), y un costo fuera de lo normal pide confirmar.
//
// Desde el 2026-11-11 (ADR-0645) es el botón principal al terminar de repartir, en la tarjeta de tallas y en su hoja: casi siempre llevan la prenda al stock desde el conteo, para
// venderla ya. El peso lo pone el lugar: oscuro con todo repartido, claro si va una parte (`parcial`). La hoja que confirma no cambió.
//
// El precio de venta (Felipe 2026-11-11: «que se pueda modificar el precio de venta al llevar al stock»): después de que la prenda entra, ni el cierre ni la base
// dejan cambiarlo desde Recibir (`cambiar_precios_en_recepcion` solo acepta lo que sigue separado). Por eso se pone aquí, con la misma pieza y la misma regla del
// cierre, y se guarda JUSTO ANTES de llevar: si la base lo rechaza (bajo el costo, por ejemplo), no entra nada y el motivo sale junto al campo. Si el precio se
// guardó y lo que falla es llevar, el precio queda (rige hacia adelante) y deja de contarse como cambio: el reintento no lo manda de nuevo.
//
// «Llevar e imprimir» (tanda#1 de /innovar, Felipe 2026-11-14): el botón principal lleva la prenda y manda sus etiquetas de un solo toque; «Solo llevar»
// queda al lado para quien las imprime después. La intención viaja con `onHecho`: la hoja «ya están en el stock» se abre imprimiendo y se cierra sola.
//
// La ficha (Felipe 2026-12-07, cara A de «Llevar al stock» en `docs/maquetas/recibir-sin-aviso-2026-12/`): la foto a la izquierda y, a la derecha, el costo
// y el precio que ya se escribieron al crearla, a la vista y sin cajas. «Cambiar» abre las cajas y recién ahí «¿Dónde vale?». Lo que pide atención
// (falta el costo, un costo dudoso, un precio mal escrito, un margen bajo) la abre sola y la deja abierta: nada se lleva sin verse.
//
// El costo que falta (Felipe 2026-12-29): en lo que llega sin aviso el costo es opcional, así que no contaba como «falta» y la caja quedaba cerrada con un
// chip «Sin costo». Desde el 2026-12-08, 75 de 108 reposiciones entraron en S/ 0 (antes, 1 de 132). Ahora sin costo la caja sale abierta y vacía, con lo que
// costó la última vez al lado y «Costó igual». Sigue siendo opcional.

const soles = (n: number) => `S/\u00a0${n.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function LlevarAlStock({
  despachoId,
  unidades,
  nombre,
  sede,
  sedeId,
  linea,
  productoId,
  variantes,
  colores,
  sinAviso,
  veDinero,
  soloSede = false,
  responsable,
  esperandoGuardar,
  noSeGuardo = false,
  onHecho,
  onConteoCambiado,
  peso = "fantasma",
  parcial = false,
  conFrase = true,
  costoAnotado,
  foto = null,
  sinBoton = false,
  abrirAlMontar = false,
  vienDeCorregir = false,
  costoAntes,
  onCerrar,
}: {
  despachoId: string;
  unidades: number;
  nombre: string;
  sede: string;
  sedeId: string | null;
  /** La línea del envío donde está contada esta prenda. */
  linea: LineaParaContar;
  productoId: string;
  variantes: readonly { varianteId: string; cantidad: number; danadas: number; solucion: string | null; talla: string | null; color: string | null }[];
  /** El catálogo de colores, para dibujar la muestra de cada línea. */
  colores?: readonly ColorAlta[];
  sinAviso: boolean;
  veDinero: boolean;
  /** Una terminal (ADR-0531): el precio vale solo en su sede. */
  soloSede?: boolean;
  responsable: ControlResponsable;
  /** Lo último que se escribió todavía viaja a la base: se espera, o la base respondería que el conteo cambió. */
  esperandoGuardar: boolean;
  /** Lo último que se contó no llegó a la base (se cortó la red): hasta reintentar, llevar al stock movería otro número que el que se ve. */
  noSeGuardo?: boolean;
  /** `imprimir`: la persona tocó «Llevar e imprimir»: la hoja que sigue manda las etiquetas apenas estén listas. */
  onHecho: (r: ResultadoDeSalida, imprimir: boolean) => void;
  onConteoCambiado: () => void;
  /** Oscuro donde es lo que toca hacer (todo repartido); claro donde acompaña a otro botón. */
  peso?: "primario" | "fantasma";
  /** Va solo una parte de lo contado: lo dice el botón («Llevar 7 al stock ya»). */
  parcial?: boolean;
  /** La frase de al lado («Sale ya; lo demás se sigue contando»). La tarjeta ya lo dice con sus palabras. */
  conFrase?: boolean;
  /** El costo que se escribió al crear esta prenda (`costoAnotadoDePrenda`), o `null`. Se pregunta al abrir la hoja. */
  costoAnotado?: () => string | null;
  /** La foto del modelo (la del catálogo o la que se tomó al contar): a la izquierda de la ficha. Sin ella, su categoría sobre su color. */
  foto?: string | null;
  /** Solo la hoja, sin su botón: la abre «Corregir» cuando lo que quedó mal es el precio o el costo. */
  sinBoton?: boolean;
  /** La hoja llega abierta. */
  abrirAlMontar?: boolean;
  /** Vuelve de corregir: recuerda botar las etiquetas y, con mouse, deja el cursor en el costo. */
  vienDeCorregir?: boolean;
  /** Al volver de corregir: lo que esta confirmación proponía de costo antes de deshacer (si la base lo soltó, se dice y se ofrece). */
  costoAntes?: number | null;
  /** Se cerró sin llevar. */
  onCerrar?: () => void;
}) {
  const [abierta, setAbierta] = useState(abrirAlMontar);
  const [token, setToken] = useState(() => crypto.randomUUID());
  // El costo que la BASE ya conoce: lo que entra con `costo: null`. Contra él se mide si se cambió. El que se escribió al crear la prenda ya está en
  // el envío (ADR-0737) y llega aquí en `costosPrendas`; si la base no respondió al anotarlo, quedó en el aparato (`costoAnotado`): llega puesto en
  // la caja y, como difiere de este, viaja (sin aviso, la base no conoce ninguno: entraba en 0).
  const costoInicial = costoDePrendaEnLinea(linea, productoId);
  const textoInicial = costoInicial == null ? "" : costoComoTexto(costoInicial);
  const [costo, setCosto] = useState(textoInicial);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [atipicos, setAtipicos] = useState<CostoAtipicoRecepcion[] | null>(null);
  const enVuelo = useRef(false);
  // Con qué botón se confirmó. Va en una ref porque el costo fuera de lo normal pide confirmar en otra hoja, y ese segundo «sí» lleva la misma intención.
  const quiereImprimir = useRef(true);
  const precios = usePreciosDeVenta();
  const venta = precios.ventas[productoId];
  const alcance = soloSede ? "sede" : (venta?.alcance ?? ALCANCE_DE_FABRICA);
  const problemaPrecio = leerPrecioNuevo(venta?.valor ?? "").problema ?? venta?.rechazo ?? null;
  const cambioVenta = cambioDePrecioDeVenta(nombre, hoyDelPrecio({ actual: venta?.actual, actualSede: venta?.actualSede, alcance }), venta?.valor ?? "", alcance);

  // Sin aviso y sin ver el dinero, entra sin costo: llega con la factura. Lo demás lleva su caja.
  const editaCosto = !(sinAviso && !linea.linea && !veDinero);
  const lectura = leerCostoCierre(costo);
  const faltaCosto = !sinAviso && !linea.linea && costo.trim() === "";
  // Costo y precio van lado a lado, del mismo tamaño (Felipe 2026-11-12: «que estén alineados el costo y el precio y que ambos tengan el mismo
  // tamaño»): son un solo bloque y un solo campo de la guía. El costo frena si falta (con guía) o está mal escrito; el precio, solo si está mal.
  // ADR-0668 (A4): un costo dudoso (440 por 44, lo de la orden sin IGV, fuera de lo que suele costar) se confirma por su monto antes de llevar.
  const { refs, falla: sinReferencia } = useReferenciasDeCosto(
    { variantes: variantes.map((v) => v.varianteId), categorias: linea.categoria?.id ? [linea.categoria.id] : [], lineasDelEnvio: linea.linea ? [linea.linea.id] : [] },
    abierta && editaCosto,
  );
  // Lo que costó antes, al lado de la caja (Felipe 2026-12-29). Solo si nadie trae ya un costo: una línea de orden o lo escrito al crear mandan.
  const sinCostoPropuesto = editaCosto && textoInicial === "";
  const ultima = useUltimaCompra(productoId, abierta && sinCostoPropuesto);
  // Hacen falta las dos lecturas (la referencia dice si fue con factura): mientras viajan se guarda el lugar; sin referencia, no se afirma nada.
  const deAntes =
    !sinCostoPropuesto || sinReferencia
      ? null
      : ultima.leida && refs
        ? costoDeAntes(ultima.compra, variantes.map((v) => v.varianteId), refs)
        : undefined;
  const [costoConfirmado, setCostoConfirmado] = useState<number | null>(null);
  const costoQueQueda = editaCosto ? leerCostoCierre(costo.trim() ? costo : textoInicial) : null;
  const valorQueQueda = costoQueQueda && costoQueQueda.problema === null ? costoQueQueda.valor : null;
  const duda = editaCosto
    ? dudaDeCosto(valorQueQueda, refs, { varianteIds: variantes.map((v) => v.varianteId), categoriaId: linea.categoria?.id ?? null, lineaId: linea.linea?.id ?? null })
    : null;
  const dudaSinConfirmar = duda && costoConfirmado !== valorQueQueda ? duda : null;
  const problemaCosto = editaCosto ? (lectura.problema ?? (faltaCosto ? "Escribe el costo." : dudaSinConfirmar ? "Confirma lo que pagaste." : null)) : null;
  // Al volver de corregir por «Precio o costo» la base soltó el costo tecleado: se dice con cuánto habían entrado.
  const soltado = costoQueSeSolto(costoAntes, textoInicial, costo);
  // Sin costo, la guía lo pide sin exigirlo (Felipe 2026-12-29: «al lado, caja vacía»; sigue opcional). Antes solo lo pedía al volver de corregir.
  const faltaElCosto = sinCostoPropuesto && costo.trim() === "";
  const pideElCosto = faltaElCosto && problemaPrecio === null;
  const campos = [
    {
      id: "salida-precio",
      nombre: pideElCosto ? "El costo" : editaCosto ? "Costo y precio" : "Precio de venta",
      requerido: problemaCosto !== null || problemaPrecio !== null,
      sugerido: pideElCosto,
      hecho: problemaCosto === null && problemaPrecio === null && (!editaCosto || costo.trim() !== ""),
      pendiente: problemaCosto ?? problemaPrecio ?? (pideElCosto ? "Escribe cuánto costó; si no lo sabes, déjalo vacío." : "Revisa el precio de venta."),
    },
    ...(responsable.listo ? [] : [{ id: "salida-responsable", nombre: "Quién lo lleva", requerido: true, hecho: false, pendiente: responsable.motivo ?? "Elige quién lo lleva." }]),
  ];
  // En una sede con dos empresas, lo que entra lleva su dueño (ADR-0542), como al cerrar. La base no lo deja entrar sin él.
  const empresasDeLaSede = useEmpresasDeSede(sedeId);
  const preguntaDueno = hayQueElegirDueno(empresasDeLaSede);
  const [duenoId, setDuenoId] = useState("");
  const guia = useGuiaCampos([
    ...campos,
    ...(preguntaDueno ? [{ id: "salida-dueno", nombre: "De quién es", requerido: true, hecho: duenoId !== "", pendiente: "Di si lo que entra al stock es de CAYLA o de CLAURE." }] : []),
  ]);

  // La ficha: con las cajas cerradas mientras nada pida atención. Lo que la abre la deja abierta (corregir no la cierra bajo el cursor).
  // Al volver de «Corregir» por el precio o el costo, los campos llegan abiertos: es lo que se vino a cambiar (y ahí va el cursor).
  const [cambiando, setCambiando] = useState(vienDeCorregir);
  const pideAtencion = problemaCosto !== null || problemaPrecio !== null;
  if (abierta && pideAtencion && !cambiando) setCambiando(true);
  const precioEscrito = leerPrecioNuevo(venta?.valor ?? "").valor;
  const precioHoy = hoyDelPrecio({ actual: venta?.actual, actualSede: venta?.actualSede, alcance });
  const textoPrecio =
    precioEscrito !== null
      ? soles(precioEscrito)
      : venta?.actual === undefined
        ? "—"
        : precioHoy
          ? precioHoy.desde === precioHoy.hasta
            ? soles(precioHoy.desde)
            : `${soles(precioHoy.desde)} a ${soles(precioHoy.hasta)}`
          : null;

  async function llevar(confirma: boolean) {
    // Con lo último contado todavía viajando (o sin guardar) la base respondería que el conteo cambió, o movería otro número que el que se ve.
    if (guardando || enVuelo.current || esperandoGuardar || noSeGuardo) return;
    if (!guia.puedeConfirmar) {
      // A lo que de verdad impide llevar, no a lo que solo conviene (el costo que se soltó al corregir).
      const falta = guia.faltan.find((c) => c.requerido)?.id;
      if (falta) guia.ir(falta);
      return;
    }
    if (!linea.conteo) return;
    enVuelo.current = true;
    setGuardando(true);
    setError(null);
    const cambio = editaCosto && costo.trim() !== textoInicial.trim();
    // Primero el precio, mientras la prenda sigue separada en este envío (después la base ya no lo acepta desde aquí).
    if (cambioVenta) {
      const ids = variantes.filter((v) => v.cantidad > 0).map((v) => v.varianteId);
      const { error: fallaPrecio } = await cambiarPreciosEnRecepcion(
        { p_despacho_id: despachoId, p_producto_id: productoId, p_precios: Object.fromEntries(ids.map((id) => [id, cambioVenta.despues])), p_alcance: alcance },
        responsable.firma(),
      );
      if (fallaPrecio) {
        responsable.despues(fallaPrecio);
        enVuelo.current = false;
        setGuardando(false);
        const texto = mensajeAlGuardar(fallaPrecio, "cambiar el precio");
        precios.rechazar(productoId, texto);
        setError(`No se llevó nada al stock: el precio no se pudo guardar. ${texto}`);
        return;
      }
      precios.aplicado(productoId, cambioVenta.despues, alcance);
    }
    const { resultado, error: falla } = await llevarAlStock(
      argsLlevarAlStock({
        despachoId,
        despachoItemId: linea.linea?.id ?? null,
        extraPosicion: linea.conteo.extraPosicion,
        versionConteo: linea.conteo.version,
        productoId,
        variantes,
        costo: cambio ? lectura.valor : null,
        // El «Sí, pagué» de la hoja confirma ESTE costo: la base lo compara con el que entra (ADR-0668).
        confirma: confirma || (duda !== null && costoConfirmado !== null && costoConfirmado === valorQueQueda),
        token,
      }),
      responsable.firma(),
      preguntaDueno ? duenoId : null,
    );
    responsable.despues(falla);
    enVuelo.current = false;
    setGuardando(false);
    if (falla) {
      const atip = leerCostoAtipicoRecepcion(falla);
      if (atip && atip.length > 0) {
        setAtipicos(atip);
        return;
      }
      setAtipicos(null);
      // Sin respuesta no se sabe si entró: el reintento va con el MISMO token, y si ya entró la base devuelve lo mismo.
      if (esFalloDeRed(falla)) {
        setError("No hubo respuesta y no sabemos si entró. Revisa tu conexión y vuelve a intentar: no se mete dos veces.");
        return;
      }
      // Lo que rechazó la base no se escribió: un intento nuevo lleva otro token, porque puede llevar otros datos.
      setToken(crypto.randomUUID());
      setError(mensajeAlGuardar(falla, "llevarlo al stock"));
      // Otra persona lo cambió: se trae lo último, para que el próximo intento vea su versión.
      if (falla.hint === "conteo_cambiado") onConteoCambiado();
      return;
    }
    setAbierta(false);
    setAtipicos(null);
    // La prenda puede seguir aquí con lo que falta repartir: la próxima tanda es otra.
    setToken(crypto.randomUUID());
    if (resultado) onHecho(resultado, quiereImprimir.current);
  }

  const cerrarSinLlevar = () => {
    setAbierta(false);
    onCerrar?.();
  };

  // Se corrige por el precio o el costo: con mouse, el cursor ya está en el costo (con el dedo no: el teclado taparía la hoja antes de verla).
  const irAlCosto = useRef(guia.ir);
  useEffect(() => {
    irAlCosto.current = guia.ir;
  });
  useEffect(() => {
    if (!vienDeCorregir || !window.matchMedia("(pointer: fine)").matches) return;
    const t = window.setTimeout(() => irAlCosto.current("salida-precio"), 60);
    return () => window.clearTimeout(t);
  }, [vienDeCorregir]);

  return (
    <>
      {!sinBoton && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1" data-guia="recepcion.llevar-al-stock">
          <Boton
            type="button"
            peso={peso}
            disabled={esperandoGuardar || noSeGuardo}
            title={noSeGuardo ? "Lo último que contaste no se guardó: toca «Reintentar» y vuelve a intentarlo" : esperandoGuardar ? "Guardando lo último que contaste…" : undefined}
            onClick={() => {
              // Lo escrito al crear la prenda llega puesto (Felipe 2026-12-07): primero lo que sabe el envío; lo del aparato, solo si el envío no lo
              // tiene. Se lee al abrir, porque se anota después de montar el botón.
              const propuesto = linea.conteo?.costosPrendas[productoId] != null ? textoInicial : (costoAnotado?.() ?? textoInicial);
              if (editaCosto) setCosto(propuesto);
              // Sin costo, las cajas salen abiertas (Felipe 2026-12-29): detrás de «Cambiar» nadie las veía y la prenda entraba en S/ 0.
              setCambiando(editaCosto && propuesto.trim() === "");
              setAbierta(true);
            }}
          >
            <span className="inline-flex items-center gap-2">
              <PackageCheck aria-hidden className="h-4 w-4 shrink-0" />
              {`Llevar ${unidades.toLocaleString("es-PE")} al stock${parcial ? " ya" : ""}`}
            </span>
          </Boton>
          {conFrase && <p className="text-sm text-taupe">Sale ya; lo demás se sigue contando.</p>}
        </div>
      )}
      {abierta && atipicos && (
        <Modal titulo="Hay un costo fuera de lo normal" onClose={() => setAtipicos(null)} bloqueado={guardando} tamano="mediana">
          <AvisoCostoAtipico
            costos={atipicosPorLinea(atipicos)}
            pie="El costo no se parece al que tiene la prenda hoy. Si está bien, confírmalo: el costo de la prenda se promedia con él."
            textoCorregir="Volver"
            textoConfirmar="Está bien, llevar al stock"
            textoCargando="Guardando…"
            cargando={guardando}
            listo={responsable.listo}
            motivoNoListo={responsable.motivo}
            onCorregir={() => setAtipicos(null)}
            onConfirmar={() => void llevar(true)}
          />
        </Modal>
      )}
      {abierta && !atipicos && (
        <Modal titulo={`Llevar ${unidades.toLocaleString("es-PE")} al stock`} subtitulo={`Al almacén de ${sede}`} tamano="mediana" bloqueado={guardando} onClose={cerrarSinLlevar}>
          {(cerrar) => (
            <form
              noValidate
              className="space-y-4"
              onKeyDown={enterNoGuarda}
              onSubmit={(e) => {
                e.preventDefault();
                void llevar(false);
              }}
            >
              {vienDeCorregir && <Aviso tono="atencion" chico titulo={AVISO_ETIQUETAS} />}
              <CampoGuiado id="salida-precio" guia={guia}>
                <div className="grid grid-cols-[7rem_minmax(0,1fr)] items-start gap-x-3.5 gap-y-4 sm:grid-cols-[9.5rem_minmax(0,1fr)] sm:gap-x-5">
                  {foto ? (
                    <FotoQueSeAgranda src={foto} nombre={nombre} className="relative block aspect-[4/5] w-full overflow-hidden rounded-campo vd-hundido">
                      {/* La foto puede ser una vista previa (`blob:`) de la que se tomó al contar: next/image no aplica. */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={foto} alt="" className="h-full w-full object-cover" />
                      <span aria-hidden className="absolute bottom-2 right-2 grid h-8 w-8 place-items-center rounded-full vd-gota">
                        <Maximize2 className="h-4 w-4" />
                      </span>
                    </FotoQueSeAgranda>
                  ) : (
                    <span className="block aspect-[4/5] w-full overflow-hidden rounded-campo">
                      <SinFoto tamano="h-full w-full" colorHex={hexDeLaFicha(variantes, colores)} prefijo={linea.categoria?.prefijo} familia={linea.categoria?.familia} categoria={linea.categoria?.nombre} />
                    </span>
                  )}
                  <div className="grid min-w-0 content-start gap-3">
                    <div className="grid gap-1">
                      <p className="font-serif text-xl leading-tight text-tinta">{nombre}</p>
                      <LineaDeDatos
                        datos={[
                          { icono: Shirt, rotulo: "Categoría", valor: linea.categoria?.nombre },
                          { icono: Tag, rotulo: "Marca", valor: linea.marca?.nombre ?? "Sin marca" },
                        ]}
                      />
                    </div>
                    {!cambiando && (
                      <>
                        <Pares className="gap-x-8">
                          {/* Quien no pone el costo no lo ve, ni que falta (lo normal no se escribe): llega con la factura. */}
                          {editaCosto && (
                            <ParDato rotulo="Costo" grande>
                              {valorQueQueda !== null && valorQueQueda > 0 ? soles(valorQueQueda) : <Chip tono="ambar">Sin costo</Chip>}
                            </ParDato>
                          )}
                          <ParDato rotulo="Precio" grande>
                            {textoPrecio ?? <Chip tono="ambar">Sin precio</Chip>}
                          </ParDato>
                        </Pares>
                        <div>
                          <button type="button" className="btn-cayla btn-enlace" disabled={guardando} onClick={() => setCambiando(true)}>
                            Cambiar
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                  {/* Montado siempre (lee el precio de hoy y avisa si pide revisar), pero con las cajas solo al «Cambiar». */}
                  <div className={cambiando ? "anim-revelar col-span-2 grid gap-1" : "hidden"}>
                <PrecioDePrenda
                  prenda={{ productoId, nombre, codigo: null }}
                  sede={sede}
                  soloSede={soloSede}
                  sedeId={sedeId}
                  editado={venta}
                  costo={
                    editaCosto
                      ? { valor: costo, deLaLinea: textoInicial, antes: textoInicial, problema: lectura.problema, duda: dudaSinConfirmar, onConfirmar: setCostoConfirmado, sinReferencia, soltado, deAntes }
                      : undefined
                  }
                  onCosto={editaCosto ? setCosto : undefined}
                  sinNombre
                  sinMargen
                  onActual={(general, enSede) => precios.ponerActual(productoId, general, enSede)}
                  onValor={(valor) => precios.cambiarVenta(productoId, { valor })}
                  onAlcance={(a) => precios.cambiarVenta(productoId, { alcance: a })}
                  onPideRevisar={(pide) => {
                    if (pide) setCambiando(true);
                  }}
                />
                {editaCosto && linea.linea && !lectura.problema && <p className="text-sm text-secundario">El costo es el de la orden: corrígelo si la factura dice otro.</p>}
                {/* Solo donde de verdad se puede dejar vacío: una prenda extra de un envío con aviso sí lo exige. */}
                {faltaElCosto && !faltaCosto && <p className="text-sm text-secundario">Si no sabes el costo, déjalo vacío.</p>}
                {/* «Listo» vuelve a la ficha (Felipe 2026-12-07: una vez abierta, no se cerraba). Mientras algo pida atención o falte el costo, la ficha sigue abierta. */}
                {!pideAtencion && !faltaElCosto && (
                  <div>
                    <button type="button" className="btn-cayla btn-enlace" disabled={guardando} onClick={() => setCambiando(false)}>
                      Listo
                    </button>
                  </div>
                )}
                  </div>
                </div>
              </CampoGuiado>
              {/* Lo que va a entrar, a la vista antes de confirmar (prueba ciega, 2026-11-03: no se podía revisar la talla). */}
              <div>
                <TituloGrupo cuenta={unidades}>Lo que entra</TituloGrupo>
                <ListaDeTallas lineas={variantes} colores={colores} />
              </div>
              {preguntaDueno && empresasDeLaSede && (
                <CampoGuiado id="salida-dueno" guia={guia}>
                  <DuenoDeLoQueEntra empresas={empresasDeLaSede} duenoId={duenoId} onElegir={setDuenoId} deshabilitado={guardando} />
                </CampoGuiado>
              )}
              {!responsable.listo && (
                <CampoGuiado id="salida-responsable" guia={guia} titulo="Quién lo lleva">
                  <ComboResponsable control={responsable} deshabilitado={guardando} />
                </CampoGuiado>
              )}
              {error && (
                <Aviso tono="error" titulo="No se pudo llevar al stock">
                  {error}
                </Aviso>
              )}
              {noSeGuardo && (
                <Aviso tono="error" titulo="Lo último que contaste no se guardó">
                  Cierra y toca «Reintentar».
                </Aviso>
              )}
              <PieGuia guia={guia} listo={null} />
              <div className="pie-acciones pie-hoja-fijo pt-1">
                <Boton type="button" peso="fantasma" onClick={cerrar} disabled={guardando}>
                  Cancelar
                </Boton>
                {/* Entra al stock y nada más: las etiquetas quedan para después, desde la hoja que sigue. */}
                <Boton
                  type="button"
                  peso="fantasma"
                  disabled={guardando || esperandoGuardar || noSeGuardo}
                  title={guia.frase ?? "Entra al stock sin imprimir las etiquetas"}
                  onClick={() => {
                    quiereImprimir.current = false;
                    void llevar(false);
                  }}
                >
                  Solo llevar
                </Boton>
                {/* El de siempre, y además manda las etiquetas: imprimir sigue siendo un clic de la persona, y el botón lo dice (ADR-0180). En el celular va en su fila. */}
                <Boton
                  type="submit"
                  peso="primario"
                  cargando={guardando || esperandoGuardar}
                  textoCargando={guardando ? "Llevando…" : "Guardando…"}
                  disabled={noSeGuardo}
                  title={guia.frase ?? "Entra al stock y manda sus etiquetas a la impresora"}
                  className={`pie-acciones-ancho ${guia.claseConfirmar}`}
                  onClick={() => {
                    quiereImprimir.current = true;
                  }}
                >
                  Llevar e imprimir
                </Boton>
              </div>
            </form>
          )}
        </Modal>
      )}
    </>
  );
}

/** Sin foto, la ficha es la prenda sobre su color (ADR-0333), como en la galería de «¿Esta prenda ya existe?»: el primer color de la lista de
 *  abajo, que va por nombre. Sin un color del catálogo, la baldosa neutra. */
function hexDeLaFicha(lineas: readonly { color?: string | null }[], colores: readonly ColorAlta[] = []): string | null {
  const primero = lineas
    .map((l) => l.color)
    .filter((c): c is string => !!c)
    .sort((a, b) => a.localeCompare(b, "es"))[0];
  if (!primero) return null;
  return colores.find((c) => c.nombre.toLocaleLowerCase("es") === primero.toLocaleLowerCase("es"))?.hex ?? null;
}

/** Qué tallas y colores son, una por fila: el círculo de su color, el color, la talla y cuántas (Felipe 2026-11-12: «más visual»; 2026-12-07, cara A
 *  de «Llevar al stock»: cada dato en su pieza, sin «·»). */
function ListaDeTallas({ lineas, colores = [] }: { lineas: readonly { cantidad: number; talla?: string | null; color?: string | null }[]; colores?: readonly ColorAlta[] }) {
  // El nombre de un color es único en el catálogo: con él se encuentra su muestra.
  const porNombre = new Map(colores.map((c) => [c.nombre.toLocaleLowerCase("es"), c]));
  // Por color y, dentro de cada color, de la talla chica a la grande: «Blanco · S, M, L», no «L, L, M, M». Los colores van por nombre, que es el orden
  // en que sale el rollo de etiquetas (`armarEtiquetas`): la lista y el rollo se leen igual (tarea 6, 2026-11-14). Antes iban en el orden en que se tecleaban.
  const ordenadas = [...lineas].sort((a, b) => (a.color ?? "").localeCompare(b.color ?? "", "es") || compararTallas(a.talla ?? "", b.talla ?? ""));
  return (
    <ul className="divide-y divide-sand" aria-label="Tallas y colores">
      {ordenadas.map((l, i) => {
        const color = l.color ? porNombre.get(l.color.toLocaleLowerCase("es")) : undefined;
        return (
          <li key={i} className="flex items-center gap-3 py-2">
            {color && <Punto hex={color.hex} familia={color.familiaColor} tipo={color.tipo} />}
            <span className="min-w-0 flex-1 truncate text-detalle">{l.color ?? "Sin color"}</span>
            <Chip versalitas={false} title="Talla">
              {l.talla ?? "Talla única"}
            </Chip>
            <b className="min-w-7 text-right text-sm tabular-nums text-tinta">{l.cantidad.toLocaleString("es-PE")}</b>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Lo que sigue después de salir: las etiquetas de esa tanda, bajarlas al piso o seguir contando.
 *
 * Las etiquetas se imprimen AQUÍ (tarea 6 de Recibir, Felipe 2026-11-14): antes el botón llevaba a la pantalla de Etiquetas y había que volver, y Trujillo
 * lleva cada modelo al stock apenas lo reparte, así que eran 4 o 5 toques y dos cargas de pantalla por modelo. Ahora la hoja pide las etiquetas al abrirse
 * (la misma lectura de esa pantalla: precio de la sede y campaña de hoy), el botón las manda a la Brother y la hoja se cierra sola: quedas contando.
 *
 * Imprimir sigue siendo un clic de la persona (ADR-0180): al abrirse la hoja solo se PREPARAN, salvo que el clic haya sido «Llevar e imprimir»
 * (`imprimirAlAbrir`), que ya las pidió. Por el ayudante de la Mac se sabe si salieron; por el diálogo del
 * navegador no (pudo cancelarse), así que ahí el aviso ofrece «Imprimir de nuevo», que vuelve a esta hoja. Cambiar cantidades o sacar la campaña del papel sigue
 * siendo de la pantalla de Etiquetas: «Ajustar antes de imprimir».
 */
export function SalidaHecha({
  resultado,
  nombre,
  envioId,
  veExistencias,
  onCerrar,
  onReabrir,
  imprimirAlAbrir = false,
}: {
  resultado: ResultadoDeSalida;
  nombre: string;
  envioId: string;
  veExistencias: boolean;
  /** Se llegó con «Llevar e imprimir»: ese clic ya pidió las etiquetas, así que salen apenas estén listas y la hoja se cierra sola. */
  imprimirAlAbrir?: boolean;
  /** `yaAviso`: la hoja se cerró después de avisar lo de las etiquetas; la pantalla no suma otro aviso encima. */
  onCerrar: (yaAviso?: boolean) => void;
  /** Vuelve a abrir esta hoja con la misma tanda: lo ofrece el aviso cuando no se sabe si las etiquetas salieron. */
  onReabrir: () => void;
}) {
  const n = resultado.unidades.toLocaleString("es-PE");
  const tanda = useEtiquetasDeLaTanda(resultado.lineas);
  // Una etiqueta por unidad que entró, en el orden de las pilas (`armarEtiquetas`).
  const hoja = useMemo(() => expandir(tanda.datos?.etiquetas ?? [], {}), [tanda.datos]);
  const { montado, sabeComoImprimir, enviando, avisoMac, instalar, imprimirYSaber } = useImpresionBrother({
    idHoja: ID_HOJA_ETIQUETAS,
    total: hoja.length,
    pieza: "etiqueta",
    detalleEspera: "Preparando las etiquetas para la Brother…",
    // En la Mac con ayudante la página SÍ mide 62 × 40,1 y nadie la vuelve a girar: va con la forma A, como en Etiquetas.
    prepararCopia: (copia) => copia.setAttribute("data-modo", "girada"),
  });
  // La persona tocó «Imprimir». Si las etiquetas todavía se preparan, sale apenas estén: no hace falta tocar dos veces.
  const [pedida, setPedida] = useState(imprimirAlAbrir);
  const enVuelo = useRef(false);
  // La hoja se puede cerrar con la impresión todavía en camino (el navegador que no avisa que su diálogo se cerró): lo que llegue después no toca nada,
  // o cerraría la hoja que la persona abrió mientras tanto.
  const abierta = useRef(true);
  useEffect(() => {
    abierta.current = true;
    return () => {
      abierta.current = false;
    };
  }, []);
  const listas = tanda.estado === "listo" && sabeComoImprimir;
  const hayQueImprimir = hoja.length > 0;
  // Desde el celular, la tanda va a la Brother del almacén (2026-12-21, `lib/etiquetas-en-el-almacen.ts`): se pide a la cola y la hoja se
  // cierra cuando la tanda ya está en ella; si no se pudo mandar, se queda con «Reintentar».
  const enElAlmacen = useSyncExternalStore(imprimirEnElAlmacen.suscribir, imprimirEnElAlmacen.leer, imprimirEnElAlmacen.leerEnServidor) === "si";
  const sede = useSedeActiva();
  const [pedidoAlAlmacen, setPedidoAlAlmacen] = useState<string | null>(null);
  const { estado: enCola, reintentar } = usePedidoAlAlmacen(pedidoAlAlmacen);
  useEffect(() => {
    if (!enElAlmacen || !pedida || !listas || !hayQueImprimir || enVuelo.current || !sede?.ubicacionId) return;
    enVuelo.current = true;
    setPedidoAlAlmacen(pedirAlAlmacen({ tipo: "etiquetas", ubicacionId: sede.ubicacionId, unidades: unidadesDeLaHoja(hoja), total: hoja.length, sinDescuento: false, conRotulo: false }));
  }, [enElAlmacen, pedida, listas, hayQueImprimir, hoja, sede?.ubicacionId]);
  useEffect(() => {
    if (!enCola || !abierta.current) return;
    if (enCola.fase === "en-cola") {
      // Las etiquetas ya están en la cola: lo demás lo dice el aviso «impresas en el almacén» cuando salgan, esté donde esté la persona.
      avisar.exito(caraDelPedido("en-cola", enCola.total).texto);
      onCerrar(true);
    } else if (enCola.fase === "error") {
      enVuelo.current = false;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- la pedida terminó en error: el botón vuelve a esperar a la persona
      setPedida(false);
    }
  }, [enCola, onCerrar]);
  useEffect(() => {
    if (enElAlmacen || !pedida || !listas || !hayQueImprimir || enVuelo.current) return;
    enVuelo.current = true;
    void imprimirYSaber().then((fin) => {
      enVuelo.current = false;
      if (!abierta.current) return;
      setPedida(false);
      // El ayudante dijo que no: el aviso ya dice por qué, y la hoja queda para reintentar.
      if (fin === "fallo") return;
      if (fin === "dialogo") {
        avisar.exito(hoja.length === 1 ? `La etiqueta de ${nombre}` : `${hoja.length.toLocaleString("es-PE")} etiquetas de ${nombre}`, {
          detalle: "Si no salieron, imprímelas de nuevo.",
          accion: { texto: "Imprimir de nuevo", onClick: onReabrir },
          duracion: 7000,
        });
      }
      onCerrar(fin === "dialogo");
    });
  }, [enElAlmacen, pedida, listas, hayQueImprimir, imprimirYSaber, hoja.length, nombre, onCerrar, onReabrir]);
  const imprimiendo = pedida && tanda.estado !== "fallo" && !(tanda.estado === "listo" && !hayQueImprimir);
  const sinCodigo = tanda.datos?.sinCodigo.length ?? 0;

  return (
    // Con una sola, en singular: «1 de … ya están» no se dice (/chaos 2026-12-07).
    <Modal
      titulo={resultado.unidades === 1 ? `1 de ${nombre} ya está en el stock` : `${n} de ${nombre} ya están en el stock`}
      subtitulo={resultado.unidades === 1 ? "Está en el almacén: se vende cuando la bajes al piso. El envío sigue abierto." : "Están en el almacén: se venden cuando las bajes al piso. El envío sigue abierto."}
      tamano="angosta" bloqueado={enviando} onClose={() => onCerrar()} conCerrar>
      <div className="grid gap-2">
        {avisoMac && !enElAlmacen && <AvisoAyudanteMac {...avisoMac} instalar={instalar} mientras="Mientras tanto, «Imprimir» usa el diálogo de Chrome: la etiqueta sale, pero con papel de sobra." />}
        {enCola?.fase === "error" && <Aviso tono="error" chico titulo="No se pudo mandar al almacén" />}
        {tanda.estado === "fallo" && (
          <Aviso
            tono="error"
            chico
            titulo="No pudimos preparar las etiquetas"
            accion={
              <button
                type="button"
                className="btn-cayla btn-enlace"
                onClick={() => {
                  setPedida(false);
                  tanda.reintentar();
                }}
              >
                Reintentar
              </button>
            }
          />
        )}
        {sinCodigo > 0 && (
          <Aviso tono="atencion" chico titulo={sinCodigo === 1 ? "Una prenda no tiene código" : `${sinCodigo} prendas no tienen código`}>
            No llevan etiqueta
          </Aviso>
        )}
        <BotonImprimir
          peso="primario"
          cargando={imprimiendo}
          disabled={tanda.estado === "fallo" || (tanda.estado === "listo" && !hayQueImprimir)}
          // Si la tanda no llegó al almacén, se reintenta la MISMA (su token): si la primera sí entró a la cola, no sale dos veces.
          onClick={() => (enElAlmacen && enCola?.fase === "error" ? reintentar() : setPedida(true))}
        >
          {textoDeImprimirTanda(resultado.unidades, tanda.datos ? hoja.length : null, enElAlmacen)}
        </BotonImprimir>
        {veExistencias && (
          <BotonEnlace href={urlBajarDeLaTanda(resultado.lineas, envioId)} peso="fantasma">
            Bajar al piso
          </BotonEnlace>
        )}
        {/* Nunca se apaga: si el navegador no avisa que su diálogo de impresión se cerró, la persona igual sigue contando. */}
        <Boton type="button" peso="fantasma" onClick={() => onCerrar()}>
          Seguir contando
        </Boton>
        {/* Otra cantidad, o sin la campaña en el papel: eso es de la pantalla de Etiquetas, que vuelve a este envío con su flecha. */}
        <Link href={urlEtiquetasDeLaTanda(resultado.lineas, envioId)} className="btn-cayla btn-enlace justify-self-center text-sm">
          Ajustar antes de imprimir
        </Link>
      </div>
      {montado && tanda.datos && <HojaEtiquetasPrecio hoja={hoja} impreso={tanda.datos.impreso} modo={modoDeEtiquetasGuardado()} />}
    </Modal>
  );
}

/**
 * Deshacer una tanda (`corregir_salida`), solo mientras siga en el almacén. Se pregunta QUÉ quedó mal, de un toque: con el motivo escrito a mano, 10 de las 16
 * tandas deshechas decían solo «mal». Al corregir, la pantalla vuelve con la tabla ya escrita (`ContarEnvio`). Si no se puede, lo dice y lleva a Ajustar stock.
 */
export function CorregirSalida({
  salida,
  colores,
  responsable,
  onHecho,
  onYaCorregida,
  onCerrar,
}: {
  salida: SalidaDelEnvio;
  /** El catálogo de colores, para la muestra de cada línea. */
  colores?: readonly ColorAlta[];
  responsable: ControlResponsable;
  onHecho: (que: QueQuedoMal) => void;
  /** Otra persona la corrigió primero: la pantalla vuelve a leer para no seguir ofreciéndolo. */
  onYaCorregida: () => void;
  onCerrar: () => void;
}) {
  const [que, setQue] = useState<QueQuedoMal | null>(null);
  const [detalle, setDetalle] = useState("");
  const [token] = useState(() => crypto.randomUUID());
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<{ texto: string; alStock: boolean } | null>(null);
  const enVuelo = useRef(false);
  const motivo = que ? motivoParaLaBase(que, detalle) : null;
  const guia = useGuiaCampos([
    { id: "corregir-que", nombre: "Qué quedó mal", requerido: true, hecho: que !== null, pendiente: "Elige qué quedó mal." },
    ...(que === "otra" ? [{ id: "corregir-motivo", nombre: "Qué pasó", requerido: true, hecho: motivo !== null, pendiente: "Escribe qué pasó." }] : []),
    ...(responsable.listo ? [] : [{ id: "corregir-responsable", nombre: "Quién corrige", requerido: true, hecho: false, pendiente: responsable.motivo ?? "Elige quién corrige." }]),
  ]);

  async function corregir() {
    if (guardando || enVuelo.current) return;
    if (!guia.revisar() || !que || !motivo) return;
    enVuelo.current = true;
    setGuardando(true);
    setError(null);
    const { error: falla } = await corregirSalida({ p_salida_id: salida.id, p_motivo: motivo, p_token: token }, responsable.firma());
    responsable.despues(falla);
    enVuelo.current = false;
    setGuardando(false);
    if (falla) {
      // «Costo mezclado» (ADR-0735): después de esta tanda entró otra compra; el aviso manda a «Ajustar stock», y aquí está el botón.
      setError({
        texto: mensajeAlGuardar(falla, "corregir lo que salió"),
        alStock: falla.hint === "salida_ya_bajo" || falla.hint === "salida_no_se_deshace" || falla.hint === "revertir_costo_mezclado",
      });
      if (falla.hint === "salida_ya_corregida") onYaCorregida();
      return;
    }
    onHecho(que);
  }

  return (
    <Modal titulo="¿Qué quedó mal?" subtitulo={subtituloDeCorregir(salida.prenda, salida.unidades)} tamano="angosta" bloqueado={guardando} onClose={onCerrar}>
      {(cerrar) => (
        <form
          noValidate
          className="space-y-4"
          onKeyDown={enterNoGuarda}
          onSubmit={(e) => {
            e.preventDefault();
            void corregir();
          }}
        >
          <ListaDeTallas lineas={salida.lineas} colores={colores} />
          <CampoGuiado id="corregir-que" guia={guia}>
            <div role="group" aria-label="Qué quedó mal" className="grid grid-cols-2 gap-2">
              {OPCIONES_DE_CORRECCION.map((o) => (
                <button key={o.clave} type="button" className="pildora-cayla min-h-11 justify-center" aria-pressed={que === o.clave} disabled={guardando} onClick={() => setQue(o.clave)}>
                  {o.etiqueta}
                </button>
              ))}
            </div>
          </CampoGuiado>
          {que === "otra" && (
            <CampoGuiado id="corregir-motivo" guia={guia}>
              <CampoTexto
                etiqueta={guia.etiqueta("corregir-motivo", "¿Qué pasó?")}
                value={detalle}
                maxLength={MAXIMO_DETALLE}
                autoFocus
                onChange={(e) => setDetalle(e.target.value)}
                // sugerir-fijo: lo que pasó no depende de nada elegido antes (las causas comunes ya son las otras opciones)
                placeholder="Ej. Salió antes de contarla toda"
              />
            </CampoGuiado>
          )}
          {!responsable.listo && (
            <CampoGuiado id="corregir-responsable" guia={guia} titulo="Quién corrige">
              <ComboResponsable control={responsable} deshabilitado={guardando} />
            </CampoGuiado>
          )}
          {error && (
            <Aviso
              tono="error"
              titulo="No se pudo corregir"
              accion={
                error.alStock ? (
                  <BotonEnlace href={`/inventario?q=${encodeURIComponent(salida.prenda)}`} peso="fantasma">
                    Ir a Ajustar stock
                  </BotonEnlace>
                ) : undefined
              }
            >
              {error.texto}
            </Aviso>
          )}
          <PieGuia guia={guia} listo={null} />
          <div className="pie-acciones pie-hoja-fijo pt-1">
            <Boton type="button" peso="fantasma" onClick={cerrar} disabled={guardando}>
              Cancelar
            </Boton>
            <Boton type="submit" peso="primario" cargando={guardando} textoCargando="Corrigiendo…" confirma={guia} title={guia.frase ?? undefined} className={guia.claseConfirmar}>
              Corregir
            </Boton>
          </div>
        </form>
      )}
    </Modal>
  );
}
