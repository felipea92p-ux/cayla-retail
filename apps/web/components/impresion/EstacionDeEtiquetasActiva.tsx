"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { InsigniaDeEstacion } from "@/components/impresion/InsigniaDeEstacion";
import { useSedeActiva } from "@/components/SedeActiva";
import { HojaEtiquetasPrecio, ID_HOJA_ETIQUETAS, modoDeEtiquetasGuardado } from "@/components/impresion/HojaEtiquetasPrecio";
import { imprimirEtiquetasSinCuadro } from "@/components/impresion/imprimirEtiquetasSinCuadro";
import { createClient } from "@/lib/supabase/client";
import type { SuscripcionAlPulso } from "@/lib/pulso-de-pestana";
import { relojDelPulso, suscribirAlPulso } from "@/lib/pulso-de-pestana-navegador";
import { colaDelPulso, tocaMiradaDeRespaldo } from "@/lib/pulso-de-pestana-reglas";
import { haySesion } from "@/lib/sesion-del-navegador";
import { expandir, fechaEtiqueta, sinDescuento, type EtiquetaPrecio } from "@/lib/etiqueta-precio-reglas";
import { armarRotulos, type MarcaRotulo, type ModeloRotulo, type Rotulo } from "@/lib/rotulos-reglas";
import { consignadasDeLaCola, idsDeLosRotulos, puedeImprimirAhora, REVISAR_ETIQUETAS_CADA_MS, rotulosDeLaCola, rotulosParaImprimir, textoDeLaEstacion, unidadesComoParametro } from "@/lib/estacion-de-etiquetas";
import { aPrendaConsignada, etiquetaDeConsignada } from "@/lib/consignacion-reglas";
import { hoyLima } from "@/lib/fechas-lima";

type Fila = { impresion_id: string | null; tipo: string | null; unidades: unknown; rotulos: unknown; sin_descuento: boolean | null; con_rotulo: boolean | null; pendientes: number; consignadas?: unknown };
type Tanda = { etiquetas: EtiquetaPrecio[]; modelos?: ModeloRotulo[]; impreso: string };
type Trabajo = { hoja: EtiquetaPrecio[]; impreso: string; rotulos?: ReadonlyMap<string, Rotulo>; rotulosSueltos?: Rotulo[] };

/** Lo que la estación arma de una fila de la cola: las etiquetas (con su rótulo si se pidió), los rótulos sueltos o las etiquetas de prendas
 *  en consignación. `null`: nada que imprimir. */
async function armarTrabajo(fila: Fila, ubicacionId: string): Promise<Trabajo | null> {
  // Prendas en consignación (ADR-0751): sus etiquetas se leen de la base con el permiso de la sede (la cuenta del almacén no necesita
  // Recibir), con el precio de HOY. Una que ya no está en la tienda (vendida, anulada) no sale.
  if (fila.tipo === "consignacion") {
    const ids = consignadasDeLaCola(fila.consignadas);
    if (ids.length === 0) return null;
    const { data, error } = await createClient()
      .rpc("fn_etiquetas_consignadas" as never, { p_ubicacion_id: ubicacionId, p_ids: ids } as never)
      .setHeader("x-espera", "no");
    if (error || !Array.isArray(data)) return null;
    const hoja = (data as Record<string, unknown>[]).map(aPrendaConsignada).map(etiquetaDeConsignada);
    return hoja.length > 0 ? { hoja, impreso: fechaEtiqueta(hoyLima()) } : null;
  }
  if (fila.tipo === "rotulos") {
    const pedidos = rotulosDeLaCola(fila.rotulos);
    const { productos, marcas } = idsDeLosRotulos(pedidos);
    if (pedidos.length === 0) return null;
    const r = await fetch(`/api/rotulos/tanda?productos=${productos.join(",")}&marcas=${marcas.join(",")}`, { cache: "no-store", headers: { "x-espera": "no" } });
    if (!r.ok) return null;
    const datos = (await r.json()) as { modelos: ModeloRotulo[]; marcas: MarcaRotulo[] };
    const sueltos = rotulosParaImprimir(pedidos, datos.modelos, datos.marcas);
    return sueltos.length > 0 ? { hoja: [], impreso: fechaEtiqueta(hoyLima()), rotulosSueltos: sueltos } : null;
  }
  const unidades = unidadesComoParametro(fila.unidades);
  if (!unidades) return null;
  const r = await fetch(`/api/etiquetas-de-precio/tanda?unidades=${unidades}`, { cache: "no-store", headers: { "x-espera": "no" } });
  if (!r.ok) return null;
  const tanda = (await r.json()) as Tanda;
  const hoja = expandir(fila.sin_descuento ? tanda.etiquetas.map(sinDescuento) : tanda.etiquetas, {});
  if (hoja.length === 0) return null;
  const rotulos = fila.con_rotulo ? new Map((tanda.modelos ?? []).map((m) => [m.productoId, armarRotulos([m], false)[0]] as const)) : undefined;
  return { hoja, impreso: tanda.impreso, rotulos };
}

/** Deja que React monte la hoja en el `<body>`. Con un reloj y no con `requestAnimationFrame`: con la ventana del almacén minimizada o
 *  detrás de otra, el navegador no pinta cuadros y la estación se quedaba esperando con la tanda tomada (lo mismo que la de la caja). */
const darleUnMomento = () => new Promise<void>((listo) => window.setTimeout(listo, 80));

/** Las imágenes de la hoja (el logo de la empresa) decodificadas, con tope: una que no carga no frena la tanda. */
const imagenesListas = () =>
  Promise.race([
    Promise.all([...document.querySelectorAll<HTMLImageElement>(`#${ID_HOJA_ETIQUETAS}[data-estacion] img`)].map((i) => i.decode().catch(() => undefined))), // relleno-a-proposito: una imagen que no carga no frena la tanda
    new Promise((listo) => window.setTimeout(listo, 1500)),
  ]);

