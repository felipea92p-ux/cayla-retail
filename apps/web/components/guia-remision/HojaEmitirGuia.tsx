"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowRight, Building2, CalendarCheck, CalendarClock, Car, Scissors, Store, Truck, UserRound, Van } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Boton, CampoSelect, CampoTexto } from "@/components/ui/campos";
import { PasoCantidad } from "@/components/ui/PasoCantidad";
import { PieAcciones } from "@/components/ui/PieAcciones";
import { TituloGrupo } from "@/components/ui/TituloSeccion";
import { Volver } from "@/components/ui/Volver";
import { Aviso, AvisoNoSeDeshace } from "@/components/ui/Aviso";
import { soltarPaginaEstable } from "@/components/ui/PaginaEstable";
import { ComboResponsable } from "@/components/ComboResponsable";
import { CampoGuiado, PieGuia } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { avisar } from "@/components/ui/Avisos";
import { createClient } from "@/lib/supabase/client";
import { firmar } from "@/lib/responsable-reglas";
import { traducirError } from "@/lib/error-escritura";
import { enterNoGuarda } from "@/components/ui/enterNoGuarda";
import { BorradorDeGuia } from "@/components/guia-remision/BorradorDeGuia";
import { ResultadoDeGuia, type ResultadoDeEmitir } from "@/components/guia-remision/ResultadoDeGuia";
import { esperar } from "@/components/ui/Espera";
import { esperarASunat } from "@/lib/guia-espera-sunat";
import { TarjetasOpcion } from "@/components/guia-remision/TarjetasOpcion";
import { useResponsable, type ControlResponsable } from "@/lib/useResponsable";
import { sePuedeConfirmar, siguienteDe, type CampoDeGuia } from "@/lib/guia-campos";
import {
  diaDicho,
  errorDeEmisionDeGuia,
  esDniValido,
  esRucValido,
  fechaMaximaDeEntrega,
  fraseDeLoQueSalio,
  leerBultosEscritos,
  leerPesoEscrito,
  modalidadDeTransporte,
  nombreCortoDeEmpresa,
  nombreDelConductor,
  normalizarLicencia,
  normalizarPlaca,
  pesoSugeridoKg,
  problemaDeBultosEscritos,
  problemaDeDni,
  problemaDeLicencia,
  problemaDePesoEscrito,
  problemaDePlaca,
  transporteDeGuia,
  type Modalidad,
  type Transporte,
} from "@/lib/guias-remision-reglas";
import { armarBorrador, type PuntoDelBorrador } from "@/lib/guias-remision-borrador";
import { sugerenciasDeGuia } from "@/lib/sugerencias-guia-remision";
import type {
  CategoriaParaGuia,
  ConductorOpcion,
  EmpresaParaGuia,
  FiscalDeSede,
  SedeParaGuia,
  TransportistaOpcion,
  VehiculoOpcion,
} from "@/lib/guias-remision-lecturas";

// «Emitir guía de remisión» (ADR-0745; privada y sin traslado, ADR-0748). Una hoja ancha por pasos, con todo el ancho para los campos
// (Felipe 2026-12-17: «quitamos la vista previa de la derecha y le damos más espacio al contenido»):
//   · SIN traslado (lo que el Taller manda sin registrar): «Qué va» (de qué sede a cuál y qué categorías con cuántas prendas) → «Cómo viaja»
//     → «Revisa la guía». No mueve el stock.
//   · De un TRASLADO: de dónde sale, adónde llega y qué lleva ya lo sabe el traslado: «Cómo viaja» → «Revisa la guía».
// «Cómo viaja» elige con tarjetas con ícono: primero si va con una empresa de transporte, en un auto o una moto propios (sin placa ni
// conductor, que SUNAT no admite en un M1 o L) o en una camioneta o un camión propios (Felipe 2026-12-17: «si es un auto privado no es
// necesario que salga para seleccionar los datos»); después la empresa, o el vehículo y quien maneja lado a lado, y el día. La tarjeta
// punteada «Otro…» de cada fila da de alta lo que falta. «Revisa la guía» es el borrador: el papel con lo que va a SUNAT, para revisarlo antes de que salga («como hace SUNAT»);
// ahí se elige quién la emite y recién ahí se emite.
// Sirve igual para CORREGIR una guía que todavía no salió (el mismo número) o que SUNAT rechazó (sale con el número siguiente de la serie,
// 20261217201000), con los datos nuevos. Lo que guarda lo hace el servidor (`POST /api/lucode/guia`): reserva el número y lo transmite por
// Lucode. Si Lucode no responde, la guía queda pendiente y se dice (principio 9).
// Después de enviar, la hoja NO se cierra (Felipe 2026-12-17): espera con el loader a que SUNAT la acepte o la rechace (`esperarASunat`,
// hasta 45 s) y muestra el resultado ahí mismo, con el PDF a un toque (`ResultadoDeGuia`). La pantalla de atrás se relee al cerrarla.

export type SedeDeGuia = { id: string; nombre: string; ubigeo: string | null };

/** Una línea que ya se conoce (las prendas de un traslado), para el borrador. */
export type LineaConocida = { codigo: string | null; descripcion: string; cantidad: number };

export type ContextoDeHoja =
  | { tipo: "traslado"; transferenciaId: string; numeroTraslado: number; prendas: number; origen: SedeDeGuia; destino: SedeDeGuia; lineas?: LineaConocida[] }
  | { tipo: "suelta"; sedes: SedeParaGuia[]; categorias: CategoriaParaGuia[] };

/** Lo que el borrador necesita y la hoja no elige: la empresa y la dirección de cada sede ante SUNAT. Sin ellas, el borrador dice «—». */
export type PapelDeGuia = { empresa: EmpresaParaGuia | null; fiscales: FiscalDeSede[] };

export type InicialDeGuia = {
  guiaId: string;
  numero: string;
  modalidad: Modalidad;
  /** Privada en un auto o una moto (sin placa ni conductor, o con los de antes de 20261217224000). */
  autoOMoto?: boolean;
  transportistaRuc: string | null;
  placa: string | null;
  conductorDocumento: string | null;
  fechaEntrega: string;
  pesoKg: number;
  bultos: number;
  observaciones: string | null;
  origenId?: string;
  destinoId?: string;
  lineas?: { categoriaId: string; cantidad: number }[];
  /** SUNAT la rechazó, o se dio de baja: la guía nueva sale con el número siguiente de la serie (20261217201000, 20261217224000). */
  rechazada?: boolean;
  /** Se dio de baja: no se corrige, se reemplaza por otra (cambia el título y el botón). */
  dadaDeBaja?: boolean;
};

/** Lo que respondió el servidor al emitir: para que quien abrió la hoja muestre la guía (o lleve a ella). */
export type GuiaEmitida = { guiaId: string; numero: string; estado: string; pdfUrl: string | null; entorno: string | null };

