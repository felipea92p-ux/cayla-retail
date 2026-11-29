"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { HojaDeDescuento, PieDeDescuento } from "@/components/punto-de-venta/HojaDeDescuento";
import { PanelDescuento } from "@/components/punto-de-venta/PanelDescuento";
import type { DescuentoForm, ItemCarrito } from "@/components/PuntoDeVenta";
import { cuentaDelDescuento } from "@/lib/descuento-cuenta-reglas";
import { numeroDeMonto } from "@/lib/monto-plata-reglas";
import { aplicarAlApartado, type DescuentoManual, type LineaDescontada } from "@/lib/apartar-descuento-reglas";

// El descuento a mano de Apartados (ADR-0584) con las MISMAS piezas del descuento de Vender (Felipe 2026-11-28, «una función, una pieza»;
// ADR-0358): `PanelDescuento` (¿A qué prendas?, ¿Cuánto?, ¿Por qué?, el argumento pasado el 15 %) y su pie («Quedaría en» y «Aplicar descuento
// −10 %»). Hasta hoy Apartados tenía su propia hoja, copiada del ticket de Vender el 2026-10-30; Vender pasó a la hoja lateral el 2026-11-02 y
// Apartados se quedó con la de antes. Las cuentas siguen siendo las del apartado (`apartar-descuento-reglas.ts`: el descuento se guarda por
// prenda y lo conserva hasta que recoja) y la base lo vuelve a exigir al apartar (`fn_exigir_descuento_manual`): esto solo guía.
//
// Dos formas, una por lugar, como en Vender: en el escritorio de Apartar, la hoja lateral sobre lo escaneado (`HojaDescuentoApartado`); en el
// celular y dentro de «Editar apartado», una hoja que sube (`DescuentoApartado`).

const TODO = "Todo el apartado";

type Props = {
  /** Las prendas del apartado con el descuento que ya llevan. */
  lineas: readonly LineaDescontada[];
  /** Cómo se nombra cada prenda en la lista («Blusa Emma, terracota, talla M»). */
  nombreDe: (varianteId: string) => string;
  /** Las que arrancan marcadas: todas, o la línea desde la que se abrió. */
  elegidasAlAbrir: readonly string[];
  /** Los descuentos a mano de TODAS las prendas del apartado, después de aplicar. */
  onAplicar: (descuentos: Record<string, DescuentoManual>) => void;
  onQuitar: (varianteIds: string[]) => void;
  onClose: () => void;
};

/** El formulario de Vender sobre las prendas del apartado: el mismo estado (`DescuentoForm`) y las mismas filas (`ItemCarrito`). */
function useDescuentoDeApartado({ lineas, nombreDe, elegidasAlAbrir, onAplicar, onQuitar }: Omit<Props, "onClose">) {
  const todas = lineas.map((l) => l.varianteId);
  const [descuento, setDescuento] = useState<DescuentoForm>(() => ({
    modo: "porcentaje",
    pct: "",
    monto: "",
    // `null` es «todo el apartado»: así, si se suma una prenda con la hoja abierta, también entra.
    elegidas: elegidasAlAbrir.length >= lineas.length ? null : [...elegidasAlAbrir],
    razon: "",
    razonOtro: "",
    argumento: "",
  }));
  // La línea del apartado ya trae la forma del ticket (`LineaDescontada`); le falta cómo se llama, que es lo que dice cada fila.
  const carrito: ItemCarrito[] = lineas.map((l) => ({ ...l, referencia: nombreDe(l.varianteId), sku: "", codigo: null, stockAqui: 0 }));
  const alcanzadas = descuento.elegidas ?? todas;
  return {
    descuento,
    onDescuento: (cambio: Partial<DescuentoForm>) => setDescuento((actual) => ({ ...actual, ...cambio })),
    carrito,
    aplicar: () => {
      const valor = numeroDeMonto(descuento.modo === "monto" ? descuento.monto : descuento.pct);
      onAplicar(aplicarAlApartado(lineas, descuento.modo, valor, alcanzadas, { razon: descuento.razon, razonOtro: descuento.razonOtro, argumento: descuento.argumento }));
    },
    // El de campaña no se quita (no se guarda como descuento a mano): `quitarDelApartado` solo borra lo puesto a mano.
    quitar: () => onQuitar([...alcanzadas]),
  };
}

/** La hoja lateral del escritorio de Apartar: la de Vender, con «Por apartar» quieto a la vista. El velo, Esc y dónde va los pone Apartar. */
export function HojaDescuentoApartado(props: Props) {
  const { onClose } = props;
  const d = useDescuentoDeApartado(props);
  return (
    <HojaDeDescuento
      descuento={d.descuento}
      onDescuento={d.onDescuento}
      carrito={d.carrito}
      vale={null}
      bloqueado={false}
      todo={TODO}
      onAplicar={() => {
        d.aplicar();
        onClose();
      }}
      onQuitar={() => {
        d.quitar();
        onClose();
      }}
      onVolver={onClose}
    />
  );
}

/** La hoja que sube: en el celular de Apartar y dentro de «Editar apartado». El mismo cuerpo y el mismo pie que la hoja lateral. */
export function DescuentoApartado({
  totalAparte = 0,
  ...props
}: Props & {
  /** Lo que el apartado ya lleva y esta hoja no descuenta (al sumar a uno ya hecho, las prendas que ya estaban): entra al «Quedaría en». */
  totalAparte?: number;
}) {
  const d = useDescuentoDeApartado(props);
  const cuenta = cuentaDelDescuento(d.descuento, d.carrito, null);
  return (
    <Modal titulo="Descuento" onClose={props.onClose} tamano="mediana" conCerrar>
      {(cerrar) => (
        <div className="space-y-6">
          <PanelDescuento descuento={d.descuento} onDescuento={d.onDescuento} carrito={d.carrito} cuenta={cuenta} bloqueado={false} todo={TODO} />
          <PieDeDescuento
            className="pie-hoja-fijo flex flex-wrap items-center justify-between gap-x-6 gap-y-3 pt-4"
            cuenta={cuenta}
            bloqueado={false}
            quedaria={totalAparte + cuenta.totalConDescuento}
            onAplicar={() => {
              d.aplicar();
              cerrar();
            }}
            onQuitar={() => {
              d.quitar();
              cerrar();
            }}
          />
        </div>
      )}
    </Modal>
  );
}
