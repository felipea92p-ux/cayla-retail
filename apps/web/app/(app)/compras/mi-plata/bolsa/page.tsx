import { exigirModulo } from "@/lib/persona-actual";
import { getAnotaciones, getModoPorOtra } from "@/lib/por-otra-persona";
import { EnModoPorOtra } from "@/components/mi-plata/PorOtra";
import { getDatosCompraRapida } from "@/lib/compra-rapida";
import { getMiPlata } from "@/lib/mi-plata";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";
import { Volver } from "@/components/ui/Volver";
import { Aviso } from "@/components/ui/Aviso";
import { AbrirRonda } from "@/components/mi-plata/AbrirRonda";
import { ApuntarBolsa } from "@/components/mi-plata/ApuntarBolsa";

// Compras ▸ Mis compras ▸ Apuntar una bolsa (ADR-0721): reemplaza a «Compré ropa», que pedía prenda por prenda. Trae al abrir las marcas
// con sus proveedores y las tiendas (las mismas lecturas que «Compré ropa»). Una compra va dentro de la ronda abierta: quien llega sin ella
// la abre aquí mismo y sigue. Si algo no carga, lo dice (principio 9).
export default async function ApuntarBolsaPage() {
  const persona = await exigirModulo("ordenes_compra");
  const modo = await getModoPorOtra();
  const por = modo.elegida?.personaId ?? null;
  const [datos, plata, anotadas] = await Promise.all([getDatosCompraRapida(por), getMiPlata(por), getAnotaciones(por)]);
  const sinRonda = Boolean(plata?.persona && !plata.ronda.abierta);
  return (
    <div className="flex flex-col gap-6">
      <EnModoPorOtra modo={modo} anotadas={Object.fromEntries(anotadas)}>
        <EncabezadoPagina
          sede={persona.ubicacionEtiqueta}
          titulo="Anotar una compra"
          subtitulo="Lo de la bolsa que sale de Lima: el ticket, la marca, la tienda y su sticker."
          volver={<Volver href="/compras/mi-plata" a="Mis compras" />}
        />
        {datos.falla ? (
          <Aviso tono="error" titulo="No se pudo abrir">
            {datos.falla}
          </Aviso>
        ) : sinRonda ? (
          <div className="mx-auto w-full max-w-md">
            <AbrirRonda ultimaCerrada={null} />
          </div>
        ) : (
          <ApuntarBolsa datos={datos} />
        )}
      </EnModoPorOtra>
    </div>
  );
}