/** Una línea de una guía sin traslado. La cantidad, tal como se escribió (lo que no es una cifra no se borra en silencio: se dice). */
type Linea = { clave: number; categoriaId: string; cantidad: string };

/** Los pasos de la hoja. */
type Fase = "que" | "como" | "revisa";
const TITULO_DE_FASE: Record<Fase, string> = { que: "Qué va", como: "Cómo viaja", revisa: "Revisa la guía" };

/** La cantidad de una línea: un entero de 1 a 99999, o null. */
const cantidadDe = (texto: string): number | null => (/^\d{1,5}$/.test(texto.trim()) && Number(texto) >= 1 ? Number(texto) : null);

const OPCIONES_TRANSPORTE: { valor: Transporte; titulo: string; linea: string; icono: React.ReactNode }[] = [
  { valor: "publico", titulo: "Empresa de transporte", linea: "Marvisur u otra", icono: <Truck aria-hidden className="h-5 w-5" /> },
  { valor: "auto", titulo: "Auto o moto propio", linea: "Sin placa ni conductor", icono: <Car aria-hidden className="h-5 w-5" /> },
  { valor: "carga", titulo: "Camioneta o camión", linea: "Con placa y conductor", icono: <Van aria-hidden className="h-5 w-5" /> },
];

/** La tarjeta de una sede: el taller con sus tijeras, una tienda con su tienda. */
const tarjetaDeSede = (s: SedeParaGuia) => ({
  valor: s.ubicacion_id,
  titulo: s.nombre,
  icono: s.tipo === "taller" ? <Scissors aria-hidden className="h-5 w-5" /> : <Store aria-hidden className="h-5 w-5" />,
});

