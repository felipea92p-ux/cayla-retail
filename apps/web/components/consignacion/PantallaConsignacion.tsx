"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Aviso } from "@/components/ui/Aviso";
import { Chip } from "@/components/ui/Chip";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";
import { Volver } from "@/components/ui/Volver";
import { Interruptor } from "@/components/ui/campos";
import { Ayuda } from "@/components/Ayuda";
import { avisar } from "@/components/ui/Avisos";
import { HojaEtiquetasPrecio, ID_HOJA_ETIQUETAS, modoDeEtiquetasGuardado } from "@/components/impresion/HojaEtiquetasPrecio";
import { AvisoAyudanteMac, useImpresionBrother } from "@/components/impresion/useImpresionBrother";
import { pedirAlAlmacen, usePedidoAlAlmacen } from "@/components/impresion/colaDelAlmacen";
import { EtiquetarPrendas } from "@/components/consignacion/EtiquetarPrendas";
import { PrendasEnTienda } from "@/components/consignacion/PrendasEnTienda";
import { CorregirPrendaModal } from "@/components/consignacion/CorregirPrendaModal";
import { AnularPrendaModal } from "@/components/consignacion/AnularPrendaModal";
import { etiquetaDeConsignada, textoDeEnviadas, type Consignante, type PrendaConsignada } from "@/lib/consignacion-reglas";
import type { EtiquetaPrecio as DatosEtiqueta } from "@/lib/etiqueta-precio-reglas";
import type { ListasPrendaLibre } from "@/lib/prenda-sin-registrar-reglas";
import { caraDelPedido, imprimirEnElAlmacen, muestraElInterruptor } from "@/lib/etiquetas-en-el-almacen";
import { MQ_SIN_IMPRESORA } from "@/lib/imprimir-al-cobrar";

/** El aparato sin mouse (celular, tablet): ahí no hay Brother, y las etiquetas van al almacén (`lib/etiquetas-en-el-almacen.ts`). */
function suscribirAparato(avisarCambio: () => void) {
  const m = window.matchMedia(MQ_SIN_IMPRESORA);
  m.addEventListener("change", avisarCambio);
  return () => m.removeEventListener("change", avisarCambio);
}

/**
 * La pantalla de las prendas en consignación (ADR-0751): etiquetar, la tanda y «En tienda», con UNA hoja de impresión para las dos salidas
 * (lo que se acaba de guardar y lo que se reimprime de la lista). Imprime como la hoja de Recibir que lleva al stock (`LlevarAlStock`): por el
 * ayudante de la Mac o de Windows si está, o por el diálogo de Chrome; y si no salieron, se vuelven a mandar las mismas. Desde el celular
 * (o donde se encendió «Imprimir en el almacén») no imprime: manda la tanda a la cola de la sede y la estación del almacén la saca. Cómo va
 * lo dice el mismo `<Chip>` que en Etiquetas de precio y Rótulos: en el `pie` de la cabecera (por eso la cabecera vive aquí) y, con su
 * «Reintentar», junto a «Guardar», donde la persona está mirando; el interruptor también va ahí, al lado del botón que imprime, y no arriba,
 * donde aparecía después de cargar y empujaba la pantalla (Formidable 2026-12-22).
 */