/**
 * La estación de etiquetas, ya encendida (se carga aparte desde `EstacionDeEtiquetas`, ADR-0674). Toma de la cola de su sede cada tanda
 * que el celular pidió con «Imprimir en el almacén», vuelve a leer las etiquetas de la base con el precio de HOY de esta sede (la misma
 * lectura de la pantalla de Etiquetas: `/api/etiquetas-de-precio/tanda`), las imprime sin cuadro con la forma (A o B) de esta computadora
 * y la marca impresa. Si no salió, vuelve a la cola. Imprime una a la vez y revisa cada 5 s y al volver a la pestaña: el pulso de la
 * pestaña (`fn_pulso`, ADR-0758) le dice si hay una tanda que tomar, y solo entonces le pregunta a la cola (`tomar_etiquetas`, que es
 * quien toma el trabajo); una vez por minuto le pregunta igual, y sin pulso, en cada vuelta, como antes;
 * sin ayudante (Windows con `--kiosk-printing`), solo la pestaña que se ve (`puedeImprimirAhora`); con el ayudante —Mac o, desde
 * ADR-0750, Windows— desde cualquier pestaña. Montada una vez en el
 * marco del ERP: imprime en cualquier pantalla del almacén. Todo va con `x-espera: no`: no tapa la pantalla con el loader.
 *
 * Con la pestaña atrás NO se pausa; solo se espacia mientras algo falla (2026-12-30): si falla el pulso, o si la cola rechaza la
 * pregunta (`anotar`), la vuelta que sigue llega al doble (10 s), después a los 20 s, a los 40 s y de ahí cada minuto, hasta que
 * responda. `tomar_etiquetas` NO lleva tiempo de espera en el navegador, a propósito: cortar la espera no cancela la toma en la base,
 * y la tanda quedaría tomada sin que nadie la imprima (vuelve a la cola a los 2 minutos, y a los 5 intentos se deja).
 */
export function EstacionDeEtiquetasActiva({ porAyudante }: { porAyudante: boolean }) {
  const sede = useSedeActiva();
  const ubicacionId = sede?.ubicacionId ?? null;
  const [trabajo, setTrabajo] = useState<Trabajo | null>(null);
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
    // Sin ayudante imprime solo la pestaña que se ve (`puedeImprimirAhora`): la de atrás no toma nada y, al volver a verse, revisa en el acto.
    const sePuede = () => puedeImprimirAhora(porAyudante, document.visibilityState === "visible");
    if (!ubicacionId || ocupada.current || !sePuede()) return;
    ocupada.current = true;
    const supabase = createClient();
    try {
      // Sin sesión no se le pregunta a la cola (ADR-0758): la base la rechazaría cada 5 s. La insignia lo dice igual que entonces.
      if (!(await haySesion())) {
        setSinCola(true);
        return;
      }
      for (let vuelta = 0; vuelta < 10 && sePuede(); vuelta++) {
        ultimaPregunta.current = relojDelPulso();
        const { data, error } = await supabase
          .rpc("tomar_etiquetas" as never, { p_ubicacion_id: ubicacionId, p_equipo: `Almacén de ${sede?.etiqueta ?? "la sede"}` } as never)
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
        if (!fila?.impresion_id) return;

        let impresa = false;
        try {
          // Sin nada que imprimir (la prenda ya no tiene código, la lectura falló), no se dice «impresa»: vuelve a la cola y, tras 5
          // intentos, se deja. Si la pestaña dejó de verse mientras se armaba la hoja, tampoco: vuelve a la cola y sale al volver.
          const trabajo = await armarTrabajo(fila, ubicacionId);
          if (trabajo) {
            setTrabajo(trabajo);
            await darleUnMomento();
            await imagenesListas();
            const nodo = document.querySelector<HTMLElement>(`#${ID_HOJA_ETIQUETAS}[data-estacion]`);
            if (nodo && sePuede()) impresa = await imprimirEtiquetasSinCuadro({ hoja: nodo, porAyudante });
          }
        } finally {
          setTrabajo(null);
        }
        await supabase.rpc("marcar_etiquetas" as never, { p_impresion_id: fila.impresion_id, p_impresa: impresa } as never).setHeader("x-espera", "no");
        if (!impresa) return;
        await darleUnMomento();
      }
    } finally {
      ocupada.current = false;
    }
  }, [ubicacionId, sede?.etiqueta, porAyudante]);

  // Cada 5 s y al volver a la pestaña. Con el ayudante también con la pestaña atrás; sin él, la pestaña de atrás no late (no podría
  // imprimir, `puedeImprimirAhora`). Sin pulso, con algo que tomar, o cuando toca la mirada de respaldo, se le pregunta a la cola; si
  // no, el pulso ya dijo cuántas tandas faltan por salir.
  useEffect(() => {
    if (!ubicacionId) return;
    const pulso = suscribirAlPulso({ ubicacionId, senales: ["etiquetas"], cadaMs: REVISAR_ETIQUETAS_CADA_MS, segundoViaje: true, oculta: porAyudante }, (latido, pedidoEn) => {
      const cola = colaDelPulso(latido, "etiquetas");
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
  }, [ubicacionId, porAyudante, revisar]);

  return (
    <>
      <InsigniaDeEstacion sinCola={sinCola} texto={textoDeLaEstacion(pendientes, sinCola)} />
      {trabajo && <HojaEtiquetasPrecio hoja={trabajo.hoja} impreso={trabajo.impreso} modo={modoDeEtiquetasGuardado()} rotulos={trabajo.rotulos} rotulosSueltos={trabajo.rotulosSueltos} estacion />}
    </>
  );
}