export function HojaEmitirGuia({
  contexto,
  hoy,
  transportistas,
  vehiculos,
  conductores,
  papel,
  inicial,
  alCambiar,
  alEmitir,
  onClose,
}: {
  contexto: ContextoDeHoja;
  /** El día de hoy en Lima (`AAAA-MM-DD`). */
  hoy: string;
  transportistas: TransportistaOpcion[];
  vehiculos: VehiculoOpcion[];
  conductores: ConductorOpcion[];
  /** La empresa y la dirección de cada sede, para el borrador. */
  papel?: PapelDeGuia;
  /** Lo de la guía que se corrige; sin él, una guía nueva. */
  inicial?: InicialDeGuia;
  /** La guía cambió: la pantalla se vuelve a leer y sale el aviso (la hoja ya estará cerrada). */
  alCambiar: (aviso: () => void) => void;
  /** La guía salió (o quedó guardada): quien abrió la hoja la muestra o lleva a ella. */
  alEmitir?: (g: GuiaEmitida) => void;
  onClose: () => void;
}) {
  const responsable = useResponsable();
  const suelta = contexto.tipo === "suelta";
  const corrige = Boolean(inicial);

  // ---- Qué va (solo sin traslado) ----
  const sedesQueEnvian = suelta ? contexto.sedes.filter((s) => s.puede_enviar && s.serie) : [];
  const [origenId, setOrigenId] = useState(inicial?.origenId ?? (sedesQueEnvian.length === 1 ? sedesQueEnvian[0].ubicacion_id : ""));
  const [destinoId, setDestinoId] = useState(inicial?.destinoId ?? "");
  const [lineas, setLineas] = useState<Linea[]>(() =>
    (inicial?.lineas ?? [{ categoriaId: "", cantidad: 1 }]).map((l, i) => ({ clave: i, categoriaId: l.categoriaId, cantidad: String(l.cantidad) })),
  );
  const sedeDe = (id: string) => (suelta ? contexto.sedes.find((s) => s.ubicacion_id === id) : undefined);
  const destinos = suelta ? contexto.sedes.filter((s) => s.ubicacion_id !== origenId) : [];
  const lineasListas = lineas.flatMap((l) => {
    const n = cantidadDe(l.cantidad);
    return l.categoriaId && n !== null ? [{ clave: l.clave, categoriaId: l.categoriaId, cantidad: n }] : [];
  });
  const prendas = suelta ? lineasListas.reduce((acc, l) => acc + l.cantidad, 0) : contexto.prendas;
  const sedeOrigen = sedeDe(origenId);
  const sedeDestino = destinoId !== origenId ? sedeDe(destinoId) : undefined;
  const origen: SedeDeGuia | null = suelta
    ? sedeOrigen
      ? { id: sedeOrigen.ubicacion_id, nombre: sedeOrigen.nombre, ubigeo: sedeOrigen.ubigeo }
      : null
    : contexto.origen;
  const destino: SedeDeGuia | null = suelta
    ? sedeDestino
      ? { id: sedeDestino.ubicacion_id, nombre: sedeDestino.nombre, ubigeo: sedeDestino.ubigeo }
      : null
    : contexto.destino;
  // Una guía sin traslado que se corrige no vuelve a «Qué va»: su sede de salida es la de su serie.
  const pasos: Fase[] = suelta && !corrige ? ["que", "como", "revisa"] : ["como", "revisa"];
  const [fase, setFase] = useState<Fase>(pasos[0]);

  // ---- Cómo viaja ----
  const [listaEmpresas, setListaEmpresas] = useState(transportistas);
  const [listaVehiculos, setListaVehiculos] = useState(vehiculos);
  const [listaConductores, setListaConductores] = useState(conductores);
  // Puro y barato: el compilador de React ya lo recuerda entre pintadas (un `useMemo` a mano no se podía conservar).
  const sugerencias = sugerenciasDeGuia({
    prendas,
    hoy,
    transportistas: listaEmpresas,
    vehiculos: listaVehiculos,
    conductores: listaConductores,
    ubigeoOrigen: origen?.ubigeo,
    ubigeoDestino: destino?.ubigeo,
  });
  // Lo que la persona elige manda; mientras no elija, sigue a lo que se propone (cambia con las sedes y las prendas).
  const [transporteElegido, setTransporte] = useState<Transporte | null>(
    inicial ? transporteDeGuia({ modalidad: inicial.modalidad, autoOMoto: Boolean(inicial.autoOMoto) }) : null,
  );
  const transporte = transporteElegido ?? sugerencias.transporte;
  const modalidad = modalidadDeTransporte(transporte);
  const privado = modalidad === "02";
  const autoOMoto = transporte === "auto";
  const conVehiculo = transporte === "carga";
  const [rucElegido, setRuc] = useState<string | null>(inicial?.transportistaRuc ?? null);
  const ruc = rucElegido ?? sugerencias.transportistaRuc;
  const [placaElegida, setPlaca] = useState<string | null>(inicial?.placa ?? null);
  const placa = placaElegida ?? sugerencias.placa;
  const [conductorElegido, setConductor] = useState<string | null>(inicial?.conductorDocumento ?? null);
  const conductor = conductorElegido ?? sugerencias.conductorDocumento;
  const [agregando, setAgregando] = useState<"empresa" | "vehiculo" | "conductor" | null>(null);
  const alternar = (que: "empresa" | "vehiculo" | "conductor") => setAgregando((a) => (a === que ? null : que));
  const [fecha, setFecha] = useState(inicial?.fechaEntrega ?? sugerencias.fechaEntrega);
  const [pesoEscrito, setPeso] = useState<string | null>(inicial ? String(inicial.pesoKg) : null);
  const peso = pesoEscrito ?? String(pesoSugeridoKg(prendas));
  const [bultos, setBultos] = useState(String(inicial?.bultos ?? sugerencias.bultos));
  const [nota, setNota] = useState(inicial?.observaciones ?? "");
  const [enviando, setEnviando] = useState(false);
  // Un solo envío a la vez (tres clics en el mismo instante salían tres veces, /chaos 2026-12-16), y la clave de esta hoja: si el pedido de
  // una guía sin traslado llega dos veces, la base devuelve la misma guía.
  const enVuelo = useRef(false);
  const [clave] = useState(() => crypto.randomUUID());
  const [errorHoja, setErrorHoja] = useState<string | null>(null);
  // SUNAT todavía no contesta: la hoja sigue esperando. Y lo que contestó, que la hoja muestra antes de cerrarse.
  const [esperandoSunat, setEsperandoSunat] = useState(false);
  const [resultado, setResultado] = useState<ResultadoDeEmitir | null>(null);

  // Lo escrito se lee tal cual: lo que no es un número no se «arregla» en silencio (un «-5» no pasa a ser 5), se dice.
  const pesoNumero = leerPesoEscrito(peso) ?? Number.NaN;
  const bultosNumero = leerBultosEscritos(bultos) ?? Number.NaN;
  const malPeso = problemaDePesoEscrito(peso);
  const malBultos = problemaDeBultosEscritos(bultos);
  const entrada = { modalidad, autoOMoto, fechaEntrega: fecha, hoy, pesoKg: pesoNumero, bultos: bultosNumero, rucTransportista: ruc, placa, conductorDocumento: conductor };
  const problema = errorDeEmisionDeGuia(entrada);
  const sinFecha = errorDeEmisionDeGuia({ ...entrada, pesoKg: 1, bultos: 1, rucTransportista: "20000000000", placa: "ABC123", conductorDocumento: "1" }) !== null;

  // La guía mira lo MISMO que frena la base: cada campo está hecho cuando su parte de la validación no dice nada.
  const camposQue: CampoDeGuia[] = [
    { id: "origen", nombre: "De dónde sale", requerido: true, hecho: Boolean(origen), pendiente: "Elige la sede que envía la caja." },
    { id: "destino", nombre: "A dónde llega", requerido: true, hecho: Boolean(destino), pendiente: "Elige la sede que la recibe." },
    {
      id: "lineas",
      nombre: "Qué va",
      requerido: true,
      hecho: lineasListas.length > 0 && lineasListas.length === lineas.length,
      pendiente: "Elige la categoría de cada línea y cuántas prendas van.",
    },
  ];
  const camposComo: CampoDeGuia[] = [
    ...(conVehiculo
      ? [
          { id: "vehiculo", nombre: "En qué vehículo", requerido: true, hecho: Boolean(normalizarPlaca(placa)), pendiente: "Elige el vehículo en que va la caja." },
          { id: "conductor", nombre: "Quién maneja", requerido: true, hecho: Boolean(conductor), pendiente: "Elige quién maneja." },
        ]
      : privado
        ? []
        : [{ id: "transportista", nombre: "Quién la lleva", requerido: true, hecho: esRucValido(ruc), pendiente: "Elige la empresa que lleva la caja." }]),
    { id: "fecha", nombre: privado ? "Cuándo sale" : "Cuándo se entrega", requerido: true, hecho: !sinFecha, pendiente: "Elige el día: hoy o mañana." },
    { id: "peso", nombre: "Peso", requerido: true, hecho: Number.isFinite(pesoNumero), pendiente: "Escribe cuánto pesa la caja en kilos." },
    { id: "bultos", nombre: "Bultos", requerido: true, hecho: Number.isFinite(bultosNumero), pendiente: "Escribe cuántos bultos van." },
  ];
  const camposRevisa: CampoDeGuia[] = [
    { id: "responsable", nombre: "Quién la emite", requerido: true, hecho: responsable.listo, pendiente: responsable.motivo ?? "Elige quién hace esta operación." },
  ];
  const guia = useGuiaCampos(fase === "que" ? camposQue : fase === "como" ? camposComo : camposRevisa);

  // Pasar de paso es otra vista, no un bloque que se encogió (ADR-0185).
  useLayoutEffect(() => {
    soltarPaginaEstable();
  }, [fase, resultado]);

  // Al pasar de paso, la hoja vuelve arriba (en el teléfono se quedaba a media altura) y la luz lleva al primer dato que falta. Si no falta
  // ninguno, queda arriba y el botón ya dice que se puede (Felipe 2026-12-16: «que el usuario sepa qué es lo que le sigue para llenar»).
  const formulario = useRef<HTMLFormElement>(null);
  const recienPasada = useRef(false);
  const queSigue = fase === "como" ? (siguienteDe(camposComo)?.id ?? null) : fase === "revisa" ? (siguienteDe(camposRevisa)?.id ?? null) : null;
  useEffect(() => {
    if (fase === "que" || !recienPasada.current) return;
    recienPasada.current = false;
    formulario.current?.scrollIntoView({ block: "start" });
    if (!queSigue || fase === "revisa") return;
    const llevar = window.setTimeout(() => guia.ir(queSigue), 160);
    return () => window.clearTimeout(llevar);
  }, [fase, queSigue, guia]);

  function siguiente() {
    if (!guia.revisar() || !sePuedeConfirmar(guia.campos)) return;
    // Al borrador solo se llega con una guía que la base aceptaría (la fecha, el peso, el transporte): lo que falla se dice aquí, junto a
    // lo que se corrige, no en el último paso.
    if (fase === "como" && problema) {
      setErrorHoja(problema);
      return;
    }
    setErrorHoja(null);
    recienPasada.current = true;
    setFase(fase === "que" ? "como" : "revisa");
  }

  function volver() {
    setErrorHoja(null);
    setFase(fase === "revisa" ? "como" : "que");
  }

  /** Pregunta a SUNAT cada pocos segundos, con el loader a la vista, hasta que conteste o llegue el tope (entonces, `null`). */
  async function preguntarHastaQueConteste(guiaId: string) {
    setEsperandoSunat(true);
    const mensaje = { etiqueta: "SUNAT", titulo: "Esperando la respuesta de SUNAT" };
    // El loader suelta solo a los 30 s: se renueva en cada pregunta, tomando el nuevo antes de soltar el anterior, para que no parpadee.
    let soltar = esperar(mensaje);
    try {
      return await esperarASunat(async () => {
        const nuevo = esperar(mensaje);
        soltar();
        soltar = nuevo;
        try {
          const r = await fetch("/api/lucode/guia/consultar", {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-espera": "no" },
            body: JSON.stringify({ guia_id: guiaId }),
          });
          if (!r.ok) return null;
          return (await r.json()) as { estado?: string; pdfUrl?: string | null; entorno?: string | null; motivoRechazo?: string | null };
        } catch {
          // relleno-a-proposito: sin conexión no es una respuesta de SUNAT; se vuelve a preguntar hasta el tope
          return null;
        }
      });
    } finally {
      soltar();
    }
  }

  /** La hoja se cerró: si la guía salió, la pantalla de atrás se relee y quien abrió la hoja la muestra o lleva a ella. */
  function alCerrar() {
    if (resultado) {
      alCambiar(() => {});
      alEmitir?.(resultado);
    }
    onClose();
  }

  async function emitir(e: React.FormEvent, cerrar: () => void) {
    e.preventDefault();
    setErrorHoja(null);
    if (fase !== "revisa") return siguiente();
    // `revisar` dice, bajo cada campo, lo que falta, y lleva al primero (ADR-0611, mejora 1).
    if (!guia.revisar() || !sePuedeConfirmar(guia.campos) || problema) {
      if (problema && sePuedeConfirmar(guia.campos)) setErrorHoja(problema);
      return;
    }
    if (enVuelo.current) return;
    enVuelo.current = true;
    setEnviando(true);
    let r: Response;
    try {
      r = await fetch("/api/lucode/guia", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...responsable.encabezados() },
        body: JSON.stringify({
          ...(inicial ? { guia_id: inicial.guiaId } : contexto.tipo === "traslado" ? { transferencia_id: contexto.transferenciaId } : {}),
          ...(suelta
            ? { ubicacion_origen_id: origenId, ubicacion_destino_id: destinoId, lineas: lineasListas.map((l) => ({ categoria_id: l.categoriaId, cantidad: l.cantidad })) }
            : {}),
          modalidad,
          transportista_ruc: privado ? undefined : ruc,
          auto_o_moto: autoOMoto || undefined,
          placa: conVehiculo ? placa : undefined,
          conductor_documento: conVehiculo ? conductor : undefined,
          fecha_entrega: fecha,
          peso_kg: pesoNumero,
          bultos: bultosNumero,
          observaciones: nota.trim() || null,
          ...(suelta && !inicial ? { clave } : {}),
        }),
      });
    } catch {
      enVuelo.current = false;
      setEnviando(false);
      setErrorHoja("No hay conexión. La guía no se emitió: intenta de nuevo cuando vuelva.");
      return;
    }
    type Cuerpo = {
      guiaId?: string;
      estado?: string;
      numero?: string;
      pdfUrl?: string | null;
      entorno?: string | null;
      motivoRechazo?: string | null;
      error?: string;
      pista?: string | null;
      salioCon?: { pesoKg: number; bultos: number };
    };
    let cuerpo = (await r.json().catch(() => ({}))) as Cuerpo;
    // Lucode la recibió y SUNAT todavía no contesta: la hoja sigue cargando y pregunta sola hasta que la acepte o la rechace. Si el tope
    // llega antes, queda «enviada» y se dice. Preguntar no envía nada: no hay riesgo de que salga dos veces.
    if (r.ok && !cuerpo.salioCon && cuerpo.estado === "enviado" && cuerpo.guiaId) {
      const contesto = await preguntarHastaQueConteste(cuerpo.guiaId);
      if (contesto) cuerpo = { ...cuerpo, ...contesto };
    }
    enVuelo.current = false;
    setEnviando(false);
    setEsperandoSunat(false);
    // Un rechazo por el responsable (no está de turno…) relee la lista del combo; lo demás no lo toca.
    responsable.despues(r.status === 403 ? { message: cuerpo.error ?? null, hint: cuerpo.pista ?? null } : null);
    // La guía cambió si salió (200) o quedó guardada sin salir (502): se cierra para verla en su lugar. Un error de datos no la toca.
    if (r.ok) {
      const salioCon = cuerpo.salioCon;
      const emitida = cuerpo.guiaId
        ? { guiaId: cuerpo.guiaId, numero: cuerpo.numero ?? "", estado: cuerpo.estado ?? "pendiente", pdfUrl: cuerpo.pdfUrl ?? null, entorno: cuerpo.entorno ?? null }
        : null;
      // Lo normal: la hoja se queda y muestra lo que contestó SUNAT, con su PDF. La pantalla de atrás se entera al cerrarla (`alCerrar`).
      if (emitida && !salioCon) {
        setResultado({ ...emitida, motivoRechazo: cuerpo.motivoRechazo ?? null });
        return;
      }
      // La guía ya había salido con otros datos (otra persona, otra pestaña): lo escrito aquí NO se aplicó y se dice con qué salió.
      alCambiar(() => {
        if (salioCon) avisar.aviso(`La guía ${cuerpo.numero} ya había salido`, { detalle: `Salió con ${fraseDeLoQueSalio(salioCon)}, no con lo que escribiste.` });
      });
      if (emitida && alEmitir) alEmitir(emitida);
      cerrar();
      return;
    }
    if (r.status === 502) {
      alCambiar(() => avisar.aviso("La guía quedó guardada, pero no salió a SUNAT", { detalle: `${cuerpo.error ?? "Lucode no respondió."} Puedes volver a enviarla.` }));
      cerrar();
      return;
    }
    setErrorHoja(cuerpo.error ?? "No se pudo emitir la guía.");
  }

  const manana = fechaMaximaDeEntrega(hoy);
  const opcionesFecha = [
    { valor: hoy, titulo: "Hoy", linea: diaDicho(hoy), icono: <CalendarCheck aria-hidden className="h-5 w-5" /> },
    { valor: manana, titulo: "Mañana", linea: diaDicho(manana), icono: <CalendarClock aria-hidden className="h-5 w-5" /> },
  ];
  const opcionesEmpresas = listaEmpresas.map((t) => ({
    valor: t.ruc,
    titulo: nombreCortoDeEmpresa(t.razon_social),
    completo: t.razon_social,
    linea: `RUC ${t.ruc}`,
    icono: <Building2 aria-hidden className="h-5 w-5" />,
  }));
  // Solo los de carga: un auto o una moto no se eligen por su placa (la guía no la lleva).
  const opcionesVehiculos = listaVehiculos
    .filter((v) => !v.categoria_m1_l)
    .map((v) => ({ valor: v.placa, titulo: v.placa, linea: v.descripcion ?? undefined, icono: <Van aria-hidden className="h-5 w-5" /> }));
  const opcionesConductores = listaConductores.map((c) => ({
    valor: c.numero_documento,
    titulo: nombreDelConductor(c),
    linea: `DNI ${c.numero_documento}`,
    icono: <UserRound aria-hidden className="h-5 w-5" />,
  }));
  const opcionesCategorias = suelta ? contexto.categorias.map((c) => ({ valor: c.id, texto: c.nombre })) : [];
  const empresa = listaEmpresas.find((t) => t.ruc === ruc);
  const vehiculo = listaVehiculos.find((v) => v.placa === normalizarPlaca(placa));
  const quienManeja = listaConductores.find((c) => c.numero_documento === conductor);
  const cambiarLinea = (clave: number, cambio: Partial<Linea>) => setLineas((ls) => ls.map((x) => (x.clave === clave ? { ...x, ...cambio } : x)));

  // El borrador: lo mismo que se va a mandar, dicho como el papel de SUNAT.
  const puntoDe = (s: SedeDeGuia | null): PuntoDelBorrador => {
    const f = papel?.fiscales.find((x) => x.ubicacion_id === s?.id);
    return { sede: s?.nombre ?? null, direccion: f?.direccion ?? null, ubigeo: f?.ubigeo ?? s?.ubigeo ?? null, codigo: f?.codigo_establecimiento ?? null };
  };
  const borrador = armarBorrador({
    numero: inicial && !inicial.rechazada ? inicial.numero : null,
    hoy,
    modalidad,
    fecha: sinFecha ? null : fecha,
    empresa: papel?.empresa ?? null,
    partida: puntoDe(origen),
    llegada: puntoDe(destino),
    transportista: !privado && empresa ? { ruc: empresa.ruc, razon_social: empresa.razon_social } : null,
    vehiculo: conVehiculo && vehiculo ? { placa: vehiculo.placa, categoria_m1_l: vehiculo.categoria_m1_l } : null,
    autoOMoto,
    conductor: conVehiculo && quienManeja ? quienManeja : null,
    lineas: suelta
      ? lineasListas.map((l) => {
          const c = contexto.categorias.find((x) => x.id === l.categoriaId);
          return { codigo: c?.prefijo ?? null, descripcion: c?.nombre ?? "", cantidad: l.cantidad };
        })
      : (contexto.lineas ?? null),
    prendas,
    traslado: contexto.tipo === "traslado" ? contexto.numeroTraslado : null,
    pesoKg: Number.isFinite(pesoNumero) ? pesoNumero : null,
    bultos: Number.isFinite(bultosNumero) ? bultosNumero : null,
    nota,
  });

  const subtitulo =
    contexto.tipo === "traslado"
      ? `Traslado ${contexto.numeroTraslado}, ${prendas} ${prendas === 1 ? "prenda" : "prendas"}.`
      : "Sin traslado: no mueve el stock.";
  const paso = pasos.indexOf(fase) + 1;
  const puedeVolver = paso > 1;

  return (
    <Modal
      titulo={
        resultado
          ? `Guía ${resultado.numero}`
          : inicial?.dadaDeBaja
            ? `Reemplazar la guía ${inicial.numero}`
            : corrige
              ? `Corregir la guía ${inicial?.numero ?? ""}`.trim()
              : "Emitir guía de remisión"
      }
      subtitulo={resultado ? undefined : subtitulo}
      onClose={alCerrar}
      variante="hoja"
      tamano="ancha"
      bloqueado={enviando}
    >
      {(cerrar) =>
        resultado ? (
          <ResultadoDeGuia resultado={resultado} cerrar={cerrar} />
        ) : (
        <form ref={formulario} onSubmit={(e) => void emitir(e, cerrar)} onKeyDown={enterNoGuarda} className="scroll-mt-4 space-y-6">
          <TituloGrupo paso={paso}>{TITULO_DE_FASE[fase]}</TituloGrupo>

          {fase === "que" && suelta && (
            <>
              <CampoGuiado id="origen" guia={guia} titulo="De dónde sale">
                <div data-guia="guia-remision.origen">
                  {sedesQueEnvian.length > 0 ? (
                    <TarjetasOpcion
                      etiqueta="De dónde sale"
                      valor={origenId}
                      onValor={(id) => {
                        setOrigenId(id);
                        if (id === destinoId) setDestinoId("");
                      }}
                      opciones={sedesQueEnvian.map(tarjetaDeSede)}
                      deshabilitado={enviando}
                    />
                  ) : (
                    <Aviso tono="atencion" chico>
                      Ninguna sede tuya tiene serie de guías. Pídele a un líder que la cargue.
                    </Aviso>
                  )}
                </div>
              </CampoGuiado>
              <CampoGuiado id="destino" guia={guia} titulo="A dónde llega">
                <div data-guia="guia-remision.destino">
                  <TarjetasOpcion
                    etiqueta="A dónde llega"
                    valor={destino ? destinoId : ""}
                    onValor={setDestinoId}
                    opciones={destinos.map(tarjetaDeSede)}
                    deshabilitado={enviando}
                  />
                </div>
              </CampoGuiado>
              <CampoGuiado id="lineas" guia={guia} titulo="Qué va">
                <div className="space-y-3" data-guia="guia-remision.lineas">
                  {lineas.map((l, i) => {
                    const nombre = opcionesCategorias.find((o) => o.valor === l.categoriaId)?.texto ?? `la línea ${i + 1}`;
                    const n = cantidadDe(l.cantidad);
                    return (
                      <div key={l.clave} className="grid grid-cols-[auto_minmax(0,1fr)] items-end gap-x-3 gap-y-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
                        <div className="col-span-2 sm:col-span-1">
                          <CampoSelect
                            etiqueta={i === 0 ? "Categoría" : `Categoría ${i + 1}`}
                            valor={l.categoriaId}
                            onValor={(v) => cambiarLinea(l.clave, { categoriaId: v })}
                            opciones={opcionesCategorias}
                            marcador="Elegir"
                            deshabilitado={enviando}
                            sinPie
                          />
                        </div>
                        <PasoCantidad
                          menos={{ onClick: () => cambiarLinea(l.clave, { cantidad: String(Math.max(1, (n ?? 2) - 1)) }), deshabilitado: (n ?? 1) <= 1 || enviando }}
                          mas={{ onClick: () => cambiarLinea(l.clave, { cantidad: String(Math.min(99999, (n ?? 0) + 1)) }), deshabilitado: enviando }}
                          tono={n === null && l.cantidad.trim() !== "" ? "error" : undefined}
                          // sugerir-fijo: el formato de una cantidad no depende de la categoría elegida
                          title={n === null && l.cantidad.trim() !== "" ? "Escribe la cantidad con un número entero, por ejemplo 12" : undefined}
                          campo={{
                            value: l.cantidad,
                            inputMode: "numeric",
                            maxLength: 5,
                            "aria-label": `Cuántas prendas de ${nombre}`,
                            onChange: (e) => cambiarLinea(l.clave, { cantidad: e.target.value }),
                          }}
                        />
                        {lineas.length > 1 ? (
                          <button
                            type="button"
                            className="btn-cayla btn-enlace mb-2.5 justify-self-start"
                            onClick={() => setLineas((ls) => ls.filter((x) => x.clave !== l.clave))}
                            aria-label={`Quitar ${nombre}`}
                          >
                            Quitar
                          </button>
                        ) : (
                          <span aria-hidden />
                        )}
                      </div>
                    );
                  })}
                  <button
                    type="button"
                    className="btn-cayla btn-sutil btn-chico"
                    disabled={enviando || lineas.length >= 50}
                    onClick={() => setLineas((ls) => [...ls, { clave: Math.max(0, ...ls.map((x) => x.clave)) + 1, categoriaId: "", cantidad: "1" }])}
                  >
                    Agregar otra categoría
                  </button>
                </div>
              </CampoGuiado>
            </>
          )}

          {fase === "como" && (
            <>
              <div className="space-y-2" data-guia="guia-remision.como">
                <p className="campo-etiqueta">Cómo viaja la caja</p>
                <TarjetasOpcion
                  etiqueta="Cómo viaja la caja"
                  ancho="ancho"
                  valor={transporte}
                  onValor={(t) => {
                    setTransporte(t === "auto" || t === "carga" ? t : "publico");
                    setAgregando(null);
                  }}
                  opciones={OPCIONES_TRANSPORTE}
                  deshabilitado={enviando}
                />
              </div>

              {transporte === "publico" && (
                <CampoGuiado id="transportista" guia={guia} titulo="Quién la lleva">
                  <div className="space-y-3" data-guia="guia-remision.transportista">
                    <TarjetasOpcion
                      etiqueta="Empresa de transporte"
                      ancho="ancho"
                      valor={esRucValido(ruc) ? ruc : ""}
                      onValor={(v) => {
                        setRuc(v);
                        setAgregando(null);
                      }}
                      opciones={opcionesEmpresas}
                      deshabilitado={enviando}
                      agregar={{
                        titulo: opcionesEmpresas.length === 0 ? "Agregar empresa" : "Otra empresa",
                        linea: "Con su RUC",
                        abierto: agregando === "empresa",
                        onClick: () => alternar("empresa"),
                      }}
                    />
                    {agregando === "empresa" && (
                      <AgregarEmpresa
                        responsable={responsable}
                        deshabilitado={enviando}
                        onCancelar={() => setAgregando(null)}
                        onGuardada={(t) => {
                          setListaEmpresas((l) => (l.some((x) => x.ruc === t.ruc) ? l : [...l, t]));
                          setRuc(t.ruc);
                          setAgregando(null);
                        }}
                      />
                    )}
                  </div>
                </CampoGuiado>
              )}

              {conVehiculo && (
                <>
                  {/* Lado a lado: cada uno tiene una o dos tarjetas, y una sola columna dejaba la mitad derecha vacía (Felipe 2026-12-17). */}
                  <div className="grid gap-5 md:grid-cols-2 md:gap-4">
                    <CampoGuiado id="vehiculo" guia={guia} titulo="En qué vehículo">
                      <div data-guia="guia-remision.vehiculo">
                        <TarjetasOpcion
                          etiqueta="En qué vehículo"
                          ancho="medio"
                          valor={normalizarPlaca(placa)}
                          onValor={(v) => {
                            setPlaca(v);
                            setAgregando(null);
                          }}
                          opciones={opcionesVehiculos}
                          deshabilitado={enviando}
                          agregar={{
                            titulo: opcionesVehiculos.length === 0 ? "Agregar vehículo" : "Otro vehículo",
                            linea: "Con su placa",
                            abierto: agregando === "vehiculo",
                            onClick: () => alternar("vehiculo"),
                          }}
                        />
                      </div>
                    </CampoGuiado>
                    <CampoGuiado id="conductor" guia={guia} titulo="Quién maneja">
                      <div data-guia="guia-remision.conductor">
                        <TarjetasOpcion
                          etiqueta="Quién maneja"
                          ancho="medio"
                          valor={conductor}
                          onValor={(v) => {
                            setConductor(v);
                            setAgregando(null);
                          }}
                          opciones={opcionesConductores}
                          deshabilitado={enviando}
                          agregar={{
                            titulo: opcionesConductores.length === 0 ? "Agregar quien maneja" : "Otra persona",
                            linea: "Con su DNI",
                            abierto: agregando === "conductor",
                            onClick: () => alternar("conductor"),
                          }}
                        />
                      </div>
                    </CampoGuiado>
                  </div>
                  {/* El alta va debajo de las dos columnas, a todo el ancho: en media columna el DNI y la licencia no cabían lado a lado. */}
                  {agregando === "vehiculo" && (
                    <AgregarVehiculo
                      responsable={responsable}
                      deshabilitado={enviando}
                      onCancelar={() => setAgregando(null)}
                      onGuardado={(v) => {
                        setListaVehiculos((l) => (l.some((x) => x.placa === v.placa) ? l : [...l, v]));
                        setPlaca(v.placa);
                        setAgregando(null);
                      }}
                    />
                  )}
                  {agregando === "conductor" && (
                    <AgregarConductor
                      responsable={responsable}
                      deshabilitado={enviando}
                      onCancelar={() => setAgregando(null)}
                      onGuardado={(c) => {
                        setListaConductores((l) => (l.some((x) => x.numero_documento === c.numero_documento) ? l : [...l, c]));
                        setConductor(c.numero_documento);
                        setAgregando(null);
                      }}
                    />
                  )}
                </>
              )}

              <div className="grid gap-5 md:grid-cols-2 md:gap-4">
                <CampoGuiado id="fecha" guia={guia} titulo={privado ? "Cuándo sale" : "Cuándo se entrega"}>
                  <div data-guia="guia-remision.fecha">
                    <TarjetasOpcion
                      etiqueta={privado ? "Día en que sale la caja" : "Día en que le entregas la caja"}
                      ancho="medio"
                      valor={fecha}
                      onValor={setFecha}
                      opciones={opcionesFecha}
                      deshabilitado={enviando}
                    />
                  </div>
                </CampoGuiado>
                <div className="grid grid-cols-2 gap-3 md:self-end">
                  <CampoGuiado id="peso" guia={guia}>
                    <div data-guia="guia-remision.peso">
                      <CampoTexto
                        etiqueta={guia.etiqueta("peso", "Peso en kilos")}
                        inputMode="decimal"
                        autoComplete="off"
                        maxLength={10}
                        value={peso}
                        onChange={(e) => setPeso(e.target.value)}
                        pie={malPeso ?? `Propuesto: ${pesoSugeridoKg(prendas)} kg.`}
                        tono={malPeso ? "error" : "neutro"}
                        disabled={enviando}
                      />
                    </div>
                  </CampoGuiado>
                  <CampoGuiado id="bultos" guia={guia}>
                    <div data-guia="guia-remision.bultos">
                      <CampoTexto
                        etiqueta={guia.etiqueta("bultos", "Bultos")}
                        inputMode="numeric"
                        autoComplete="off"
                        maxLength={6}
                        value={bultos}
                        onChange={(e) => setBultos(e.target.value)}
                        pie={malBultos ?? "Cajas o bolsas."}
                        tono={malBultos ? "error" : "neutro"}
                        disabled={enviando}
                      />
                    </div>
                  </CampoGuiado>
                </div>
              </div>

              <CampoTexto etiqueta="Nota para la guía (opcional)" autoComplete="off" maxLength={250} value={nota} onChange={(e) => setNota(e.target.value)} disabled={enviando} />
            </>
          )}

          {fase === "revisa" && (
            <>
              <BorradorDeGuia borrador={borrador} />
              <CampoGuiado id="responsable" guia={guia}>
                <div data-guia="guia-remision.responsable">
                  <ComboResponsable control={responsable} deshabilitado={enviando} />
                </div>
              </CampoGuiado>
            </>
          )}

          {errorHoja && (
            <Aviso tono="error" enfocable>
              {errorHoja}
            </Aviso>
          )}
          {/* Lo que llega a SUNAT no se deshace: se dice sobre los botones, como toda acción que no vuelve (ADR-0358, «Lo peligroso»). */}
          {fase === "revisa" && <AvisoNoSeDeshace />}

          {/* Una sola fila (Felipe 2026-12-17: «lo de "Listo" puede ir al lado de la flecha y acortar esa barra»): la flecha y lo que sigue a la
              izquierda, los botones a la derecha. En el celular, la flecha y lo que sigue arriba, los botones en mitades debajo. */}
          <div className="pie-hoja-fijo flex flex-wrap items-center gap-x-4 gap-y-2 pt-3" data-guia="guia-remision.emitir">
            <div className="flex min-w-0 flex-1 items-center gap-3 max-sm:basis-full">
              {puedeVolver && <Volver onClick={volver} a={`Volver a «${TITULO_DE_FASE[pasos[paso - 2]]}»`} deshabilitado={enviando} />}
              <div className="min-w-0">
                <PieGuia guia={guia} listo={fase === "que" ? "Listo: sigue «Cómo viaja»." : fase === "como" ? "Listo: sigue revisar la guía." : "Todo listo para emitir."} />
              </div>
            </div>
            <PieAcciones>
              <Boton type="button" onClick={cerrar} disabled={enviando}>
                Cancelar
              </Boton>
              {fase !== "revisa" ? (
                <Boton type="submit" peso="primario" confirma={guia} title={guia.frase ?? undefined} className={guia.claseConfirmar}>
                  <span className="flex items-center gap-2">
                    {fase === "que" ? "Siguiente" : "Revisar la guía"}
                    <ArrowRight aria-hidden className="-my-1 h-4 w-4" />
                  </span>
                </Boton>
              ) : (
                <Boton type="submit" peso="primario" cargando={enviando} textoCargando={esperandoSunat ? "Esperando a SUNAT…" : "Enviando a SUNAT…"} confirma={guia} title={guia.frase ?? undefined} className={guia.claseConfirmar}>
                  {corrige && !inicial?.dadaDeBaja ? "Corregir y enviar" : "Emitir y enviar a SUNAT"}
                </Boton>
              )}
            </PieAcciones>
          </div>
        </form>
        )
      }
    </Modal>
  );
}

