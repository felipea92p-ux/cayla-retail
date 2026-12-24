"use client";

import { useRef, useState, type ReactNode } from "react";
import { AvisoRepetida } from "@/components/ui/AvisoRepetida";
import { MiniaturaPrenda } from "@/components/ui/PrendaCelda";
import type { LecturaConteo } from "@/components/EscanerConteo";
import {
  VERSION_BORRADOR,
  claveDeBorrador,
  fijarCantidad,
  leerPrenda,
  pasoDeCantidad,
  serializarBorrador,
  sonidoDeLecturaBajada,
  sumarLectura,
  type Lectura,
  type LineaBajada,
  type PrendaBajable,
} from "@/lib/bajada-reglas";
import { categoriaDe } from "@/lib/categoria-de-prenda";
import { declararPila, ESTADO_REPETIDA_VACIO, type EstadoRepetida } from "@/lib/lectura-repetida";
import { prendaDicha } from "@/lib/lista-dicha";
import { avisarLectura } from "@/lib/sonido-conteo";
import { comienzoDeTanda, leerEnTanda, RUTA_BAJAR, hrefDeTanda, textoDeNoSumo, textoDeTandaPorComprobar, textoDeTandaRetomada } from "@/lib/tanda-en-camara";
import { HREF_COLGAR_EN_TANDAS } from "@/lib/inicio-almacen-reglas";
import { borrarTexto, guardarTexto, leerTexto } from "@/lib/texto-del-aparato";

/** Lo que la bandeja tiene que decir y, si se puede resolver, su botón. */
type AvisoTanda = { texto: string; accion?: { texto: string; onClick: () => void } };

type Tanda = { token: string; creadoEn: string | null; lineas: LineaBajada[] };

const nombre = (p: PrendaBajable) => prendaDicha({ nombre: p.referencia, color: p.color, talla: p.talla });

/**
 * La tanda que arma la cámara de Existencias en «Bajar en tandas» (Felipe 2026-12-23). Las reglas son las de Bajar al piso
 * (`lib/bajada-reglas.ts`, `lib/lectura-repetida.ts`) y lo escaneado se guarda en su mismo borrador con cada lectura: aquí no se
 * escribe nada en la base. `irA` lleva a otra pantalla con la cámara todavía a la vista.
 */
