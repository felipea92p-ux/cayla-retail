"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { MatrizCantidades } from "@/components/alta-producto/MatrizCantidades";
import { ComboResponsable } from "@/components/ComboResponsable";
import { CampoGuiado, PieGuia } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { avisar } from "@/components/ui/Avisos";
import { Boton } from "@/components/ui/campos";
import { enterNoGuarda } from "@/components/ui/enterNoGuarda";
import { Modal, campoEtiqueta } from "@/components/ui/Modal";
import {
  RPC_DEVOLVER_AL_TALLER,
  detalleDePrenda,
  intentoDeDevolucion,
  lineasParaDevolver,
  problemaDeCantidades,
  textoDevolver,
  type ModeloPorDevolver,
} from "@/lib/devolucion-taller-reglas";
import { traducirError } from "@/lib/error-escritura";
import { diaMes } from "@/lib/fechas-lima";
import { faseTrasError } from "@/lib/intento-reglas";
import { tablaDeModeloExistente } from "@/lib/orden-tabla-reglas";
import { firmar } from "@/lib/responsable-reglas";
import { createClient } from "@/lib/supabase/client";
import { useResponsable } from "@/lib/useResponsable";

// «Devolver al Taller» de un modelo (ADR-0738, corte 7c; Felipe 2026-12-08): la tienda escribe cuántas de cada talla y color le devuelve al Taller,
// hasta lo que puede (lo que llegó del Taller en los últimos 90 días y está en su almacén). Sale una caja de siempre, que el Taller recibe por
// Traslados; recién ahí se deshace lo que el Taller cobró. Lo a prueba vuelve primero: eso lo decide la base, no la persona. Un doble clic no
// devuelve dos veces (token). Firma quien está de turno, con el combo de siempre.

type Respuesta = { data: unknown; error: { message: string; code?: string; hint?: string } | null };

