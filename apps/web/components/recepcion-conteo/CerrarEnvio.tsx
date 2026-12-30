"use client";

import { useRasgosDePrendas, useReglasDePrecio } from "@/components/ReglasDePrecio";
import { margenObjetivo } from "@/lib/margen-por-rasgos";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Check, ChevronDown, ChevronRight } from "lucide-react";
import { Volver } from "@/components/ui/Volver";
import { Aviso } from "@/components/ui/Aviso";
import { avisar } from "@/components/ui/Avisos";
import { Boton, Campo, CampoTexto } from "@/components/ui/campos";
import { ComboBuscable } from "@/components/ui/ComboBuscable";
import { ProveedorNuevoRecepcion, type ProveedorDeLaLista } from "./ProveedorNuevoRecepcion";
import { Modal } from "@/components/ui/Modal";
import { Chip } from "@/components/ui/Chip";
import { TABLA, Tabla } from "@/components/ui/Tabla";
import { DetalleDelModelo } from "./DetalleDelModelo";
import { deLasLineas, type ObservacionDeEnvio } from "@/lib/observaciones-envio-reglas";
import { BotonVerMas, FilasDeMas } from "@/components/ui/VerMas";
import { BaldosaCategoria } from "./piezas";
import { PrendaConCombinaciones } from "./PrendaConCombinaciones";
import { ConfirmarPrecios } from "./ConfirmarPrecios";
import { FirmaDelCierre, ResumenDelCierre } from "./FirmaDelCierre";
import { TituloSeccion } from "@/components/ui/TituloSeccion";
import { TarjetaCifra } from "@/components/ui/TarjetaCifra";
import { Ayuda } from "@/components/Ayuda";
import { ComboResponsable } from "@/components/ComboResponsable";
import { AvisoCostoAtipico } from "@/components/AvisoCostoAtipico";
import { CampoGuiado, PieGuia } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { ElegirOpcion } from "@/components/recepcion-envio/BloquePrenda";
import type { ControlResponsable } from "@/lib/useResponsable";
import { deudaDe, VALOR_REPOSICION } from "@/lib/nos-debe-reglas";
import {
  atipicosPorLinea,
  leerCostoAtipicoRecepcion,
  type CausaFaltante,
  type CausaSobrante,
  type CostoAtipicoRecepcion,
  type DetalleEnvio,
} from "@/lib/recepcion-envio-reglas";
import { hayQueElegirDueno } from "@/lib/dueno-reglas";
import { soles } from "@/lib/compras-reglas";
import { costoDeAntes, fraseDelCostoDeAntes } from "@/lib/costo-de-antes-reglas";
import { camposDeCostoAlCerrar, idCampoCostoAlCerrar } from "@/lib/costo-y-precio-al-recibir";
import { hoyLima } from "@/lib/fechas-lima";
import { useEmpresasDeSede } from "@/lib/useEmpresasDeSede";
import { DuenoDeLoQueEntra } from "./DuenoDeLoQueEntra";
import { AvisoCostoDudoso } from "./AvisoCostoDudoso";
import { useReferenciasDeCosto } from "./useReferenciasDeCosto";
import { dudaDeCosto } from "@/lib/referencia-de-costo";
import { agruparLineasDelCierre, camposDelCierrePorGrupo, nombreDelGrupoDelCierre, causasDelGrupo, filasDelCierre, lineaDeLaPrenda, lineaDelGrupo, textoDeLasPlegadas, textoDeLoQueFalta, type GrupoDeLineas } from "@/lib/recepcion-grupos-reglas";
import { pideRevisarAlRecibir, precioUnicoAlCerrar, textoRevisarAlRecibir } from "@/lib/precio-propuesto-reglas";
import { borrarBorradorDelCierre, conCostosDecididos, conLoDecidido, costosCambiados, costosDeCombinacionCambiados, decisionCambiada, type FotoDelCierre, guardarBorradorDelCierre, leerBorradorDelCierre } from "@/lib/recepcion-cierre-borrador";
import { type PrendaConCosto, lineasSinModelosEnCero, modelosEnCeroDe, textoModelosEnCero, avisoDePrecioRechazado, type CambioDePrecio, cambioDePrecioDeCompra, camposDelCierre, conCostoDeHoy, contadasDe, costoComoTexto, costoDePrendaTexto, esRegaloFuera, filasDeCostoEnStock, filasDeLaFirma, pideFirmaAlCerrar, textoCostoEnStock, costosDePrendaConProblema, type CostosDePrendas, costoDelGrupo, detalleDelModelo, deQuienLlego, type FilaDeQuien, idCampoProveedor, type DecisionCierre, decisionInicial, detalladas, detalleParaDespues, diferenciaDe, HINT_CONTEO_CAMBIADO, idCampoCierre, leerCostoCierre, type ClaveLinea, type ConteosDelEnvio, type LineaParaContar, lineasParaCerrar, lineaVisible, marcaDeLinea, mensajeAlGuardar, nombreDeLinea, PIE_SIN_MARCA, prendasConCosto, resumenDelCierre, textoBotonCerrar, textoResumenDelCierre, TOPES_CONTEO, unidadesSinIdentificar } from "@/lib/recepcion-conteo-reglas";
import { VALOR_OTRO } from "@/lib/recepcion-envio-reglas";
import { cambiarPreciosEnRecepcion, cerrarConteo, corregirGuiaEnvio, leerCostosDeHoy, leerObservacionesDelEnvio, leerPreciosDeCombinaciones, ponerProveedorDeMarca, validarPreciosEnRecepcion } from "@/lib/recepcion-conteo-acciones";
import {
  type CambiosDeCosto,
  type CambiosDePrecio,
  type Combinacion,
  type Cifra,
  type LlamadaDePrecio,
  type PrecioDeHoy,
  combinacionesContadas,
  costosDeCombinacionesGuardados,
  costosParaLinea,
  etiquetaDe,
  llamadasDePrecio,
  ponerCosto,
  ponerPrecio,
  quitarCambios,
} from "@/lib/recepcion-combinaciones-reglas";

// Cerrar (ADR-0393, el paso 3 de la cara A): una fila por categoría —lo que dijeron, lo que se contó, lo que entra hoy al stock y lo que
// queda para después—, el costo de cada una (decisión 6: quien cierra lo ve y lo corrige; sin él, la prenda no entra al stock, Felipe
// 2026-12-29), qué pasó con lo que no cuadró, una nota y quién cierra. Separar y detallar NO frenan: son pendientes.
// Las reglas son las de `cerrar_conteo_envio` (`camposDelCierre`) y el costo de lo que entra (`camposDeCostoAlCerrar`): la guía de foco enciende lo que falta.
//
// Primero va lo que pide una decisión; con muchas filas, lo que cuadra queda plegado y sus precios nacen cerrados (Felipe 2026-11-03: con 75 líneas medía casi 16.000 px). Lo decidido se guarda en este
// navegador hasta cerrar: un F5 ya no lo borra (`lib/recepcion-cierre-borrador.ts`).

// Las columnas del cierre, una sola vez para el encabezado y cada fila (la pieza <Tabla>, ADR-0358). La tabla decide su forma por el ancho
// de su TARJETA (`@container`, como Clientes), no por el de la ventana: con el lateral abierto, a 1024 px la tarjeta mide ~670 px y siete
// columnas se pisaban. Desde 880 px de tarjeta, columnas; con menos, cada fila apilada, con su etiqueta en cada dato.
// Una fila por modelo: nombre, cuánto llegó, un costo y «Cambiar por talla». Lo que no cuadra y lo que queda para después van en una franja debajo, solo si hay (Felipe 2026-11-03).
// «Revisa y cierra» B (Felipe 2026-11-07): una tarjeta por categoría y marca. La última columna lleva «Ver detalle» y, si hay tallas, «Cambiar por talla».
const PLANTILLA_CIERRE = "@min-[760px]:grid-cols-[minmax(0,1fr)_7rem_10rem_auto] @min-[760px]:items-center";