export function useTandaEnCamara({
  ubicacionId,
  sede,
  prendas,
  colorDe,
  irA,
}: {
  ubicacionId: string;
  sede: string;
  prendas: PrendaBajable[];
  /** El color de la prenda, para dibujarla si no tiene foto. */
  colorDe: (varianteId: string) => string | null;
  irA: (href: string) => void;
}) {
  const clave = claveDeBorrador(ubicacionId);
  const miniatura = (p: PrendaBajable) => <MiniaturaPrenda fotoUrl={p.fotoUrl} colorHex={colorDe(p.varianteId)} tamano="lg" {...categoriaDe(p)} />;
  const porId = (id: string | null | undefined) => (id ? prendas.find((p) => p.varianteId === id) : undefined);
  // La cámara lee fuera de React, a varios cuadros por segundo: cada lectura parte de la tanda real, no de la del último render.
  const tanda = useRef<Tanda | null>(null);
  const repetidaRef = useRef<EstadoRepetida>(ESTADO_REPETIDA_VACIO);
  const [lineas, setLineas] = useState<LineaBajada[]>([]);
  const [repetida, setRepetida] = useState<EstadoRepetida>(ESTADO_REPETIDA_VACIO);
  const [ultima, setUltima] = useState<string | null>(null);
  const [aviso, setAviso] = useState<AvisoTanda | null>(null);
  const [porComprobar, setPorComprobar] = useState(false);
  const [cambio, setCambio] = useState(false);

  function cambiarRepetida(siguiente: EstadoRepetida) {
    repetidaRef.current = siguiente;
    setRepetida(siguiente);
  }

  /** Guarda en el aparato y recién ahí cambia lo que se ve: si no se puede guardar, no se promete una lista que se perdería. */
  function cambiarLineas(siguientes: LineaBajada[]): boolean {
    const t = tanda.current;
    if (!t) return false;
    const creadoEn = siguientes.length > 0 ? (t.creadoEn ?? new Date().toISOString()) : null;
    if (creadoEn === null) borrarTexto(clave);
    else if (!guardarTexto(clave, serializarBorrador({ v: VERSION_BORRADOR, token: t.token, lineas: siguientes, creadoEn }))) {
      setAviso({ texto: "Este aparato no deja guardar la tanda aquí.", accion: { texto: "Bajar al piso", onClick: () => irA(HREF_COLGAR_EN_TANDAS) } });
      return false;
    }
    tanda.current = { ...t, creadoEn, lineas: siguientes };
    setLineas(siguientes);
    setCambio(true);
    return true;
  }

  /** Al elegir «Bajar en tandas»: la tanda vacía, o la que quedó a medias en este aparato. La segunda vez sigue la misma. */
  function empezar() {
    if (tanda.current || porComprobar) return;
    const comienzo = comienzoDeTanda(leerTexto(clave), new Date(), prendas);
    if (comienzo.tipo === "por_comprobar") {
      setPorComprobar(true);
      setAviso({ texto: textoDeTandaPorComprobar(comienzo.enviadoEn), accion: { texto: "Comprobar", onClick: () => irA(RUTA_BAJAR) } });
      return;
    }
    if (comienzo.tipo === "nueva") {
      tanda.current = { token: crypto.randomUUID(), creadoEn: null, lineas: [] };
      return;
    }
    const { borrador } = comienzo;
    const anterior: Tanda = { token: borrador.token, creadoEn: borrador.creadoEn, lineas: borrador.lineas };
    tanda.current = anterior;
    setLineas(anterior.lineas);
    const retomar = () => {
      tanda.current = anterior;
      cambiarLineas(anterior.lineas);
      setAviso({ texto: textoDeTandaRetomada(borrador), accion: { texto: "Empezar otra", onClick: empezarOtra } });
    };
    const empezarOtra = () => {
      cambiarLineas([]);
      tanda.current = { token: crypto.randomUUID(), creadoEn: null, lineas: [] };
      setUltima(null);
      setAviso({ texto: "Quité las prendas de antes.", accion: { texto: "Deshacer", onClick: retomar } });
    };
    setAviso({ texto: textoDeTandaRetomada(borrador), accion: { texto: "Empezar otra", onClick: empezarOtra } });
  }

  function aplicar(lectura: Lectura): boolean {
    const t = tanda.current;
    if (!t) return false;
    if (lectura.tipo === "suma") {
      const guardada = cambiarLineas(sumarLectura(t.lineas, lectura.prenda.varianteId));
      avisarLectura(guardada ? (sonidoDeLecturaBajada(lectura) ?? "suma") : "desconocida");
      if (!guardada) return false;
      setUltima(lectura.prenda.varianteId);
      setAviso(null);
      return true;
    }
    avisarLectura("desconocida");
    const texto = textoDeNoSumo(lectura, sede);
    if (lectura.tipo === "sin_almacen") {
      setAviso({ texto, accion: { texto: "Resolver", onClick: () => irA(hrefDeTanda(lectura.prenda.varianteId)) } });
    } else if (lectura.tipo === "desconocido") {
      setAviso({ texto, accion: { texto: "Buscar", onClick: () => irA(hrefDeTanda()) } });
    } else setAviso({ texto });
    return false;
  }

  function leer(codigo: string): LecturaConteo {
    const t = tanda.current;
    if (!t) {
      // Hay una enviada sin respuesta: nada se suma hasta comprobarla, y su aviso sigue a la vista.
      avisarLectura("desconocida");
      return { encontrada: true, referencia: "", detalle: "", sku: "", cantidad: 0, atencion: true };
    }
    const paso = leerEnTanda(codigo, prendas, t.lineas, repetidaRef.current);
    if (paso.tipo !== "lectura") {
      cambiarRepetida(paso.repetida);
      if (paso.tipo === "pregunta") {
        avisarLectura("repetida");
        setUltima(paso.prenda.varianteId);
        setAviso(null);
      }
      return { ...enBandeja(paso.prenda, t.lineas), atencion: true };
    }
    const { lectura } = paso;
    const sumo = aplicar(lectura);
    if (!("prenda" in lectura)) return { encontrada: false, codigo };
    return { ...enBandeja(lectura.prenda, tanda.current?.lineas ?? t.lineas), atencion: !sumo };
  }

  function cerrarPregunta() {
    if (repetidaRef.current.pregunta) cambiarRepetida({ ...repetidaRef.current, pregunta: null });
  }

  const preguntada = porId(repetida.pregunta?.varianteId);
  const pregunta: ReactNode = preguntada ? (
    <AvisoRepetida
      key={preguntada.varianteId}
      variante="camara"
      donde="la tanda"
      nombre={nombre(preguntada)}
      miniatura={miniatura(preguntada)}
      lleva={lineas.find((l) => l.varianteId === preguntada.varianteId)?.cantidad ?? 0}
      tope={preguntada.almacenDisponible}
      onSi={() => {
        cerrarPregunta();
        if (tanda.current) aplicar(leerPrenda(preguntada, tanda.current.lineas));
      }}
      onNo={cerrarPregunta}
      onVarias={(total) => {
        cambiarRepetida({ pregunta: null, pilas: declararPila(repetidaRef.current.pilas, preguntada.varianteId) });
        if (tanda.current && cambiarLineas(fijarCantidad(tanda.current.lineas, preguntada, total))) avisarLectura("suma");
      }}
    />
  ) : null;

  function enBandeja(p: PrendaBajable, deLineas: readonly LineaBajada[]): Extract<LecturaConteo, { encontrada: true }> {
    return {
      encontrada: true,
      referencia: p.referencia,
      detalle: prendaDicha({ color: p.color, talla: p.talla }) || "Sin talla ni color",
      sku: "",
      cantidad: deLineas.find((l) => l.varianteId === p.varianteId)?.cantidad ?? 0,
      miniatura: miniatura(p),
    };
  }

  const prendaUltima = porId(ultima);
  return {
    empezar,
    leer,
    cerrarPregunta,
    pregunta,
    aviso,
    prendas: lineas.reduce((n, l) => n + l.cantidad, 0),
    /** Se tocó desde que se abrió la cámara: al cerrar sin «Listo» hay que decir dónde quedó. */
    cambio,
    /** Adónde lleva «Listo». Con una por comprobar, a comprobarla. */
    href: porComprobar ? RUTA_BAJAR : hrefDeTanda(),
    actual: prendaUltima ? enBandeja(prendaUltima, lineas) : null,
    onPaso: (paso: number) => {
      if (prendaUltima && tanda.current) cambiarLineas(pasoDeCantidad(tanda.current.lineas, prendaUltima, paso));
    },
  };
}
