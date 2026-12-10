"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { avisarElTermine } from "@/components/orden-pagina/avisoDelTermine";
import { avisar } from "@/components/ui/Avisos";
import { Boton } from "@/components/ui/campos";
import { faseTrasError } from "@/lib/intento-reglas";
import { RPC_ANOTAR_TERMINE_CON_TELA, faltaTerminar, fraseDelEnvioConToken, type FasePagina, type OrdenPagina } from "@/lib/orden-pagina-reglas";
import { firmar } from "@/lib/responsable-reglas";
import { createClient } from "@/lib/supabase/client";
import { termineDeUnToque, textoTermineDeUnToque } from "@/lib/termine-de-un-toque-reglas";
import { useResponsable } from "@/lib/useResponsable";

// «Terminé» de un toque (ADR-0734, actividad 5b; Felipe 2026-12-08, «Un toque con Deshacer»). Antes cada paso pedía abrir la hoja y confirmar lo que ya venía puesto: dos toques
// para lo de siempre, que es terminar todo lo que falta. Ahora «Terminé las 16» lo anota de una vez y el aviso trae «Deshacer»; «Por talla» abre la hoja de siempre (parte de lo
// que falta, una prenda con falla, otro día, otra persona).
//
// Es la MISMA escritura que la hoja (`anotar_termine_con_tela`, con las cantidades que la hoja traería sin tocar nada y el día de hoy) y el MISMO aviso (`avisarElTermine`): el
// toque no decide nada nuevo, solo se salta la confirmación de algo que se deshace. Nada optimista: el botón espera a la base (loader único) y solo entonces avisa.
// Cuándo NO es un toque y abre la hoja:
//   - la regla lo dice (`termineDeUnToque` es null): el corte que pregunta o avisa algo de la tela;
//   - el responsable no vino puesto (una terminal compartida, quien inició sesión no está de turno): la hoja tiene el combo para elegirlo.
// Doble toque: una marca síncrona corta el segundo, y el envío lleva un token: un reintento tras un corte de red no anota dos veces.

export function TermineDeUnToque({
  datos,
  fase,
  peso,
  alAbrirHoja,
}: {
  datos: OrdenPagina;
  fase: FasePagina;
  peso: "primario" | "fantasma";
  /** Abre la hoja «¿Cuántas terminaste…?». */
  alAbrirHoja: () => void;
}) {
  const router = useRouter();
  const responsable = useResponsable({ ubicacionId: datos.orden.ubicacionId, etiqueta: datos.orden.ubicacionNombre });
  const [cargando, setCargando] = useState(false);
  const enVuelo = useRef(false);
  const token = useRef<string | null>(null);
  const toque = termineDeUnToque(fase, datos);

  if (!toque) {
    return (
      <Boton type="button" peso={peso} aria-haspopup="dialog" data-guia="prod-orden.terminar" onClick={alAbrirHoja}>
        Terminé {faltaTerminar(fase, datos.fases)}
      </Boton>
    );
  }
  const { lineas, total } = toque;
  const texto = textoTermineDeUnToque(total);

  async function anotar() {
    if (enVuelo.current) return;
    // Sin una persona puesta no hay a nombre de quién anotar: la hoja la pide.
    if (!responsable.listo || !responsable.vinoPuesto) {
      alAbrirHoja();
      return;
    }
    enVuelo.current = true;
    setCargando(true);
    token.current ??= crypto.randomUUID();
    const firma = responsable.firma();
    let resultado;
    try {
      resultado = await firmar(
        createClient().rpc(RPC_ANOTAR_TERMINE_CON_TELA as never, {
          p_fase_id: fase.id,
          p_lineas: lineas,
          p_nota: null,
          p_hecho_en: null,
          p_fallas: null,
          p_tela: null,
          p_token: token.current,
        } as never),
        firma
      );
    } finally {
      enVuelo.current = false;
    }
    const { data, error } = resultado;
    responsable.despues(error);
    setCargando(false);
    if (error) {
      // Con un «no» de la base, lo que se intente después es otro envío: token nuevo. Sin respuesta, el mismo: reintentar no anota dos veces.
      if (faseTrasError(error) === "libre") token.current = null;
      avisar.error(fraseDelEnvioConToken(error, `anotar lo que terminaste en ${fase.nombre.toLocaleLowerCase("es")}`, texto));
      return;
    }
    token.current = null;
    avisarElTermine({
      data,
      numeroTexto: datos.orden.numeroTexto,
      referencia: datos.orden.producto.referencia,
      faseNombre: fase.nombre,
      total,
      conFalla: 0,
      usaste: null,
      firma,
      alDeshacer: () => router.refresh(),
    });
    router.refresh();
  }

  return (
    <>
      {/* La guía interactiva explica este botón sin tocarlo (escribe en la base); lo que abre la hoja lleva siempre `prod-orden.terminar`. */}
      <Boton type="button" peso={peso} cargando={cargando} textoCargando="Anotando…" data-guia="prod-orden.terminar-toque" onClick={anotar}>
        {texto}
      </Boton>
      <button type="button" aria-haspopup="dialog" data-guia="prod-orden.terminar" onClick={alAbrirHoja} disabled={cargando} className="btn-cayla btn-enlace">
        Por talla
      </button>
    </>
  );
}
