"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { avisar } from "@/components/ui/Avisos";
import { navegacionSinEspera } from "@/components/ui/Espera";
import { escribiendoEn } from "@/lib/precios-en-vivo-firma";
import { RUTA_GUIAS_DE_REMISION, rutaDeUnaGuia } from "@/lib/traslados-guia-reglas";
import {
  CADA_MS_MIRAR,
  EVENTO_GUIA_CONTESTADA,
  dejarDeEsperarGuia,
  guiasEsperando,
  sunatYaContesto,
  tocaPreguntarPorGuia,
  type GuiaContestada,
  type GuiaEsperando,
} from "@/lib/guias-esperando-sunat";

type Cuerpo = { estado?: string; numero?: string; pdfUrl?: string | null; entorno?: string | null };

/** La respuesta llega cuando la persona está en otra cosa: el aviso espera un minuto, no los 7 s de un «Deshacer». */
const MS_A_LA_VISTA = 60_000;
/** Las pantallas que muestran el estado de una guía: se releen al contestar SUNAT. */
const MUESTRA_GUIAS = [RUTA_GUIAS_DE_REMISION, "/inventario/traslados/guia-de-remision"];

function descargar(guiaId: string) {
  const a = document.createElement("a");
  a.href = `/api/lucode/guia/pdf?id=${guiaId}`;
  a.download = "";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/**
 * «SUNAT aceptó la guía T002-3», en la pantalla en la que estés (Felipe 2026-12-22): SUNAT contesta en minutos, así que la hoja de emitir ya
 * no espera. Montado UNA vez en `app/(app)/layout.tsx`. Sin guías en espera no hace nada; con alguna, pregunta sin loader y solo con la
 * pestaña a la vista, y al volver a ella pregunta enseguida. Preguntar no envía nada a SUNAT (`POST /api/lucode/guia/consultar`).
 */
export function AvisoDeGuias() {
  const router = useRouter();

  useEffect(() => {
    let cancelado = false;
    let enCurso = false;
    const ultima = new Map<string, number>();

    const decir = (g: GuiaEsperando, cuerpo: Cuerpo) => {
      const numero = cuerpo.numero ?? g.numero;
      const verla = { texto: "Ver la guía", onClick: () => router.push(rutaDeUnaGuia(g.guiaId)) };
      if (cuerpo.estado === "aceptado") {
        avisar.exito(`SUNAT aceptó la guía ${numero}`, {
          detalle: cuerpo.entorno === "sandbox" ? "De prueba, sin valor legal." : "La caja ya puede salir.",
          accion: cuerpo.pdfUrl ? { texto: "Descargar PDF", onClick: () => descargar(g.guiaId) } : verla,
          duracion: MS_A_LA_VISTA,
        });
      } else {
        avisar.aviso(`SUNAT rechazó la guía ${numero}`, {
          detalle: "Corrígela: sale con el número siguiente.",
          accion: { ...verla, texto: "Corregir" },
          duracion: MS_A_LA_VISTA,
        });
      }
    };

    const preguntar = async (g: GuiaEsperando) => {
      let cuerpo: Cuerpo;
      try {
        const r = await fetch("/api/lucode/guia/consultar", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-espera": "no" },
          body: JSON.stringify({ guia_id: g.guiaId }),
        });
        // Esta cuenta no puede ver la guía: no es a ella a quien hay que avisar.
        if (r.status === 404) return void dejarDeEsperarGuia(g.guiaId);
        if (!r.ok) return;
        cuerpo = (await r.json()) as Cuerpo;
      } catch {
        // relleno-a-proposito: sin conexión no es una respuesta de SUNAT; se vuelve a preguntar en la próxima vuelta
        return;
      }
      if (cancelado || cuerpo.estado === "enviado") return;
      // Otra pestaña ya lo avisó, o la pantalla de la guía ya lo mostró.
      if (!dejarDeEsperarGuia(g.guiaId) || !sunatYaContesto(cuerpo.estado)) return;
      decir(g, cuerpo);
      const detail: GuiaContestada = { guiaId: g.guiaId, estado: cuerpo.estado ?? "", pdfUrl: cuerpo.pdfUrl ?? null, entorno: cuerpo.entorno ?? null };
      window.dispatchEvent(new CustomEvent(EVENTO_GUIA_CONTESTADA, { detail }));
      if (MUESTRA_GUIAS.some((r) => window.location.pathname.startsWith(r)) && !escribiendoEn(document.activeElement)) {
        navegacionSinEspera(window.location.href);
        router.refresh();
      }
    };

    const preguntarPorTodas = async () => {
      for (const g of guiasEsperando()) {
        if (cancelado) return;
        if (!tocaPreguntarPorGuia(g, ultima.get(g.guiaId) ?? null, Date.now())) continue;
        ultima.set(g.guiaId, Date.now());
        await preguntar(g);
      }
    };

    const mirar = async () => {
      if (enCurso || document.visibilityState !== "visible" || guiasEsperando().length === 0) return;
      enCurso = true;
      try {
        // Dos ventanas a la vista preguntan por turnos: la segunda ya encuentra la lista sin la guía y no repite el aviso.
        if (navigator.locks) await navigator.locks.request("cayla:guias-esperando-sunat", preguntarPorTodas);
        else await preguntarPorTodas();
      } finally {
        enCurso = false;
      }
    };

    void mirar();
    const reloj = window.setInterval(mirar, CADA_MS_MIRAR);
    const alVolver = () => void mirar();
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("online", alVolver);
    return () => {
      cancelado = true;
      window.clearInterval(reloj);
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("online", alVolver);
    };
  }, [router]);

  return null;
}
