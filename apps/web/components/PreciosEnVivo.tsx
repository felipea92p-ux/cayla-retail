"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { leerCampanasVigentes } from "@/lib/campanas-vigentes";
import { navegacionSinEspera } from "@/components/ui/Espera";
import { cambioLaFirma, escribiendoEn, firmaConCampanasDeLaBase, firmaDePrecios, type FilaCampana } from "@/lib/precios-en-vivo-firma";
import { hayPreciosPropios } from "@/lib/precios-en-vivo-registro";
import { refrescaConElCatalogo } from "@/lib/precios-en-vivo-reglas";
import { suscribirAlPulso } from "@/lib/pulso-de-pestana-navegador";
import { textoDelPulso, versionDelPulso, type Latido } from "@/lib/pulso-de-pestana-reglas";
import { haySesion } from "@/lib/sesion-del-navegador";
import { conCorteEnCadaRpc, corteDeSondeo } from "@/lib/sondeo-suelto";
import { esFalloDeLaBase } from "@/lib/base-caida-reglas";

const CADA_MS = 10_000;

/** La lista entera de campañas, solo de respaldo: si la base todavía no tiene `campanas_firma` (PGRST202). Sin la función de
 *  campañas tampoco (PGRST202) no hay campañas: lista vacía, como al cargar Vender. Una lectura que falló es `null`. */
async function campanasDeLaLista(supabase: Pick<ReturnType<typeof createClient>, "rpc">, ubicacionId: string): Promise<FilaCampana[] | null> {
  const res = await leerCampanasVigentes(supabase, ubicacionId);
  return res.error ? (res.error.code === "PGRST202" ? [] : null) : (res.data ?? []);
}

/**
 * Todo lo que muestra un precio se pone al día solo (Felipe, 2026-10-08: «quiero que todo lo que muestre precios se
 * actualice en tiempo real»). Montado UNA vez en `app/(app)/layout.tsx`: una pantalla nueva no tiene que hacer nada.
 *
 * Cada 10 s, al volver a la pestaña y al volver la red, mira la firma de los precios: la versión del catálogo y la llave de las
 * campañas de hoy. Las dos llegan en el pulso de la pestaña (`fn_pulso`, ADR-0758), en la misma petición que comparten las demás
 * piezas que sondean; sin pulso las pregunta por su cuenta (`fn_catalogo_version` y `campanas_firma`, dos lecturas de una fila, sin
 * loader). Hasta el 2026-10-30 bajaba la lista ENTERA de campañas para compararla (`campanas_vigentes`: en el Aniversario, 3 páginas
 * y ~420 KB por vuelta y pantalla); esa lista queda solo de respaldo, si la base aún no tiene la firma. Si cambió, rehace la pantalla abierta con
 * `router.refresh()`: los Server Components vuelven a leer y lo que la persona tiene en el navegador (lo tipeado, un
 * modal abierto, un ticket) se conserva. Ese refresco NO enciende el loader (`navegacionSinEspera`): no lo pidió nadie.
 *
 * · Con el foco en un campo de texto espera a que salga de él: no se rehace la pantalla bajo quien escribe.
 * · Pestaña oculta, sin red o sin sesión: no hace nada; al volver, mira enseguida.
 * · Vender con caja abierta relee precios por su cuenta y corrige su ticket (`usePreciosEnVivo`): mientras esté, no
 *   sondea (`hayPreciosPropios`).
 * · En Finanzas no rehace la pantalla (`refrescaConElCatalogo`, con su porqué): el refresco queda debiéndose y se hace una
 *   sola vez al salir a otra pantalla, que puede venir de la copia que guardó el navegador.
 * Sondeo y no Supabase Realtime por la razón de ADR-0018 (la publicación vive en el proyecto compartido con Dynamic).
 */
