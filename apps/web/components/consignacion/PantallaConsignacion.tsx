"use client";

import { useEffect, useRef, useState } from "react";
import { Aviso } from "@/components/ui/Aviso";
import { avisar } from "@/components/ui/Avisos";
import { HojaEtiquetasPrecio, ID_HOJA_ETIQUETAS, modoDeEtiquetasGuardado } from "@/components/impresion/HojaEtiquetasPrecio";
import { AvisoAyudanteMac, useImpresionBrother } from "@/components/impresion/useImpresionBrother";
import { EtiquetarPrendas } from "@/components/consignacion/EtiquetarPrendas";
import { PrendasEnTienda } from "@/components/consignacion/PrendasEnTienda";
import { etiquetaDeConsignada, textoDeEnviadas, type Consignante, type PrendaConsignada } from "@/lib/consignacion-reglas";
import type { EtiquetaPrecio as DatosEtiqueta } from "@/lib/etiqueta-precio-reglas";
import type { ListasPrendaLibre } from "@/lib/prenda-sin-registrar-reglas";

/**
 * La pantalla de las prendas en consignación (ADR-0751): etiquetar, la tanda y «En tienda», con UNA hoja de impresión para las dos salidas
 * (lo que se acaba de guardar y lo que se reimprime de la lista). Imprime como la hoja de Recibir que lleva al stock (`LlevarAlStock`): por el
 * ayudante de la Mac o de Windows si está, o por el diálogo de Chrome; y si no salieron, se vuelven a mandar las mismas.
 */
export function PantallaConsignacion({
  ubicacionId,
  sede,
  consignante,
  listas,
  enTienda,
  hoy,
  impreso,
}: {
  ubicacionId: string;
  sede: string;
  consignante: Consignante;
  listas: ListasPrendaLibre;
  enTienda: readonly PrendaConsignada[];
  hoy: string;
  /** La fecha que dice el papel («Impreso 21.12.26»). */
  impreso: string;
}) {
  const [hoja, setHoja] = useState<DatosEtiqueta[]>([]);
  const [pedida, setPedida] = useState(false);
  const [noSalieron, setNoSalieron] = useState(false);
  const enVuelo = useRef(false);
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

  return (
    <div className="space-y-8">
      {avisoMac && (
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
        imprimiendo={pedida}
        onGuardadas={imprimir}
      />
      <PrendasEnTienda prendas={enTienda} hoy={hoy} sigla={consignante.sigla} imprimiendo={pedida} onReimprimir={(p) => imprimir([p])} />
      {montado && <HojaEtiquetasPrecio hoja={hoja} impreso={impreso} modo={modoDeEtiquetasGuardado()} />}
    </div>
  );
}
