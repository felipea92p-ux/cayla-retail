import { Ayuda } from "@/components/Ayuda";
import { TituloSeccion } from "@/components/ui/TituloSeccion";
import { Encabezado, Tabla, celda, fila } from "@/components/ui/Tabla";
import type { TasaDelTaller } from "@/lib/costo-con-taller-reglas";
import { textoCosto, type OrdenPagina } from "@/lib/orden-pagina-reglas";

// El costo de la orden (ADR-0400, decisión 4 y «Pantallas» punto 2; vista D): estimado contra real por concepto — la tela, los avíos y cada servicio de afuera —, el total y lo que sale
// por prenda. Nadie lo teclea: sale de la tela usada y de lo que cada servicio devolvió (devengado). Donde todavía no hay real se dice cuándo lo habrá («al volver», «al cerrar»), no se
// pone un cero. Solo se dibuja si quien mira ve los costos del Taller (`textoCosto` devuelve null si no).
//
// «Con el Taller» (ADR-0732, decisión 1): debajo de «Por prenda», el mismo costo con la tasa del Taller sumada (planilla y gastos, `getTasaDelTaller`). Solo le llega a quien ve
// Eficiencia; el costo de la prenda no cambia. Sin planilla dice qué falta, nunca un cero.

const PLANTILLA = "@min-[28rem]:grid-cols-[minmax(0,1fr)_6.5rem_6.5rem]";
const EN_COLUMNAS = "hidden @min-[28rem]:block";

export function CostoDeLaOrden({ datos, tasa = null }: { datos: OrdenPagina; tasa?: TasaDelTaller | null }) {
  const costo = textoCosto(datos, tasa);
  const conTaller = costo?.conElTaller ?? null;
  if (!costo) return null;
  const real = (texto: string, pendiente: boolean) => <span className={pendiente ? "op-pendiente" : undefined}>{texto}</span>;
  return (
    <section data-guia="prod-orden.costo" aria-label="Costo de la orden" className="@container op-bloque">
      <TituloSeccion dato="estimado · real, en soles">Costo</TituloSeccion>
      <Tabla>
        <div className={EN_COLUMNAS}>
          <Encabezado plantilla={PLANTILLA} visible="grid" columnas={[{ titulo: "Concepto" }, { titulo: "Estimado", alinear: "der" }, { titulo: "Real", alinear: "der" }]} />
        </div>
        {costo.filas.map((f) => (
          <div key={f.clave} className={fila(PLANTILLA)}>
            <span className={celda("izq", "whitespace-normal")}>
              <span className="block text-tinta">{f.concepto}</span>
              {f.detalle && <span className="op-sub">{f.detalle}</span>}
            </span>
            <span className={celda("der", EN_COLUMNAS)}>{f.estimado}</span>
            <span className={celda("der", EN_COLUMNAS)}>{real(f.real, f.realPendiente)}</span>
            <span className="op-sub @min-[28rem]:hidden">
              estimado {f.estimado} · real {real(f.real, f.realPendiente)}
            </span>
          </div>
        ))}
        <div className={fila(PLANTILLA, "op-total")}>
          <span className={celda("izq")}>Total · S/</span>
          <span className={celda("der", EN_COLUMNAS)}>{costo.total.estimado}</span>
          <span className={celda("der", EN_COLUMNAS)}>{costo.total.real}</span>
          <span className="@min-[28rem]:hidden">
            estimado {costo.total.estimado} · real {costo.total.real}
          </span>
        </div>
        <div className={fila(PLANTILLA)}>
          <span className={celda("izq")}>Por prenda · S/</span>
          <span className={celda("der", EN_COLUMNAS)}>{costo.porPrenda.estimado}</span>
          <span className={celda("der", EN_COLUMNAS)}>{real(costo.porPrenda.real, costo.porPrenda.realPendiente)}</span>
          <span className="op-sub @min-[28rem]:hidden">
            estimado {costo.porPrenda.estimado} · real {real(costo.porPrenda.real, costo.porPrenda.realPendiente)}
          </span>
        </div>
        {conTaller &&
          ("falta" in conTaller ? (
            <div className={fila(PLANTILLA)}>
              <span className={celda("izq")}>
                Con el Taller{" "}
                <Ayuda titulo="Con el Taller">{conTaller.ayuda}</Ayuda>
              </span>
              <span className={celda("der", "text-tenue @min-[28rem]:col-span-2")}>{conTaller.falta}</span>
            </div>
          ) : (
            <div className={fila(PLANTILLA)}>
              <span className={celda("izq")}>
                Con el Taller{" "}
                <Ayuda titulo="Con el Taller">{conTaller.ayuda}</Ayuda>
              </span>
              <span className={celda("der", EN_COLUMNAS)}>{conTaller.estimado}</span>
              <span className={celda("der", EN_COLUMNAS)}>{real(conTaller.real, conTaller.realPendiente)}</span>
              <span className="op-sub @min-[28rem]:hidden">
                estimado {conTaller.estimado}, real {real(conTaller.real, conTaller.realPendiente)}
              </span>
            </div>
          ))}
      </Tabla>
      {costo.sinCosto && <p className="op-sub mt-2">Todavía sin tela ni avíos declarados: el costo no se conoce todavía, no es cero.</p>}
    </section>
  );
}