// Agregar, dentro de la hoja de la guía, lo que todavía no está guardado (ADR-0745 y ADR-0748): una empresa de transporte (por su RUC), un
// vehículo propio (su placa) o quien maneja (su DNI). Lo que trae el padrón de SUNAT no se escribe a mano. Uno nuevo lo da de alta
// cualquiera; uno que ya estaba guardado solo lo cambia un líder (lo decide la base).

type Padron = { nombre: string | null; nombres: string | null; apellidos: string | null; buscando: boolean; sinNombre: string | null };

/** Le pregunta al padrón de SUNAT por un RUC o un DNI completo. Si el número cambia (o el bloque se cierra) mientras responde, esa
 *  consulta se cancela: no deja «buscando» pegado, y el mismo número vuelto a escribir se consulta otra vez. */
function usePadron(tipo: "ruc" | "dni", numero: string, valido: boolean): Padron {
  const [r, setR] = useState<Padron>({ nombre: null, nombres: null, apellidos: null, buscando: false, sinNombre: null });
  const ultimo = useRef("");
  useEffect(() => {
    if (!valido || ultimo.current === numero) return;
    ultimo.current = numero;
    const control = new AbortController();
    let terminada = false;
    setR({ nombre: null, nombres: null, apellidos: null, buscando: true, sinNombre: null });
    // `x-espera: no`: es una lectura de apoyo dentro de la hoja; el loader global no la tapa.
    fetch(`/api/padron?tipo=${tipo}&numero=${numero}`, { signal: control.signal, headers: { "x-espera": "no" } })
      .then((res) => res.json())
      .then((j: { nombre?: string | null; nombres?: string | null; apellidos?: string | null; motivo?: string | null }) => {
        terminada = true;
        const quien = tipo === "ruc" ? "esa empresa" : "esa persona";
        setR({
          nombre: j.nombre ?? null,
          nombres: j.nombres ?? null,
          apellidos: j.apellidos ?? null,
          buscando: false,
          sinNombre: j.nombre ? null : (j.motivo ?? `SUNAT no devolvió el nombre de ${quien}. Revisa el número.`),
        });
      })
      .catch((e: unknown) => {
        if ((e as Error).name === "AbortError") return;
        terminada = true;
        setR({ nombre: null, nombres: null, apellidos: null, buscando: false, sinNombre: "No se pudo consultar a SUNAT ahora. Intenta de nuevo en un momento." });
      });
    return () => {
      if (terminada) return;
      control.abort();
      ultimo.current = "";
      setR((antes) => ({ ...antes, buscando: false }));
    };
  }, [tipo, numero, valido]);
  return valido ? r : { nombre: null, nombres: null, apellidos: null, buscando: false, sinNombre: null };
}