export function CerrarEnvio({
  detalle,
  version,
  lineas: lineasConCeros,
  sinAviso,
  reabierto,
  generacion,
  sede,
  responsable,
  veDinero,
  soloSede = false,
  proveedores = [],
  sugeridos,
  onProveedorNuevo,
  esperandoGuardar,
  onVolver,
  decisionesPrevias = null,
  sinGuardar = 0,
  onReintentarGuardado,
  onConteoCambiado,
  onCerrado,
}: {
  detalle: DetalleEnvio;
  version: number;
  lineas: readonly LineaParaContar[];
  sinAviso: boolean;
  reabierto: boolean;
  /** Cuántas veces se cerró o reabrió: lo decidido en otra vuelta ya no vale. */
  generacion: number;
  sede: string;
  responsable: ControlResponsable;
  veDinero: boolean;
  /** Una terminal (Felipe 2026-10-26): el precio de venta vale solo en su sede; la base no le deja cambiar el de todas. */
  soloSede?: boolean;
  proveedores?: readonly ProveedorDeLaLista[];
  /** De quién sería cada marca sin proveedor (ADR-0752): sale ya elegido y se guarda al cerrar. */
  sugeridos?: ConteosDelEnvio["sugeridos"];
  /** Se agregó un proveedor desde «De quién llegó» (ADR-0635): la pantalla lo suma a su lista. */
  onProveedorNuevo?: (p: ProveedorDeLaLista) => void;
  /** Algo de lo contado todavía se está guardando: se espera antes de cerrar. */
  esperandoGuardar: boolean;
  /** Volver a contar; `clave`: la línea que falta contar, para llegar a ella. */
  onVolver: (clave: ClaveLinea | undefined, decisiones: Readonly<Record<string, DecisionCierre>>) => void;
  /** Lo que se decidió antes de volver a contar: no se pierde al ir y volver. */
  decisionesPrevias?: Readonly<Record<string, DecisionCierre>> | null;
  /** Cuántas líneas no se pudieron guardar. */
  sinGuardar?: number;
  onReintentarGuardado?: () => void;
  onConteoCambiado: () => void;
  onCerrado: () => void;
}) {
  // El objetivo de la regla del Admin (ADR-0700): con él se decide «Revisa el precio», como el ámbar de la línea de al lado.
  const reglasDePrecio = useReglasDePrecio();
  // La misma cuenta del margen que la línea viva (sin IGV, con o sin factura): la propuesta se ofrece cuando la línea se pone ámbar.
  // Lo agregado que quedó en 0 no se guarda (la base hace lo mismo): Cerrar ya no lo ve, y solo avisa cuál fue.
  const lineas = lineasSinModelosEnCero(lineasConCeros);
  const modelosEnCero = modelosEnCeroDe(lineasConCeros);
  const visibles = lineas.filter(lineaVisible);
  // Lo que se decidió antes de recargar. Esta pantalla siempre se monta en el navegador: leerlo al iniciar el estado no rompe la hidratación.
  const [borrador] = useState(() => leerBorradorDelCierre(detalle.id, generacion));
  const [decisiones, setDecisiones] = useState<Record<string, DecisionCierre>>(() => Object.fromEntries(visibles.map((l) => [l.clave, decisionesPrevias?.[l.clave] ?? conLoDecidido(decisionInicial(l, sinAviso), borrador?.decisiones[l.clave])])));
  // «Lo que habías decidido sigue aquí»: solo al llegar de una recarga o de otra visita, no al ir y volver de Contar.
  const [verRecuperado, setVerRecuperado] = useState(!!borrador && !decisionesPrevias);
  // En una sede con CAYLA y CLAURE, lo que entra al stock al cerrar lleva su dueño (ADR-0542): la base lo exige. Solo se pregunta si algo entra: lo que queda para después lo pregunta «Hacer ahora».
  const empresasDeLaSede = useEmpresasDeSede(detalle.sede?.id ?? null);
  const preguntaDueno = hayQueElegirDueno(empresasDeLaSede) && visibles.some((l) => l.conteo !== null && detalladas(l.conteo.separado) > 0);
  const [duenoId, setDuenoId] = useState(borrador?.duenoId ?? "");
  // Lo que traía cada línea al abrir el cierre: la tarjeta «Costos y precios» marca lo que quien cierra cambió y dice cuánto era.
  const [costoInicial] = useState<Record<string, string>>(() => Object.fromEntries(visibles.map((l) => [l.clave, decisionInicial(l, sinAviso).costo])));
  // El costo de compra propio de cada prenda ya identificada (ADR-0519): por línea y por producto, solo lo que quien cierra tocó (lo demás sigue el
  // costo de su línea). Arranca con lo que quedó en el conteo; `costoPrendaInicial` es lo que traía al abrir, para decir «Antes S/ …».
  const [costoPrendaInicial] = useState<Record<string, CostosDePrendas>>(() =>
    Object.fromEntries(visibles.map((l) => [l.clave, Object.fromEntries(Object.entries(l.conteo?.costosPrendas ?? {}).map(([p, c]) => [p, costoComoTexto(c)]))])),
  );
  const [costosPrenda, setCostosPrenda] = useState<Record<string, CostosDePrendas>>(() => conCostosDecididos(costoPrendaInicial, borrador?.costosPrenda));
  const cambiarCostoPrenda = (clave: string, productoId: string, valor: string) => {
    setAtipicos(null);
    setCostosPrenda((c) => ({ ...c, [clave]: { ...(c[clave] ?? {}), [productoId]: valor } }));
  };
  // El costo y el precio de venta por COMBINACIÓN (color y talla) de cada prenda identificada (Felipe 2026-10-28): lo escrito vive aquí hasta cerrar
  // (`lib/recepcion-combinaciones-reglas.ts`). Los costos arrancan con lo que ya quedó guardado en el conteo; los precios, vacíos. Lo que valen hoy
  // (el general y el de esta tienda) se lee una vez; el precio se valida antes de confirmar y se aplica al cerrar.
  const [hoy, setHoy] = useState<{ porVariante: Record<string, PrecioDeHoy>; activasPorPrenda: Record<string, number> }>({ porVariante: {}, activasPorPrenda: {} });
  /** En lo de fuera de la guía, la prenda cuyo costo es también el de su línea: la primera que se escribió. */
  const deDondeSaleElCosto = useRef<Record<string, string>>({});
  const [cambiosCostoInicial] = useState<CambiosDeCosto>(() =>
    Object.assign({}, ...visibles.map((l) => costosDeCombinacionesGuardados(l.conteo?.separado.prendas ?? [], l.conteo?.costosPrendas ?? {}))),
  );
  const [cambiosCosto, setCambiosCosto] = useState<CambiosDeCosto>(borrador?.cambiosCosto ?? cambiosCostoInicial);
  const [cambiosPrecio, setCambiosPrecio] = useState<CambiosDePrecio>(borrador?.cambiosPrecio ?? {});
  /** Por qué la base no guardaría el precio de una prenda (`validar_precios_en_recepcion`), por producto: sale en su matriz y se borra al cambiar algo. */
  const [rechazosPrecio, setRechazosPrecio] = useState<Record<string, string>>({});
  const [prendasAbiertas, setPrendasAbiertas] = useState<ReadonlySet<string>>(new Set());
  const idsDeProductos = [...new Set(visibles.flatMap((l) => (l.conteo?.separado.prendas ?? []).map((p) => p.productoId)))].sort();
  // ADR-0700: lo que tiene cada prenda, en una sola consulta, para que «Revisa el precio» mida contra SU objetivo y no contra la base sola.
  const rasgosDePrendas = useRasgosDePrendas(idsDeProductos);
  useEffect(() => {
    let vivo = true;
    void leerPreciosDeCombinaciones(idsDeProductos, detalle.sede?.id ?? null).then((r) => {
      if (vivo && r) setHoy(r);
    });
    return () => {
      vivo = false;
    };
    // Se lee una vez por conjunto de prendas; `idsDeProductos` se arma en cada dibujo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsDeProductos.join(","), detalle.sede?.id]);
  // Lo que cuesta hoy lo contado: la hoja de confirmar lo dice antes de cambiarlo (solo quien ve el dinero de Compras). Se lee una vez por conjunto de combinaciones.
  const [costosDeHoy, setCostosDeHoy] = useState<Record<string, number>>({});
  const variantesDe = (l: LineaParaContar, productoId?: string) =>
    (l.conteo?.separado.prendas ?? []).filter((p) => !productoId || p.productoId === productoId).flatMap((p) => (p.variantes ?? []).map((v) => v.varianteId));
  const idsDeVariantes = [...new Set(visibles.flatMap((l) => variantesDe(l)))].sort();
  useEffect(() => {
    if (!veDinero) return;
    let vivo = true;
    void leerCostosDeHoy(idsDeVariantes).then((r) => {
      if (vivo) setCostosDeHoy(r);
    });
    return () => {
      vivo = false;
    };
    // `idsDeVariantes` se arma en cada dibujo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsDeVariantes.join(","), veDinero]);
  // ADR-0668 (A4): un costo dudoso (440 por 44, lo de la orden sin IGV, fuera de lo que suele costar) se confirma por su monto en la fila;
  // mientras tanto no se ofrece revisar el precio y el envío no cierra. La base lo vuelve a revisar al cerrar.
  const { refs: refsCosto } = useReferenciasDeCosto({
    variantes: idsDeVariantes,
    categorias: [...new Set(visibles.map((l) => l.categoria?.id).filter((x): x is string => !!x))],
    lineasDelEnvio: visibles.map((l) => l.linea?.id).filter((x): x is string => !!x),
  });
  /** Por línea y fila (`línea|modelo`), el monto que la persona confirmó con «Sí, pagué». Cambiar el costo lo deja sin confirmar. */
  const [costosConfirmados, setCostosConfirmados] = useState<Record<string, Record<string, number>>>({});
  /** Las filas que se dibujaron con una duda abierta en ESTE dibujo: `cerrar`, que es de este mismo dibujo, las ve al tocarse. */
  const dudasAbiertas: { claveFila: string; nombre: string; grupo: GrupoDeLineas }[] = [];
  // Lo que cambia (de compra y de venta), para confirmarlo antes de guardar: `null` = no se está confirmando.
  const [porConfirmar, setPorConfirmar] = useState<CambioDePrecio[] | null>(null);
  // La firma del cierre (Felipe 2026-11-16): se abre al pedir cerrar si algo no cuadró con la guía.
  const [firmando, setFirmando] = useState(false);
  // Las filas con el costo y el precio de venta de sus prendas a la vista. Una categoría de fuera de la guía arranca abierta (su costo se pide y no
  // viene de ninguna orden), pero se puede esconder (Felipe 2026-10-28): cerrada, dice «Falta el costo» mientras no lo escriban. Desde el
  // 2026-10-29 (Formidable) también arranca abierta la que ya tiene prendas identificadas, porque la prueba ciega no encontraba dónde poner el precio; con
  // muchas filas ya no (Felipe 2026-11-03): serían miles de px, y cada fila dice «Precio y costo» con su nombre.
  const [abiertas, setAbiertas] = useState<ReadonlySet<string>>(new Set());
  // Lo que cuadra, plegado: se abre con su franja, y solo si hay que llevar a la persona a algo que está adentro.
  const [verCuadran, setVerCuadran] = useState(false);
  // «Ver detalle» de cada modelo (`grupo|modelo`) y las observaciones del envío, leídas una vez (es lectura: sin respuesta, el detalle dice «Sin observaciones»).
  const [detalles, setDetalles] = useState<ReadonlySet<string>>(new Set());
  // La tarjeta cuyo proveedor (ya puesto por su marca) se está cambiando.
  const [cambiandoProveedor, setCambiandoProveedor] = useState<string | null>(null);
  const [observaciones, setObservaciones] = useState<readonly ObservacionDeEnvio[]>([]);
  useEffect(() => {
    let vivo = true;
    void leerObservacionesDelEnvio(detalle.id).then(({ observaciones: leidas }) => vivo && setObservaciones(leidas));
    return () => {
      vivo = false;
    };
  }, [detalle.id]);
  const alternarDetalle = (clave: string) =>
    setDetalles((d) => {
      const n = new Set(d);
      if (n.has(clave)) n.delete(clave);
      else n.add(clave);
      return n;
    });
  const [nota, setNota] = useState(borrador?.nota ?? "");
  const [token] = useState(() => crypto.randomUUID());
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<{ texto: string; recargar: boolean } | null>(null);
  const [atipicos, setAtipicos] = useState<CostoAtipicoRecepcion[] | null>(null);
  // Alguien guardó un conteo mientras se cerraba: la franja del pie se pasaba por alto, así que además se dice en una hoja a la vista.
  const [choque, setChoque] = useState<string | null>(null);
  // «De quién llegó», marca por marca (Felipe 2026-11-07): lo que la persona eligió aquí y la base ya guardó (`poner_proveedor_de_marca`), y la marca que se está
  // guardando. Se guarda al elegir, no al cerrar: así lo que falta se ve al instante y un error se dice junto a su marca.
  const [puestos, setPuestos] = useState<Record<string, { id: string; nombre: string }>>({});
  const [poniendo, setPoniendo] = useState<string | null>(null);
  const [errorDeQuien, setErrorDeQuien] = useState<{ clave: string; texto: string } | null>(null);
  const deQuien = sinAviso ? deQuienLlego(visibles, puestos, sugeridos) : [];
  // «+ Agregar proveedor» en «De quién llegó» (ADR-0635): la marca a la que se le pone y lo escrito en su combo.
  const [agregandoProveedor, setAgregandoProveedor] = useState<{ fila: FilaDeQuien; tipeado: string } | null>(null);
  /** `recien`: el proveedor que se acaba de registrar, que todavía no está en `proveedores` (la pantalla lo suma en el próximo dibujo). */
  async function ponerDeQuien(fila: FilaDeQuien, proveedorId: string, recien?: { id: string; nombre: string }) {
    const prov = recien ?? proveedores.find((x) => x.id === proveedorId);
    if (!prov || poniendo) return;
    setPoniendo(fila.clave);
    setErrorDeQuien(null);
    const { error: e } = await ponerProveedorDeMarca({ p_despacho_id: detalle.id, p_marca_id: fila.marca?.id ?? null, p_proveedor_id: proveedorId }, responsable.firma());
    responsable.despues(e);
    setPoniendo(null);
    if (e) {
      setErrorDeQuien({ clave: fila.clave, texto: mensajeAlGuardar(e, "poner de quién llegó") });
      return;
    }
    setPuestos((p) => ({ ...p, [fila.clave]: prov }));
  }
  // La guía se escribe o corrige al cerrar (Felipe 2026-10-14): lo escrito, lo que ya quedó en la base y la versión nueva del envío.
  const [guiaEscrita, setGuiaEscrita] = useState(borrador?.guia ?? detalle.numeroGuia ?? "");
  const [guiaGuardada, setGuiaGuardada] = useState(detalle.numeroGuia ?? "");
  const [versionTrasGuia, setVersionTrasGuia] = useState<number | null>(null);
  // El cierre lee lo contado DE LA BASE, no de la pantalla: con una línea cuyo guardado falló (un corte de wifi), la pantalla muestra el número nuevo y la base
  // tiene el viejo. Desde el 2026-11-12 `esperandoGuardar` ya no cuenta esas líneas (para que «Llevar al stock» no quedara en «Guardando…» para siempre) y el
  // botón cerraba con el número viejo mientras el aviso decía «hasta guardarlas no se puede cerrar» (auditoría 2026-11-15). Las dos cosas frenan el cierre.
  const noSePuedeCerrarTodavia = esperandoGuardar || sinGuardar > 0;
  const avisoError = useRef<HTMLDivElement>(null);
  // Ya se cerró: lo que quede por pintar no vuelve a guardar lo que se acaba de borrar.
  const yaCerrado = useRef(false);

  /** Lo decidido hasta ahora: solo lo que cambió. */
  const fotoDelCierre = (): FotoDelCierre => ({
    decisiones: Object.fromEntries(visibles.map((l) => [l.clave, decisionCambiada(decisionInicial(l, sinAviso), decisiones[l.clave] ?? decisionInicial(l, sinAviso))] as const).filter(([, d]) => Object.keys(d).length > 0)),
    costosPrenda: costosCambiados(costoPrendaInicial, costosPrenda),
    cambiosCosto: costosDeCombinacionCambiados(cambiosCostoInicial, cambiosCosto),
    cambiosPrecio,
    nota,
    guia: guiaEscrita === (detalle.numeroGuia ?? "") ? null : guiaEscrita,
    // Ya no se elige un proveedor para todo el envío (Felipe 2026-11-07): cada marca se guarda al elegirla.
    proveedorId: "",
    duenoId,
  });
  useEffect(() => {
    if (!yaCerrado.current) guardarBorradorDelCierre(detalle.id, generacion, fotoDelCierre());
    // Se guarda lo que decide la persona: lo contado se guarda aparte, en la base.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [decisiones, costosPrenda, cambiosCosto, cambiosPrecio, nota, guiaEscrita, duenoId]);

  /** «Empezar de cero»: todo como lo trae la base. El aviso ofrece deshacerlo: es trabajo de la persona. */
  function empezarDeCero() {
    const antes = { decisiones, costosPrenda, cambiosCosto, cambiosPrecio, nota, guiaEscrita, duenoId };
    const poner = (f: typeof antes) => {
      setAtipicos(null);
      setDecisiones(f.decisiones);
      setCostosPrenda(f.costosPrenda);
      setCambiosCosto(f.cambiosCosto);
      setCambiosPrecio(f.cambiosPrecio);
      setNota(f.nota);
      setGuiaEscrita(f.guiaEscrita);
      setDuenoId(f.duenoId);
    };
    poner({ decisiones: Object.fromEntries(visibles.map((l) => [l.clave, decisionInicial(l, sinAviso)])), costosPrenda: costoPrendaInicial, cambiosCosto: cambiosCostoInicial, cambiosPrecio: {}, nota: "", guiaEscrita: detalle.numeroGuia ?? "", duenoId: "" });
    setVerRecuperado(false);
    avisar.exito("Empezaste de cero", { detalle: "Quitamos lo que habías decidido en este cierre.", accion: { texto: "Deshacer", onClick: () => poner(antes) } });
  }

  const decisionDe = (clave: string): DecisionCierre => decisiones[clave] ?? decisionInicial(visibles.find((l) => l.clave === clave) ?? visibles[0], sinAviso);
  const cambiar = (clave: string, cambio: Partial<DecisionCierre>) => {
    setAtipicos(null);
    setDecisiones((d) => ({ ...d, [clave]: { ...decisionDe(clave), ...cambio } }));
  };

  // Una categoría es UNA fila (ADR-0393, act. 2026-10-26): las líneas de la compra con el mismo proveedor, categoría y marca van juntas. Lo que se
  // decide en una fila (qué pasó, el costo y el precio de cada prenda) se guarda en las líneas a las que toca: la base sigue pidiéndolo por línea.
  const grupos = agruparLineasDelCierre(visibles);
  const { piden, cuadran, plegar: plegarPorMuchas } = filasDelCierre(grupos, sinAviso, !(sinAviso && !veDinero));
  // Lo que cuadra no pide nada: con algo por decidir arriba, espera plegado en una tabla corta (Felipe 2026-11-12; antes, solo con más de 6 categorías).
  const plegar = plegarPorMuchas || (piden.length > 0 && cuadran.length > 0);
  const campos = [
    ...camposDelCierrePorGrupo(
      camposDelCierre({
        lineas: visibles,
        decisiones,
        sinAviso,
        responsable: responsable.listo,
        deQuien,
        guia: guiaEscrita,
      }),
      grupos,
    ),
    ...camposDeCostoAlCerrar(grupos, { decisionDe, costosPrenda, cambiosCosto, sinAviso }),
    ...(preguntaDueno ? [{ id: "hacer-ahora-dueno", nombre: "De quién es la mercadería", requerido: true, hecho: duenoId !== "", pendiente: "Di si lo que entra al stock es de CAYLA o de CLAURE." }] : []),
  ];
  const guiaBase = useGuiaCampos(campos, { enModal: false });
  // La guía interactiva ancla su paso «prendas» a la fila de la primera prenda que se dibuje.
  const primeraPrenda = grupos.flatMap((g) => g.separado.prendas.map((p) => `${g.clave}|${p.productoId}`))[0] ?? null;
  // El costo ya no se esconde (vive en la fila): la guía lleva a su caja sin abrir nada.
  const guia = guiaBase;
  const contadas = visibles.reduce((a, l) => a + contadasDe(l), 0);
  // Lo que pasa al cerrar, dicho para la tienda (formidable 2026-10-13, cambio 3): cuántas se pueden vender ya y cuántas quedan guardadas.
  const resumen = resumenDelCierre(visibles);
  const porDetallar = resumen.guardadas;

  /** El costo de partida de una prenda: el suyo (guardado por prenda en un cierre anterior) o el de su línea. */
  const costoHeredadoDe = (lineaClave: string, productoId: string): number | null =>
    leerCostoCierre(costoDePrendaTexto(decisionDe(lineaClave).costo, costosPrenda[lineaClave], productoId)).valor;
  /** Las prendas identificadas de las categorías, una vez cada una, con lo contado por color y talla: de ahí salen el precio y la confirmación. */
  const prendasConCombinaciones = (): { productoId: string; nombre: string; combinaciones: Combinacion[] }[] =>
    grupos.flatMap((g) =>
      g.separado.prendas.map((pr) => ({
        productoId: pr.productoId,
        nombre: pr.nombre ?? pr.codigo ?? "La prenda",
        combinaciones: combinacionesContadas(pr, hoy.porVariante, costoHeredadoDe(lineaDeLaPrenda(g, { productoId: pr.productoId }).clave, pr.productoId)),
      })),
    );
  /** Lo que cambió el precio de venta, una combinación por renglón, con dónde vale. */
  const cambiosDeVenta = (): CambioDePrecio[] => {
    const r: CambioDePrecio[] = [];
    for (const p of prendasConCombinaciones()) {
      for (const c of p.combinaciones) {
        const e = cambiosPrecio[c.varianteId];
        const antes = e ? (e.valeEn === "sede" ? c.precioSede : c.precioGeneral) : null;
        if (!e || antes === e.valor) continue;
        r.push({ tipo: "venta", nombre: `${p.nombre} · ${etiquetaDe(c)}`, antes, despues: e.valor, alcance: e.valeEn });
      }
    }
    return r;
  };
  /** El costo propio de cada combinación que quien cierra cambió, contra el de partida (el de su prenda o su línea). */
  const cambiosDeCompraPorCombinacion = (): CambioDePrecio[] => {
    const r: CambioDePrecio[] = [];
    for (const l of visibles) {
      if ((sinAviso && !l.linea && !veDinero) || esRegaloFuera(l, decisionDe(l.clave))) continue;
      for (const pr of l.conteo?.separado.prendas ?? []) {
        for (const c of combinacionesContadas(pr, hoy.porVariante, costoHeredadoDe(l.clave, pr.productoId))) {
          const e = cambiosCosto[c.varianteId];
          if (e === undefined || e === c.costoHeredado) continue;
          const cambio = conCostoDeHoy({ tipo: "compra", nombre: `${pr.nombre ?? pr.codigo ?? "La prenda"} · ${etiquetaDe(c)}`, antes: c.costoHeredado, despues: e, alcance: null }, [c.varianteId], costosDeHoy);
          if (cambio) r.push(cambio);
        }
      }
    }
    return r;
  };
  /** Los costos por combinación (y por prenda, si todas llevan el mismo) de cada línea, como los espera `costos_prendas`. */
  const costosCombinacionesPorLinea = (): Record<string, Record<string, number>> => {
    const r: Record<string, Record<string, number>> = {};
    for (const l of visibles) {
      if (sinAviso && !l.linea && !veDinero) continue;
      const prendas = (l.conteo?.separado.prendas ?? []).map((pr) => ({ productoId: pr.productoId, combinaciones: combinacionesContadas(pr, hoy.porVariante, costoHeredadoDe(l.clave, pr.productoId)) }));
      const costos = costosParaLinea(prendas, cambiosCosto);
      if (Object.keys(costos).length > 0) r[l.clave] = costos;
    }
    return r;
  };
  /** Una prenda y su categoría se ven abiertas (para llevar a quien cierra a lo que hay que corregir). */
  const mostrarPrenda = (productoId: string) => {
    const g = grupos.find((x) => x.separado.prendas.some((p) => p.productoId === productoId));
    if (!g) return;
    setAbiertas((a) => new Set([...a, g.clave]));
    setPrendasAbiertas((a) => new Set([...a, `${g.clave}|${productoId}`]));
    const irA = () => document.querySelector(`[data-prenda-comb-id="${CSS.escape(productoId)}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
    // Si estaba plegada, primero baja lo plegado (400 ms): si no, la vista llegaría a donde la fila todavía no está.
    if (plegar && !verCuadran && cuadran.includes(g)) {
      setVerCuadran(true);
      window.setTimeout(irA, 450);
    } else requestAnimationFrame(() => requestAnimationFrame(irA));
  };
  /** «Corregir el costo»: lleva a la caja de ese costo y le pone el cursor. Con la fila plegada, la persona no sabía dónde estaba (prueba ciega, 2026-11-03). */
  const irAlCostoAtipico = (a: CostoAtipicoRecepcion) => {
    const g = grupos.find((x) => x.lineas.some((l) => (a.despachoItemId ? l.linea?.id === a.despachoItemId : !l.linea && l.conteo?.extraPosicion === a.extra)));
    if (!g) return;
    const prenda = g.separado.prendas.find((p) => p.variantes?.some((v) => v.varianteId === a.varianteId));
    setAbiertas((ya) => new Set([...ya, g.clave]));
    if (plegar && cuadran.includes(g)) setVerCuadran(true);
    window.setTimeout(() => {
      const donde = document.querySelector(prenda ? `[data-prenda-comb-id="${CSS.escape(prenda.productoId)}"]` : `[data-precios-de="${CSS.escape(g.clave)}"]`);
      donde?.scrollIntoView({ block: "center", behavior: "smooth" });
      const caja = [...(donde?.querySelectorAll<HTMLInputElement>("input:not(:disabled)") ?? [])].find((i) => /costo/i.test(i.getAttribute("aria-label") ?? i.labels?.[0]?.textContent ?? ""));
      caja?.focus({ preventScroll: true });
      caja?.select();
    }, 450);
  };
  const cambiarCosto = (ids: string[], valor: number) => {
    setAtipicos(null);
    setCambiosCosto((c) => ponerCosto(c, ids, valor));
  };
  const cambiarPrecio = (productoId: string, ids: string[], valor: number, valeEn: "todas" | "sede") => {
    setRechazosPrecio((r) => quitarCambios(r, [productoId]));
    setCambiosPrecio((c) => ponerPrecio(c, ids, valor, valeEn));
  };
  const deshacerCambios = (productoId: string, cifra: Cifra, ids: string[]) => {
    if (cifra === "costo") setCambiosCosto((c) => quitarCambios(c, ids));
    else {
      setRechazosPrecio((r) => quitarCambios(r, [productoId]));
      setCambiosPrecio((c) => quitarCambios(c, ids));
    }
  };
  /** La base ya aplicó estos precios: lo escrito pasa a ser lo que vale hoy y deja de ser un cambio (un reintento del cierre no lo manda otra vez). */
  const precioAplicado = (l: LlamadaDePrecio) => {
    setHoy((h) => ({
      ...h,
      porVariante: {
        ...h.porVariante,
        ...Object.fromEntries(
          Object.entries(l.precios).map(([id, valor]) => [id, { general: l.alcance === "todas" ? valor : (h.porVariante[id]?.general ?? null), sede: l.alcance === "sede" ? valor : (h.porVariante[id]?.sede ?? valor) }]),
        ),
      },
    }));
    setCambiosPrecio((c) => quitarCambios(c, Object.keys(l.precios)));
  };
  /** Todo lo que cambia de precio, de compra primero. */
  function cambiosDePrecio(): CambioDePrecio[] {
    const compra: CambioDePrecio[] = [];
    for (const l of visibles) {
      if (sinAviso && !l.linea && !veDinero) continue;
      const c = cambioDePrecioDeCompra(nombreDeLinea(l), costoInicial[l.clave] ?? "", decisionDe(l.clave).costo);
      const conHoy = c && conCostoDeHoy(c, variantesDe(l), costosDeHoy);
      if (conHoy) compra.push(conHoy);
    }
    return [...compra, ...cambiosDeCompraPorPrenda(), ...cambiosDeCompraPorCombinacion(), ...cambiosDeVenta()];
  }
  /** Lo que ve el campo «Costo» de una prenda: lo suyo (o el de su línea), lo que decía al abrir y si está mal escrito. */
  const costoDePrenda = (clave: string, textoLinea: string, productoId: string) => {
    const valor = costoDePrendaTexto(textoLinea, costosPrenda[clave], productoId); // `productoId`: o `nueva:<descripción>`
    return {
      valor,
      deLaLinea: textoLinea,
      antes: costoPrendaInicial[clave]?.[productoId] ?? costoInicial[clave] ?? "",
      problema: valor.trim() ? leerCostoCierre(valor).problema : null,
    };
  };
  /** El costo propio de una prenda que quien cierra cambió (ADR-0519): contra lo que traía al abrir. Una prenda sin costo propio sigue el de su línea. */
  function cambiosDeCompraPorPrenda(): CambioDePrecio[] {
    const r: CambioDePrecio[] = [];
    for (const l of visibles) {
      if (sinAviso && !l.linea && !veDinero) continue;
      for (const p of prendasConCosto(l)) {
        const propios = costosPrenda[l.clave];
        if (!propios || !Object.hasOwn(propios, p.clave) || !propios[p.clave]?.trim()) continue;
        const antes = costoPrendaInicial[l.clave]?.[p.clave] ?? costoInicial[l.clave] ?? "";
        const c = cambioDePrecioDeCompra(`${p.nombre}${p.nueva ? " (por crear)" : ""} · ${nombreDeLinea(l)}`, antes, propios[p.clave] ?? "");
        const conHoy = c && (p.nueva ? c : conCostoDeHoy(c, variantesDe(l, p.clave), costosDeHoy));
        if (conHoy) r.push(conHoy);
      }
    }
    return r;
  }
  /** Un costo propio mal escrito frena el cierre antes de ir a la base (que lo rechaza con las mismas reglas). */
  function hayCostoDePrendaMalo(): boolean {
    // ADR-0668 (A4): un costo dudoso sin confirmar frena igual que uno mal escrito; el cursor va a su caja.
    const enDuda = dudasAbiertas[0];
    if (enDuda) {
      setError({ texto: `Confirma lo que pagaste por ${enDuda.nombre}, o corrígelo.`, recargar: false });
      // Su tarjeta se abre y, si estaba en «Lo que cuadra» plegado, primero baja lo plegado (400 ms): si no, el cursor no tendría adónde ir.
      setAbiertas((a) => new Set([...a, enDuda.grupo.clave]));
      const plegada = plegar && !verCuadran && cuadran.includes(enDuda.grupo);
      if (plegada) setVerCuadran(true);
      window.setTimeout(() => {
        const caja = document.querySelector<HTMLInputElement>(`[data-costo-fila="${CSS.escape(enDuda.claveFila)}"] input`);
        caja?.scrollIntoView({ block: "center", behavior: "smooth" });
        caja?.focus({ preventScroll: true });
      }, plegada ? 450 : 0);
      return true;
    }
    const malos = costosDePrendaConProblema(visibles, costosPrenda);
    if (malos.length === 0) return false;
    setError({ texto: `Corrige el costo de ${malos[0].nombre}: ${malos[0].problema}.`, recargar: false });
    requestAnimationFrame(() => avisoError.current?.focus());
    return true;
  }
  /**
   * «Cerrar»: con precios cambiados, antes de guardar (1) un costo o un precio de venta escrito mal no se ignora, (2) la base dice si cada precio de venta se
   * podría guardar y por qué no, junto a su campo (la fila de su línea se abre), y recién entonces (3) se muestra qué cambia y se pide confirmar.
   */
  async function pedirCerrar() {
    if (!guia.puedeConfirmar || noSePuedeCerrarTodavia) return;
    if (hayCostoDePrendaMalo()) return;
    const llamadas = llamadasDePrecio(prendasConCombinaciones(), cambiosPrecio);
    if (llamadas.length > 0) {
      setGuardando(true);
      setError(null);
      const rechazos: Record<string, string> = {};
      for (const l of llamadas) {
        const r = await validarPreciosEnRecepcion({ p_despacho_id: detalle.id, p_producto_id: l.productoId, p_precios: l.precios, p_alcance: l.alcance }, responsable.firma());
        if (r.estado === "rechazado" && !rechazos[l.productoId]) rechazos[l.productoId] = r.texto;
      }
      setGuardando(false);
      const primero = Object.keys(rechazos)[0];
      if (primero) {
        // La prenda cuyo precio la base no aceptaría se abre, con el motivo en su matriz.
        setRechazosPrecio((r) => ({ ...r, ...rechazos }));
        mostrarPrenda(primero);
        return;
      }
    }
    const c = cambiosDePrecio();
    if (c.length > 0) {
      setPorConfirmar(c);
      return;
    }
    if (pideFirmaAlCerrar(diferenciasDelCierre())) {
      setFirmando(true);
      return;
    }
    void cerrar();
  }

  /** Cuánto falta y cuánto sobra en todo el envío: decide si el cierre pide firma y arma su resumen. */
  function diferenciasDelCierre(): { faltan: number; sobran: number } {
    const difs = grupos.flatMap((g) => causasDelGrupo(g, 0, sinAviso));
    return {
      faltan: difs.filter((d) => d.tipo === "faltante").reduce((a, d) => a + d.cantidad, 0),
      sobran: difs.filter((d) => d.tipo === "sobrante").reduce((a, d) => a + d.cantidad, 0),
    };
  }
  /** Quien firma: el responsable elegido o, en una terminal con firma de respaldo, a nombre de quien firma (ADR-0454). */
  function quienFirma(): { personaId: string | null; nombre: string } | null {
    const p = responsable.lista.elegibles.find((x) => x.personaId === responsable.elegidoId);
    if (p) return { personaId: p.personaId, nombre: p.nombre };
    return responsable.firmaDeRespaldo ? { personaId: null, nombre: responsable.firmaDeRespaldo } : null;
  }

  async function cerrar(confirmados: ReadonlySet<string> = new Set()) {
    if (!guia.puedeConfirmar || noSePuedeCerrarTodavia) return;
    if (hayCostoDePrendaMalo()) return;
    setGuardando(true);
    setError(null);
    // Los proveedores propuestos que nadie cambió se guardan aquí (ADR-0752), cada uno en su llamada: dentro del cierre se trabarían con una venta. Lo que
    // ya quedó puesto deja de ser propuesta, así que un reintento no lo repite.
    for (const f of deQuien) {
      if (!f.sugerido || !f.proveedor) continue;
      const prov = f.proveedor;
      const { error: ep } = await ponerProveedorDeMarca({ p_despacho_id: detalle.id, p_marca_id: f.marca?.id ?? null, p_proveedor_id: prov.id }, responsable.firma());
      responsable.despues(ep);
      if (ep) {
        const motivo = mensajeAlGuardar(ep, "poner de quién llegó");
        setGuardando(false);
        setErrorDeQuien({ clave: f.clave, texto: motivo });
        setError({ texto: `No se cerró el envío. ${f.marca?.nombre ?? "Lo sin marca"}: ${motivo}`, recargar: false });
        requestAnimationFrame(() => avisoError.current?.focus());
        return;
      }
      setPuestos((p) => ({ ...p, [f.clave]: prov }));
    }
    // La guía, si cambió (corregir_guia_envio sube la versión del envío: se cierra con la nueva). Vacía no borra la que había.
    // La versión sube y nunca baja: la más alta entre la que trajo la pantalla y la que devolvió la guía.
    let versionParaCerrar = Math.max(versionTrasGuia ?? 0, version);
    const guiaNueva = guiaEscrita.trim();
    if (guiaNueva && guiaNueva !== guiaGuardada) {
      const { version: v, error: eg } = await corregirGuiaEnvio({ p_despacho_id: detalle.id, p_numero_guia: guiaNueva.slice(0, TOPES_CONTEO.guia) }, responsable.firma());
      responsable.despues(eg);
      if (eg || v == null) {
        setGuardando(false);
        setError({ texto: mensajeAlGuardar(eg, "corregir la guía"), recargar: false });
        requestAnimationFrame(() => avisoError.current?.focus());
        return;
      }
      setGuiaGuardada(guiaNueva);
      setVersionTrasGuia(v);
      versionParaCerrar = v;
    }
    // El precio de venta de lo que cambió, antes de cerrar (la base lo pide con el envío abierto). Cada llamada que queda aplicada deja de ser un cambio:
    // si el cierre falla y se reintenta, no se vuelve a mandar.
    for (const l of llamadasDePrecio(prendasConCombinaciones(), cambiosPrecio)) {
      const { error: epv } = await cambiarPreciosEnRecepcion({ p_despacho_id: detalle.id, p_producto_id: l.productoId, p_precios: l.precios, p_alcance: l.alcance }, responsable.firma());
      responsable.despues(epv);
      if (epv) {
        setGuardando(false);
        const motivo = mensajeAlGuardar(epv, "cambiar el precio de venta");
        const nombre = prendasConCombinaciones().find((p) => p.productoId === l.productoId)?.nombre ?? "la prenda";
        setRechazosPrecio((r) => ({ ...r, [l.productoId]: motivo }));
        mostrarPrenda(l.productoId);
        setError({ texto: avisoDePrecioRechazado(nombre, motivo, "No se cerró el envío."), recargar: false });
        requestAnimationFrame(() => avisoError.current?.focus());
        return;
      }
      precioAplicado(l);
    }
    const conConfirmados = Object.fromEntries(Object.entries(decisiones).map(([k, d]) => [k, confirmados.has(k) ? { ...d, confirmaCosto: true } : d]));
    const { error: e } = await cerrarConteo(
      {
        p_despacho_id: detalle.id,
        p_version: versionParaCerrar,
        // Todos los conteos, también lo de fuera de la guía que quedó en 0 y no se ve: la base exige uno por conteo y lo salta sola.
        p_lineas: lineasParaCerrar(
          lineas,
          conConfirmados,
          sinAviso,
          costosPrenda,
          costosCombinacionesPorLinea(),
          Object.fromEntries(Object.entries(costosConfirmados).map(([linea, filas]) => [linea, Object.values(filas)])),
        ),
        p_nota: nota.trim() ? nota.trim().slice(0, TOPES_CONTEO.notaEnvio) : null,
        p_token: token,
      },
      responsable.firma(),
      preguntaDueno ? duenoId : null,
    );
    responsable.despues(e);
    setGuardando(false);
    if (e) {
      const atip = leerCostoAtipicoRecepcion(e, (item) => {
        const l = visibles.find((x) => x.linea?.id === item);
        return l ? nombreDeLinea(l) : null;
      });
      if (atip && atip.length) {
        setAtipicos(atip);
        // Lo que hay que revisar queda a la vista, aunque estuviera plegado.
        const afectadas = grupos.filter((g) => g.lineas.some((l) => atip.some((a) => (a.despachoItemId ? l.linea?.id === a.despachoItemId : !l.linea && l.conteo?.extraPosicion === a.extra))));
        setAbiertas((a) => new Set([...a, ...afectadas.map((g) => g.clave)]));
        if (afectadas.some((g) => cuadran.includes(g))) setVerCuadran(true);
        return;
      }
      const cambio = e.hint === HINT_CONTEO_CAMBIADO;
      setError({ texto: mensajeAlGuardar(e, "cerrar el envío"), recargar: cambio || e.hint === "version_cambiada" });
      if (cambio) {
        setChoque(mensajeAlGuardar(e, "cerrar el envío"));
        onConteoCambiado();
      }
      requestAnimationFrame(() => avisoError.current?.focus());
      return;
    }
    // Sin aviso de esquina: al cerrar, «Envío cerrado» abre su propio aviso con el sello y qué hacer después (Felipe 2026-11-16).
    yaCerrado.current = true;
    borrarBorradorDelCierre(detalle.id);
    onCerrado();
  }

  /** La línea de la compra donde vive cada prenda: de ahí salen su costo de partida y donde se guarda lo que quien cierra le cambie. */
  const dondeViveEn = (g: GrupoDeLineas, pr: { clave: string; nueva: boolean; nombre: string }) => lineaDeLaPrenda(g, pr.nueva ? { descripcion: pr.nombre } : { productoId: pr.clave });
  /** ¿Se puede cambiar el costo de esta fila? Lo de fuera de la guía sin aviso, solo quien ve el dinero de Compras; un regalo entra a S/ 0. */
  const editaCostoDe = (g: GrupoDeLineas) => !(sinAviso && !g.principal.linea && !veDinero) && !esRegaloFuera(g.principal, decisionDe(g.principal.clave));
  /** Lo que cambió en una fila y quedaría escondido si está cerrada. */
  const cambiosDeLaFila = (g: GrupoDeLineas): { costo: boolean; venta: boolean } => {
    const prendas = g.separado.prendas;
    const editaCosto = editaCostoDe(g);
    const venta = prendas.some((pr) =>
      combinacionesContadas(pr, hoy.porVariante, 0).some((c) => cambiosPrecio[c.varianteId] !== undefined && cambiosPrecio[c.varianteId].valor !== (cambiosPrecio[c.varianteId].valeEn === "sede" ? c.precioSede : c.precioGeneral)),
    );
    const costo =
      editaCosto &&
      (g.lineas.some((x) => decisionDe(x.clave).costo.trim() !== (costoInicial[x.clave] ?? "").trim()) ||
        prendas.some((pr) => {
          const v = dondeViveEn(g, { clave: pr.productoId, nueva: false, nombre: pr.nombre ?? "" }).clave;
          const heredado = costoHeredadoDe(v, pr.productoId);
          return combinacionesContadas(pr, hoy.porVariante, heredado).some((c) => cambiosCosto[c.varianteId] !== undefined && cambiosCosto[c.varianteId] !== heredado);
        }) ||
        prendasConCosto(lineaDelGrupo(g)).some((pr) => {
          const v = dondeViveEn(g, pr).clave;
          const ahora = costoDePrendaTexto(decisionDe(v).costo, costosPrenda[v], pr.clave);
          const antes = costoPrendaInicial[v]?.[pr.clave] ?? costoInicial[v] ?? "";
          return ahora.trim() !== "" && cambioDePrecioDeCompra("", antes, ahora) !== null;
        }));
    return { costo, venta };
  };
  const plegadasConCambios = plegar ? cuadran.filter((g) => { const c = cambiosDeLaFila(g); return c.costo || c.venta; }).length : 0;

  /** Lo que entra de cada fila del grupo y a qué costo (`null` = sin costo): el pie de la tarjeta y el resumen «Al cerrar». */
  const costosDeFilas = (g: GrupoDeLineas): { unidades: number; costo: number | null }[] => {
    const l = lineaDelGrupo(g);
    const dP = decisionDe(g.principal.clave);
    if (esRegaloFuera(g.principal, dP)) return [{ unidades: g.contadas, costo: 0 }];
    const deLaLinea = leerCostoCierre(dP.costo).valor;
    // Lo que ya entró al stock lleva el costo con que entró (2026-11-08): ya no está en `separado`, y sin esto contaba como «sin costo».
    const delStock = filasDeCostoEnStock(g.enStock, l.conteo?.costoEnStock);
    const conNombre = prendasConCosto(l);
    if (conNombre.length === 0) {
      const porEntrar = Math.max(0, g.contadas - g.enStock);
      return porEntrar > 0 ? [...delStock, { unidades: porEntrar, costo: deLaLinea }] : delStock;
    }
    const filas = conNombre.map((m) => {
      const v = dondeViveEn(g, m).clave;
      const c = costoDePrenda(v, decisionDe(v).costo, m.clave);
      return { unidades: m.unidades, costo: leerCostoCierre(c.valor.trim() ? c.valor : c.deLaLinea).valor };
    });
    const sinId = unidadesSinIdentificar(l);
    return [...delStock, ...filas, ...(sinId > 0 ? [{ unidades: sinId, costo: deLaLinea }] : [])];
  };
  // El proveedor va en la cabecera de cada tarjeta (sin aviso, por marca). Si dos tarjetas son de la misma marca, el campo de la guía va en la primera.
  const primeraDeLaMarca = new Map<string, string>();
  for (const g of [...piden, ...cuadran]) if (!g.principal.linea && !primeraDeLaMarca.has(g.principal.marca?.id ?? "")) primeraDeLaMarca.set(g.principal.marca?.id ?? "", g.clave);
  const proveedorDelGrupo = (g: GrupoDeLineas) => {
    const p = g.principal;
    if (!sinAviso || p.linea) return p.proveedor ? <Chip tono="neutro" versalitas={false}>{p.proveedor.nombre}</Chip> : null;
    const f = deQuien.find((x) => x.clave === (p.marca?.id ?? ""));
    if (!f) return null;
    const enError = errorDeQuien?.clave === f.clave;
    if (f.proveedor && cambiandoProveedor !== g.clave && !enError) {
      return (
        <span className="flex flex-wrap items-center gap-2">
          {/* Solo el nombre: puede venir de su marca o de la puerta («Todo es de un solo proveedor»), y la pantalla no sabe cuál; «Cambiar» lo corrige. */}
          <Chip tono="verde" versalitas={false}>
            {f.proveedor.nombre}
          </Chip>
          <button type="button" className="btn-cayla btn-enlace" onClick={() => setCambiandoProveedor(g.clave)} disabled={poniendo !== null || guardando}>
            Cambiar
          </button>
        </span>
      );
    }
    const id = idCampoProveedor(f.clave);
    const combo = (
      <div className="w-full sm:w-72">
        <Campo
          etiqueta={f.proveedor ? `Proveedor de ${f.marca?.nombre ?? "lo sin marca"}` : guia.etiqueta(id, `Proveedor de ${f.marca?.nombre ?? "lo sin marca"}`)}
          htmlFor={id}
          tono={enError ? "error" : undefined}
          pie={enError ? errorDeQuien.texto : f.varios ? "Trae más de un proveedor: elegir uno los junta." : f.marca ? undefined : PIE_SIN_MARCA}
          sinPie={!enError && !f.varios && f.marca !== null}
        >
          <fieldset disabled={poniendo !== null || guardando} className="contents">
            <ComboBuscable
              id={id}
              etiquetaAccesible={`Proveedor de ${f.marca?.nombre ?? "lo sin marca"}`}
              valor={f.proveedor?.id ?? ""}
              onValor={(v) => {
                setCambiandoProveedor(null);
                void ponerDeQuien(f, v);
              }}
              opciones={proveedores.map((x) => ({ valor: x.id, texto: x.nombre }))}
              marcador="Busca el proveedor o agrégalo"
              // ADR-0635: el que no está se agrega aquí mismo, con su razón social y su RUC si lo tiene.
              crear={{ etiqueta: (q) => (q ? `+ Agregar «${q}» como proveedor nuevo` : "+ Agregar proveedor"), onCrear: (q) => setAgregandoProveedor({ fila: f, tipeado: q }) }}
            />
          </fieldset>
        </Campo>
      </div>
    );
    return !f.proveedor && primeraDeLaMarca.get(f.clave) === g.clave ? (
      <CampoGuiado id={id} guia={guia} className="w-full sm:w-auto">
        {combo}
      </CampoGuiado>
    ) : (
      combo
    );
  };

  /** Una tarjeta del cierre (una categoría y marca), con su costo y su precio de venta si está abierta. */
  const filaDe = (g: GrupoDeLineas) => {
    // La categoría como UNA línea: solo para mostrarla (cifras, «para después», prendas con nombre). Lo que se guarda va por las líneas de `g`.
    const l = lineaDelGrupo(g);
    const p = g.principal;
    const hayConteo = g.lineas.some((x) => x.conteo !== null);
    const dif = diferenciaDe(l);
    const deuda = p.proveedor && p.categoria && p.marca ? deudaDe(detalle.deudas, p.proveedor.id, p.categoria.id, p.marca.id) : null;
    const causas = causasDelGrupo(g, deuda?.pendiente ?? 0, sinAviso, deuda?.prendas);
    const dP = decisionDe(p.clave);
    const costo = leerCostoCierre(dP.costo);
    // Un regalo de fuera de la guía entra a S/ 0 (obsequio) sin pedir ningún costo (Felipe 2026-10-28; la base lo hace igual).
    const regaloFuera = esRegaloFuera(p, dP);
    const editaCosto = editaCostoDe(g);
    const prendas = g.separado.prendas;
    const alStock = g.enStock + detalladas(g.separado);
    const para = Math.max(0, g.contadas - alStock);
    const dondeVive = (pr: { clave: string; nueva: boolean; nombre: string }) => dondeViveEn(g, pr);
    // Al abrir la fila solo se ven las prendas con nombre: las identificadas y las nuevas ya descritas (Felipe 2026-10-26: cambiar el costo
    // de lo que no se sabe qué es no tiene sentido). Lo demás se cuenta al final («Hay 2 prendas sin identificar»). Una línea de fuera
    // de la guía es la excepción: su costo es obligatorio y no viene de ninguna orden, así que lleva su campo y se ve abierta.
    const conNombre = prendasConCosto(l);
    const sinIdentificar = unidadesSinIdentificar(l);
    // Lo ya entrado al stock tiene su costo: la caja de la línea solo se pide por lo que todavía no entró (2026-11-08), y ese costo llega solo
    // (`decisionInicial`). Si no se pudo saber (algo entró sin costo) o el que quedó está mal escrito, la caja vuelve: «Falta: costo» sin
    // dónde escribirlo dejó ENV-000023 sin poder cerrar (2026-11-15).
    const costoDeLaLineaObligatorio =
      editaCosto && !p.linea && (g.contadas - g.enStock > 0 || (!sinAviso && !(costoInicial[p.clave] ?? "").trim()) || costo.problema !== null);
    const todoEnStock = g.enStock > 0 && g.contadas - g.enStock <= 0;
    const costoDelStock = textoCostoEnStock(l.conteo?.costoEnStock);
    // UN solo aviso para lo que no tiene nombre (Felipe 2026-10-26): cuántas son y a qué costo entran (el de la orden, si la línea venía en
    // la guía). Si no hay ninguna prenda con nombre, ese mismo aviso hace de vacío y dice cuándo se podrá cambiar su costo. Con varias
    // órdenes de costos distintos, el aviso dice entre cuáles.
    const costosDeOrden = g.lineas.map((x) => leerCostoCierre(decisionDe(x.clave).costo).valor).filter((v): v is number => v != null);
    const costoMin = Math.min(...costosDeOrden);
    const costoMax = Math.max(...costosDeOrden);
    const sinIdentificarTexto =
      sinIdentificar > 0
        ? `Hay ${sinIdentificar} ${sinIdentificar === 1 ? "prenda sin identificar" : "prendas sin identificar"}` +
          (p.linea && editaCosto && costosDeOrden.length > 0
            ? costoMin === costoMax
              ? `: cuestan lo que dice la orden (S/\u00a0${costoMin.toFixed(2)}).`
              : `: cuestan lo que dice cada orden (de S/\u00a0${costoMin.toFixed(2)} a S/\u00a0${costoMax.toFixed(2)}).`
            : ".")
        : null;
    // Una fila por modelo con UN solo costo (Felipe 2026-11-03: «Toda la línea» y la prenda eran dos costos para las mismas unidades). Lo raro, un costo o un
    // precio distinto por talla, se abre desde la fila. Lo que no tiene nombre no lleva caja, salvo la línea sin ningún modelo cuyo costo es obligatorio.
    const abierta = abiertas.has(g.clave);
    const idFila = g.principal.clave.replace(":", "-");
    const nombreGrupo = nombreDelGrupoDelCierre(g);
    const contaron = [...new Set(g.lineas.map((x) => x.conteo?.contadoPor?.nombre?.split(" ")[0]).filter((n): n is string => !!n))];
    // Lo que cambió y quedaría escondido: el costo está a la vista en la fila; el precio de venta vive en lo que se abre.
    const { venta: cambiaVenta } = cambiosDeLaFila(g);
    const sinContar = g.lineas.find((x) => x.linea && !x.conteo);
    const filasDelGrupo: (PrendaConCosto | null)[] = conNombre.length > 0 ? conNombre : [null];
    // Las prendas que se abren; sin ninguna elegida (un costo fuera de lo normal abrió el grupo), todas: lo que hay que corregir no se esconde.
    const elegidas = prendas.filter((pr) => prendasAbiertas.has(`${g.clave}|${pr.productoId}`));
    const conTallas = prendas.filter((pr) => combinacionesContadas(pr, hoy.porVariante, null).length > 0);
    const prendasALaVista = elegidas.length > 0 ? elegidas : conTallas;
    const alternarPrenda = (productoId: string) => {
      const clave = `${g.clave}|${productoId}`;
      const estaba = abierta && prendasAbiertas.has(clave);
      setPrendasAbiertas((a) => {
        const n = new Set(a);
        if (estaba) n.delete(clave);
        else n.add(clave);
        return n;
      });
      const quedan = elegidas.some((pr) => pr.productoId !== productoId);
      setAbiertas((a) => {
        const n = new Set(a);
        if (estaba && !quedan) n.delete(g.clave);
        else n.add(g.clave);
        return n;
      });
    };
    const hayFranja = !!sinContar || causas.length > 0 || para > 0 || regaloFuera || !!sinIdentificarTexto;
    const modelos = conNombre.length;
    const deCosto = costoDelGrupo(costosDeFilas(g));
    return (
      <Tabla key={g.clave} className="@container rc-cierre-grupo">
        <div className="rc-cierre-cabeza">
          <div className="min-w-0">
            <p className="font-display text-xl leading-tight text-tinta">{nombreGrupo}</p>
            <p className="text-sm text-taupe">
              {[
                modelos > 0 ? `${modelos} ${modelos === 1 ? "modelo" : "modelos"}` : null,
                hayConteo ? `${g.contadas.toLocaleString("es-PE")} ${g.contadas === 1 ? "prenda" : "prendas"}` : null,
                g.dijeron != null ? `dijeron ${g.dijeron.toLocaleString("es-PE")}` : null,
                contaron.length > 0 ? `contó ${contaron.join(" y ")}` : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          {/* El paso «De quién llegó» de la guía se ancla al proveedor de la primera tarjeta de lo de fuera de la guía. */}
          <div data-guia={!p.linea && sinAviso && primeraDeLaMarca.get(p.marca?.id ?? "") === g.clave && g.clave === [...primeraDeLaMarca.values()][0] ? "recepcion.de-quien" : undefined}>
            {proveedorDelGrupo(g)}
          </div>
        </div>
        {filasDelGrupo.map((m, i) => {
          const v = m ? dondeVive(m).clave : p.clave;
          const c = m ? costoDePrenda(v, decisionDe(v).costo, m.clave) : { valor: dP.costo, deLaLinea: dP.costo, antes: costoInicial[p.clave] ?? "", problema: costo.problema };
          const lectura = leerCostoCierre(c.valor.trim() ? c.valor : c.deLaLinea);
          const antes = c.antes.trim();
          const cambio = antes !== "" && lectura.problema === null && lectura.valor !== leerCostoCierre(antes).valor;
          const prendaFila = m && !m.nueva ? prendas.find((pr) => pr.productoId === m.clave) : undefined;
          const heredado = prendaFila ? costoHeredadoDe(v, prendaFila.productoId) : null;
          const combinaciones = prendaFila ? combinacionesContadas(prendaFila, hoy.porVariante, heredado) : [];
          const variosPorTalla = combinaciones.some((x) => cambiosCosto[x.varianteId] !== undefined && cambiosCosto[x.varianteId] !== heredado);
          // ADR-0641 act. 2026-11-11 (Felipe): una prenda que ya existe y llega con un costo que deja menos de 30 %, o con otro costo, avisa aquí;
          // la propuesta de la IA vive en «Cambiar por talla», que es donde se cambia su precio. Cuenta gratis, sin IA.
          const precioQueda = prendaFila ? precioUnicoAlCerrar(combinaciones, cambiosPrecio) : null;
          const costoQueda = !variosPorTalla ? (lectura.problema === null ? (lectura.valor ?? heredado) : null) : null;
          const claveFila = `${v}|${m?.clave ?? ""}`;
          // Como la base al cerrar: solo lo que entra ahora al stock (una prenda ya identificada con tallas contadas), contra la orden de la
          // línea donde vive ese modelo. Lo «por crear» o sin identificar se revisa cuando entra, en «Hacer ahora».
          const lineaDelModelo = g.lineas.find((x) => x.clave === v) ?? p;
          const dudaFila =
            editaCosto && !variosPorTalla && costoQueda !== null && prendaFila && combinaciones.length > 0
              ? dudaDeCosto(costoQueda, refsCosto, {
                  varianteIds: combinaciones.map((x) => x.varianteId),
                  categoriaId: lineaDelModelo.categoria?.id ?? null,
                  lineaId: lineaDelModelo.linea?.id ?? null,
                })
              : null;
          const dudaAbierta = dudaFila && costosConfirmados[v]?.[claveFila] !== costoQueda ? dudaFila : null;
          // La caja vacía de lo que entra dice lo que la prenda costaba antes.
          const antesEnLaFicha = editaCosto && combinaciones.length > 0 && c.valor.trim() === "" && c.deLaLinea.trim() === "" && refsCosto ? costoDeAntes(null, combinaciones.map((x) => x.varianteId), refsCosto) : null;
          const fraseDeAntes = antesEnLaFicha ? fraseDelCostoDeAntes(antesEnLaFicha, hoyLima(), soles) : null;
          const revisarPrecio =
            prendaFila && editaCosto && !dudaAbierta ? pideRevisarAlRecibir({ precio: precioQueda, costo: costoQueda, costoAntes: antes ? leerCostoCierre(antes).valor : null, margenObjetivo: margenObjetivo(reglasDePrecio, rasgosDePrendas.get(prendaFila.productoId) ?? []) }) : null;
          const abiertaEsta = abierta && !!prendaFila && prendasALaVista.includes(prendaFila);
          const nombre = m?.nombre ?? nombreGrupo.split(" · ")[0];
          const det = m ? detalleDelModelo(g.lineas, m) : null;
          const claveDet = `${g.clave}|${m?.clave ?? ""}`;
          const verDet = !!m && detalles.has(claveDet);
          const idDet = `detalle-${idFila}-${i}`;
          if (dudaAbierta) dudasAbiertas.push({ claveFila, nombre: m?.nombre ?? nombreGrupo.split(" · ")[0], grupo: g });
          const caja = (
            <div data-costo-fila={claveFila}>
              <span className="flex max-w-44 items-center gap-1.5">
              <span className="text-sm text-taupe" aria-hidden>S/</span>
              <input // unificar-fijo: la caja del sistema dentro de una celda de la tabla, donde el título lo pone la columna
                className="caja-cayla caja-campo w-full min-w-0 text-right font-semibold tabular-nums"
                aria-label={`Costo de ${nombre}`}
                inputMode="decimal"
                value={c.valor}
                // sugerir-fijo: un costo es un monto de soles, no depende de nada elegido antes
                // La caja vacía dice «0.00», no «Sin costo» (Felipe 2026-11-07); lo que entra al stock la necesita llena (Felipe 2026-12-29).
                placeholder={c.deLaLinea.trim() ? c.deLaLinea : "0.00"}
                onChange={(e) => {
                  if (!m) return cambiar(p.clave, { costo: e.target.value, confirmaCosto: false });
                  cambiarCostoPrenda(v, m.clave, e.target.value);
                  // Lo que no vino en la guía necesita un costo en su línea: el de la primera prenda que se escribe lo es, entero (no solo su primera cifra), y las
                  // prendas sin costo propio lo heredan a la vista.
                  if (costoDeLaLineaObligatorio && !sinAviso && (!dP.costo.trim() || deDondeSaleElCosto.current[p.clave] === m.clave)) {
                    deDondeSaleElCosto.current[p.clave] = m.clave;
                    cambiar(p.clave, { costo: e.target.value, confirmaCosto: false });
                  }
                }}
              />
              </span>
              {(c.problema || cambio) && <p className={`mt-1 text-sm leading-tight ${c.problema ? "text-rojo-profundo" : "text-taupe"}`}>{c.problema ?? `Antes S/ ${antes}`}</p>}
              {fraseDeAntes && (
                <p className="mt-1 text-sm leading-tight text-secundario">
                  {fraseDeAntes.antes} <span className="whitespace-nowrap tabular-nums text-tinta">{fraseDeAntes.monto}</span>
                  {fraseDeAntes.despues}
                </p>
              )}
            </div>
          );
          // Lo que entra al stock pide su costo (`camposDeCostoAlCerrar`), también el que es distinto por talla.
          const pideSuCosto = (contenido: ReactNode) =>
            prendaFila && combinaciones.length > 0 ? (
              <CampoGuiado id={idCampoCostoAlCerrar(v, prendaFila.productoId)} guia={guia}>
                {contenido}
              </CampoGuiado>
            ) : (
              contenido
            );
          return (
            <div key={m?.clave ?? "linea"}>
            <div
              className={`grid ${TABLA.fila} ${PLANTILLA_CIERRE} ${abiertaEsta || verDet ? "bg-tinta/[0.03]" : ""}`}
              role="row"
            >
              <div className="flex min-w-0 items-center gap-2.5" role="cell">
                <BaldosaCategoria categoria={p.categoria} tamano="chico" />
                <span className="min-w-0">
                  <p className="truncate font-medium text-tinta" title={nombre}>{nombre}</p>
                  <span className="mt-0.5 flex flex-wrap items-center gap-1.5">
                    {m?.nueva && <Chip tono="ambar">Por crear</Chip>}
                    {m && !m.nueva && <Chip tono="pizarra">Reposición</Chip>}
                    {det?.provisional && <Chip tono="ambar">Nombre provisional</Chip>}
                    {!m && <span className="text-sm text-taupe">{todoEnStock ? "Ya está en el stock" : "Sin identificar todavía"}</span>}
                    {cambiaVenta && !abierta && i === 0 && <Chip tono="ambar">Precio de venta cambiado</Chip>}
                    {/* Abierta, el margen lo dice la línea viva de la prenda (tarea 8): aquí no se repite. */}
                    {revisarPrecio && !abiertaEsta && precioQueda !== null && costoQueda !== null && (
                      <button
                        type="button"
                        className="btn-cayla btn-enlace text-sm"
                        title={textoRevisarAlRecibir(revisarPrecio)}
                        onClick={() => prendaFila && !abiertaEsta && alternarPrenda(prendaFila.productoId)}
                        data-revisar-precio={prendaFila?.productoId}
                      >
                        Gana {Math.round(revisarPrecio.margen)} % · revisar precio
                      </button>
                    )}
                  </span>
                </span>
              </div>
              <div className="min-w-0 text-sm" role="cell">
                <span className="campo-etiqueta block @min-[760px]:hidden">Llegó</span>
                {!hayConteo ? (
                  <Chip tono="ambar">Sin contar</Chip>
                ) : filasDelGrupo.length > 1 ? (
                  <b className="tabular-nums text-tinta">{(m?.unidades ?? 0).toLocaleString("es-PE")}</b>
                ) : (
                  <>
                    <b className="tabular-nums text-tinta">{g.contadas.toLocaleString("es-PE")}</b>
                    {g.dijeron != null && <span className="tabular-nums text-taupe"> de {g.dijeron.toLocaleString("es-PE")}</span>}
                    {dif === 0 && causas.length === 0 && <span className="ml-1.5 text-verde">Cuadra</span>}
                  </>
                )}
              </div>
              <div className="min-w-0" role="cell">
                <span className="campo-etiqueta block @min-[760px]:hidden">Costo</span>
                {!editaCosto ? null : variosPorTalla ? (
                  pideSuCosto(<p className="text-sm text-taupe">Distinto por talla</p>)
                ) : i === 0 && costoDeLaLineaObligatorio && (!sinAviso || costo.problema !== null) ? (
                  <CampoGuiado id={idCampoCierre("costo", p.clave)} guia={guia}>
                    {pideSuCosto(caja)}
                  </CampoGuiado>
                ) : m || costoDeLaLineaObligatorio ? (
                  pideSuCosto(caja)
                ) : todoEnStock && costoDelStock ? (
                  <p className="text-sm tabular-nums text-tinta" title="El costo con que entró al stock">
                    {costoDelStock} <span className="text-taupe">· ya entró</span>
                  </p>
                ) : null}
              </div>
              <div className="flex min-w-0 flex-wrap gap-2 @min-[760px]:justify-end" role="cell">
                {/* Lo que se anotó para diferenciarlo de los demás, sus observaciones y quién lo contó (Felipe 2026-11-07). */}
                {m && (
                  <button type="button" onClick={() => alternarDetalle(claveDet)} aria-expanded={verDet} aria-controls={idDet} className="rc-fila-precios" data-guia={i === 0 && g.clave === (piden[0] ?? cuadran[0])?.clave ? "recepcion.ver-detalle" : undefined}>
                    {verDet ? "Ocultar detalle" : "Ver detalle"}
                    <ChevronDown aria-hidden className={`h-4 w-4 transition-transform duration-(--t-cambio) ease-cayla ${verDet ? "rotate-180" : ""}`} />
                  </button>
                )}
                {/* Sin repartir en tallas no hay nada que cambiar por talla: esa prenda solo lleva su costo. */}
                {prendaFila && combinaciones.length > 0 && (
                  <button
                    type="button"
                    onClick={() => alternarPrenda(prendaFila.productoId)}
                    aria-expanded={abiertaEsta}
                    aria-controls={`precios-${idFila}`}
                    aria-label={`${abiertaEsta ? "Esconder" : "Cambiar"} costo y precio por talla de ${nombre}`}
                    className="rc-fila-precios"
                  >
                    Cambiar por talla
                    <ChevronRight aria-hidden className={`h-4 w-4 transition-transform duration-(--t-cambio) ease-cayla ${abiertaEsta ? "rotate-90" : ""}`} />
                  </button>
                )}
              </div>
            </div>
            {dudaAbierta && costoQueda !== null && (
              <div className="px-5 pb-3">
                <AvisoCostoDudoso
                  duda={dudaAbierta}
                  costo={costoQueda}
                  nombre={nombre}
                  onConfirmar={(monto) => setCostosConfirmados((c) => ({ ...c, [v]: { ...(c[v] ?? {}), [claveFila]: monto } }))}
                  onUsar={(monto) => (m ? cambiarCostoPrenda(v, m.clave, monto.toFixed(2)) : cambiar(p.clave, { costo: monto.toFixed(2), confirmaCosto: false }))}
                />
              </div>
            )}
            {m && verDet && det && (
              <DetalleDelModelo
                id={idDet}
                nombre={nombre}
                nota={det.nota}
                provisional={det.provisional}
                contaron={det.contaron}
                contadoEn={det.contadoEn}
                observaciones={deLasLineas(observaciones, g.lineas.map((x) => x.linea?.id ?? null))}
                prenda={m.producto ? { productoId: m.producto.productoId, codigo: m.producto.codigo } : null}
              />
            )}
            </div>
          );
        })}
        {hayFranja && (
          <div className="space-y-3 border-t border-sand px-5 py-3">
            {sinContar && (
              <CampoGuiado id={idCampoCierre("contar", sinContar.clave)} guia={guia}>
                <Boton type="button" peso="discreto" onClick={() => onVolver(sinContar.clave, decisiones)}>
                  Contarla
                </Boton>
              </CampoGuiado>
            )}
            {!sinContar &&
              causas.map((c) => (
                <CampoGuiado key={c.tipo} id={idCampoCierre("causa", c.lineas[0].clave)} guia={guia} retiene="fila">
                  {/* «Qué pasó» solo cuando algo no cuadra (Felipe 2026-11-03). Una sola respuesta vale para todas las líneas de la categoría.
                      La pregunta y sus opciones van en la misma fila cuando la tarjeta es ancha (Felipe 2026-11-12: «mucho espacio desperdiciado»). */}
                  <div className="flex flex-col gap-2 @min-[760px]:flex-row @min-[760px]:items-start @min-[760px]:gap-5">
                  <div className="flex shrink-0 flex-wrap items-center gap-2 @min-[760px]:w-44 @min-[760px]:flex-col @min-[760px]:items-start @min-[760px]:gap-1 @min-[760px]:pt-1.5">
                    <Chip tono="ambar">{c.tipo === "faltante" ? `Faltan ${c.cantidad}` : !c.lineas[0].linea ? `${c.cantidad} que no venían` : `Sobran ${c.cantidad}`}</Chip>
                    <span className="text-sm text-taupe">¿Qué pasó?</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <ElegirOpcion
                      chico
                      etiqueta={`Qué pasó con ${nombreGrupo}`}
                      opciones={c.opciones}
                      valor={c.tipo === "faltante" ? decisionDe(c.lineas[0].clave).faltanteCausa : decisionDe(c.lineas[0].clave).sobranteCausa}
                      onValor={(v) => {
                        // «Otro» se explica con la nota de la línea; al dejarlo, lo escrito se suelta (no hay otro lugar donde escribirla).
                        for (const x of c.lineas)
                          cambiar(x.clave, { ...(c.tipo === "faltante" ? { faltanteCausa: v as CausaFaltante } : { sobranteCausa: v as CausaSobrante }), ...(v === VALOR_OTRO ? {} : { nota: "" }) });
                      }}
                    />
                    {/* Qué debe este proveedor de esto, con el nombre de cada prenda (ADR-0604): se contesta mirando lo que se tiene en la mano. */}
                    {c.opciones.some((o) => o.valor === VALOR_REPOSICION) && (
                      <p className="mt-2 text-sm text-taupe">
                        {decisionDe(c.lineas[0].clave).sobranteCausa === VALOR_REPOSICION ? c.opciones.find((o) => o.valor === VALOR_REPOSICION)?.ayuda : c.opciones.find((o) => o.valor === VALOR_REPOSICION)?.aviso}
                      </p>
                    )}
                    {(c.tipo === "faltante" ? decisionDe(c.lineas[0].clave).faltanteCausa : decisionDe(c.lineas[0].clave).sobranteCausa) === VALOR_OTRO && (
                      <CampoTexto
                        className="mt-2"
                        etiqueta="¿Qué pasó exactamente?"
                        value={decisionDe(c.lineas[0].clave).nota}
                        maxLength={TOPES_CONTEO.nota}
                        // sugerir-fijo: el ejemplo solo sigue a si falta o sobra; no depende de nada que la persona eligió antes
                        placeholder={c.tipo === "faltante" ? "Ej. La caja llegó abierta" : "Ej. El proveedor mandó una muestra"}
                        onChange={(e) => {
                          for (const x of c.lineas) cambiar(x.clave, { nota: e.target.value });
                        }}
                      />
                    )}
                  </div>
                  </div>
                </CampoGuiado>
              ))}
            {para > 0 && (
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <Chip tono="pizarra">{para.toLocaleString("es-PE")} para después</Chip>
                <span className="text-sm text-taupe">{detalleParaDespues(l).join(" · ")}</span>
              </div>
            )}
            {regaloFuera && (
              <p className="text-sm text-taupe" data-regalo-sin-costo>
                Es un regalo: entra con costo S/&nbsp;0.00 (obsequio), sin que escribas nada.
              </p>
            )}
            {sinIdentificarTexto && (
              <p className="text-sm text-taupe" data-sin-identificar={sinIdentificar}>
                {sinIdentificarTexto}
              </p>
            )}
          </div>
        )}
        {abierta && prendasALaVista.length > 0 && (
          <div id={`precios-${idFila}`} className="space-y-3 border-t border-sand bg-tinta/[0.02] px-5 py-4" data-precios-de={g.clave}>
            {prendasALaVista.map((pr) => {
              const v = dondeVive({ clave: pr.productoId, nueva: false, nombre: pr.nombre ?? "" }).clave;
              const clave = `${g.clave}|${pr.productoId}`;
              return (
                <div key={clave} data-prenda-comb-id={pr.productoId}>
                  <PrendaConCombinaciones
                    nombre={pr.nombre ?? pr.codigo ?? "La prenda"}
                    unidades={pr.cantidad}
                    categoria={{ prefijo: p.categoria?.prefijo ?? null, familia: p.categoria?.familia ?? null, categoria: p.categoria?.nombre ?? null }}
                    combinaciones={combinacionesContadas(pr, hoy.porVariante, costoHeredadoDe(v, pr.productoId))}
                    abierta
                    onAlternar={() => alternarPrenda(pr.productoId)}
                    cambiosCosto={cambiosCosto}
                    cambiosPrecio={cambiosPrecio}
                    puedeCosto={editaCosto}
                    sede={sede}
                    soloSede={soloSede}
                    totalActivas={hoy.activasPorPrenda[pr.productoId] ?? null}
                    rechazo={rechazosPrecio[pr.productoId] ?? null}
                    onCosto={(ids, valor) => cambiarCosto(ids, valor)}
                    onPrecio={(ids, valor, valeEn) => cambiarPrecio(pr.productoId, ids, valor, valeEn)}
                    productoId={pr.productoId}
                    onQuitar={(cifra, ids) => deshacerCambios(pr.productoId, cifra, ids)}
                    guia={clave === primeraPrenda ? "recepcion.prenda-fila" : undefined}
                  />
                </div>
              );
            })}
          </div>
        )}
        {editaCosto && hayConteo && g.contadas > 0 && (
          <div className="rc-cierre-pie">
            <span className="text-sm text-taupe">Costo de {nombreGrupo.split(" · ")[0]}</span>
            <b className="tabular-nums text-tinta">
              {deCosto.conCosto > 0 ? soles(deCosto.total) : "S/\u00a0—"}
              {deCosto.conCosto > 0 && deCosto.sinCosto > 0 && <span className="font-normal text-taupe"> · {deCosto.sinCosto.toLocaleString("es-PE")} sin costo</span>}
            </b>
          </div>
        )}
      </Tabla>
    );
  };
  // La franja de cifras de arriba (Felipe 2026-11-12, «Revisa y cierra» rediseñada): adónde va lo contado, lo que no cuadró y su costo. Antes vivía en una
  // columna «Al cerrar» que decía «16 prendas · 2 modelos · 4 proveedores» y no se entendía (los modelos eran solo los identificados).
  const todosLosGrupos = [...piden, ...cuadran];
  const costoTotal = costoDelGrupo(todosLosGrupos.flatMap((g) => costosDeFilas(g)));
  const diferencias = grupos.flatMap((g) => causasDelGrupo(g, 0, sinAviso));
  const faltanTotal = diferencias.filter((c) => c.tipo === "faltante").reduce((a, c) => a + c.cantidad, 0);
  const sobranTotal = diferencias.filter((c) => c.tipo === "sobrante").reduce((a, c) => a + c.cantidad, 0);
  const dijeronTotal = grupos.reduce((a, g) => a + (g.dijeron ?? 0), 0);
  const n = (x: number) => x.toLocaleString("es-PE");
  // Lo que todavía no se contó en absoluto va en una lista corta, una fila por categoría con su «Contarla»: antes cada una era una tarjeta entera
  // (con 9 sin contar, la pantalla era casi solo tarjetas vacías). Lo contado a medias sigue en su tarjeta, que dice qué falta.
  const sinContarDelTodo = piden.filter((g) => g.lineas.every((x) => x.linea && !x.conteo));
  const pidenConTarjeta = piden.filter((g) => !sinContarDelTodo.includes(g));
  const faltaTexto = textoDeLoQueFalta(guia.faltan);

  /** Una fila de «Falta contar»: la categoría, lo que dijeron y el botón que lleva a contarla. */
  const filaSinContar = (g: GrupoDeLineas) => {
    const sinContar = g.lineas.find((x) => x.linea && !x.conteo) ?? g.principal;
    return (
      <div key={g.clave} className={`grid ${TABLA.fila} grid-cols-[minmax(0,1fr)_auto] items-center gap-3`} role="row">
        <div className="flex min-w-0 items-center gap-2.5" role="cell">
          <BaldosaCategoria categoria={g.principal.categoria} tamano="chico" />
          <span className="min-w-0">
            <p className="truncate font-medium text-tinta" title={nombreDelGrupoDelCierre(g)}>
              {nombreDelGrupoDelCierre(g)}
            </p>
            <p className="text-sm text-taupe">
              {[g.dijeron != null ? `Dijeron ${n(g.dijeron)}` : null, g.principal.proveedor?.nombre ?? null].filter(Boolean).join(" · ")}
            </p>
          </span>
        </div>
        <div role="cell">
          {/* El error («Cuéntala…») va bajo el botón, alineado a la derecha: el botón no se corre al aparecer. */}
          <CampoGuiado id={idCampoCierre("contar", sinContar.clave)} guia={guia} className="flex flex-col items-end text-right">
            <Boton type="button" peso="fantasma" onClick={() => onVolver(sinContar.clave, decisiones)} disabled={guardando}>
              Contarla
            </Boton>
          </CampoGuiado>
        </div>
      </div>
    );
  };

  /** Una fila de la tabla corta de lo que cuadra (plegado): la categoría, cuánto llegó y su costo. Se edita al abrirla. */
  const filaQueCuadra = (g: GrupoDeLineas) => {
    const deCosto = costoDelGrupo(costosDeFilas(g));
    const { costo: cambiaCosto, venta: cambiaVenta } = cambiosDeLaFila(g);
    return (
      <div key={g.clave} className={`grid ${TABLA.fila} grid-cols-[minmax(0,1fr)_auto] items-center gap-3 @min-[560px]:grid-cols-[minmax(0,1fr)_9rem_9rem]`} role="row">
        <div className="flex min-w-0 items-center gap-2.5" role="cell">
          <BaldosaCategoria categoria={g.principal.categoria} tamano="chico" />
          <span className="min-w-0">
            <p className="truncate font-medium text-tinta" title={nombreDelGrupoDelCierre(g)}>
              {nombreDelGrupoDelCierre(g)}
            </p>
            {(cambiaCosto || cambiaVenta) && <Chip tono="ambar">{cambiaCosto ? "Costo cambiado" : "Precio de venta cambiado"}</Chip>}
          </span>
        </div>
        <p className="text-sm tabular-nums text-tinta" role="cell">
          <b>{n(g.contadas)}</b>
          {g.dijeron != null && <span className="text-taupe"> de {n(g.dijeron)}</span>}
          {!sinAviso && <span className="ml-1.5 text-verde">Cuadra</span>}
        </p>
        <p className="hidden text-right text-sm tabular-nums text-tinta @min-[560px]:block" role="cell">
          {editaCostoDe(g) && deCosto.conCosto > 0 ? soles(deCosto.total) : <span className="text-taupe">—</span>}
        </p>
      </div>
    );
  };

  return (
    <>
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void pedirCerrar();
      }}
      className="space-y-5"
     
    >
      {/* «Revisar y cerrar» trae hasta aquí: todavía falta este paso (Felipe 2026-11-03). */}
      <TituloSeccion dato={<><b className="text-tinta">{n(contadas)}</b>{dijeronTotal > 0 && !sinAviso ? ` de ${n(dijeronTotal)}` : ""} contadas</>}>Revisa y cierra</TituloSeccion>
      {modelosEnCero.length > 0 && (
        <p className="nota-cayla text-sm">
          <b className="text-tinta">{textoModelosEnCero(modelosEnCero)}</b> Si sí llegaron, vuelve a contarlos.
        </p>
      )}
      {reabierto && (
        <Aviso tono="info" titulo="Lo cierras de nuevo">
          Lo que ya entró al stock queda donde está. Lo que faltó o sobró se vuelve a anotar con lo que diga este cierre.
        </Aviso>
      )}

      {verRecuperado && (
        <Aviso
          tono="info"
          chico
          accion={
            <button type="button" className="btn-cayla btn-enlace" onClick={empezarDeCero}>
              Empezar de cero
            </button>
          }
        >
          Lo que habías decidido sigue aquí.
        </Aviso>
      )}

      {/* «Revisa y cierra» rediseñada (Felipe 2026-11-12: «demasiado pobre, plana, no se entiende qué hay que hacer ni qué se ve, mucho espacio
          vacío»). Arriba, adónde va lo contado; después, solo lo que te toca decidir; lo que cuadra, plegado en una tabla corta; y al pie, el
          único «Cerrar el envío», que dice en palabras qué falta. No cambia ninguna regla del cierre: solo cómo se ve y en qué orden. */}
      <div className={`grid gap-3 grid-cols-2 sm:grid-cols-3 ${costoTotal.conCosto > 0 ? "xl:grid-cols-5" : "xl:grid-cols-4"}`} aria-label="Al cerrar" data-guia="recepcion.al-cerrar">
        <TarjetaCifra compacta punto="verde" etiqueta="Entran al stock" valor={n(resumen.sePuedenVender)}>
          al almacén
        </TarjetaCifra>
        <TarjetaCifra compacta punto="neutro" etiqueta="Para después" valor={n(porDetallar)} ayuda={porDetallar > 0 ? <Ayuda titulo="Para después">Hoy se venden las que ya tienen tallas y colores; el resto queda contado y guardado hasta terminar cada pendiente (separar, tallas, lo nuevo).</Ayuda> : undefined}>
          contadas, sin tallas
        </TarjetaCifra>
        <TarjetaCifra compacta punto={faltanTotal > 0 ? "ambar" : "neutro"} etiqueta="Faltan" valor={sinAviso ? "—" : n(faltanTotal)}>
          {sinAviso ? "sin aviso" : "de lo que dijeron"}
        </TarjetaCifra>
        <TarjetaCifra compacta punto={sobranTotal > 0 ? "ambar" : "neutro"} etiqueta="Sobran" valor={sinAviso ? "—" : n(sobranTotal)} ayuda={sinAviso ? <Ayuda titulo="Sin aviso">Lo que llega sin aviso no tiene con qué compararse: nada sobra ni falta.</Ayuda> : undefined}>
          {sinAviso ? "sin aviso" : "o que no venían"}
        </TarjetaCifra>
        {costoTotal.conCosto > 0 && (
          <TarjetaCifra compacta punto="neutro" etiqueta="Costo" valor={soles(costoTotal.total)} className="col-span-2 sm:col-span-1">
            {costoTotal.sinCosto > 0 ? `${n(costoTotal.sinCosto)} sin costo` : `${n(costoTotal.conCosto)} prendas`}
          </TarjetaCifra>
        )}
      </div>

      <div className="space-y-8" data-guia="recepcion.tabla-cierre">
        <section className="space-y-3">
          <TituloSeccion nivel={3} cuenta={piden.length}>Lo que te toca decidir</TituloSeccion>
          {piden.length === 0 && (
            <Aviso tono="exito" chico>
              Nada que decidir: {sinAviso ? "todo lo que llegó tiene de quién es." : "todo lo contado cuadra con lo que dijeron."}
            </Aviso>
          )}
          {sinContarDelTodo.length > 0 && (
            <Tabla className="@container">
              <div className="rc-cierre-cabeza">
                <div className="min-w-0">
                  <p className="font-display text-xl leading-tight text-tinta">Falta contar</p>
                  <p className="text-sm text-taupe">Si no llegó nada, al contarla elige «No llegó nada».</p>
                </div>
                <Chip tono="ambar">{sinContarDelTodo.length === 1 ? "1 sin contar" : `${n(sinContarDelTodo.length)} sin contar`}</Chip>
              </div>
              {sinContarDelTodo.map((g) => filaSinContar(g))}
            </Tabla>
          )}
          {pidenConTarjeta.map((g) => filaDe(g))}
        </section>

        {cuadran.length > 0 && (
          <section className="space-y-3">
            <TituloSeccion nivel={3} cuenta={cuadran.length}>{sinAviso ? "Lo demás" : "Lo que cuadra"}</TituloSeccion>
            {plegar ? (
              <>
                {!verCuadran && <Tabla className="@container">{cuadran.map((g) => filaQueCuadra(g))}</Tabla>}
                <FilasDeMas abierto={verCuadran} id="rc-cierre-plegadas">
                  <div className="space-y-3">{cuadran.map((g) => filaDe(g))}</div>
                </FilasDeMas>
                <BotonVerMas
                  abierto={verCuadran}
                  onCambiar={setVerCuadran}
                  controla="rc-cierre-plegadas"
                  texto={`${textoDeLasPlegadas(cuadran.length, plegadasConCambios, sinAviso, piden.length === 0)}: costos y precios`}
                  data-guia="recepcion.plegadas"
                />
              </>
            ) : (
              cuadran.map((g) => filaDe(g))
            )}
          </section>
        )}
      </div>

      {/* La balanza de todo el envío se fue (Formidable 2026-10-29): cada fila y la barra de abajo ya dicen cuánto dijeron y cuánto se contó. */}

      {/* Lo último antes de cerrar, en UNA tarjeta (antes, tres tarjetas apiladas): la guía, una nota y quién cierra. */}
      <section className="space-y-3">
        <TituloSeccion nivel={3}>Antes de cerrar</TituloSeccion>
        <div className={`card-cayla grid gap-4 p-4 sm:p-5 md:grid-cols-2 ${preguntaDueno && empresasDeLaSede ? "" : "xl:grid-cols-3"}`}>
          <CampoGuiado id="guia" guia={guia}>
            <CampoTexto
              etiqueta={guia.etiqueta("guia", "Número de guía")}
              value={guiaEscrita}
              maxLength={TOPES_CONTEO.guia}
              onChange={(e) => setGuiaEscrita(e.target.value)}
              // sugerir-fijo: el formato de un número de guía no depende de nada elegido antes
              placeholder="Ej. T001-000342"
              // Vacía no hay nada que corregir: se pide escribirla si viene (auditoría 2026-11-12).
              pie={guiaEscrita.trim() && guiaEscrita.trim() !== guiaGuardada ? "Se corrige al cerrar." : guiaEscrita.trim() ? "Si el papel dice otra cosa, corrígela." : "Escríbela si el papel la trae."}
            />
          </CampoGuiado>
          <CampoTexto
            etiqueta="Nota (opcional)"
            value={nota}
            maxLength={TOPES_CONTEO.notaEnvio}
            onChange={(e) => setNota(e.target.value)}
            // sugerir-fijo: la nota de la recepción no depende de nada elegido antes
            placeholder="Ej. Llegó en dos bolsas"
          />
          <CampoGuiado id="responsable" guia={guia} className="md:col-span-2 xl:col-span-1">
            <p className="campo-etiqueta mb-1.5">{guia.etiqueta("responsable", "Quién cierra el conteo")}</p>
            <ComboResponsable control={responsable} />
            {!sinAviso && <p className="mt-2 text-sm text-taupe">Quien hizo la compra no puede cerrar su envío (solo un Admin): firma otra persona de la tienda.</p>}
          </CampoGuiado>
          {preguntaDueno && empresasDeLaSede && (
            <CampoGuiado id="hacer-ahora-dueno" guia={guia} className="md:col-span-2">
              <DuenoDeLoQueEntra empresas={empresasDeLaSede} duenoId={duenoId} onElegir={setDuenoId} deshabilitado={guardando} />
            </CampoGuiado>
          )}
        </div>
      </section>

      {choque && (
        <Modal titulo="Cambió el conteo mientras cerrabas" onClose={() => setChoque(null)} conCerrar>
          <div className="space-y-3 text-sm">
            <p className="text-tinta">{choque}</p>
            <p className="text-taupe">No se cerró nada y el stock no se tocó. La pantalla ya trajo lo último: mira lo contado y vuelve a cerrar.</p>
          </div>
        </Modal>
      )}

      {error && (
        <Aviso ref={avisoError} enfocable tono="error" titulo="No se pudo cerrar">
          {error.texto}
          {error.recargar && !/vuelve a cerrar/i.test(error.texto) && " Revisa lo contado y vuelve a cerrar."}
        </Aviso>
      )}

      {/* El pie de una hoja, pegado abajo mientras la tabla pasa por detrás; aquí vive en la página, así que su fondo es el de la página y
          no se estira a los lados (los márgenes negativos son los de la hoja: en la página, a 375 px, la sacaban 8 px del borde). */}
      <div className="pie-hoja-fijo" style={{ "--fondo-hoja": "var(--color-crema)", marginInline: 0, paddingInline: 0 } as CSSProperties}>
        <div className="card-cayla space-y-3 p-4">
          {atipicos ? (
            <AvisoCostoAtipico
              costos={atipicosPorLinea(atipicos)}
              pie="Revisa el costo de esa línea con la factura. Si está bien, confírmalo: el costo de la prenda se promedia con él."
              textoCorregir="Corregir el costo"
              textoConfirmar="Está bien, cerrar"
              textoCargando="Cerrando…"
              cargando={guardando}
              listo={responsable.listo}
              motivoNoListo={responsable.motivo}
              onCorregir={() => {
                const primero = atipicos[0];
                setAtipicos(null);
                if (primero) irAlCostoAtipico(primero);
              }}
              onConfirmar={() => {
                const claves = new Set(
                  atipicos
                    .map((a) => visibles.find((l) => (a.despachoItemId ? l.linea?.id === a.despachoItemId : !l.linea && l.conteo?.extraPosicion === a.extra))?.clave)
                    .filter((x): x is LineaParaContar["clave"] => !!x),
                );
                void cerrar(claves);
              }}
            />
          ) : (
            <>
              {sinGuardar > 0 && (
                <Aviso
                  tono="error"
                  chico
                  accion={
                    <button type="button" className="btn-cayla btn-enlace" onClick={onReintentarGuardado}>
                      Reintentar
                    </button>
                  }
                >
                  {sinGuardar === 1 ? "Una línea no se pudo guardar" : `${sinGuardar} líneas no se pudieron guardar`}: hasta guardarlas no se puede cerrar.
                </Aviso>
              )}
              {/* Una fila: volver a contar, lo que falta en palabras (o lo que pasa al cerrar) y el único botón. Con algo pendiente, el botón no es negro:
                  tocarlo igual lleva a lo primero que falta (ADR-0611, mejora 4), pero ya no parece listo (Felipe 2026-11-12). */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                <Volver onClick={() => onVolver(undefined, decisiones)} a="contar" deshabilitado={guardando} />
                <div className="min-w-0 flex-1 space-y-0.5" aria-live="polite">
                  <p className={`text-sm ${faltaTexto ? "font-semibold text-tinta" : "text-tinta"}`}>{faltaTexto ?? textoResumenDelCierre(resumen)}</p>
                  <PieGuia guia={guia} tope={2} listo={porDetallar > 0 ? "Todo listo: lo guardado no frena el cierre." : "Todo listo para cerrar."} />
                </div>
                <Boton
                  type="submit"
                  peso={guia.puedeConfirmar ? "primario" : "fantasma"}
                  cargando={guardando}
                  textoCargando="Cerrando…"
                  disabled={noSePuedeCerrarTodavia} confirma={guia}
                  title={sinGuardar > 0 ? "Hay líneas que no se pudieron guardar" : esperandoGuardar ? "Espera: lo último que contaste se está guardando" : (guia.frase ?? undefined)}
                  className={`ml-auto ${guia.claseConfirmar}`}
                  data-guia="recepcion.cerrar-boton"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Check aria-hidden className="h-4 w-4" />
                    {textoBotonCerrar(contadas, sede, reabierto)}
                  </span>
                </Boton>
              </div>
            </>
          )}
        </div>
      </div>
    </form>
    {/* Fuera del <form> (ADR-0128): un clic o una tecla de la hoja no debe llegar al envío del cierre. */}
    {agregandoProveedor && (
      <ProveedorNuevoRecepcion
        proveedores={proveedores}
        tipeado={agregandoProveedor.tipeado}
        responsable={responsable}
        onRegistrado={(p) => {
          const { fila } = agregandoProveedor;
          setAgregandoProveedor(null);
          setCambiandoProveedor(null);
          onProveedorNuevo?.(p);
          void ponerDeQuien(fila, p.id, p);
        }}
        onCerrar={() => setAgregandoProveedor(null)}
      />
    )}
    {firmando && (
      <FirmaDelCierre
        numero={detalle.numero}
        filas={filasDeLaFirma({ alAlmacen: resumen.sePuedenVender, ...diferenciasDelCierre(), paraDespues: porDetallar })}
        quien={quienFirma()}
        cargando={guardando}
        onCancelar={() => setFirmando(false)}
        onConfirmar={async () => {
          await cerrar();
          // Si no cerró (un error, un costo raro), la hoja se va y lo que hay que ver queda a la vista en el pie, como antes.
          setFirmando(false);
        }}
      />
    )}
    {porConfirmar && (
      <ConfirmarPrecios
        cambios={porConfirmar}
        arriba={pideFirmaAlCerrar(diferenciasDelCierre()) ? <ResumenDelCierre filas={filasDeLaFirma({ alAlmacen: resumen.sePuedenVender, ...diferenciasDelCierre(), paraDespues: porDetallar })} /> : undefined}
        sede={sede}
        subtitulo="Revisa lo que cambia antes de cerrar el envío."
        textoConfirmar="Confirmar y cerrar"
        textoCargando="Cerrando…"
        cargando={guardando}
        onCancelar={() => setPorConfirmar(null)}
        onConfirmar={() => {
          setPorConfirmar(null);
          void cerrar();
        }}
      />
    )}
    </>
  );
}
