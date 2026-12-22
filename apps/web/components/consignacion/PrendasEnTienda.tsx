"use client";

import { Clock, Palette, Ruler, Tags } from "lucide-react";
import { Encabezado, Tabla, celda, fila, type Columna } from "@/components/ui/Tabla";
import { TituloSeccion } from "@/components/ui/TituloSeccion";
import { LineaDeDatos } from "@/components/ui/LineaDeDatos";
import { MiniaturaPrenda } from "@/components/ui/PrendaCelda";
import { Vacio } from "@/components/ui/Vacio";
import { BotonImprimir } from "@/components/ui/BotonImprimir";
import { desdeCuando, type PrendaConsignada } from "@/lib/consignacion-reglas";

// Desde cuándo está va con la talla y el color (`LineaDeDatos`), no en su columna: así la prenda tiene ancho para su nombre.
const PLANTILLA = "sm:grid-cols-[7rem_minmax(0,1fr)_6rem_8.5rem]";
const COLUMNAS: Columna[] = [{ titulo: "Código" }, { titulo: "Prenda" }, { titulo: "Precio", alinear: "der" }, { titulo: "", alinear: "der" }];

/** Las prendas del dueño que están en esta tienda (ADR-0751), la más nueva primero: su código, qué es, su precio y desde cuándo está. */
export function PrendasEnTienda({
  prendas,
  hoy,
  sigla,
  imprimiendo,
  onReimprimir,
}: {
  prendas: readonly PrendaConsignada[];
  hoy: string;
  sigla: string;
  /** Ya hay etiquetas yendo a la impresora: no se manda otra hasta que salgan. */
  imprimiendo: boolean;
  /** Vuelve a imprimir la etiqueta de una prenda (se perdió, se rompió): el mismo código, el mismo precio. */
  onReimprimir: (prenda: PrendaConsignada) => void;
}) {
  return (
    <section aria-labelledby="consignacion-en-tienda" className="space-y-4" data-guia="consignacion.en-tienda">
      <TituloSeccion id="consignacion-en-tienda" cuenta={prendas.length}>
        En tienda
      </TituloSeccion>
      <Tabla>
        {prendas.length === 0 ? (
          <div className="px-5 py-4">
            <Vacio tamano="chico" icono={<Tags aria-hidden />}>
              Todavía no hay prendas de {sigla} en esta tienda.
            </Vacio>
          </div>
        ) : (
          <>
            <Encabezado columnas={COLUMNAS} plantilla={PLANTILLA} />
            {prendas.map((p, i) => (
              <div key={p.id} className={fila(PLANTILLA, "items-center")}>
                <span className={celda("izq", "text-detalle tabular-nums text-secundario")}>{p.codigo}</span>
                <span className={celda("izq", "flex items-center gap-3")}>
                  <MiniaturaPrenda fotoUrl={null} colorHex={p.colorHex} prefijo={p.categoriaPrefijo} familia={p.categoriaFamilia} categoria={p.categoria} />
                  <span className="min-w-0">
                    <span className="block truncate text-sm text-tinta">{p.categoria}</span>
                    <LineaDeDatos
                      datos={[
                        { icono: Ruler, rotulo: "Talla", valor: p.talla },
                        { icono: Palette, rotulo: "Color", valor: p.color },
                        { icono: Clock, rotulo: "En tienda desde", valor: desdeCuando(p.etiquetadaEn, hoy) },
                      ]}
                    />
                  </span>
                </span>
                <span className={celda("der", "text-sm text-tinta")}>S/&nbsp;{p.precio.toFixed(2)}</span>
                <span className="flex min-w-0 justify-start sm:justify-end">
                  <BotonImprimir chico onClick={() => onReimprimir(p)} disabled={imprimiendo} title={`Volver a imprimir la etiqueta ${p.codigo}`} guia={i === 0 ? "consignacion.reimprimir" : undefined}>
                    Reimprimir
                  </BotonImprimir>
                </span>
              </div>
            ))}
          </>
        )}
      </Tabla>
    </section>
  );
}
