"use client";

import { Palette, Ruler, Tags } from "lucide-react";
import { Encabezado, Tabla, celda, fila, type Columna } from "@/components/ui/Tabla";
import { TituloSeccion } from "@/components/ui/TituloSeccion";
import { LineaDeDatos } from "@/components/ui/LineaDeDatos";
import { MiniaturaPrenda } from "@/components/ui/PrendaCelda";
import { Vacio } from "@/components/ui/Vacio";
import { desdeCuando, type PrendaConsignada } from "@/lib/consignacion-reglas";

const PLANTILLA = "sm:grid-cols-[7.5rem_minmax(0,1fr)_6rem_7rem]";
const COLUMNAS: Columna[] = [{ titulo: "Código" }, { titulo: "Prenda" }, { titulo: "Precio", alinear: "der" }, { titulo: "En tienda", alinear: "der" }];

/** Las prendas del dueño que están en esta tienda (ADR-0751), la más nueva primero: su código, qué es, su precio y desde cuándo está. */
export function PrendasEnTienda({ prendas, hoy, sigla }: { prendas: readonly PrendaConsignada[]; hoy: string; sigla: string }) {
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
            {prendas.map((p) => (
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
                      ]}
                    />
                  </span>
                </span>
                <span className={celda("der", "text-sm text-tinta")}>S/&nbsp;{p.precio.toFixed(2)}</span>
                <span className={celda("der", "text-detalle text-secundario")}>{desdeCuando(p.etiquetadaEn, hoy)}</span>
              </div>
            ))}
          </>
        )}
      </Tabla>
    </section>
  );
}
