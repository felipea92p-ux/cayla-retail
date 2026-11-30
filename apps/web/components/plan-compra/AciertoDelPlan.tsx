import { ClipboardList, Target } from "lucide-react";
import { Ayuda } from "@/components/Ayuda";
import { TarjetaCifra } from "@/components/ui/TarjetaCifra";
import { TituloSeccion } from "@/components/ui/TituloSeccion";
import { Vacio } from "@/components/ui/Vacio";
import { textosDelAcierto, type AciertoDelPlan as Acierto, type LecturaResultados } from "@/lib/plan-compra-resultados";

// Cuánto acertó el plan, al cerrar la campaña (ADR-0695, Felipe 2026-11-23: «una cifra en Resultados, con las agotadas aparte»). Va bajo el
// cierre: cuatro cifras en fila (de a dos bajo 1280 px, donde cuatro partían sus nombres). Solo lee. La cuenta y las frases viven en lib/plan-compra-resultados.ts (`aciertoDelPlan`,
// `textosDelAcierto`) y lib/acierto-pronostico-reglas.ts. Antes de terminar no se dibuja: una nota al pie dice qué día sale.

export function AciertoDelPlan({ r, a }: { r: LecturaResultados; a: Exclude<Acierto, { estado: "por-terminar" }> }) {
  const t = a.estado === "medido" ? textosDelAcierto(r, a) : null;
  return (
    <section data-guia="plan-resultados.acierto" aria-label="Cuánto acertó el plan" className="space-y-4">
      <TituloSeccion dato="Toda CAYLA">¿Cuánto acertó el plan?</TituloSeccion>
      {a.estado === "sin-plan" ? (
        <div className="card-cayla">
          <Vacio tamano="chico" icono={<ClipboardList />}>
            Sin plan no hay con qué comparar.
          </Vacio>
        </div>
      ) : t?.poca ? (
        <div className="card-cayla">
          <Vacio tamano="chico" icono={<Target />}>
            {t.poca}
          </Vacio>
        </div>
      ) : t ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <TarjetaCifra
            etiqueta={t.titular}
            valor={t.sesgo}
            ayuda={
              <Ayuda titulo="Contra lo vendido">
                Suma el «normal» de cada categoría con plan y lo compara con lo vendido en todas las tiendas. «Le atinó» si la diferencia cabe en lo
                que la venta sube y baja por azar.
              </Ayuda>
            }
          >
            {t.bajoTitular}
          </TarjetaCifra>
          <TarjetaCifra
            etiqueta="Error por categoría"
            valor={t.error}
            ayuda={
              <Ayuda titulo="Error por categoría">
                <span className="block">
                  Cuánto se alejó el «normal» de lo vendido en cada categoría, para arriba o para abajo, contra todo lo vendido. Una categoría que
                  vendió poco pesa poco.
                </span>
                <span className="mt-2 block">
                  «El azar» es lo que fallaría un plan que adivinó justo el promedio: la venta igual sube y baja. Si las dos cifras están cerca, el
                  plan hizo lo mejor posible.
                </span>
              </Ayuda>
            }
          >
            {t.bajoError}
          </TarjetaCifra>
          <TarjetaCifra etiqueta="Entre flojo y bueno" valor={t.rango}>
            categorías dentro de lo planeado
          </TarjetaCifra>
          <TarjetaCifra
            etiqueta="Se agotaron"
            valor={t.agotadas.valor}
            unidad={t.agotadas.unidad}
            ayuda={
              <Ayuda titulo="Se agotaron">
                Una categoría que quedó en cero en alguna tienda no entra a la cifra: ahí faltó stock, no clientes, y lo vendido es solo un piso. Si
                aun así vendió más que el «normal», el plan quedó corto seguro.
              </Ayuda>
            }
          >
            {t.agotadas.texto}
          </TarjetaCifra>
        </div>
      ) : null}
    </section>
  );
}