type Comun = { responsable: ControlResponsable; deshabilitado: boolean; onCancelar: () => void };

async function guardar(rpc: string, args: Record<string, unknown>, responsable: ControlResponsable, que: string): Promise<boolean> {
  const { error } = await firmar(createClient().rpc(rpc as never, args as never), responsable.firma());
  responsable.despues(error);
  if (error) {
    avisar.error(traducirError(error, que));
    return false;
  }
  return true;
}

function Botones({ listo, guardando, onGuardar, onCancelar, texto }: { listo: boolean; guardando: boolean; onGuardar: () => void; onCancelar: () => void; texto: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      <Boton type="button" peso="primario" className="btn-chico" cargando={guardando} disabled={!listo} onClick={onGuardar}>
        {texto}
      </Boton>
      <Boton type="button" className="btn-chico" onClick={onCancelar}>
        Cancelar
      </Boton>
    </div>
  );
}

/** Otra empresa de transporte: su RUC, y el padrón trae el nombre. */
function AgregarEmpresa({ responsable, deshabilitado, onCancelar, onGuardada }: Comun & { onGuardada: (t: TransportistaOpcion) => void }) {
  const [escrito, setEscrito] = useState("");
  const ruc = escrito.trim();
  const padron = usePadron("ruc", ruc, esRucValido(ruc));
  const [guardando, setGuardando] = useState(false);
  const malEscrito = ruc !== "" && /\D/.test(ruc);
  async function onGuardar() {
    if (!padron.nombre) return;
    setGuardando(true);
    const ok = await guardar("registrar_transportista", { p_ruc: ruc, p_razon_social: padron.nombre }, responsable, "guardar la empresa de transporte");
    setGuardando(false);
    if (!ok) return;
    onGuardada({ ruc, razon_social: padron.nombre, numero_registro_mtc: null, numero_autorizacion: null, codigo_entidad_autorizadora: null, predeterminado: false });
    avisar.exito("Empresa de transporte guardada", { detalle: `${padron.nombre} ya aparece en la lista.` });
  }
  return (
    <div className="space-y-3 rounded-campo border border-sand p-3.5">
      <CampoTexto
        etiqueta="RUC de la empresa de transporte"
        inputMode="numeric"
        autoComplete="off"
        maxLength={14}
        value={escrito}
        onChange={(e) => setEscrito(e.target.value)}
        trabajando={padron.buscando}
        pie={malEscrito ? "El RUC son 11 números, sin letras ni espacios." : (padron.nombre ?? padron.sinNombre ?? "Con los 11 números, SUNAT trae el nombre.")}
        tono={malEscrito || (padron.sinNombre && !padron.buscando) ? "error" : "neutro"}
        disabled={deshabilitado}
      />
      <Botones listo={Boolean(padron.nombre) && responsable.listo} guardando={guardando} onGuardar={() => void onGuardar()} onCancelar={onCancelar} texto="Guardar empresa" />
    </div>
  );
}

