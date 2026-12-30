"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Modal } from "@/components/ui/Modal";
import { Aviso } from "@/components/ui/Aviso";
import { avisar } from "@/components/ui/Avisos";
import { Boton } from "@/components/ui/campos";
import { AvisoCostoAtipico } from "@/components/AvisoCostoAtipico";
import { PieGuia } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import type { CampoDeGuia } from "@/lib/guia-campos";
import { listaDicha } from "@/lib/lista-dicha";
import { HojaPrendaBajoDemanda } from "./hojas-bajo-demanda";
import type { PrendaAnterior } from "@/lib/recepcion-igual-que-anterior";
import type { ControlResponsable } from "@/lib/useResponsable";
import { buscarPrendasParaRecibir } from "@/lib/recepcion-envio-acciones";
import { atipicosPorLinea, leerCostoAtipicoRecepcion, type CatalogoParaRecibir, type CostoAtipicoRecepcion, type DetalleEnvio, type PrendaRecepcion } from "@/lib/recepcion-envio-reglas";
import {
  argsLigarPrenda,
  argsResolverPendiente,
  AVISO_PRENDA_SIN_LIGAR,
  avisoDeConfirmarHacerAhora,
  avisoDePrecioRechazado,
  cambiosDeVentaDe,
  costoInicialDePrenda,
  costosDeHacerAhora,
  costoDeCatalogo,
  costoComoTexto,
  costosSinGuardar,
  leerCostoCierre,
  ponerTallas,
  prendaCreadaDeNueva,
  problemasDePrecio,
  resultadoDelPrecio,
  SEPARADO_VACIO,
  textoCambioDePrecio,
  textoPrendas,
  textoResuelto,
  totalSeparado,
  proveedorDeLaHoja,
  type LineaParaContar,
  type ParaDespues,
  type PrendaSeparada,
  type Separado,
  type VarianteSeparada,
  mensajeAlGuardar,
  marcaDeLinea,
  sePuedeCambiarCategoria,
  type CambioDePrecio,
  type MarcaDeLinea,
  type ResultadoDeLigar,
} from "@/lib/recepcion-conteo-reglas";
import { cambiarLineaDePendiente, cambiarPrecioEnRecepcion, leerCombinacionesQuitables, ligarPrendaAPendiente, quitarCombinaciones, resolverPendiente } from "@/lib/recepcion-conteo-acciones";
import type { Firma } from "@/lib/responsable-reglas";
import { ConfirmarPrecios } from "./ConfirmarPrecios";
import { HojaTallas } from "./HojaTallas";
import { DuenoDeLoQueEntra } from "./DuenoDeLoQueEntra";
import { hayQueElegirDueno, type EmpresaElegible } from "@/lib/dueno-reglas";
import { useEmpresasDeSede } from "@/lib/useEmpresasDeSede";
import { enfocarCosto, enfocarPrecio, type CostoDePrenda } from "./PrecioDePrenda";
import { PreciosDeVenta, type CostoYPrecioDe } from "./PreciosDeVenta";
import { camposDeLoQueEntra, faltaDelCosto, faltaDelPrecio, precioYaEscritoAqui, quedoComoRegalo } from "@/lib/costo-y-precio-al-recibir";
import { costoDeAntes } from "@/lib/costo-de-antes-reglas";
import { useReferenciasDeCosto } from "./useReferenciasDeCosto";
import { dudaDeCosto, montosConfirmados } from "@/lib/referencia-de-costo";
import { usePreciosDeVenta } from "./usePreciosDeVenta";
import { SepararPrendas } from "./SepararPrendas";
import { YaExisteLaPrenda } from "./YaExisteLaPrenda";

// «Hacer ahora» (ADR-0393, decisión 3): terminar lo que quedó de un envío cerrado. Tres caminos, una sola puerta a la base
// (`resolver_pendiente_envio`): «Separar» lo que nadie dijo qué es (prendas con o sin tallas, nuevas); «Tallas y colores» de un pendiente
// «detalle»; y «Crear» lo nuevo (la hoja de la prenda de siempre y, con la prenda creada, sus tallas). Lo que trae tallas entra al stock en
// el acto, con el costo que se fijó al cerrar; lo demás queda como pendiente nuevo. Nunca más de lo que queda: para eso está reabrir.
// Al separar, una nueva ya descrita también se puede «Crear ahora»: pasa a ser la prenda creada y le toca «Tallas y colores ahora».

type Vista =
  | { tipo: "separar" }
  // `escritas`: lo que ya se repartió en la tabla antes de ir a sumar una talla o un color; al volver sigue ahí.
  | { tipo: "tallas"; prenda: PrendaRecepcion; original: PrendaSeparada | null; escritas?: readonly VarianteSeparada[] }
  // `desde`: la nueva ya descrita que se está creando al separar. Sin ella, es la hoja de siempre («Crear ahora» de un pendiente o «Es nueva»).
  | { tipo: "prenda"; desde?: { cantidad: number; descripcion: string } }
  // «+ talla o color»: se le suma a la prenda ya elegida; no se crea otra.
  | { tipo: "agregar"; prenda: PrendaRecepcion; original: PrendaSeparada | null; escritas: readonly VarianteSeparada[] }
  // Lo contado como nuevo puede ser una prenda que ya existe: se pregunta antes de crear.
  | { tipo: "existe" }
  | { tipo: "cargando" };

/** ¿Ese nombre es el provisional que le puso el sistema? La marca vive en el conteo; el texto no lo dice: una blusa puede llamarse «Blusa 1» de verdad. */
const esProvisional = (l: LineaParaContar, descripcion: string | null): boolean => !!descripcion && (l.conteo?.separado.nuevas ?? []).some((n) => n.porDefecto && n.descripcion === descripcion);