export function DevolverAlTallerModal({ modelo, sedeId, sedeNombre, onClose }: { modelo: ModeloPorDevolver; sedeId: string; sedeNombre: string; onClose: () => void }) {
  const router = useRouter();
  const responsable = useResponsable({ ubicacionId: sedeId, etiqueta: sedeNombre });
  const [cantidades, setCantidades] = useState<Record<string, string>>({});
  const [cargando, setCargando] = useState(false);
  const enVuelo = useRef(false);
  // La marca y la llegada viajan juntas: un reintento repite las dos (`intentoDeDevolucion`).
  const intento = useRef(intentoDeDevolucion());
  const frenoCantidades = useRef<() => boolean>(null);

  const tabla = useMemo(
    () => tablaDeModeloExistente(modelo.prendas.map((p) => ({ varianteId: p.varianteId, talla: p.talla, color: p.color, colorHex: p.colorHex }))),
    [modelo.prendas]
  );
  const porVariante = useMemo(() => new Map(modelo.prendas.map((p) => [p.varianteId, p] as const)), [modelo.prendas]);
  const lineas = lineasParaDevolver(cantidades);
  const total = lineas.reduce((a, l) => a + l.cantidad, 0);
  const problema = problemaDeCantidades(cantidades, modelo.prendas);

  const guia = useGuiaCampos([
    { id: "cantidades", nombre: "Cuántas devuelves", requerido: true, hecho: total > 0 && !problema, pendiente: problema ?? "Escribe cuántas devuelves." },
    { id: "quien", nombre: "Quién devuelve", requerido: true, hecho: responsable.listo, pendiente: "Elige quién devuelve." },
  ]);

  async function devolver() {
    if (enVuelo.current) return;
    if (!responsable.listo) {
      if (responsable.motivo) avisar.error(responsable.motivo);
      return;
    }
    enVuelo.current = true;
    setCargando(true);
    // La caja llega mañana, como la que arma «Nuevo traslado» por defecto: el Taller la ve en «Te llega».
    const { token, llegada } = intento.current;
    let resultado: Respuesta;
    try {
      resultado = (await firmar(
        createClient().rpc(RPC_DEVOLVER_AL_TALLER as never, { p_tienda: sedeId, p_items: lineas, p_fecha_estimada_llegada: llegada, p_nota: null, p_token: token } as never),
        responsable.firma()
      )) as Respuesta;
    } finally {
      enVuelo.current = false;
    }
    const { data, error } = resultado;
    responsable.despues(error);
    if (error) {
      setCargando(false);
      if (faseTrasError(error) === "libre") intento.current = intentoDeDevolucion();
      avisar.error(traducirError(error, "devolver al Taller"));
      return;
    }
    const caja = data as { traslado_id?: string; numero?: number } | null;
    avisar.exito(`Devolviste ${total} ${total === 1 ? "prenda" : "prendas"} al Taller`, {
      detalle: `${modelo.referencia}. Sale en la caja Nº ${caja?.numero ?? "nueva"}: el Taller la recibe por Traslados.`,
    });
    // La hoja sigue en «Devolviendo…» hasta que abre el pase: la lista de atrás ya no vale. Y la billetera de Traslados se rehace, o «Envías» no
    // traería la caja nueva hasta recargar (`/chaos`, BOT-02, y la prueba ciega de `/formidable`, 2026-12-08), como hace `PaseTraslado`.
    if (caja?.traslado_id) {
      router.push(`/inventario/traslados/${caja.traslado_id}`);
      router.refresh();
    } else {
      setCargando(false);
      onClose();
      router.refresh();
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (frenoCantidades.current?.()) return;
    if (problema) {
      avisar.error(problema);
      return;
    }
    if (total <= 0) {
      avisar.error("Escribe cuántas devuelves.");
      return;
    }
    await devolver();
  }

  return (
    <Modal
      titulo={modelo.referencia}
      subtitulo={`Puedes devolverle ${modelo.puede} al Taller. Vuelven en una caja, como un traslado.`}
      variante="hoja"
      tamano="mediana"
      onClose={onClose}
      bloqueado={cargando}
    >
      <form onSubmit={onSubmit} onKeyDown={enterNoGuarda} className="mt-3.5 space-y-5">
        <div data-guia="devolver-taller-hoja.cantidades">
          <CampoGuiado id="cantidades" guia={guia} className="space-y-2">
            <span className={campoEtiqueta}>{guia.etiqueta("cantidades", "Cuántas devuelves (en gris, cuántas puedes)")}</span>
            <MatrizCantidades
              freno={frenoCantidades}
              soloCantidades
              teclado
              celdas={tabla.celdas}
              tallas={tabla.tallas}
              colores={tabla.colores}
              excluidas={tabla.excluidas}
              cantidades={cantidades}
              onCantidad={(clave, valor) => setCantidades((c) => ({ ...c, [clave]: valor }))}
              preguntaCelda="Cuántas devuelves de"
              fantasma={(clave) => String(porVariante.get(clave)?.puede ?? 0)}
              tituloDe={(clave) => {
                const p = porVariante.get(clave);
                return p ? detalleDePrenda(p, (iso) => diaMes(iso)) : "No se puede devolver";
              }}
            />
          </CampoGuiado>
        </div>
        <div data-guia="devolver-taller-hoja.cierre" className="space-y-3">
          <CampoGuiado id="quien" guia={guia}>
            <ComboResponsable control={responsable} deshabilitado={cargando} compacto />
          </CampoGuiado>
          <PieGuia guia={guia} listo="Todo listo para devolver." conFrase />
        </div>
        <div className="pie-hoja-fijo">
          <div className="pie-acciones border-t border-sand pt-3">
            <Boton type="button" onClick={onClose} disabled={cargando}>
              Cancelar
            </Boton>
            <Boton
              type="submit"
              peso="primario"
              cargando={cargando}
              textoCargando="Devolviendo…"
              confirma={guia}
              title={guia.frase ?? undefined}
              className={guia.claseConfirmar}
            >
              {textoDevolver(total)}
            </Boton>
          </div>
        </div>
      </form>
    </Modal>
  );
}
