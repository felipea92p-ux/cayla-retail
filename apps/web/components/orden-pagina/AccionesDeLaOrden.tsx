"use client";

import { useState } from "react";
import { AnularLaOrdenModal } from "@/components/orden-pagina/AnularLaOrdenModal";
import { CambiarTipoModal } from "@/components/orden-pagina/CambiarTipoModal";
import { DestinoDeSegundasModal } from "@/components/orden-pagina/DestinoDeSegundasModal";
import { GuardarEnElAlmacen } from "@/components/orden-pagina/GuardarEnElAlmacen";
import { RevertirLaOrdenModal } from "@/components/orden-pagina/RevertirLaOrdenModal";
import { Boton } from "@/components/ui/campos";
import { MenuAcciones } from "@/components/ui/MenuAcciones";
import { botonDeSegundas, type SegundasDeOrden } from "@/lib/destino-segundas-reglas";
import { queSigue, type OrdenPagina } from "@/lib/orden-pagina-reglas";
import type { DatosEditarTela } from "@/lib/orden-tela-editar-reglas";
import { destinoDeTipo } from "@/lib/orden-tipo-reglas";
import { CambiarDatosModal, CambiarPlanModal } from "@/components/orden-pagina/CambiarPlanYDatosModal";

// Las salidas de la orden, en la cabecera (ADR-0400, actividad 6): «Guardar en el almacén del Taller» (antes «Pasar al stock», ADR-0730) cuando todas las fases terminaron (una muestra:
// «Terminar muestra»; el mismo botón sale también en el último paso de la ruta), «Anular orden» mientras está en proceso y «Revertir el cierre» cuando ya se guardó. Mientras está en proceso también se corrige su tipo (ADR-0581): «Pasar a lote de producción» si se abrió como muestra, «Pasar a muestra» si fue al
// revés; una vez cerrada ya no, porque lo que entró al stock (o no entró) ya pasó. Las tres se hacen aquí mismo, en una hoja; ya no mandan al cajón de la lista. Solo quien puede operar la orden las ve; la base vuelve a comprobarlo
// (`fn_puede_operar_ubicacion`) y pone sus candados (buenas, prendas afuera, y desde ADR-0570 la tela sin anotar). Lo que pasa al guardar (la tela sin anotar, la
// orden sin tela declarada) vive en `GuardarEnElAlmacen`.
//
// «Segundas por decidir» (ADR-0732, decisión 5): con la orden en proceso o ya guardada, si tiene segundas, abre la hoja que anota a dónde va cada una (remate, kilo,
// donación o destrucción). Las segundas las lee la página (`getSegundasDeOrden`); sin ellas, o si la lectura falló, no hay botón.

type Hoja = "anular" | "revertir" | "tipo" | "plan" | "datos" | "segundas";

export function AccionesDeLaOrden({
  datos,
  edicion = null,
  esLider = false,
  segundas = null,
}: {
  datos: OrdenPagina;
  /** Lo que la hoja «Editar tela y avíos» necesita; null si la cuenta no puede editarla. Con ello, el aviso «no declaró qué tela lleva» de la hoja de guardar ofrece declararla. */
  edicion?: DatosEditarTela | null;
  /** La cuenta es líder: al guardar puede dejar pasar una orden sin tela, con su porqué (ADR-0570, actividad 4). La base lo vuelve a comprobar. */
  esLider?: boolean;
  /** Las segundas de la orden y su destino; `null` si no tiene o no se pudieron leer. */
  segundas?: SegundasDeOrden | null;
}) {
  const [hoja, setHoja] = useState<Hoja | null>(null);
  if (!datos.permisos.puedeOperar || datos.orden.estado === "anulada") return null;
  const enProceso = datos.orden.estado === "en_proceso";
  const alStock = enProceso && queSigue(datos.fases, datos.orden.estado).accion === "pasar_al_stock";
  const cierra = () => setHoja(null);
  const textoSegundas = botonDeSegundas(segundas);
  return (
    <div data-guia="prod-orden.acciones" className="flex flex-wrap items-center gap-2">
      {textoSegundas && (
        <Boton peso="fantasma" aria-haspopup="dialog" data-guia="prod-orden.segundas" onClick={() => setHoja("segundas")}>
          {textoSegundas}
        </Boton>
      )}
      {enProceso ? (
        <>
          {/* En el teléfono, los cuatro van en «Más» (ADR-0734 5b, Felipe 2026-12-08): ocupaban tres filas de la cabecera y empujaban el paso que toca
              a pantalla y media hacia abajo. Son las mismas hojas; solo cambia dónde se tocan. */}
          <span className="contents max-sm:hidden">
            <Boton peso="fantasma" aria-haspopup="dialog" data-guia="prod-orden.cambiar-plan" onClick={() => setHoja("plan")}>
              Cambiar cantidades
            </Boton>
            <Boton peso="fantasma" aria-haspopup="dialog" data-guia="prod-orden.cambiar-datos" onClick={() => setHoja("datos")}>
              Datos
            </Boton>
            <Boton peso="fantasma" aria-haspopup="dialog" data-guia="prod-orden.cambiar-tipo" onClick={() => setHoja("tipo")}>
              {destinoDeTipo(datos.orden.esMuestra).boton}
            </Boton>
            <Boton peso="peligro" aria-haspopup="dialog" data-guia="prod-orden.anular-orden" onClick={() => setHoja("anular")}>
              Anular orden
            </Boton>
          </span>
          <span className="contents sm:hidden">
            <MenuAcciones
              texto="Más"
              etiqueta="Más acciones de la orden"
              guia="prod-orden.mas"
              items={[
                { clave: "plan", etiqueta: "Cambiar cantidades", onSelect: () => setHoja("plan") },
                { clave: "datos", etiqueta: "Datos", onSelect: () => setHoja("datos") },
                { clave: "tipo", etiqueta: destinoDeTipo(datos.orden.esMuestra).boton, onSelect: () => setHoja("tipo") },
                { clave: "anular", etiqueta: "Anular orden", peligro: true, onSelect: () => setHoja("anular") },
              ]}
            />
          </span>
          {alStock && <GuardarEnElAlmacen datos={datos} edicion={edicion} esLider={esLider} guia="prod-orden.pasar-al-stock" />}
        </>
      ) : (
        <Boton peso="fantasma" aria-haspopup="dialog" data-guia="prod-orden.revertir" onClick={() => setHoja("revertir")}>
          Revertir el cierre
        </Boton>
      )}
      {hoja === "tipo" && <CambiarTipoModal datos={datos} onClose={cierra} />}
      {hoja === "plan" && <CambiarPlanModal datos={datos} onClose={cierra} />}
      {hoja === "datos" && <CambiarDatosModal datos={datos} onClose={cierra} />}
      {hoja === "anular" && <AnularLaOrdenModal datos={datos} onClose={cierra} />}
      {hoja === "revertir" && <RevertirLaOrdenModal datos={datos} onClose={cierra} />}
      {hoja === "segundas" && segundas && <DestinoDeSegundasModal datos={datos} segundas={segundas} onClose={cierra} />}
    </div>
  );
}