export function HacerAhora({
  detalle,
  item,
  linea,
  empezarCreando = false,
  catalogo,
  responsable,
  prendas,
  anteriorDe,
  onRecordar,
  soloSede = false,
  sinAviso = false,
  nProveedores = 1,
  onPrendaVista,
  onCategoriaCambiada,
  onListo,
  onCerrar,
}: {
  detalle: DetalleEnvio;
  item: ParaDespues;
  linea: LineaParaContar | null;
  /** Ya se dijo que no existe, antes de pasarla a su categoría: se abre directo la hoja de crearla. */
  empezarCreando?: boolean;
  catalogo: CatalogoParaRecibir | null;
  responsable: ControlResponsable;
  prendas: ReadonlyMap<string, PrendaRecepcion>;
  /** «Igual que la anterior» (innovar `recibir-crear-prenda#1`): la última prenda creada en este envío de una categoría, y cómo recordar la que se crea aquí. */
  anteriorDe?: (categoriaId: string) => PrendaAnterior | null;
  onRecordar?: (p: PrendaAnterior) => void;
  /** Una terminal (ADR-0531): el precio de venta vale solo en su sede; no se ofrece «Todas las sedes». */
  soloSede?: boolean;
  /** El envío llegó sin aviso: lo de fuera de la guía no trae costo de ninguna orden. */
  sinAviso?: boolean;
  /** Cuántos proveedores trae el envío: con dos o más, lo de fuera de la guía dice de cuál es (`proveedorDeLaHoja`). */
  nProveedores?: number;
  /** Recuerda una prenda ya leída (con sus tallas y colores), para no volver a buscarla. */
  onPrendaVista: (p: PrendaRecepcion) => void;
  /** El modelo pasó a otra línea: esta hoja se queda vieja, y el padre relee el envío y sigue con él. `crear`: la persona pidió crear la prenda. */
  onCategoriaCambiada: (crear: boolean) => void;
  onListo: () => void;
  /** `huboCambio`: algo quedó guardado sin terminar (la prenda de un «crear» ya existe): la lista de «Para después» se vuelve a leer. */
  onCerrar: (huboCambio: boolean) => void;
}) {
  const [vista, setVista] = useState<Vista>(() => {
    if (item.tipo === "separar") return { tipo: "separar" };
    if (item.tipo === "crear") return empezarCreando ? { tipo: "prenda" } : { tipo: "existe" };
    const ya = item.pendiente.producto ? prendas.get(item.pendiente.producto.id) : undefined;
    return ya ? { tipo: "tallas", prenda: ya, original: null } : { tipo: "cargando" };
  });
  const [separado, setSeparado] = useState<Separado>(SEPARADO_VACIO);
  // En una sede con CAYLA y CLAURE, lo que entra al stock lleva su dueño (ADR-0542); sin dos empresas no se pregunta.
  const empresasDeLaSede = useEmpresasDeSede(detalle.sede?.id ?? null);
  const preguntaDueno = hayQueElegirDueno(empresasDeLaSede);
  const [duenoId, setDuenoId] = useState("");
  const dueno = preguntaDueno && empresasDeLaSede ? { empresas: empresasDeLaSede, duenoId, onElegir: setDuenoId } : null;
  const [token] = useState(() => crypto.randomUUID());
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [atipicos, setAtipicos] = useState<{ costos: CostoAtipicoRecepcion[]; separado: Separado } | null>(null);
  // «Crear ahora» ya dejó el pendiente «por crear» como «sin tallas» de su prenda: al cerrar sin meter nada, «Para después» se relee.
  const [ligado, setLigado] = useState(false);
  const cerrar = () => onCerrar(ligado);
  // El precio de venta de lo que se identifica aquí (Felipe 2026-10-26): se escribe en la hoja, se confirma al guardar y se aplica DESPUÉS de que
  // la prenda entró (la base lo deja con el envío cerrado mientras la prenda siga «para después» o haya entrado hace menos de una hora).
  const precios = usePreciosDeVenta();
  /** Los cambios de precio que ya quedaron aplicados (de este y de los intentos anteriores), para decirlos al terminar. */
  const aplicados = useRef<(CambioDePrecio & { productoId: string })[]>([]);
  const sede = detalle.sede?.nombre ?? "esta sede";
  const sedeId = detalle.sede?.id ?? null;
  // El costo de compra de cada prenda que se identifica aquí (ADR-0519, Felipe 2026-10-27): como en el cierre, lo ve y lo escribe quien recibe.
  // `costosEscritos` trae solo lo que la persona tocó; lo demás sale con el costo que la prenda ya tenía en el conteo, o el de su línea. Sin ninguno, la
  // caja va vacía con lo que costó antes al lado (Felipe 2026-12-29); ya no llega con el del catálogo puesto.
  const [costosEscritos, setCostosEscritos] = useState<Record<string, string>>({});
  const descripcionNueva = item.tipo === "crear" ? item.pendiente.descripcion : null;
  // Lo que se cerró como regalo de fuera de la guía entra a S/ 0: no se pide su costo y la duda de «sin costo» ya está contestada.
  const regalo = quedoComoRegalo(linea, detalle.diferencias);
  // Un 0 es «no se sabe», no un costo.
  const costoInicial = (productoId: string) => {
    const texto = costoInicialDePrenda(linea, productoId, descripcionNueva);
    return leerCostoCierre(texto).valor ? texto : "";
  };
  /** Contra esto se mide si el costo cambió (y se pide confirmar): el de esta compra o, si no lo hay, el que la prenda tiene hoy. */
  const costoDeHoy = (productoId: string) => costoInicial(productoId) || costoComoTexto(costoDeCatalogo(prendas.get(productoId)));
  // ADR-0668 (A4): un costo dudoso se confirma por su monto antes de guardar; mientras tanto, no hay precio sugerido.
  // Como la base: se compara con el anterior de las tallas y colores que ENTRAN (lo separado con cantidad); sin nada separado todavía, con
  // todas las de la prenda.
  const varianteIdsDe = (productoId: string, s: Separado = separado) => {
    const entran = (s.prendas.find((p) => p.productoId === productoId)?.variantes ?? []).filter((v) => v.cantidad > 0).map((v) => v.varianteId);
    return entran.length > 0 ? entran : (prendas.get(productoId)?.variantes.map((v) => v.id) ?? []);
  };
  const { refs, falla: sinReferencia } = useReferenciasDeCosto(
    { variantes: [...prendas.values()].flatMap((p) => p.variantes.map((v) => v.id)), categorias: linea?.categoria?.id ? [linea.categoria.id] : [], lineasDelEnvio: linea?.linea ? [linea.linea.id] : [] },
  );
  const [confirmados, setConfirmados] = useState<Record<string, number>>({});
  /** La duda que el costo de esta prenda todavía tiene (la que la persona ya confirmó por su monto no cuenta). */
  const dudaSinConfirmar = (productoId: string, valor: string, s: Separado = separado) => {
    const l = leerCostoCierre(valor);
    const monto = l.problema === null ? l.valor : null;
    const duda = dudaDeCosto(monto, refs, { varianteIds: varianteIdsDe(productoId, s), categoriaId: linea?.categoria?.id ?? null, lineaId: linea?.linea?.id ?? null });
    return duda && confirmados[productoId] !== monto ? duda : null;
  };
  const costoDe = (productoId: string): CostoDePrenda => {
    const inicial = costoInicial(productoId);
    const valor = costosEscritos[productoId] ?? inicial;
    return {
      valor,
      deLaLinea: inicial,
      antes: inicial,
      problema: leerCostoCierre(valor).problema,
      duda: dudaSinConfirmar(productoId, valor),
      onConfirmar: (monto) => setConfirmados((c) => ({ ...c, [productoId]: monto })),
      sinReferencia,
    };
  };
  // Las prendas creadas en esta hoja: su precio se acaba de escribir, no se pregunta de nuevo.
  const [creadasAqui, setCreadasAqui] = useState<ReadonlySet<string>>(() => new Set());
  const cambiarCosto = (productoId: string, valor: string) => setCostosEscritos((c) => ({ ...c, [productoId]: valor }));
  /** Lo que comparten las dos hojas donde se escribe el costo y el precio de lo que entra. */
  const costoYPrecio: CostoYPrecioDe = {
    sede,
    soloSede,
    sedeId,
    precios,
    costoDe,
    deAntes: (productoId, ultima) => (sinReferencia ? null : ultima.leida && refs ? costoDeAntes(ultima.compra, varianteIdsDe(productoId), refs) : undefined),
    precioYaEscrito: (productoId) =>
      precioYaEscritoAqui({ creadaAqui: creadasAqui.has(productoId), vieneDeCorregir: false, costoDeEsteEnvio: linea?.conteo?.costosPrendas[productoId] != null }),
    onCosto: cambiarCosto,
    regalo,
  };
  const camposDeCostoYPrecio = (entran: readonly { productoId: string; nombre: string | null; codigo: string | null }[]) =>
    camposDeLoQueEntra(
      entran.map((p) => {
        const c = costoDe(p.productoId);
        return {
          productoId: p.productoId,
          nombre: p.nombre ?? p.codigo ?? "la prenda",
          costo: faltaDelCosto(c.valor, !!c.duda),
          precio: faltaDelPrecio(precios.ventas[p.productoId], costoYPrecio.precioYaEscrito(p.productoId)),
        };
      }),
      regalo,
    );
  const [porConfirmar, setPorConfirmar] = useState<{ cambios: CambioDePrecio[]; separado: Separado } | null>(null);
  const categoria = linea?.categoria ?? null;
  // La de la línea, o «Sin marca» (ADR-0393, 2026-10-14): una línea sin marca también se termina.
  const marca = linea ? marcaDeLinea(linea) : null;
  const pendienteId = item.tipo === "separar" ? null : item.pendiente.id;

  // Las tallas y colores que nacieron en este envío y se pueden quitar (Felipe 2026-11-07): se leen al abrir «Tallas y colores» y cada vez que la prenda
  // cambia (al volver de «+ talla o color»). Sin respuesta, ninguna: la × no se ofrece y nada se rompe.
  const [quitables, setQuitables] = useState<ReadonlySet<string>>(() => new Set());
  const prendaDeTallas = vista.tipo === "tallas" ? `${vista.prenda.productoId}:${vista.prenda.variantes.length}` : null;
  useEffect(() => {
    if (!prendaDeTallas) return;
    let vigente = true;
    void leerCombinacionesQuitables(detalle.id).then((ids) => vigente && setQuitables(ids));
    return () => {
      vigente = false;
    };
  }, [prendaDeTallas, detalle.id]);
  async function quitarDelEnvio(ids: string[]): Promise<string | null> {
    const { error: e } = await quitarCombinaciones({ p_despacho_id: detalle.id, p_variante_ids: ids }, responsable.firma());
    responsable.despues(e);
    if (e) return mensajeAlGuardar(e, "quitar esa talla o color");
    setQuitables((q) => new Set([...q].filter((id) => !ids.includes(id))));
    // La prenda que se ve en el resto de la pantalla también pierde esa combinación.
    if (vista.tipo === "tallas") onPrendaVista({ ...vista.prenda, variantes: vista.prenda.variantes.filter((v) => !ids.includes(v.id)) });
    return null;
  }

  // Un «detalle»: la prenda del pendiente con sus tallas y colores (de lo ya buscado, o se busca por su nombre).
  const cargando = vista.tipo === "cargando";
  useEffect(() => {
    if (!cargando || item.tipo !== "detalle" || !categoria || !marca) return;
    const producto = item.pendiente.producto;
    if (!producto) return;
    let vigente = true;
    void buscarPrendasParaRecibir(categoria.id, marca.id, producto.nombre ?? "").then(({ prendas: halladas }) => {
      if (!vigente) return;
      const hallada = halladas.find((p) => p.productoId === producto.id) ?? null;
      if (hallada) {
        onPrendaVista(hallada);
        setVista({ tipo: "tallas", prenda: hallada, original: null });
      } else setError(`No se pudieron leer las tallas y colores de ${producto.nombre ?? "esa prenda"}. Recarga la pantalla y vuelve a intentar.`);
    });
    return () => {
      vigente = false;
    };
  }, [cargando, item, categoria, marca, onPrendaVista]);

  // La prenda de un «crear» ya existe (la hoja la creó, o la persona eligió una que «ya existe»): el pendiente pasa de «por crear» a «sin
  // tallas» de esa prenda, y queda así aunque se deje «para después» (ADR-0393, 2026-10-26). Si no se pudo, la hoja sigue igual: la prenda
  // existe y las tallas se meten de todos modos; solo «Para después» seguirá diciendo «por crear», y se avisa.
  async function ligarPrenda(prenda: PrendaRecepcion) {
    const args = argsLigarPrenda(detalle.id, item, prenda.productoId);
    if (!args) return;
    let resultado: ResultadoDeLigar = "fallo";
    try {
      const respuesta = await ligarPrendaAPendiente(args, responsable.firma());
      resultado = respuesta.resultado;
      if (respuesta.error) responsable.despues(respuesta.error);
    } catch {
      // Sin respuesta: igual que un fallo. La hoja de tallas se abre de todos modos.
    }
    if (resultado === "ligado") setLigado(true);
    else if (resultado === "fallo") avisar.aviso(AVISO_PRENDA_SIN_LIGAR.titulo, { detalle: AVISO_PRENDA_SIN_LIGAR.detalle, duracion: 7000 });
  }

  /**
   * Antes de guardar, con los precios de venta que cambiaron: (1) un precio escrito mal no se ignora, se dice cuál y por qué; (2) la base dice si
   * cada precio se podría guardar y, si no, por qué (lo que rechazaría al guardar, preguntado antes y sin guardar nada), junto al campo; y recién
   * entonces (3) se muestra qué cambia y se pide confirmar (es dinero), igual que al cerrar el envío.
   */
  async function pedirGuardar(s: Separado) {
    // Un costo o un precio escrito mal no se ignora: el motivo ya está junto al campo (`PrecioDePrenda`, siempre a la vista al escribir mal) y
    // aquí solo se lleva el cursor. El costo primero: su campo va antes que el precio.
    const malCosto = costosDeHacerAhora(s.prendas, costosEscritos, costoDeHoy).problemas;
    if (malCosto.length > 0) {
      enfocarCosto(malCosto[0].productoId);
      return;
    }
    // ADR-0668 (A4): un costo dudoso se confirma antes de revisar precios y de abrir la confirmación de lo que cambia.
    if (frenaPorDuda(s)) return;
    const mal = problemasDePrecio(s.prendas, precios.ventas);
    if (mal.length > 0) {
      enfocarPrecio(mal[0].productoId);
      return;
    }
    const cambiosCosto = costosDeHacerAhora(s.prendas, costosEscritos, costoDeHoy).cambios;
    const cambiosVenta = cambiosDeVentaDe(s.prendas, precios.ventas);
    if (cambiosCosto.length === 0 && cambiosVenta.length === 0) {
      void guardar(s);
      return;
    }
    if (cambiosVenta.length > 0) {
      setGuardando(true);
      setError(null);
      const rechazos = await precios.validar(detalle.id, cambiosVenta, responsable.firma());
      setGuardando(false);
      if (rechazos.length > 0) {
        // El motivo quedó junto al campo de cada precio rechazado: se lleva el cursor al primero. Nada se guardó (la confirmación ni se abrió).
        enfocarPrecio(rechazos[0].productoId);
        return;
      }
    }
    setPorConfirmar({ cambios: [...cambiosCosto, ...cambiosVenta], separado: s });
  }

  /** Un cambio de precio de venta contra la base: «ok», «ajena» (la prenda todavía no es de este envío) o el motivo por el que no se pudo. */
  async function cambiarPrecio(c: CambioDePrecio & { productoId: string }, firma: Firma | null) {
    try {
      const { error: ep } = await cambiarPrecioEnRecepcion({ p_despacho_id: detalle.id, p_producto_id: c.productoId, p_precio: c.despues, p_alcance: c.alcance ?? "sede" }, firma);
      const r = resultadoDelPrecio(ep);
      if (r === "ok") {
        precios.aplicado(c.productoId, c.despues, c.alcance ?? "sede");
        aplicados.current.push(c);
      } else if (r !== "ajena") precios.rechazar(c.productoId, r.texto);
      return r;
    } catch {
      return { texto: "No hubo respuesta de la base." };
    }
  }

  /** ADR-0668 (A4): la primera prenda de lo separado cuyo costo tiene una duda sin confirmar (con las tallas que entran). */
  const prendaEnDuda = (s: Separado) => s.prendas.find((p) => dudaSinConfirmar(p.productoId, costoDe(p.productoId).valor, s));
  /** Con un costo dudoso sin confirmar no se guarda: el motivo y el cursor van a ese costo. */
  function frenaPorDuda(s: Separado): boolean {
    const enDuda = prendaEnDuda(s);
    if (!enDuda) return false;
    setError(`Confirma lo que pagaste por ${enDuda.nombre ?? enDuda.codigo ?? "la prenda"}, o corrígelo.`);
    enfocarCosto(enDuda.productoId);
    return true;
  }

  /** `montosDelAviso`: los costos que la base mostró en su aviso y la persona confirmó («Está bien, meter al stock»); viajan como montos. */
  async function guardar(s: Separado, confirmaCosto = false, montosDelAviso: readonly number[] = []) {
    if (!linea) return;
    if (!confirmaCosto && frenaPorDuda(s)) return;
    setGuardando(true);
    setError(null);
    const firma = responsable.firma();
    // El precio de venta ANTES de meter las prendas, como al cerrar el envío: el aviso de «costo fuera de lo normal» compara el costo con el
    // precio, y tiene que ver el nuevo. La base lo deja mientras la prenda sea de este envío (siga «para después»); la que se acaba de
    // identificar y todavía no lo es («ajena») se cambia justo después de meterla. Cada cambio aplicado deja de ser un cambio: un reintento
    // (el aviso de costo, un corte de red) no lo manda otra vez.
    const despuesDeMeter: (CambioDePrecio & { productoId: string })[] = [];
    for (const c of cambiosDeVentaDe(s.prendas, precios.ventas)) {
      const r = await cambiarPrecio(c, firma);
      if (r === "ajena") despuesDeMeter.push(c);
      else if (r !== "ok") {
        setGuardando(false);
        setError(avisoDePrecioRechazado(c.nombre, r.texto, "No se guardó nada."));
        return;
      }
    }
    // El costo de las prendas que se identifican ahora viaja con lo separado y entra con ellas (todo o nada, en la misma llamada).
    // Se manda todo lo escrito que esta compra no traía, también lo que «costó igual»; se confirma solo lo que cambia el costo de hoy.
    const { cambios: cambiosCosto } = costosDeHacerAhora(s.prendas, costosEscritos, costoDeHoy);
    const { costos } = costosDeHacerAhora(s.prendas, costosEscritos, costoInicial);
    const { resuelto, error: e } = await resolverPendiente(
      argsResolverPendiente({
        despachoId: detalle.id,
        linea,
        pendienteId,
        separado: s,
        costos,
        confirmaCosto: confirmaCosto || regalo,
        confirmaMontos: montosConfirmados([...Object.values(confirmados), ...montosDelAviso]),
        token,
      }),
      firma,
      preguntaDueno ? duenoId : null,
    );
    responsable.despues(e);
    if (e) {
      setGuardando(false);
      const atip = leerCostoAtipicoRecepcion(e);
      if (atip && atip.length) {
        setAtipicos({ costos: atip, separado: s });
        return;
      }
      // El mismo token en el reintento: si la respuesta se perdió pero la base guardó, devuelve lo mismo sin meter dos veces. Si la base
      // rechazó, no guardó nada y el token sigue libre.
      setError(mensajeAlGuardar(e, "guardar"));
      return;
    }
    // Lo que entró ya entró: un precio que no se pudo cambiar se dice aparte, y la prenda se arregla en Catálogo ▸ Productos.
    const fallas: { nombre: string; texto: string }[] = [];
    for (const c of despuesDeMeter) {
      const r = await cambiarPrecio(c, firma);
      if (r !== "ok") fallas.push({ nombre: c.nombre, texto: r === "ajena" ? "La prenda no quedó en este envío." : r.texto });
    }
    setGuardando(false);
    // La base dice qué costos quedaron anotados: uno que no está (la base todavía no lo acepta) no se da por hecho.
    const sinCosto = costosSinGuardar(cambiosCosto, resuelto?.conteo ?? null);
    const conCosto = cambiosCosto.filter((c) => !sinCosto.includes(c));
    const detalleDeAviso = [
      conCosto.length > 0 ? `Costo: ${listaDicha(conCosto.map((c) => `${c.nombre}, ${textoCambioDePrecio(c, sede)}`))}.` : null,
      aplicados.current.length > 0 ? `Precio de venta: ${listaDicha(aplicados.current.map((c) => `${c.nombre}, ${textoCambioDePrecio(c, sede)}`))}.` : null,
    ].filter((t): t is string => t !== null);
    avisar.exito(resuelto ? textoResuelto(resuelto) : "Listo", { detalle: detalleDeAviso.length > 0 ? detalleDeAviso.join(" ") : undefined });
    for (const f of fallas) {
      avisar.error(`No se cambió el precio de ${f.nombre}`, { detalle: `${f.texto} Las prendas sí quedaron guardadas: cambia el precio en Catálogo ▸ Productos.` });
    }
    for (const c of sinCosto) {
      avisar.error(`No se cambió el costo de ${c.nombre}`, { detalle: "La base todavía no acepta cambiar el costo desde aquí. La prenda entró al costo de su línea: corrígelo en Catálogo ▸ Productos." });
    }
    onListo();
  }

  const tallasListas = (prenda: PrendaRecepcion, variantes: VarianteSeparada[]) => {
    if (vista.tipo !== "tallas") return;
    if (item.tipo === "separar") {
      // Separando: las tallas quedan en lo separado y se guarda todo junto al final.
      setSeparado((s) => ponerTallas(s, vista.original?.productoId ?? prenda.productoId, { productoId: prenda.productoId, nombre: prenda.nombre, codigo: prenda.codigo }, variantes));
      setVista({ tipo: "separar" });
      return;
    }
    void pedirGuardar({ prendas: [{ productoId: prenda.productoId, nombre: prenda.nombre, codigo: prenda.codigo, cantidad: variantes.reduce((a, v) => a + v.cantidad, 0), variantes }], nuevas: [] });
  };

  /** La prenda de «Crear ahora» ya existe: esas nuevas pasan a ser la prenda, sin tallas todavía, y se sigue en su hoja de tallas. */
  const prendaCreada = (prenda: PrendaRecepcion) => {
    onPrendaVista(prenda);
    const desde = vista.tipo === "prenda" ? vista.desde : undefined;
    if (!desde) {
      setVista({ tipo: "tallas", prenda, original: null });
      return;
    }
    const s = prendaCreadaDeNueva(separado, desde.descripcion, prenda);
    setSeparado(s);
    setVista({ tipo: "tallas", prenda, original: s.prendas.find((p) => p.productoId === prenda.productoId) ?? null });
  };

  /** La prenda ya existe (la hoja la creó, o se eligió la que «ya existe»): si era el pendiente «por crear», queda ligado a ella (`ligarPrenda`) y se sigue. */
  const alExistir = async (prenda: PrendaRecepcion) => {
    await ligarPrenda(prenda);
    prendaCreada(prenda);
  };

  /** Pasa el «por crear» a la categoría y la marca elegidas (Felipe 2026-11-06 y 2026-11-07). Devuelve el error en palabras; `null` si quedó. */
  const pasarALinea = async (categoriaId: string, marcaId: string | null): Promise<string | null> => {
    if (item.tipo !== "crear") return null;
    const { error: e } = await cambiarLineaDePendiente(
      { p_despacho_id: detalle.id, p_pendiente_id: item.pendiente.id, p_categoria_id: categoriaId, p_marca_id: marcaId },
      responsable.firma(),
    );
    responsable.despues(e);
    return e ? mensajeAlGuardar(e, "cambiar la categoría o la marca") : null;
  };

  // La hoja que toca (las salidas tempranas de abajo), y encima la confirmación de precios si hay.
  const hojaActual = (): ReactNode => {
    if (!linea || !categoria || !marca) {
      return (
        <Modal titulo="No se encontró esa línea" onClose={cerrar} conCerrar>
          <p className="text-sm text-secundario">Recarga la pantalla: el envío cambió.</p>
        </Modal>
      );
    }

    if (atipicos) {
      return (
        <Modal titulo="Hay un costo fuera de lo normal" onClose={() => setAtipicos(null)} bloqueado={guardando} tamano="mediana">
          <AvisoCostoAtipico
            costos={atipicosPorLinea(atipicos.costos)}
            pie={
              // Si lo que se ve raro es el costo que se acaba de escribir, se dice así; si no, es el con el que se cerró la línea.
              costosDeHacerAhora(atipicos.separado.prendas, costosEscritos, costoDeHoy).cambios.length > 0
                ? "El costo que escribiste no se parece al que tiene la prenda hoy. Si está bien, confírmalo: el costo de la prenda se promedia con él."
                : "El costo con el que se cerró esta línea no se parece al de la prenda. Si está bien, confírmalo: el costo de la prenda se promedia con él."
            }
            textoCorregir="Volver"
            textoConfirmar="Está bien, meter al stock"
            textoCargando="Guardando…"
            cargando={guardando}
            listo={responsable.listo}
            motivoNoListo={responsable.motivo}
            onCorregir={() => setAtipicos(null)}
            onConfirmar={() => void guardar(atipicos.separado, true, atipicos.costos.map((c) => c.costoUnitario))}
          />
        </Modal>
      );
    }

    if (vista.tipo === "cargando") {
      return (
        <Modal titulo={item.titulo} onClose={cerrar} conCerrar>
          {error ? <Aviso tono="error">{error}</Aviso> : <p className="text-sm text-secundario">Buscando sus tallas y colores…</p>}
        </Modal>
      );
    }

    if (vista.tipo === "existe") {
      return (
        <YaExisteLaPrenda
          categoria={categoria}
          marca={marca}
          nombre={esProvisional(linea, descripcionNueva) ? null : descripcionNueva}
          cantidad={item.cantidad}
          costo={costoInicialDePrenda(linea, "", descripcionNueva)}
          precio={linea?.linea?.precioVentaSugerido ?? null}
          proveedorIds={linea?.proveedor ? [linea.proveedor.id] : []}
          comoCorregirMarca={sePuedeCambiarCategoria(item, linea) ? "Si es de esa marca, elígela arriba." : "Si la marca anotada está mal, reabre el conteo y corrígela."}
          categorias={sePuedeCambiarCategoria(item, linea) ? (catalogo?.categorias ?? []) : []}
          marcas={sePuedeCambiarCategoria(item, linea) ? (catalogo?.marcas ?? []) : []}
          responsable={responsable}
          onPasarALinea={pasarALinea}
          onUsar={async (prenda, cambio) => {
            if (!cambio) return alExistir(prenda);
            // La línea de esta hoja ya no es la suya: se liga la prenda y el padre sigue con la línea nueva.
            await ligarPrenda(prenda);
            onPrendaVista(prenda);
            onCategoriaCambiada(false);
          }}
          onCrear={(cambio) => (cambio ? onCategoriaCambiada(true) : setVista({ tipo: "prenda" }))}
          onCerrar={cerrar}
        />
      );
    }

    if (vista.tipo === "agregar") {
      const volver = (prenda: PrendaRecepcion) => setVista({ tipo: "tallas", prenda, original: vista.original, escritas: vista.escritas });
      return (
        <HojaPrendaBajoDemanda
          destino={{
            modo: "agregar",
            despachoId: detalle.id,
            despachoItemId: linea.linea?.id ?? null,
            categoriaId: categoria.id,
            marcaId: marca.id,
            marcaNombre: marca.nombre,
            descripcionOrden: null,
            precioSugerido: null,
            costoUnitario: null,
            prenda: vista.prenda,
            proveedorId: proveedorDeLaHoja(linea, nProveedores, sinAviso),
          }}
          categoria={catalogo?.categorias.find((c) => c.id === categoria.id) ?? null}
          colores={catalogo?.colores ?? []}
          vocabulario={catalogo?.vocabulario ?? null}
          responsable={responsable}
          onListo={(prenda) => {
            onPrendaVista(prenda);
            volver(prenda);
          }}
          // Al sumar a una prenda no hay otra que elegir: el nombre no cambia.
          onUsarExistente={async () => false}
          onCerrar={() => volver(vista.prenda)}
        />
      );
    }

    if (vista.tipo === "prenda") {
      const escritoAlContar = vista.desde?.descripcion ?? (item.tipo === "crear" ? item.pendiente.descripcion : null);
      return (
        <HojaPrendaBajoDemanda
          destino={{
            modo: "nueva",
            despachoId: detalle.id,
            despachoItemId: linea.linea?.id ?? null,
            categoriaId: categoria.id,
            marcaId: marca.id,
            marcaNombre: marca.nombre,
            // Lo escrito al contar ya llena la hoja. Un nombre provisional («Aretes 1») no: esta es la hoja donde se le pone el de verdad.
            nombreEscrito: esProvisional(linea, escritoAlContar) ? null : escritoAlContar,
            nota: (linea.conteo?.separado.nuevas ?? []).find((n) => n.descripcion === escritoAlContar)?.nota ?? null,
            // El nombre que anotó la compradora en la línea (ADR-0480: «Usar ese nombre»).
            descripcionOrden: linea.linea?.descripcion ?? null,
            precioSugerido: linea.linea?.precioVentaSugerido ?? null,
            rasgosDeCompra: linea.linea?.rasgos ?? [],
            precioVistoAfuera: linea.linea?.precioVistoAfuera ?? null,
            costoUnitario: linea.conteo?.costoUnitario ?? linea.linea?.costoUnitario ?? null,
            prenda: null,
            proveedorId: proveedorDeLaHoja(linea, nProveedores, sinAviso),
          }}
          categoria={catalogo?.categorias.find((c) => c.id === categoria.id) ?? null}
          colores={catalogo?.colores ?? []}
          vocabulario={catalogo?.vocabulario ?? null}
          responsable={responsable}
          // ADR-0641 act. 2026-11-11: el costo escrito junto al precio en la hoja llega puesto al campo de costo de esta prenda.
          onCostoEscrito={cambiarCosto}
          veCosto={!regalo}
          onListo={(prenda) => {
            setCreadasAqui((c) => new Set([...c, prenda.productoId]));
            void alExistir(prenda);
          }}
          anterior={anteriorDe?.(categoria.id) ?? null}
          onRecordar={onRecordar}
          onUsarExistente={async (productoId, nombre) => {
            const { prendas: halladas } = await buscarPrendasParaRecibir(categoria.id, marca.id, nombre);
            const hallada = halladas.find((p) => p.productoId === productoId);
            if (!hallada) return false;
            await alExistir(hallada);
            return true;
          }}
          onCerrar={item.tipo === "separar" ? () => setVista({ tipo: "separar" }) : cerrar}
        />
      );
    }

    if (vista.tipo === "tallas") {
      return (
        <HojaTallas
          key={vista.prenda.productoId}
          prenda={vista.prenda}
          categoria={categoria}
          marca={marca}
          colores={catalogo?.colores ?? []}
          variantes={vista.escritas ?? vista.original?.variantes ?? null}
          sugeridas={item.tipo === "separar" ? (vista.original?.cantidad ?? null) : item.cantidad}
          maximo={item.tipo === "separar" ? null : item.cantidad}
          dueno={dueno}
          textoListo={item.tipo === "separar" ? "Listo" : "Meter al stock"}
          guardando={guardando}
          error={error}
          onListo={tallasListas}
          onAbrirHoja={(modo, prenda, escritas) => setVista(modo === "agregar" && prenda ? { tipo: "agregar", prenda, original: vista.original, escritas } : { tipo: "prenda" })}
          costoYPrecio={
            item.tipo === "separar"
              ? undefined
              : {
                  campos: (prenda) => camposDeCostoYPrecio([prenda]),
                  dibujar: (prenda, guia) => <PreciosDeVenta prendas={[prenda]} entran={new Set([prenda.productoId])} guia={guia} sinNombre {...costoYPrecio} />,
                }
          }
          quitar={{ ids: quitables, onQuitar: quitarDelEnvio }}
          onCerrar={item.tipo === "separar" ? () => setVista({ tipo: "separar" }) : cerrar}
        />
      );
    }

    return (
      <SepararAhora
        item={item}
        categoria={categoria}
        marca={marca}
        separado={separado}
        guardando={guardando}
        error={error}
        onPrendaVista={onPrendaVista}
        onCrearNueva={(desde) => setVista({ tipo: "prenda", desde })}
        onSeparado={setSeparado}
        onTallas={async (p) => {
          const ya = prendas.get(p.productoId);
          const completa = ya ?? (await buscarPrendasParaRecibir(categoria.id, marca.id, p.nombre ?? "")).prendas.find((x) => x.productoId === p.productoId) ?? null;
          if (!completa) {
            setError(`No se pudieron leer las tallas y colores de ${p.nombre ?? "esa prenda"}.`);
            return;
          }
          onPrendaVista(completa);
          setVista({ tipo: "tallas", prenda: completa, original: p });
        }}
        costoYPrecio={costoYPrecio}
        camposDe={camposDeCostoYPrecio}
        dueno={dueno}
        onGuardar={() => void pedirGuardar(separado)}
        onCerrar={cerrar}
      />
    );
  };

  return (
    <>
      {hojaActual()}
      {porConfirmar && (
        <ConfirmarPrecios
          cambios={porConfirmar.cambios}
          sede={sede}
          subtitulo="Revisa lo que cambia antes de guardar."
          aviso={avisoDeConfirmarHacerAhora(porConfirmar.cambios)}
          textoConfirmar="Confirmar y guardar"
          textoCargando="Guardando…"
          cargando={guardando}
          onCancelar={() => setPorConfirmar(null)}
          onConfirmar={() => {
            const s = porConfirmar.separado;
            setPorConfirmar(null);
            void guardar(s);
          }}
        />
      )}
    </>
  );
}

