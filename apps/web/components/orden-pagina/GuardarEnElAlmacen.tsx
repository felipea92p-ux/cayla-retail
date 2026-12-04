"use client";

import { useState } from "react";
import { AnotarLoUsadoModal } from "@/components/orden-pagina/AnotarLoUsadoModal";
import { EditarTelaModal } from "@/components/orden-pagina/EditarTelaModal";
import { PasarAlStockModal } from "@/components/orden-pagina/PasarAlStockModal";
import { PrecioDelTallerModal } from "@/components/orden-pagina/PrecioDelTallerModal";
import { Boton } from "@/components/ui/campos";
import { TEXTO_GUARDAR_EN_EL_ALMACEN, type OrdenPagina } from "@/lib/orden-pagina-reglas";
import type { DatosEditarTela } from "@/lib/orden-tela-editar-reglas";

// «Guardar en el almacén del Taller» (antes «Pasar al stock»; ADR-0730, decisión 2): el botón que cierra la orden y la hoja que abre, en UN solo lugar, para que la cabecera y el paso abierto
// de la ruta lo ofrezcan igual. Felipe leía «Pasar al stock» como «mandar a una sede» y la OP-6 quedó con todos sus pasos hechos y sin cerrar: guardar deja las prendas en el almacén del
// Taller, y el traslado a una sede es otro paso. Desde la hoja, la tela sin anotar abre «¿Cuánto quedó en el estante?» y la orden que no declaró tela abre «Declarar tela y avíos» (ADR-0570,
// ADR-0600); un líder puede, además, dejarla pasar sin tela con su porqué. La base vuelve a comprobar todo (`cerrar_produccion`).
// Un lote guardado sigue con «Precio del Taller» (ADR-0733, actividad 1), solo para quien ve los costos del Taller: la misma puerta de su precio.

type Hoja = "guardar" | "tela" | "declarar" | "precio";

export function GuardarEnElAlmacen({
  datos,
  edicion = null,
  esLider = false,
  guia,
}: {
  datos: OrdenPagina;
  /** Lo que la hoja «Editar tela y avíos» necesita; null si la cuenta no puede editarla. Con ello, el aviso «no declaró qué tela lleva» ofrece declararla. */
  edicion?: DatosEditarTela | null;
  /** La cuenta es líder: puede dejar pasar una orden sin tela, con su porqué (ADR-0570, actividad 4). La base lo vuelve a comprobar. */
  esLider?: boolean;
  /** El ancla de la guía interactiva (ADR-0389): cada lugar que ofrece el botón tiene la suya. */
  guia: string;
}) {
  const [hoja, setHoja] = useState<Hoja | null>(null);
  const cierra = () => setHoja(null);
  return (
    <>
      <Boton peso="primario" aria-haspopup="dialog" data-guia={guia} onClick={() => setHoja("guardar")}>
        {datos.orden.esMuestra ? "Terminar muestra" : TEXTO_GUARDAR_EN_EL_ALMACEN}
      </Boton>
      {hoja === "guardar" && (
        <PasarAlStockModal
          datos={datos}
          onClose={cierra}
          esLider={esLider}
          alAnotarTela={() => setHoja("tela")}
          alDeclararTela={edicion ? () => setHoja("declarar") : undefined}
          alGuardarLote={datos.permisos.veCostos ? () => setHoja("precio") : undefined}
        />
      )}
      {hoja === "precio" && (
        <PrecioDelTallerModal produccionId={datos.orden.id} ubicacionId={datos.orden.ubicacionId} ubicacionNombre={datos.orden.ubicacionNombre} onClose={cierra} refrescarAlCerrar />
      )}
      {hoja === "declarar" && edicion && <EditarTelaModal datos={datos} edicion={edicion} onClose={cierra} />}
      {hoja === "tela" && <AnotarLoUsadoModal datos={datos} onClose={cierra} />}
    </>
  );
}
