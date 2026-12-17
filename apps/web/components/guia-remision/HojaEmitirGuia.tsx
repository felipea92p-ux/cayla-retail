"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Car, Scissors, Store, Truck } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Boton, CampoSelect, CampoTexto, Interruptor } from "@/components/ui/campos";
import { CampoFecha } from "@/components/ui/CampoFecha";
import { PasoCantidad } from "@/components/ui/PasoCantidad";
import { PieAcciones } from "@/components/ui/PieAcciones";
import { TituloGrupo } from "@/components/ui/TituloSeccion";
import { Volver } from "@/components/ui/Volver";
import { Aviso } from "@/components/ui/Aviso";
import { soltarPaginaEstable } from "@/components/ui/PaginaEstable";
import { ComboResponsable } from "@/components/ComboResponsable";
import { CampoGuiado, PieGuia } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { avisar } from "@/components/ui/Avisos";
import { createClient } from "@/lib/supabase/client";
import { firmar } from "@/lib/responsable-reglas";
import { traducirError } from "@/lib/error-escritura";
import { enterNoGuarda } from "@/components/ui/enterNoGuarda";
import { AsiSaleLaGuia } from "@/components/guia-remision/AsiSaleLaGuia";
import { TarjetasOpcion } from "@/components/guia-remision/TarjetasOpcion";
import { useResponsable, type ControlResponsable } from "@/lib/useResponsable";
import { sePuedeConfirmar, siguienteDe, type CampoDeGuia } from "@/lib/guia-campos";
import {
  errorDeEmisionDeGuia,
  esDniValido,
  esRucValido,
  fechaMaximaDeEntrega,
  fraseDeLoQueSalio,
  leerBultosEscritos,
  leerPesoEscrito,
  nombreDelConductor,
  normalizarLicencia,
  normalizarPlaca,
  pesoSugeridoKg,
  problemaDeBultosEscritos,
  problemaDeDni,
  problemaDeLicencia,
  problemaDePesoEscrito,
  problemaDePlaca,
  viajaEnDicho,
  type Modalidad,
} from "@/lib/guias-remision-reglas";
import { sugerenciasDeGuia } from "@/lib/sugerencias-guia-remision";
import type { CategoriaParaGuia, ConductorOpcion, SedeParaGuia, TransportistaOpcion, VehiculoOpcion } from "@/lib/guias-remision-lecturas";

// «Emitir guía de remisión» (ADR-0745; privada y sin traslado, ADR-0748). Una hoja ancha: a la izquierda lo que el sistema no sabe (cómo
// viaja la caja, cuándo, cuánto pesa) y a la derecha «Así sale la guía», el papel tal como va a SUNAT, que se llena mientras se escribe (el
// modelo es «Registrar gasto», Felipe 2026-12-16: «más entendible y no tan angosto»).
//   · De un TRASLADO: de dónde sale, adónde llega y qué lleva ya lo sabe el traslado; la hoja es una sola fase.
//   · SIN traslado (lo que el Taller manda sin registrar): primero «Qué va» (de qué sede a cuál y qué categorías con cuántas prendas), después
//     «Cómo viaja». No mueve el stock.
// Sirve igual para CORREGIR una guía que todavía no salió (el mismo número) o que SUNAT rechazó (sale con el número siguiente de la serie,
// 20261217201000), con los datos nuevos. Lo que guarda lo hace
// el servidor (`POST /api/lucode/guia`): reserva el número y lo transmite por Lucode. Si Lucode no responde, la guía queda pendiente y se
// dice (principio 9).

export type SedeDeGuia = { id: string; nombre: string; ubigeo: string | null };

export type ContextoDeHoja =
  | { tipo: "traslado"; transferenciaId: string; numeroTraslado: number; prendas: number; origen: SedeDeGuia; destino: SedeDeGuia }
  | { tipo: "suelta"; sedes: SedeParaGuia[]; categorias: CategoriaParaGuia[] };