export function PantallaConsignacion({
  ubicacionId,
  sede,
  consignante,
  listas,
  enTienda,
  hoy,
  impreso,
  esLider,
}: {
  ubicacionId: string;
  sede: string;
  consignante: Consignante;
  listas: ListasPrendaLibre;
  enTienda: readonly PrendaConsignada[];
  hoy: string;
  /** La fecha que dice el papel («Impreso 21.12.26»). */
  impreso: string;
  esLider: boolean;
}) {
  const [hoja, setHoja] = useState<DatosEtiqueta[]>([]);
  const [pedida, setPedida] = useState(false);
  const [noSalieron, setNoSalieron] = useState(false);
  const enVuelo = useRef(false);
  // «Imprimir en el almacén» (ADR-0670): encendido de fábrica en el aparato sin mouse; lo elegido a mano se respeta.
  const valorAlmacen = useSyncExternalStore(imprimirEnElAlmacen.suscribir, imprimirEnElAlmacen.leer, imprimirEnElAlmacen.leerEnServidor);
  const enElAlmacen = valorAlmacen === "si";
  const sinMouse = useSyncExternalStore(suscribirAparato, () => window.matchMedia(MQ_SIN_IMPRESORA).matches, () => false);
  const [pedidoAlAlmacen, setPedidoAlAlmacen] = useState<string | null>(null);
  const { estado: enCola, reintentar } = usePedidoAlAlmacen(pedidoAlAlmacen);
  // La prenda de la hoja abierta: «Corregir» o «Anular etiqueta», desde el «⋯» de su fila.
  const [corrigiendo, setCorrigiendo] = useState<PrendaConsignada | null>(null);
  const [anulando, setAnulando] = useState<PrendaConsignada | null>(null);
  const { montado, sabeComoImprimir, avisoMac, instalar, imprimirYSaber } = useImpresionBrother({
    idHoja: ID_HOJA_ETIQUETAS,
    total: hoja.length,
    pieza: "etiqueta",
    detalleEspera: "Preparando las etiquetas para la Brother…",
    // Con el ayudante la página SÍ mide 62 × 40,1 y nadie la vuelve a girar: va con la forma A, como en Etiquetas y en Recibir.
    prepararCopia: (copia) => copia.setAttribute("data-modo", "girada"),
  });

  function imprimir(prendas: readonly PrendaConsignada[]) {
    if (prendas.length === 0) return;
    // Viaja qué imprimir, nunca el precio: la estación lo lee de la base al imprimir.
    if (enElAlmacen) {
      setPedidoAlAlmacen(pedirAlAlmacen({ tipo: "consignacion", ubicacionId, prendas: prendas.map((p) => p.id), total: prendas.length }));
      return;
    }
    setHoja(prendas.map(etiquetaDeConsignada));
    setNoSalieron(false);
    setPedida(true);
  }

  // Sale apenas se sabe por dónde (ayudante o diálogo): quien tocó «Guardar e imprimir» no tiene que tocar dos veces.
  useEffect(() => {
    if (!pedida || !sabeComoImprimir || hoja.length === 0 || enVuelo.current) return;
    enVuelo.current = true;
    const cuantas = hoja.length;
    void imprimirYSaber().then((fin) => {
      enVuelo.current = false;
      setPedida(false);
      // El ayudante dijo que no: su aviso ya dice por qué, y aquí queda «Imprimir de nuevo».
      if (fin === "fallo") {
        setNoSalieron(true);
        return;
      }
      // Por el diálogo no se sabe si salieron: se dice qué se mandó y se ofrece mandarlas otra vez.
      if (fin === "dialogo") {
        avisar.exito(textoDeEnviadas(cuantas, consignante.sigla), {
          detalle: cuantas === 1 ? "Si no salió, imprímela de nuevo." : "Si no salieron, imprímelas de nuevo.",
          accion: { texto: "Imprimir de nuevo", onClick: () => setPedida(true) },
          duracion: 7000,
        });
      }
    });
  }, [pedida, sabeComoImprimir, hoja.length, imprimirYSaber, consignante.sigla]);

  const mandando = pedida || enCola?.fase === "mandando";
  const caraDelAlmacen = enCola ? caraDelPedido(enCola.fase, enCola.total) : null;
  // Junto a «Guardar»: el chip que anuncia al lector y, si no se pudo mandar, «Reintentar». En la cabecera, el mismo chip, sin repetir ni lo uno ni lo otro.
  const estadoJuntoAGuardar =
    caraDelAlmacen && enCola ? (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1" role="status" aria-live="polite">
        <Chip tono={caraDelAlmacen.tono}>{caraDelAlmacen.texto}</Chip>
        {enCola.fase === "error" && (
          <button type="button" className="btn-cayla btn-enlace" onClick={reintentar}>
            Reintentar
          </button>
        )}
      </div>
    ) : undefined;
  const interruptor = muestraElInterruptor(sinMouse, valorAlmacen) ? (
    <div className="flex items-center gap-1" data-guia="consignacion.almacen">
      <Interruptor
        activo={enElAlmacen}
        onActivo={(si) => imprimirEnElAlmacen.fijar(si ? "si" : "no")}
        etiqueta={<b className="font-semibold text-tinta">Imprimir en el almacén</b>}
      />
      <Ayuda titulo="Imprimir en el almacén">Las etiquetas no salen en este aparato: van a la cola de tu tienda, y la computadora de la Brother las imprime sola.</Ayuda>
    </div>
  ) : undefined;

  return (
    <div className="space-y-8">
      <EncabezadoPagina
        sede={sede}
        titulo={`Prendas de ${consignante.sigla}`}
        volver={<Volver href="/recibir" a="Recibir mercadería" />}
        subtitulo={`Prendas que ${consignante.nombre} deja para vender. Cada una lleva su código ${consignante.sigla}: no entran al catálogo ni al stock de CAYLA.`}
        // Cómo va la tanda mandada al almacén, bajo la cabecera: es un estado (ADR-0220, `pie`), igual que en Etiquetas de precio y en Rótulos.
        // Para quien vuelve a la pantalla: el que anuncia y ofrece «Reintentar» es el de junto a «Guardar».
        pie={caraDelAlmacen ? <Chip tono={caraDelAlmacen.tono}>{caraDelAlmacen.texto}</Chip> : undefined}
      />
      {avisoMac && !enElAlmacen && (
        <AvisoAyudanteMac {...avisoMac} instalar={instalar} mientras="Mientras tanto, se imprime con el diálogo de Chrome: la etiqueta sale, pero con papel de sobra." />
      )}
      {noSalieron && (
        <Aviso
          tono="error"
          titulo="Las etiquetas no salieron"
          accion={
            <button type="button" className="btn-cayla btn-enlace" onClick={() => setPedida(true)}>
              Imprimir de nuevo
            </button>
          }
        />
      )}
      <EtiquetarPrendas
        ubicacionId={ubicacionId}
        sede={sede}
        consignante={consignante}
        listas={listas}
        enTienda={enTienda}
        impreso={impreso}
        imprimiendo={mandando}
        onGuardadas={imprimir}
        interruptor={interruptor}
        estadoDelAlmacen={estadoJuntoAGuardar}
      />
      <PrendasEnTienda
        prendas={enTienda}
        hoy={hoy}
        sigla={consignante.sigla}
        imprimiendo={mandando}
        esLider={esLider}
        onReimprimir={(p) => imprimir([p])}
        onCorregir={setCorrigiendo}
        onAnular={setAnulando}
      />
      {corrigiendo && (
        <CorregirPrendaModal
          prenda={corrigiendo}
          ubicacionId={ubicacionId}
          sede={sede}
          listas={listas}
          enTienda={enTienda}
          onCerrar={() => setCorrigiendo(null)}
          // Lo corregido sale en una etiqueta nueva, con el mismo código: la de antes deja de valer.
          onCorregida={(p) => imprimir([p])}
        />
      )}
      {anulando && <AnularPrendaModal prenda={anulando} ubicacionId={ubicacionId} sede={sede} onCerrar={() => setAnulando(null)} />}
      {montado && <HojaEtiquetasPrecio hoja={hoja} impreso={impreso} modo={modoDeEtiquetasGuardado()} />}
    </div>
  );
}
