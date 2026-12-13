import { Flag } from "lucide-react";
import { exigirModulo } from "@/lib/persona-actual";
import { getAnotaciones, getModoPorOtra } from "@/lib/por-otra-persona";
import { EnModoPorOtra } from "@/components/mi-plata/PorOtra";
import { getMiPlata, getMisEnvios } from "@/lib/mi-plata";
import { getMarcasDeCompras } from "@/lib/marcas-de-compras";
import { codigosPorCompra, rondasConEnvios } from "@/lib/mis-envios-reglas";
import { historialDeLaCompradora, movimientosDeLaCompradora } from "@/lib/mi-plata-reglas";
import { hoyLima } from "@/lib/fechas-lima";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";
import { Volver } from "@/components/ui/Volver";
import { Aviso } from "@/components/ui/Aviso";
import { Vacio } from "@/components/ui/Vacio";
import { HistorialDeRondas } from "@/components/mi-plata/ListaDelDia";

// Compras ▸ Mis compras ▸ Historial de rondas (Felipe 2026-11-30: «las rondas anteriores en un botón al lado de Mis envíos»): las rondas que
// cerró quien compra, cada una con lo que salió de su plata y si Compras aún la revisa; al tocarla, su hoja con sus compras, gastos y envíos.
// Aparte, lo anotado fuera de una ronda. Solo se lee. Los mismos datos y el mismo agrupado que Mis compras (`historialDeLaCompradora`): aquí
// no se decide nada. Si no se pudo leer, lo dice (principio 9). Una terminal no tiene «tus rondas».
export default async function HistorialDeRondasPage() {
  const persona = await exigirModulo("ordenes_compra");
  const modo = await getModoPorOtra();
  const por = modo.elegida?.personaId ?? null;
  const [plata, envios, anotadas] = await Promise.all([getMiPlata(por), getMisEnvios(por), getAnotaciones(por)]);
  const marcas = plata?.persona ? await getMarcasDeCompras({ papeles: plata.compras.map((c) => c.id) }) : new Map<string, string[]>();
  const lista = plata?.persona ? movimientosDeLaCompradora(plata, codigosPorCompra(envios ?? []), marcas, anotadas) : null;
  const historial = plata?.persona ? historialDeLaCompradora(lista?.antes ?? [], plata.ronda.cerradas ?? []) : [];
  const rondasEnvios = envios === null ? null : rondasConEnvios(envios, plata?.persona ? (plata.ronda.abierta?.id ?? null) : null);
  return (
    <div className="flex flex-col gap-6">
      <EnModoPorOtra modo={modo} anotadas={Object.fromEntries(anotadas)}>
        <EncabezadoPagina
          sede={persona.ubicacionEtiqueta}
          titulo="Historial de rondas"
          subtitulo="Tus rondas cerradas: lo que salió de tu plata y lo que Compras aún revisa."
          volver={<Volver href="/compras/mi-plata" a="Mis compras" />}
        />
        {plata === null ? (
          <Aviso tono="error" titulo="No se pudo leer tu historial">
            Vuelve a intentarlo en un momento; si sigue, avísale a tu líder.
          </Aviso>
        ) : !plata.persona ? (
          <Vacio icono={<Flag aria-hidden />} titulo="Entra con tu cuenta">
            Las rondas son de cada persona: desde una terminal no hay «tus rondas». Entra con tu correo para verlas.
          </Vacio>
        ) : (
          <HistorialDeRondas historial={historial} envios={rondasEnvios} hoy={hoyLima()} />
        )}
      </EnModoPorOtra>
    </div>
  );
}
