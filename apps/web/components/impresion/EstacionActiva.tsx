"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { ReciboTermico } from "@/components/ReciboTermico";
import { useSedeActiva } from "@/components/SedeActiva";
import { imprimirBoleta } from "@/components/impresion/imprimirBoleta";
import { boletasPorAyudante } from "@/lib/ayudante-de-boletas";
import { InsigniaDeEstacion } from "@/components/impresion/InsigniaDeEstacion";
import { createClient } from "@/lib/supabase/client";
import type { SuscripcionAlPulso } from "@/lib/pulso-de-pestana";
import { relojDelPulso, suscribirAlPulso } from "@/lib/pulso-de-pestana-navegador";
import { colaDelPulso, tocaMiradaDeRespaldo } from "@/lib/pulso-de-pestana-reglas";
import { haySesion } from "@/lib/sesion-del-navegador";
import { useCambiosEnVivo } from "@/lib/useCambiosEnVivo";
import { leerVentaDetalle } from "@/lib/venta-detalle";
import { ventanaDelEquipo } from "@/lib/ventana-de-impresion";
import { estacionActiva, estacionDeLaCaja, fraseDeVoz, REVISAR_CADA_MS, SEGUNDA_MIRADA_MS, vozDeLaEstacion } from "@/lib/estacion-de-impresion";
import type { ReciboVenta } from "@/lib/recibo-reglas";

type Fila = { impresion_id: string | null; venta_id: string | null; pendientes: number };

/** Deja que React monte el recibo en el `<body>`. Con un reloj y no con `requestAnimationFrame`: con la ventana de la caja
 *  minimizada o detrás de otra, el navegador no pinta cuadros y la estación se quedaba esperando con la boleta tomada. */
const darleUnMomento = () => new Promise<void>((listo) => window.setTimeout(listo, 80));

/** Las imágenes del recibo (logo, QR) decodificadas, con tope: una que no carga no frena la boleta. */
const imagenesListas = () =>
  Promise.race([
    Promise.all([...document.querySelectorAll<HTMLImageElement>("#comprobante-print img")].map((i) => i.decode().catch(() => undefined))), // relleno-a-proposito: una imagen que no carga no frena la boleta
    new Promise((listo) => window.setTimeout(listo, 1500)),
  ]);

/**
 * La estación de la caja, ya encendida (se carga aparte desde `EstacionDeImpresion`, ADR-0674). La estación (migración 20261116204000): en la ventana «CAYLA Caja», con «Imprimir lo que se vende en el piso»
 * encendido, toma de la cola cada boleta pedida desde el piso, la imprime sin cuadro y la marca impresa. Se entera por el aviso
 * de venta nueva de su sede (ADR-0603, con una segunda mirada a los 2,5 s) y revisa cada 10 s de respaldo: el pulso de la pestaña
 * (`fn_pulso`, ADR-0758) le dice si hay una boleta que tomar, y solo entonces le pregunta a la cola (`tomar_impresion`, que es quien
 * toma el trabajo); una vez por minuto le pregunta igual, y sin pulso, en cada vuelta, como antes. Con la pestaña atrás NO se pausa;
 * solo se espacia mientras algo falla (2026-12-30): si falla el pulso, o si la cola rechaza la pregunta (`anotar`), la vuelta que
 * sigue llega al doble (20 s), después a los 40 s y de ahí cada minuto, hasta que responda. `tomar_impresion` NO lleva tiempo de
 * espera en el navegador, a propósito: cortar la espera no cancela la toma en la base, y la boleta quedaría tomada sin que nadie la
 * imprima (vuelve a la cola a los 2 minutos, y a los 5 intentos se deja). Imprime una a la vez
 * y nunca mientras «Venta registrada» tiene su propio recibo montado (saldrían los dos en el mismo papel). Montada una vez en
 * el marco del ERP: imprime en cualquier pantalla de la caja. Va con `x-espera: no`: no tapa la pantalla con el loader.
 */