export type InicialDeGuia = {
  guiaId: string;
  numero: string;
  modalidad: Modalidad;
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
  /** SUNAT la rechazó: la corrección sale con el número siguiente de la serie (20261217201000). */
  rechazada?: boolean;
};

/** Lo que respondió el servidor al emitir: para que quien abrió la hoja muestre la guía (o lleve a ella). */
export type GuiaEmitida = { guiaId: string; numero: string; estado: string; pdfUrl: string | null; entorno: string | null };

/** Una línea de una guía sin traslado. La cantidad, tal como se escribió (lo que no es una cifra no se borra en silencio: se dice). */
type Linea = { clave: number; categoriaId: string; cantidad: string };

/** La cantidad de una línea: un entero de 1 a 99999, o null. */
const cantidadDe = (texto: string): number | null => (/^\d{1,5}$/.test(texto.trim()) && Number(texto) >= 1 ? Number(texto) : null);

const OPCIONES_MODALIDAD = [
  { valor: "01", titulo: "Empresa de transporte", linea: "Marvisur u otra", icono: <Truck aria-hidden className="h-5 w-5" /> },
  { valor: "02", titulo: "Vehículo propio", linea: "Auto, moto o camioneta", icono: <Car aria-hidden className="h-5 w-5" /> },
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
  const [fase, setFase] = useState<1 | 2>(suelta && !inicial ? 1 : 2);

  // ---- Cómo viaja ----
  const [listaEmpresas, setListaEmpresas] = useState(transportistas);
  const [listaVehiculos, setListaVehiculos] = useState(vehiculos);
  const [listaConductores, setListaConductores] = useState(conductores);
  const sugerencias = useMemo(
    () =>
      sugerenciasDeGuia({
        prendas,
        hoy,
        transportistas: listaEmpresas,
        vehiculos: listaVehiculos,
        conductores: listaConductores,
        ubigeoOrigen: origen?.ubigeo,
        ubigeoDestino: destino?.ubigeo,
      }),
    [prendas, hoy, listaEmpresas, listaVehiculos, listaConductores, origen?.ubigeo, destino?.ubigeo],
  );
  // Lo que la persona elige manda; mientras no elija, sigue a lo que se propone (cambia con las sedes y las prendas).
  const [modalidadElegida, setModalidad] = useState<Modalidad | null>(inicial?.modalidad ?? null);
  const modalidad = modalidadElegida ?? sugerencias.modalidad;
  const privado = modalidad === "02";
  const [rucElegido, setRuc] = useState<string | null>(inicial?.transportistaRuc ?? null);
  const ruc = rucElegido ?? sugerencias.transportistaRuc;
  const [placaElegida, setPlaca] = useState<string | null>(inicial?.placa ?? null);
  const placa = placaElegida ?? sugerencias.placa;
  const [conductorElegido, setConductor] = useState<string | null>(inicial?.conductorDocumento ?? null);
  const conductor = conductorElegido ?? sugerencias.conductorDocumento;
  const [agregando, setAgregando] = useState<"empresa" | "vehiculo" | "conductor" | null>(null);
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

  // Lo escrito se lee tal cual: lo que no es un número no se «arregla» en silencio (un «-5» no pasa a ser 5), se dice.
  const pesoNumero = leerPesoEscrito(peso) ?? Number.NaN;
  const bultosNumero = leerBultosEscritos(bultos) ?? Number.NaN;
  const malPeso = problemaDePesoEscrito(peso);
  const malBultos = problemaDeBultosEscritos(bultos);
  const entrada = { modalidad, fechaEntrega: fecha, hoy, pesoKg: pesoNumero, bultos: bultosNumero, rucTransportista: ruc, placa, conductorDocumento: conductor };
  const problema = errorDeEmisionDeGuia(entrada);
  const sinFecha = errorDeEmisionDeGuia({ ...entrada, pesoKg: 1, bultos: 1, rucTransportista: "20000000000", placa: "ABC123", conductorDocumento: "1" }) !== null;

  // La guía mira lo MISMO que frena la base: cada campo está hecho cuando su parte de la validación no dice nada.
  const camposFase1: CampoDeGuia[] = [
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
  const camposFase2: CampoDeGuia[] = [
    ...(privado
      ? [
          { id: "vehiculo", nombre: "En qué vehículo", requerido: true, hecho: Boolean(normalizarPlaca(placa)), pendiente: "Elige el vehículo en que va la caja." },
          { id: "conductor", nombre: "Quién maneja", requerido: true, hecho: Boolean(conductor), pendiente: "Elige quién maneja." },
        ]
      : [{ id: "transportista", nombre: "Quién la lleva", requerido: true, hecho: esRucValido(ruc), pendiente: "Elige la empresa que lleva la caja." }]),
    { id: "fecha", nombre: privado ? "Cuándo sale" : "Cuándo se entrega", requerido: true, hecho: !sinFecha, pendiente: "Indica el día: hoy o mañana." },
    { id: "peso", nombre: "Peso", requerido: true, hecho: Number.isFinite(pesoNumero), pendiente: "Escribe cuánto pesa la caja en kilos." },
    { id: "bultos", nombre: "Bultos", requerido: true, hecho: Number.isFinite(bultosNumero), pendiente: "Escribe cuántos bultos van." },
    { id: "responsable", nombre: "Quién la emite", requerido: true, hecho: responsable.listo, pendiente: responsable.motivo ?? "Elige quién hace esta operación." },
  ];
  const guia = useGuiaCampos(fase === 1 ? camposFase1 : camposFase2);

  // Pasar de fase es otra vista, no un bloque que se encogió (ADR-0185).
  useLayoutEffect(() => {
    soltarPaginaEstable();
  }, [fase]);

  // Al pasar a «Cómo viaja», la hoja vuelve arriba (en el teléfono se quedaba a media altura, donde terminaba «Qué va») y la luz lleva al
  // primer dato que falta. Si no falta ninguno, queda arriba y el botón de emitir ya dice que se puede (Felipe 2026-12-16: «que el usuario
  // sepa qué es lo que le sigue para llenar»).
  const formulario = useRef<HTMLFormElement>(null);
  const recienPasada = useRef(false);
  const queSigue = fase === 2 ? (siguienteDe(camposFase2)?.id ?? null) : null;
  useEffect(() => {
    if (fase !== 2 || !recienPasada.current) return;
    recienPasada.current = false;
    formulario.current?.scrollIntoView({ block: "start" });
    if (!queSigue) return;
    const llevar = window.setTimeout(() => guia.ir(queSigue), 160);
    return () => window.clearTimeout(llevar);
  }, [fase, queSigue, guia]);

  function siguiente() {
    if (!guia.revisar() || !sePuedeConfirmar(guia.campos)) return;
    recienPasada.current = true;
    setFase(2);
  }

  async function emitir(e: React.FormEvent, cerrar: () => void) {
    e.preventDefault();
    setErrorHoja(null);
    if (fase === 1) return siguiente();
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
          placa: privado ? placa : undefined,
          conductor_documento: privado ? conductor : undefined,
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
      error?: string;
      pista?: string | null;
      salioCon?: { pesoKg: number; bultos: number };
    };
    const cuerpo = (await r.json().catch(() => ({}))) as Cuerpo;
    enVuelo.current = false;
    setEnviando(false);
    // Un rechazo por el responsable (no está de turno…) relee la lista del combo; lo demás no lo toca.
    responsable.despues(r.status === 403 ? { message: cuerpo.error ?? null, hint: cuerpo.pista ?? null } : null);
    // La guía cambió si salió (200) o quedó guardada sin salir (502): se cierra para verla en su lugar. Un error de datos no la toca.
    if (r.ok) {
      const salioCon = cuerpo.salioCon;
      alCambiar(() => {
        // La guía ya había salido con otros datos (otra persona, otra pestaña): lo escrito aquí NO se aplicó y se dice con qué salió.
        if (salioCon) avisar.aviso(`La guía ${cuerpo.numero} ya había salido`, { detalle: `Salió con ${fraseDeLoQueSalio(salioCon)}, no con lo que escribiste.` });
        else if (cuerpo.estado === "aceptado") avisar.exito(`Guía ${cuerpo.numero} aceptada por SUNAT`);
        else if (cuerpo.estado === "rechazado") avisar.aviso(`SUNAT rechazó la guía ${cuerpo.numero}`, { detalle: "Mira el motivo en la guía y corrígela." });
        else avisar.exito(`Guía ${cuerpo.numero} enviada`, { detalle: "SUNAT todavía no contesta: pregúntale en un momento." });
      });
      if (cuerpo.guiaId && alEmitir) {
        alEmitir({ guiaId: cuerpo.guiaId, numero: cuerpo.numero ?? "", estado: cuerpo.estado ?? "pendiente", pdfUrl: cuerpo.pdfUrl ?? null, entorno: cuerpo.entorno ?? null });
      }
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

  const opcionesEmpresas = listaEmpresas.map((t) => ({ valor: t.ruc, texto: t.razon_social, detalle: `RUC ${t.ruc}` }));
  const opcionesVehiculos = listaVehiculos.map((v) => ({ valor: v.placa, texto: v.placa, detalle: v.categoria_m1_l ? "Auto o moto" : "Vehículo de carga" }));
  const opcionesConductores = listaConductores.map((c) => ({ valor: c.numero_documento, texto: nombreDelConductor(c), detalle: `DNI ${c.numero_documento}` }));
  const opcionesCategorias = suelta ? contexto.categorias.map((c) => ({ valor: c.id, texto: c.nombre })) : [];
  const empresa = listaEmpresas.find((t) => t.ruc === ruc);
  const vehiculo = listaVehiculos.find((v) => v.placa === normalizarPlaca(placa));
  const quienManeja = listaConductores.find((c) => c.numero_documento === conductor);
  const cambiarLinea = (clave: number, cambio: Partial<Linea>) => setLineas((ls) => ls.map((x) => (x.clave === clave ? { ...x, ...cambio } : x)));

  const subtitulo =
    contexto.tipo === "traslado"
      ? `Traslado ${contexto.numeroTraslado}, ${prendas} ${prendas === 1 ? "prenda" : "prendas"}.`
      : "Sin traslado: no mueve el stock.";

  return (
    <Modal
      titulo={corrige ? `Corregir la guía ${inicial?.numero ?? ""}`.trim() : "Emitir guía de remisión"}
      subtitulo={subtitulo}
      onClose={onClose}
      variante="hoja"
      tamano="ancha"
      bloqueado={enviando}
    >
      {(cerrar) => (
        <form ref={formulario} onSubmit={(e) => void emitir(e, cerrar)} onKeyDown={enterNoGuarda} className="scroll-mt-4 space-y-6">
          <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_15rem] md:gap-6">
            <div className="min-w-0 space-y-6">
              {suelta && <TituloGrupo paso={fase}>{fase === 1 ? "Qué va" : "Cómo viaja"}</TituloGrupo>}

              {fase === 1 && suelta && (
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

              {fase === 2 && (
                <>
                  <div className="space-y-2" data-guia="guia-remision.como">
                    <p className="campo-etiqueta">Cómo viaja la caja</p>
                    <TarjetasOpcion
                      etiqueta="Cómo viaja la caja"
                      valor={modalidad}
                      onValor={(m) => {
                        setModalidad(m === "02" ? "02" : "01");
                        setAgregando(null);
                      }}
                      opciones={OPCIONES_MODALIDAD}
                      deshabilitado={enviando}
                    />
                  </div>

                  {!privado ? (
                    <CampoGuiado id="transportista" guia={guia} titulo="Quién la lleva">
                      <div className="space-y-3" data-guia="guia-remision.transportista">
                        <CampoSelect
                          etiqueta="Empresa de transporte"
                          valor={ruc}
                          onValor={setRuc}
                          opciones={opcionesEmpresas}
                          marcador={opcionesEmpresas.length === 0 ? "Agrega la empresa de transporte" : "Elegir"}
                          deshabilitado={enviando}
                        />
                        {agregando === "empresa" ? (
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
                        ) : (
                          <button type="button" className="btn-cayla btn-enlace" onClick={() => setAgregando("empresa")} disabled={enviando}>
                            {opcionesEmpresas.length === 0 ? "Agregar una empresa de transporte" : "Es otra empresa"}
                          </button>
                        )}
                      </div>
                    </CampoGuiado>
                  ) : (
                    <>
                      <CampoGuiado id="vehiculo" guia={guia} titulo="En qué vehículo">
                        <div className="space-y-3" data-guia="guia-remision.vehiculo">
                          <CampoSelect
                            etiqueta="Placa"
                            valor={normalizarPlaca(placa)}
                            onValor={setPlaca}
                            opciones={opcionesVehiculos}
                            marcador={opcionesVehiculos.length === 0 ? "Agrega el vehículo" : "Elegir"}
                            deshabilitado={enviando}
                          />
                          {agregando === "vehiculo" ? (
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
                          ) : (
                            <button type="button" className="btn-cayla btn-enlace" onClick={() => setAgregando("vehiculo")} disabled={enviando}>
                              {opcionesVehiculos.length === 0 ? "Agregar un vehículo" : "Es otro vehículo"}
                            </button>
                          )}
                        </div>
                      </CampoGuiado>
                      <CampoGuiado id="conductor" guia={guia} titulo="Quién maneja">
                        <div className="space-y-3" data-guia="guia-remision.conductor">
                          <CampoSelect
                            etiqueta="Conductor"
                            valor={conductor}
                            onValor={setConductor}
                            opciones={opcionesConductores}
                            marcador={opcionesConductores.length === 0 ? "Agrega a quien maneja" : "Elegir"}
                            deshabilitado={enviando}
                          />
                          {agregando === "conductor" ? (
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
                          ) : (
                            <button type="button" className="btn-cayla btn-enlace" onClick={() => setAgregando("conductor")} disabled={enviando}>
                              {opcionesConductores.length === 0 ? "Agregar a quien maneja" : "Es otra persona"}
                            </button>
                          )}
                        </div>
                      </CampoGuiado>
                    </>
                  )}

                  <CampoGuiado id="fecha" guia={guia} titulo={privado ? "Cuándo sale" : "Cuándo se entrega"}>
                    <div data-guia="guia-remision.fecha">
                      <CampoFecha
                        etiqueta={privado ? "Día en que sale la caja" : "Día en que le entregas la caja"}
                        valor={fecha}
                        onValor={setFecha}
                        min={hoy}
                        motivoMin="No puede ser anterior a hoy."
                        max={fechaMaximaDeEntrega(hoy)}
                        motivoMax="Solo hoy o mañana."
                        estricto
                        disabled={enviando}
                      />
                    </div>
                  </CampoGuiado>

                  <div className="grid grid-cols-2 gap-3">
                    <CampoGuiado id="peso" guia={guia}>
                      <div data-guia="guia-remision.peso">
                        <CampoTexto
                          etiqueta={guia.etiqueta("peso", "Peso en kilos")}
                          inputMode="decimal"
                          autoComplete="off"
                          maxLength={10}
                          value={peso}
                          onChange={(e) => setPeso(e.target.value)}
                          pie={malPeso ?? `Propuesto: ${pesoSugeridoKg(prendas)} kg. Pésala si puedes.`}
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
                          pie={malBultos ?? "Cajas o bolsas que van."}
                          tono={malBultos ? "error" : "neutro"}
                          disabled={enviando}
                        />
                      </div>
                    </CampoGuiado>
                  </div>

                  <CampoTexto etiqueta="Nota para la guía (opcional)" autoComplete="off" maxLength={250} value={nota} onChange={(e) => setNota(e.target.value)} disabled={enviando} />

                  <CampoGuiado id="responsable" guia={guia}>
                    <div data-guia="guia-remision.responsable">
                      <ComboResponsable control={responsable} deshabilitado={enviando} />
                    </div>
                  </CampoGuiado>
                </>
              )}
            </div>

            <AsiSaleLaGuia
              numero={inicial && !inicial.rechazada ? inicial.numero : null}
              origen={origen?.nombre ?? null}
              destino={destino?.nombre ?? null}
              lineas={suelta ? lineasListas.map((l) => ({ texto: opcionesCategorias.find((o) => o.valor === l.categoriaId)?.texto ?? "", cantidad: l.cantidad })) : null}
              prendas={prendas}
              transporte={
                privado
                  ? vehiculo
                    ? viajaEnDicho(vehiculo, quienManeja ?? null)
                    : null
                  : (empresa?.razon_social ?? null)
              }
              privado={privado}
              fecha={sinFecha ? null : fecha}
              hoy={hoy}
              pesoKg={Number.isFinite(pesoNumero) ? pesoNumero : null}
              bultos={Number.isFinite(bultosNumero) ? bultosNumero : null}
            />
          </div>

          {errorHoja && (
            <Aviso tono="error" enfocable>
              {errorHoja}
            </Aviso>
          )}

          <div className="pie-hoja-fijo pt-2" data-guia="guia-remision.emitir">
            <PieGuia guia={guia} listo={fase === 1 ? "Listo: sigue «Cómo viaja»." : "Todo listo para emitir."} />
            <PieAcciones
              className="mt-3"
              izquierda={suelta && fase === 2 && !corrige ? <Volver onClick={() => setFase(1)} a="Volver a «Qué va»" deshabilitado={enviando} /> : undefined}
            >
              <Boton type="button" onClick={cerrar} disabled={enviando}>
                Cancelar
              </Boton>
              {fase === 1 ? (
                <Boton type="submit" peso="primario" confirma={guia} title={guia.frase ?? undefined} className={guia.claseConfirmar}>
                  <span className="flex items-center gap-2">
                    Siguiente
                    <ArrowRight aria-hidden className="-my-1 h-4 w-4" />
                  </span>
                </Boton>
              ) : (
                <Boton type="submit" peso="primario" cargando={enviando} textoCargando="Enviando a SUNAT…" confirma={guia} title={guia.frase ?? undefined} className={guia.claseConfirmar}>
                  {corrige ? "Corregir y enviar" : "Emitir y enviar a SUNAT"}
                </Boton>
              )}
            </PieAcciones>
          </div>
        </form>
      )}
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

/** Otro vehículo propio: su placa, y si es un auto o una moto (SUNAT lo pregunta, art. 19 num. 10). */
function AgregarVehiculo({ responsable, deshabilitado, onCancelar, onGuardado }: Comun & { onGuardado: (v: VehiculoOpcion) => void }) {
  const [placa, setPlaca] = useState("");
  const [autoOMoto, setAutoOMoto] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const mala = problemaDePlaca(placa);
  const lista = placa.trim() !== "" && !mala;
  async function onGuardar() {
    if (!lista) return;
    setGuardando(true);
    const ok = await guardar("registrar_vehiculo", { p_placa: placa, p_categoria_m1_l: autoOMoto }, responsable, "guardar el vehículo");
    setGuardando(false);
    if (!ok) return;
    const nuevo = { placa: normalizarPlaca(placa), descripcion: null, categoria_m1_l: autoOMoto };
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
      <Interruptor activo={autoOMoto} onActivo={setAutoOMoto} etiqueta="Es un auto o una moto" disabled={deshabilitado} />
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
