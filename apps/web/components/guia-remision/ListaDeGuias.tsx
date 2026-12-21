import Link from "next/link";
import { FileText } from "lucide-react";
import { Chip, type TonoChip } from "@/components/ui/Chip";
import { Encabezado, Tabla, celda, fila, type Columna } from "@/components/ui/Tabla";
import { Vacio } from "@/components/ui/Vacio";
import { diaDicho, numeroDeGuia, textoEstadoGuia, type EstadoGuia } from "@/lib/guias-remision-reglas";
import { rutaDeUnaGuia } from "@/lib/traslados-guia-reglas";
import type { GuiaEnLista } from "@/lib/guias-remision-lecturas";

// La lista de guías de remisión (ADR-0748): las de las sedes que envía quien mira (o todas, si es líder), las más nuevas primero. Cada fila
// lleva a su guía, donde se imprime, se corrige o se le pregunta a SUNAT. Solo se lee: emitir vive en el botón de la cabecera.

const TONO: Record<EstadoGuia, TonoChip> = { pendiente: "ambar", enviado: "pizarra", aceptado: "verde", rechazado: "rojo", anulado: "apagado" };
const PLANTILLA = "sm:grid-cols-[7rem_minmax(0,1.5fr)_minmax(0,1fr)_5rem_15.5rem]";
const COLUMNAS: Columna[] = [
  { titulo: "Guía" },
  { titulo: "De dónde a dónde" },
  { titulo: "Sale de" },
  { titulo: "Prendas", alinear: "der" },
  { titulo: "Estado" },
];

export function ListaDeGuias({ guias, error }: { guias: GuiaEnLista[]; error: string | null }) {
  if (error) {
    return (
      <div className="card-cayla">
        <Vacio icono={<FileText />} titulo="No se pudieron leer las guías" tamano="chico">
          Recarga la página; si sigue igual, avísale a un líder.
        </Vacio>
      </div>
    );
  }
  if (guias.length === 0) {
    return (
      <div className="card-cayla">
        <Vacio icono={<FileText />} titulo="Todavía no hay guías">
          Las que emitas, con traslado o sin él, aparecen aquí.
        </Vacio>
      </div>
    );
  }
  return (
    <Tabla guia="guias.lista">
      <Encabezado columnas={COLUMNAS} plantilla={PLANTILLA} />
      {guias.map((g) => (
        <Link key={g.id} href={rutaDeUnaGuia(g.id)} className={fila(PLANTILLA)}>
          {/* En el teléfono, tres líneas: el número con su estado, de dónde a dónde, y qué y cuándo con sus prendas. */}
          <span className={celda("izq", "flex items-center justify-between gap-3 font-semibold text-tinta")}>
            {numeroDeGuia(g)}
            <span className="sm:hidden">
              <Chip tono={TONO[g.estado]}>{textoEstadoGuia(g.estado)}</Chip>
            </span>
          </span>
          <span className={celda("izq", "text-tinta")}>{`${g.origen} a ${g.destino}`}</span>
          <span className={celda("izq", "text-secundario")}>
            {g.traslado_numero !== null ? `Traslado ${g.traslado_numero}` : "Sin traslado"}
            {`, ${diaDicho(g.fecha_emision)}`}
            <span className="sm:hidden">{`, ${g.unidades} ${g.unidades === 1 ? "prenda" : "prendas"}`}</span>
          </span>
          <span className={celda("der", "hidden text-tinta sm:block")}>{g.unidades}</span>
          <span className={celda("izq", "hidden sm:block")}>
            <Chip tono={TONO[g.estado]}>{textoEstadoGuia(g.estado)}</Chip>
          </span>
        </Link>
      ))}
    </Tabla>
  );
}