/** Otra camioneta o camión propios: su placa. Un auto o una moto no se registran: su guía no lleva placa (20261217224000). */
function AgregarVehiculo({ responsable, deshabilitado, onCancelar, onGuardado }: Comun & { onGuardado: (v: VehiculoOpcion) => void }) {
  const [placa, setPlaca] = useState("");
  const [guardando, setGuardando] = useState(false);
  const mala = problemaDePlaca(placa);
  const lista = placa.trim() !== "" && !mala;
  async function onGuardar() {
    if (!lista) return;
    setGuardando(true);
    const ok = await guardar("registrar_vehiculo", { p_placa: placa, p_categoria_m1_l: false }, responsable, "guardar el vehículo");
    setGuardando(false);
    if (!ok) return;
    const nuevo = { placa: normalizarPlaca(placa), descripcion: null, categoria_m1_l: false };
    onGuardado(nuevo);
    avisar.exito("Vehículo guardado", { detalle: `La placa ${nuevo.placa} ya aparece en la lista.` });
  }
  return (
    <div className="space-y-3 rounded-campo border border-sand p-3.5">
      <CampoTexto
        etiqueta="Placa"
        autoComplete="off"
        autoCapitalize="characters"
        maxLength={10}
        value={placa}
        onChange={(e) => setPlaca(e.target.value)}
        pie={mala ?? "Como está en la tarjeta de propiedad."}
        tono={mala ? "error" : "neutro"}
        disabled={deshabilitado}
      />
      <Botones listo={lista && responsable.listo} guardando={guardando} onGuardar={() => void onGuardar()} onCancelar={onCancelar} texto="Guardar vehículo" />
    </div>
  );
}