/** La hoja de «Separar»: lo que quedó sin separar de una línea, dicho por prenda (con o sin tallas) y nuevas. */
function SepararAhora({
  item,
  categoria,
  marca,
  separado,
  guardando,
  error,
  onPrendaVista,
  onCrearNueva,
  onSeparado,
  onTallas,
  costoYPrecio,
  camposDe,
  onGuardar,
  dueno,
  onCerrar,
}: {
  item: ParaDespues;
  categoria: NonNullable<LineaParaContar["categoria"]>;
  marca: MarcaDeLinea;
  separado: Separado;
  guardando: boolean;
  error: string | null;
  /** Recuerda una prenda ya leída (con sus tallas y colores), para no volver a buscarla. */
  onPrendaVista: (p: PrendaRecepcion) => void;
  onCrearNueva: (nueva: { cantidad: number; descripcion: string }) => void;
  onSeparado: (s: Separado) => void;
  onTallas: (p: PrendaSeparada) => void;
  costoYPrecio: CostoYPrecioDe;
  /** Los campos de la guía de las prendas que entran. */
  camposDe: (entran: readonly PrendaSeparada[]) => CampoDeGuia[];
  onGuardar: () => void;
  dueno: { empresas: readonly EmpresaElegible[]; duenoId: string; onElegir: (id: string) => void } | null;
  onCerrar: () => void;
}) {
  const total = totalSeparado(separado);
  // Solo lo que lleva tallas entra al stock ahora; lo demás sigue pendiente y dirá su costo cuando entre.
  const entran = separado.prendas.filter((p) => (p.variantes ?? []).some((v) => v.cantidad > 0));
  const campos = [
    {
      id: "separar-algo",
      nombre: "Qué prendas son",
      requerido: true,
      hecho: total > 0 && total <= item.cantidad,
      pendiente: total > item.cantidad ? `Solo quedan ${item.cantidad}: quita ${total - item.cantidad}.` : "Di al menos una prenda.",
    },
    ...camposDe(entran),
  ];
  const guia = useGuiaCampos(campos);
  return (
    <Modal titulo={`Separar ${textoPrendas(item.cantidad)}`} subtitulo={`${item.sub}. Busca cada prenda por su nombre; lo que no esté en el catálogo, como nuevas.`} tamano="ancha" bloqueado={guardando} onClose={onCerrar}>
      {(cerrar) => (
        <form
          noValidate
         
          onSubmit={(e) => {
            e.preventDefault();
            if (guia.puedeConfirmar) onGuardar();
          }}
          className="space-y-4"
        >
          <div data-campo="separar-algo">
            <SepararPrendas
              categoria={categoria}
              marca={marca}
              separado={separado}
              tope={item.cantidad}
              enHacerAhora
              onSeparado={onSeparado}
              onTallas={onTallas}
              onPrendaVista={onPrendaVista}
              onCrearNueva={onCrearNueva}
            />
          </div>
          <PreciosDeVenta prendas={separado.prendas} entran={new Set(entran.map((p) => p.productoId))} guia={guia} {...costoYPrecio} />
          {dueno && <DuenoDeLoQueEntra {...dueno} deshabilitado={guardando} />}
          {error && <Aviso tono="error" titulo="No se pudo guardar">{error}</Aviso>}
          <div className="pie-hoja-fijo">
            <div className="space-y-3 border-t border-sand pt-3">
              <PieGuia guia={guia} listo="Lo que tiene tallas entra al stock; lo demás queda pendiente." />
              <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
                <Boton type="button" onClick={cerrar} disabled={guardando}>
                  Cancelar
                </Boton>
                <Boton type="submit" peso="primario" cargando={guardando} disabled={!!dueno && !dueno.duenoId} confirma={guia} title={guia.frase ?? (dueno && !dueno.duenoId ? "Elige de quién es la mercadería" : undefined)} className={guia.claseConfirmar}>
                  Guardar
                </Boton>
              </div>
            </div>
          </div>
        </form>
      )}
    </Modal>
  );
}
