import { exigirModulo } from "@/lib/persona-actual";
import { getAnotaciones, getModoPorOtra } from "@/lib/por-otra-persona";
import { EnModoPorOtra, VerDeOtra } from "@/components/mi-plata/PorOtra";
import { getDatosCompraRapida } from "@/lib/compra-rapida";
import { hoyLima } from "@/lib/fechas-lima";
import { getMarcasDeCompras } from "@/lib/marcas-de-compras";
import { getMiPlata, getMisEnvios } from "@/lib/mi-plata";
import { movimientosDeLaCompradora } from "@/lib/mi-plata-reglas";
import { conMarcasDeBolsas } from "@/lib/mis-compras-portada-reglas";
import { codigosPorCompra } from "@/lib/mis-envios-reglas";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";
import { Volver } from "@/components/ui/Volver";
import { Aviso } from "@/components/ui/Aviso";
import { AbrirRonda } from "@/components/mi-plata/AbrirRonda";
import { MesaDeCompras } from "@/components/mi-plata/mesa/MesaDeCompras";

// Compras ▸ Mis compras ▸ La mesa (ADR-0782, maqueta docs/maquetas/mis-compras-mesa-2026-12): anotar una compra por bolsa (ADR-0721) con lo anotado en la
// ronda al lado. Una compra va dentro de la ronda abierta: quien llega sin ella la abre aquí mismo y sigue. `?compra=<id>` entra mirando esa. Si algo no
// carga, lo dice (principio 9). Una terminal no tiene «su» ronda: anota con «Quién compró» y no ve la lista.
export default async function MesaDeComprasPage({ searchParams }: { searchParams: Promise<{ compra?: string }> }) {
  const persona = await exigirModulo("ordenes_compra");
  const modo = await getModoPorOtra();
  const por = modo.elegida?.personaId ?? null;
  const [datos, plata, envios, anotadas, { compra }] = await Promise.all([getDatosCompraRapida(por), getMiPlata(por), getMisEnvios(por), getAnotaciones(por), searchParams]);
  const suya = plata?.persona ? plata : null;
  const marcas = suya ? conMarcasDeBolsas(await getMarcasDeCompras({ papeles: suya.compras.map((c) => c.id) }), suya.compras) : new Map<string, string[]>();
  const quien = <VerDeOtra candidatos={modo.candidatos} elegida={modo.elegida} />;
  const sinMesa = Boolean(datos.falla) || Boolean(suya && !suya.ronda.abierta);
  return (
    <div className="flex flex-col gap-6">
      <EnModoPorOtra modo={modo} anotadas={Object.fromEntries(anotadas)}>
        {sinMesa ? (
          <>
            <EncabezadoPagina sede={persona.ubicacionEtiqueta} titulo="Anotar una compra" subtitulo="La marca, cuánto fue y a qué tienda va." volver={<Volver href="/compras/mi-plata" a="Mis compras" />} acciones={quien} />
            {datos.falla ? (
              <Aviso tono="error" titulo="No se pudo abrir">
                {datos.falla}
              </Aviso>
            ) : (
              <div className="mx-auto w-full max-w-md">
                <AbrirRonda ultimaCerrada={null} />
              </div>
            )}
          </>
        ) : (
          <MesaDeCompras
            datos={datos}
            plata={suya}
            noSeLeyo={plata === null}
            actuales={suya ? movimientosDeLaCompradora(suya, codigosPorCompra(envios ?? []), marcas, anotadas).actuales : []}
            envios={envios ?? []}
            marcas={marcas}
            hoy={hoyLima()}
            compra={compra ?? null}
            quien={quien}
          />
        )}
      </EnModoPorOtra>
    </div>
  );
}