export function PreciosEnVivo({ ubicacionId }: { ubicacionId: string }) {
  const router = useRouter();

  useEffect(() => {
    let firma: string | null = null;
    let pendiente = false;
    let enCurso = false;
    let cancelado = false;

    const refrescar = () => {
      if (!refrescaConElCatalogo(window.location.pathname)) return; // queda pendiente: se hace al salir de Finanzas
      if (escribiendoEn(document.activeElement)) return; // queda pendiente: se intenta al salir del campo
      pendiente = false;
      navegacionSinEspera(window.location.href);
      router.refresh();
    };

    /** Con la firma de ahora en la mano: la primera es la referencia (la pantalla acaba de cargar con esos precios); si cambió, se rehace. */
    const comparar = (nueva: string | null) => {
      if (cancelado || nueva === null) return;
      const anterior = firma;
      firma = nueva;
      if (anterior !== null && cambioLaFirma(anterior, nueva)) {
        pendiente = true;
        refrescar();
      }
    };

    /** Pregunta por su cuenta, como antes del pulso: la versión del catálogo y la firma de campañas. */
    const mirar = async () => {
      // Sin mirar `navigator.onLine` (puede decir «sin red» con internet, 2026-10-10): sin red de verdad, falla y ya.
      if (enCurso || document.visibilityState !== "visible") return;
      enCurso = true;
      try {
        // Sin sesión no se le pregunta a la base (ADR-0758): respondería «permission denied» cada 10 s hasta que la pestaña se vaya al login.
        if (!(await haySesion()) || cancelado) return;
        const supabase = createClient();
        // No insiste (2026-12-30): cada pedido se corta a los 10 s (`corteDeSondeo`; la lista de respaldo, página por página) y le dice
        // al pulso cómo le fue (`anotar`): si la base no respondió, la próxima vez que pregunte por su cuenta será más tarde. Que la
        // base responda que NO (una cuenta sin permiso para las campañas) no es una falla: la versión del catálogo se sigue mirando igual.
        const [resVersion, resFirma] = await Promise.all([
          supabase.rpc("fn_catalogo_version").abortSignal(corteDeSondeo()),
          supabase.rpc("campanas_firma", { p_ubicacion_id: ubicacionId }).abortSignal(corteDeSondeo()),
        ]);
        if (cancelado) return;
        const version = resVersion.error || resVersion.data === null ? null : Number(resVersion.data);
        const sinFirma = resFirma.error?.code === "PGRST202";
        const lista = sinFirma ? await campanasDeLaLista(conCorteEnCadaRpc(supabase), ubicacionId) : null;
        pulso.anotar(!esFalloDeLaBase(resVersion) && !esFalloDeLaBase(resFirma) && (!sinFirma || lista !== null));
        comparar(
          sinFirma
            ? firmaDePrecios(version, lista)
            : firmaConCampanasDeLaBase(version, resFirma.error || typeof resFirma.data !== "string" ? null : resFirma.data),
        );
      } finally {
        enCurso = false;
      }
    };

    /** Un latido del pulso: trae la versión y la llave en una petición que comparte con las demás piezas. Sin pulso, pregunta sola. */
    const alLatir = (latido: Latido | null) => {
      // Donde la pantalla no se rehace (Finanzas) el latido se sigue comparando: la versión queda anotada y al salir se debe UN refresco, no dos.
      if (pendiente && refrescaConElCatalogo(window.location.pathname)) return refrescar();
      if (hayPreciosPropios()) {
        firma = null; // al salir de esa pantalla se parte de cero: lo que ya aplicó ella no se refresca otra vez
        return;
      }
      const version = versionDelPulso(latido);
      const campanas = textoDelPulso(latido, "campanas");
      if (version === null || campanas === null) return void mirar();
      comparar(firmaConCampanasDeLaBase(version, campanas));
    };

    // El pulso late cada 10 s con la pestaña a la vista, al llegar, y al volver a la pestaña, a la ventana o a la red.
    const pulso = suscribirAlPulso({ ubicacionId, senales: ["catalogo", "campanas"], cadaMs: CADA_MS }, alLatir);
    // Al salir de un campo de texto, si quedó un refresco pendiente, se hace ya (después de que el foco se asentó).
    const alSalirDeCampo = () => {
      if (pendiente) window.setTimeout(() => !cancelado && pendiente && refrescar(), 0);
    };
    document.addEventListener("focusout", alSalirDeCampo);
    return () => {
      cancelado = true;
      pulso.soltar();
      document.removeEventListener("focusout", alSalirDeCampo);
    };
  }, [router, ubicacionId]);

  return null;
}