/** Otra persona que maneja: su DNI (el padrón trae nombres y apellidos) y su licencia de conducir. Si el padrón no responde o no la
 *  encuentra, los nombres y apellidos se escriben a mano (principio 9: la guía no se frena porque SUNAT no contestó). */
function AgregarConductor({ responsable, deshabilitado, onCancelar, onGuardado }: Comun & { onGuardado: (c: ConductorOpcion) => void }) {
  const [escrito, setEscrito] = useState("");
  const [licencia, setLicencia] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [nombresEscritos, setNombres] = useState("");
  const [apellidosEscritos, setApellidos] = useState("");
  const dni = escrito.trim();
  const padron = usePadron("dni", dni, esDniValido(dni));
  const dniMalo = problemaDeDni(escrito);
  const licenciaMala = problemaDeLicencia(licencia);
  // Sin respuesta del padrón (y con un DNI bien escrito), se escriben a mano.
  const aMano = esDniValido(dni) && !padron.buscando && Boolean(padron.sinNombre);
  const nombres = aMano ? nombresEscritos.trim() : (padron.nombres ?? "");
  const apellidos = aMano ? apellidosEscritos.trim() : (padron.apellidos ?? "");
  const listo = esDniValido(dni) && Boolean(nombres && apellidos) && licencia.trim() !== "" && !licenciaMala;
  async function onGuardar() {
    if (!listo) return;
    setGuardando(true);
    const ok = await guardar(
      "registrar_conductor",
      { p_numero_documento: dni, p_nombres: nombres, p_apellidos: apellidos, p_licencia: licencia },
      responsable,
      "guardar a quien maneja",
    );
    setGuardando(false);
    if (!ok) return;
    onGuardado({ numero_documento: dni, tipo_documento: "1", nombres, apellidos, licencia: normalizarLicencia(licencia) });
    avisar.exito("Conductor guardado", { detalle: `${nombres} ${apellidos} ya aparece en la lista.` });
  }
  return (
    <div className="space-y-3 rounded-campo border border-sand p-3.5">
      <div className="grid gap-3 sm:grid-cols-2">
        <CampoTexto
          etiqueta="DNI de quien maneja"
          inputMode="numeric"
          autoComplete="off"
          maxLength={10}
          value={escrito}
          onChange={(e) => setEscrito(e.target.value)}
          trabajando={padron.buscando}
          pie={dniMalo ?? padron.nombre ?? (aMano ? "SUNAT no trajo el nombre: escríbelo abajo." : "Con los 8 números, SUNAT trae el nombre.")}
          tono={dniMalo ? "error" : "neutro"}
          disabled={deshabilitado}
        />
        <CampoTexto
          etiqueta="Licencia de conducir"
          autoComplete="off"
          autoCapitalize="characters"
          maxLength={14}
          value={licencia}
          onChange={(e) => setLicencia(e.target.value)}
          pie={licenciaMala ?? "Como está en su brevete."}
          tono={licenciaMala ? "error" : "neutro"}
          disabled={deshabilitado}
        />
      </div>
      {aMano && (
        <div className="grid gap-3 sm:grid-cols-2">
          <CampoTexto etiqueta="Nombres" autoComplete="off" maxLength={100} value={nombresEscritos} onChange={(e) => setNombres(e.target.value)} disabled={deshabilitado} />
          <CampoTexto etiqueta="Apellidos" autoComplete="off" maxLength={100} value={apellidosEscritos} onChange={(e) => setApellidos(e.target.value)} disabled={deshabilitado} />
        </div>
      )}
      <Botones listo={listo && responsable.listo} guardando={guardando} onGuardar={() => void onGuardar()} onCancelar={onCancelar} texto="Guardar conductor" />
    </div>
  );
}