export function EstacionActiva() {
  const sede = useSedeActiva();
  const ventana = useSyncExternalStore(ventanaDelEquipo.suscribir, ventanaDelEquipo.leer, ventanaDelEquipo.leerEnServidor);
  const estacion = useSyncExternalStore(estacionDeLaCaja.suscribir, estacionDeLaCaja.leer, estacionDeLaCaja.leerEnServidor);
  const ubicacionId = sede?.ubicacionId ?? null;
  const porAyudante = useSyncExternalStore(boletasPorAyudante.suscribir, boletasPorAyudante.leer, boletasPorAyudante.leerEnServidor);
  const activa = estacionActiva(ventana, estacion, porAyudante) && Boolean(ubicacionId);
  const [recibo, setRecibo] = useState<ReciboVenta | null>(null);
  const [pendientes, setPendientes] = useState(0);
  const [sinCola, setSinCola] = useState(false);
  const ocupada = useRef(false);
  // Cuándo se le preguntó de verdad a la cola por última vez: una vez por minuto se le pregunta aunque el pulso diga que no hay nada.
  const ultimaPregunta = useRef<number | null>(null);
  // La última pregunta a la cola falló: se le sigue preguntando en cada vuelta, como antes, hasta que responda.
  const colaCaida = useRef(false);
  // La suscripción al pulso: a ella se le dice si la cola respondió, para que espacie las vueltas mientras falla.
  const delPulso = useRef<SuscripcionAlPulso | null>(null);

  const revisar = useCallback(async () => {
    if (!activa || !ubicacionId || ocupada.current) return;
    // «Venta registrada» tiene su recibo montado: esperar a que se cierre (la próxima mirada lo toma).
    if (document.getElementById("comprobante-print")) return;
    ocupada.current = true;
    const supabase = createClient();
    try {
      // Sin sesión no se le pregunta a la cola (ADR-0758): la base la rechazaría cada 10 s. La insignia lo dice igual que entonces: esta
      // caja no está imprimiendo lo del piso, y con el letrero de siempre nadie se enteraría.
      if (!(await haySesion())) {
        setSinCola(true);
        return;
      }
      for (let vuelta = 0; vuelta < 20; vuelta++) {
        ultimaPregunta.current = relojDelPulso();
        const { data, error } = await supabase
          .rpc("tomar_impresion" as never, { p_ubicacion_id: ubicacionId, p_equipo: `CAYLA Caja · ${sede?.etiqueta ?? "sede"}` } as never)
          .setHeader("x-espera", "no");
        if (error) {
          colaCaida.current = true;
          setSinCola(true);
          delPulso.current?.anotar(false);
          return;
        }
        colaCaida.current = false;
        setSinCola(false);
        delPulso.current?.anotar(true);
        const fila = (Array.isArray(data) ? data[0] : null) as Fila | null;
        setPendientes(fila?.pendientes ?? 0);
        if (!fila?.impresion_id || !fila.venta_id) return;

        let impresa = false;
        try {
          const detalle = await leerVentaDetalle(supabase, fila.venta_id, { sede: sede?.etiqueta ?? "", vendedor: null });
          if (detalle.recibo) {
            setRecibo(detalle.recibo);
            await darleUnMomento();
            await imagenesListas();
            // Por el ayudante de la Mac o por la ventana «CAYLA Caja» (sin cuadro). Nunca abre el cuadro: con la ventana minimizada
            // nadie lo vería y la caja quedaría trabada; si no salió, la boleta vuelve a la cola.
            const fin = await imprimirBoleta({ conCuadro: false });
            impresa = fin === "impresa" || fin === "cuadro";
          }
          if (impresa && detalle.recibo) {
            if (vozDeLaEstacion.leer() === "si" && "speechSynthesis" in window) {
              const frase = new SpeechSynthesisUtterance(fraseDeVoz(detalle.recibo.tipo, detalle.recibo.total));
              frase.lang = "es-PE";
              window.speechSynthesis.speak(frase);
            }
          }
        } finally {
          setRecibo(null);
        }
        await supabase
          .rpc("marcar_impresion" as never, { p_impresion_id: fila.impresion_id, p_impresa: impresa } as never)
          .setHeader("x-espera", "no");
        if (!impresa) return;
        await darleUnMomento();
      }
    } finally {
      ocupada.current = false;
    }
  }, [activa, ubicacionId, sede?.etiqueta]);

  useCambiosEnVivo({
    tabla: "ventas",
    ubicacionId,
    activo: activa,
    alCambiar: () => {
      void revisar();
      window.setTimeout(() => void revisar(), SEGUNDA_MIRADA_MS);
    },
  });

  // Cada 10 s, también con la pestaña atrás (la caja imprime sin que nadie la mire). Sin pulso, con algo que tomar, o cuando toca la
  // mirada de respaldo, se le pregunta a la cola; si no, el pulso ya dijo cuántas faltan por salir.
  useEffect(() => {
    if (!activa || !ubicacionId) return;
    const pulso = suscribirAlPulso({ ubicacionId, senales: ["impresiones"], cadaMs: REVISAR_CADA_MS, segundoViaje: true, oculta: true }, (latido, pedidoEn) => {
      const cola = colaDelPulso(latido, "impresiones");
      if (cola === null || cola.hay || colaCaida.current || tocaMiradaDeRespaldo(ultimaPregunta.current, relojDelPulso())) return void revisar();
      // Mientras imprime, o si este latido se pidió antes de la última pregunta a la cola, manda lo que dijo la cola.
      if (ocupada.current || (ultimaPregunta.current !== null && pedidoEn < ultimaPregunta.current)) return;
      setSinCola(false);
      setPendientes(cola.pendientes);
    });
    delPulso.current = pulso;
    return () => {
      delPulso.current = null;
      pulso.soltar();
    };
  }, [activa, ubicacionId, revisar]);

  if (!activa) return null;
  return (
    <>
      <InsigniaDeEstacion
        sinCola={sinCola}
        texto={sinCola ? "Caja: sin conexión con la cola" : pendientes > 0 ? `Caja: ${pendientes} por imprimir` : "Caja imprime el piso"}
      />
      {recibo && createPortal(<ReciboTermico recibo={recibo} />, document.body)}
    </>
  );
}
