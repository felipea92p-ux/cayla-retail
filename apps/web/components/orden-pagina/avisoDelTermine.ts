import { avisar } from "@/components/ui/Avisos";
import { detalleDelDeshacer, detalleDelTermine, leerAviosDelEnvio } from "@/lib/avios-al-habilitar-reglas";
import { traducirError } from "@/lib/error-escritura";
import { RPC_DESHACER_TERMINE, argsDeshacerTermine, leerEnvioConTela, textoTermine } from "@/lib/orden-pagina-reglas";
import { firmar, type Firma } from "@/lib/responsable-reglas";
import { createClient } from "@/lib/supabase/client";

// El aviso de un «Terminé» que la base aceptó, UNO para la hoja (`AnotarAvanceModal`) y para el botón de un toque (`TermineDeUnToque`, ADR-0734 5b): lo que se anotó, la tela y los
// avíos que salieron del estante, y «Deshacer» (ADR-0400) con los ids que devolvió el envío. Deshacer firma con la misma persona que anotó: el combo pudo cambiar entre tanto.
// Dos copias de esto se separarían con el tiempo, y el toque solo es seguro porque su «Deshacer» es exactamente el de la hoja.

export function avisarElTermine({
  data,
  numeroTexto,
  referencia,
  faseNombre,
  total,
  conFalla,
  usaste,
  firma,
  alDeshacer,
}: {
  /** La respuesta de `anotar_termine_con_tela`. */
  data: unknown;
  numeroTexto: string;
  referencia: string;
  faseNombre: string;
  /** Las buenas que se anotaron. */
  total: number;
  conFalla: number;
  /** «12,5 m de Gabardina», si se anotó tela en el mismo envío. */
  usaste: string | null;
  firma: Firma | null;
  /** Después de deshacer (bien o mal): releer la página. */
  alDeshacer: () => void;
}): void {
  const envio = leerEnvioConTela(data);
  if (envio.repetido) {
    avisar.exito("Ya estaba anotado", { detalle: `${numeroTexto} se había guardado antes de que se cortara la conexión: no se anotó dos veces.` });
    return;
  }
  const aviosSalidos = leerAviosDelEnvio(data);
  const vuelta = { tela: usaste !== null, avios: aviosSalidos.some((a) => a.salio > 0) };
  const deshacer = envio.deshacer;
  avisar.exito(total > 0 ? textoTermine(total, faseNombre) : `Anotaste ${conFalla} con falla en ${faseNombre}`, {
    detalle: detalleDelTermine({ numeroTexto, referencia, conFalla: total > 0 ? conFalla : 0, usaste, avios: aviosSalidos }),
    accion: deshacer
      ? {
          texto: "Deshacer",
          onClick: async () => {
            const { error } = await firmar(createClient().rpc(RPC_DESHACER_TERMINE as never, argsDeshacerTermine(deshacer) as never), firma);
            if (error) avisar.error(traducirError(error, "deshacer lo que anotaste"));
            else avisar.exito(`Deshiciste lo que anotaste en ${faseNombre}`, { detalle: detalleDelDeshacer(numeroTexto, deshacer.consumoIds.length > 0 ? vuelta : { tela: false, avios: false }) });
            alDeshacer();
          },
        }
      : undefined,
  });
}
