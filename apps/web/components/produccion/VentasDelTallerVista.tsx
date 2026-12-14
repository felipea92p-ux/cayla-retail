import { Store } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { SelectorMesEnUrl } from "@/components/ui/SelectorMes";
import { Encabezado, Tabla, celda, fila } from "@/components/ui/Tabla";
import { TarjetaCifra } from "@/components/ui/TarjetaCifra";
import { TituloSeccion } from "@/components/ui/TituloSeccion";
import { Vacio } from "@/components/ui/Vacio";
import type { Mes } from "@/lib/facturacion-reglas";
import { soles } from "@/lib/flujo-caja-reglas";
import { alcanzaParaElMes, celdaSoles, tarjetaAlcanza, totalesDelTaller, type VentasDelTaller } from "@/lib/ventas-del-taller-reglas";

// Producción ▸ Ventas (ADR-0739, actividad 9; ficha docs/milimetro/ventas-del-taller.md): lo que el Taller les vendió a las tiendas en un mes, para
// su teléfono. Tres cifras (lo cobrado, lo que sigue a prueba y si alcanza para su mes) y, por tienda, lo entregado, lo devuelto, lo cobrado y lo
// que sigue a prueba. Sin sus gastos uno por uno ni la planilla (Felipe 2026-12-08). Solo mira: no guarda nada.

const PLANTILLA = "sm:grid-cols-[minmax(0,1fr)_6rem_6rem_6rem_7rem]";

/** Una cifra de la fila: en el celular la tabla no tiene títulos, así que lleva su rótulo delante («Entregado: S/ 150»). */
function CeldaConRotulo({ rotulo, valor }: { rotulo: string; valor: number }) {
  return (
    <span className={celda("der", "text-sm text-tinta")}>
      <span className="text-secundario sm:hidden">{rotulo}: </span>
      {celdaSoles(valor)}
    </span>
  );
}

export function VentasDelTallerVista({ ventas, falla, mes, actual }: { ventas: VentasDelTaller | null; falla: string | null; mes: Mes; actual: Mes }) {
  const selector = <SelectorMesEnUrl ruta="/produccion/ventas" mes={mes} actual={actual} guia="prod-ventas.mes" />;
  if (!ventas) {
    return (
      <div className="space-y-6">
        {selector}
        <Aviso tono="error">{falla ?? "No se pudieron leer las ventas del Taller."} Vuelve a cargar la página en un rato.</Aviso>
      </div>
    );
  }
  const t = totalesDelTaller(ventas);
  const alcanza = tarjetaAlcanza(alcanzaParaElMes(t, ventas.gastoMes));
  return (
    <div className="space-y-6">
      {selector}
      <section className="grid gap-3 sm:grid-cols-3" data-guia="prod-ventas.cifras">
        <TarjetaCifra etiqueta="Cobrado" valor={soles(t.cobrado)}>
          sin IGV
        </TarjetaCifra>
        <TarjetaCifra etiqueta="Sigue a prueba" valor={soles(t.aPrueba)}>
          se cobra cuando la tienda lo vende
        </TarjetaCifra>
        <TarjetaCifra etiqueta="Para pagar tu mes" valor={alcanza.valor}>
          {alcanza.pie}
        </TarjetaCifra>
      </section>

      <section className="space-y-3" data-guia="prod-ventas.tiendas">
        <TituloSeccion cuenta={ventas.porTienda.length}>Por tienda</TituloSeccion>
        {ventas.porTienda.length === 0 ? (
          <Vacio icono={<Store />} titulo="Este mes no les vendiste a las tiendas">
            Las cajas que mandas aparecen aquí cuando la tienda las recibe.
          </Vacio>
        ) : (
          <Tabla>
            <Encabezado
              plantilla={PLANTILLA}
              columnas={[
                { titulo: "Tienda" },
                { titulo: "Entregado", alinear: "der" },
                { titulo: "Devuelto", alinear: "der" },
                { titulo: "Cobrado", alinear: "der" },
                { titulo: "Sigue a prueba", alinear: "der" },
              ]}
            />
            {ventas.porTienda.map((x) => (
              <div key={x.tiendaId} className={fila(PLANTILLA)} role="row">
                <span className={celda("izq", "text-sm font-medium text-tinta")}>{x.nombre}</span>
                <CeldaConRotulo rotulo="Entregado" valor={x.entregado} />
                <CeldaConRotulo rotulo="Devuelto" valor={x.devuelto} />
                <CeldaConRotulo rotulo="Cobrado" valor={x.cobrado} />
                <CeldaConRotulo rotulo="Sigue a prueba" valor={x.aPrueba} />
              </div>
            ))}
          </Tabla>
        )}
      </section>
    </div>
  );
}
