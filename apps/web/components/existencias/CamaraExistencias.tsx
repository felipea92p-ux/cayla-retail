"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { EscanerConteo, type LecturaConteo } from "@/components/EscanerConteo";
import { avisar } from "@/components/ui/Avisos";
import { Boton } from "@/components/ui/campos";
import { SegmentoDeslizante } from "@/components/ui/SegmentoDeslizante";
import { useTandaEnCamara } from "@/components/existencias/useTandaEnCamara";
import { aPrendasBajables } from "@/lib/bajada-reglas";
import { sonidoDeLecturaCamara } from "@/lib/escaner-reglas";
import type { FilaStock } from "@/lib/inventario-v2";
import { avisarLectura } from "@/lib/sonido-conteo";
import { hrefDeTanda, textoDeListo } from "@/lib/tanda-en-camara";

type Modo = "ver" | "tandas";

/**
 * «Escanear prenda» de Existencias (Felipe 2026-12-23): UNA cámara, abierta, que hace dos cosas.
 *  · «Ver la prenda»: lee una etiqueta y abre esa prenda.
 *  · «Bajar en tandas»: lee una tras otra y arma la tanda; «Listo» lleva a Bajar al piso con lo escaneado ya en la lista.
 * Cambiar de modo no cierra ni vuelve a pedir la cámara: solo cambia lo que dice la bandeja, que mide lo mismo en los dos. El visor es
 * el de la ráfaga (`EscanerConteo`), el mismo de Bajar al piso y Conteo; las reglas de la tanda, `useTandaEnCamara`.
 */
export function CamaraExistencias({
  stock,
  ubicacionId,
  sede,
  conTandas,
  onPrenda,
  onEscribir,
  onClose,
}: {
  stock: readonly FilaStock[];
  ubicacionId: string;
  sede: string;
  /** Ofrecer «Bajar en tandas»: su cuenta puede bajar en esta sede y el aparato es táctil (en el computador manda la pistola). */
  conTandas: boolean;
  /** En «Ver la prenda»: abre la prenda de ese código. Dice si la encontró. */
  onPrenda: (codigo: string) => boolean;
  onEscribir: () => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const [yendo, ir] = useTransition();
  const [modo, setModo] = useState<Modo>("ver");
  const prendas = useMemo(() => aPrendasBajables(stock), [stock]);
  const colores = useMemo(() => new Map(stock.map((f) => [f.varianteId, f.colorHex] as const)), [stock]);
  // La cámara sigue a la vista hasta que la otra pantalla está lista: entre las dos no se asoma Existencias.
  const irA = (href: string) => ir(() => router.push(href));
  const tanda = useTandaEnCamara({ ubicacionId, sede, prendas, colorDe: (id) => colores.get(id) ?? null, irA });
  const enTandas = modo === "tandas";

  // «Listo» está a un toque: la pantalla que sigue se va trayendo mientras se escanea.
  useEffect(() => {
    if (enTandas) router.prefetch(tanda.href);
  }, [enTandas, router, tanda.href]);

  function cambiarModo(clave: string) {
    tanda.cerrarPregunta();
    if (clave === "tandas") tanda.empezar();
    setModo(clave === "tandas" ? "tandas" : "ver");
  }

  function alLeer(codigo: string): LecturaConteo {
    if (enTandas) return tanda.leer(codigo);
    // El bip dice si la encontró (abre su talla) o no (queda buscada en la lista): grave = «mira la pantalla».
    const encontrada = onPrenda(codigo);
    avisarLectura(sonidoDeLecturaCamara(encontrada ? "verde" : "ambar"));
    return encontrada ? { encontrada, referencia: "", detalle: "", sku: "", cantidad: 1 } : { encontrada, codigo };
  }

  function alCerrar() {
    onClose();
    if (!tanda.cambio || tanda.prendas === 0) return;
    // La ✕ no borra nada: la tanda queda en el aparato y se dice dónde seguirla.
    avisar.aviso("Tu tanda quedó guardada", {
      detalle: tanda.prendas === 1 ? "1 prenda sin confirmar" : `${tanda.prendas} prendas sin confirmar`,
      accion: { texto: "Ver la lista", onClick: () => router.push(hrefDeTanda()) },
    });
  }

  return (
    <EscanerConteo
      onCodigo={alLeer}
      onEscribir={onEscribir}
      onClose={alCerrar}
      actual={enTandas ? tanda.actual : null}
      onPaso={tanda.onPaso}
      pregunta={enTandas ? tanda.pregunta : undefined}
      aviso={
        enTandas && tanda.aviso ? (
          <div className="flex w-full items-center gap-3">
            <p className="min-w-0 flex-1 text-sm text-tinta">{tanda.aviso.texto}</p>
            {tanda.aviso.accion && (
              <button type="button" onClick={tanda.aviso.accion.onClick} disabled={yendo} className="btn-cayla btn-secundario btn-chico shrink-0">
                {tanda.aviso.accion.texto}
              </button>
            )}
          </div>
        ) : undefined
      }
      textos={{
        titulo: "Escanear prenda",
        subtitulo: enTandas ? "Pasa las etiquetas una tras otra y toca «Listo» al terminar." : "Centra la etiqueta de la prenda en el cuadro.",
        etiqueta: "Escanear prenda",
        ayuda: "",
        enCurso: "",
        vacio: enTandas ? "Pasa las etiquetas una tras otra." : "Centra la etiqueta en el cuadro.",
      }}
      cabecera={
        conTandas ? (
          <SegmentoDeslizante
            forma="modo"
            etiqueta="Qué hacer con la cámara"
            valor={modo}
            onCambio={cambiarModo}
            opciones={[
              { clave: "ver", etiqueta: "Ver la prenda" },
              { clave: "tandas", etiqueta: "Bajar en tandas" },
            ]}
            // Sin íconos: con ellos las dos palabras no entran en un celular de 375 px. Cada una mide lo suyo y se reparten lo que sobra.
            className="flex w-full whitespace-nowrap [&>button]:min-w-0 [&>button]:flex-auto [&>button]:justify-center max-[350px]:[&>button]:px-1.5 max-[350px]:[&>button]:tracking-wide!"
          />
        ) : undefined
      }
      pie={
        enTandas ? (
          <Boton key="listo" peso="primario" cargando={yendo} textoCargando="Abriendo la lista…" onClick={() => irA(tanda.href)} className="h-12 w-full">
            {textoDeListo(tanda.prendas)}
          </Boton>
        ) : (
          <button key="escribir" type="button" onClick={onEscribir} className="btn-cayla btn-secundario h-12 w-full">
            <Search aria-hidden className="h-4 w-4" />
            Buscar escribiendo
          </button>
        )
      }
    />
  );
}
