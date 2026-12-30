import { HandCoins, Plus } from "lucide-react";
import { exigirModulo } from "@/lib/persona-actual";
import { getAnotaciones, getModoPorOtra } from "@/lib/por-otra-persona";
import { EnModoPorOtra, VerDeOtra } from "@/components/mi-plata/PorOtra";
import { getBancosParaPlata, getCuentasParaDevolver, getMiPlata, getMisEnvios } from "@/lib/mi-plata";
import { getMarcasDeCompras } from "@/lib/marcas-de-compras";
import { codigosPorCompra } from "@/lib/mis-envios-reglas";
import { hoyLima } from "@/lib/fechas-lima";
import { historialDeLaCompradora, movimientosDeLaCompradora } from "@/lib/mi-plata-reglas";
import { conMarcasDeBolsas, desdeCuandoVa, vozDe } from "@/lib/mis-compras-portada-reglas";
import { getPorDefinir } from "@/lib/por-definir";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";
import { BarraDeAbajo } from "@/components/ui/BarraDeAbajo";
import { BotonEnlace } from "@/components/ui/campos";
import { Vacio } from "@/components/ui/Vacio";
import { Aviso } from "@/components/ui/Aviso";
import { BotonAbrirRonda } from "@/components/mi-plata/AbrirRonda";
import { PortadaDeMisCompras } from "@/components/mi-plata/PortadaDeMisCompras";

// Compras ▸ Mis compras (ADR-0480, Compras simple; rehecha como «una mesa» en ADR-0782, maqueta docs/maquetas/mis-compras-mesa-2026-12): la pantalla de
// quien compra. Todo pasa dentro de una RONDA (20261023183000, Felipe 2026-10-23): sin una abierta, lo que se pide es abrirla, y solo se puede anotar
// la plata que le dieron. La cabecera lleva el único botón negro («Anotar compra» o «Abrir mi ronda»); debajo, `PortadaDeMisCompras`: cuánto queda, qué
// sigue y la lista única con sus pestañas (`?ver=envios|rondas|definir`). Si la lectura falla, lo dice (principio 9): nunca «tienes S/ 0» inventado. Una
// terminal no tiene «tu plata». `?mandar=1` (desde «Compra guardada») abre «Mandar» al llegar.
export default async function MiPlataPage({ searchParams }: { searchParams: Promise<{ mandar?: string; ver?: string }> }) {
  const persona = await exigirModulo("ordenes_compra");
  // ADR-0741: un Propietario puede estar mirando las compras de otra persona; entonces todo lo «suyo» de aquí es de ella.
  const modo = await getModoPorOtra();
  const por = modo.elegida?.personaId ?? null;
  const [plata, bancos, cuentasDevolver, envios, porDefinir, anotadas, { mandar, ver }] = await Promise.all([
    getMiPlata(por),
    getBancosParaPlata(),
    getCuentasParaDevolver(),
    getMisEnvios(por),
    getPorDefinir(por),
    getAnotaciones(por),
    searchParams,
  ]);
  // La marca primero (ADR-0644): cada compra dice sus marcas como título; si no se pudieron leer, su proveedor.
  const marcas = plata?.persona ? conMarcasDeBolsas(await getMarcasDeCompras({ papeles: plata.compras.map((c) => c.id) }), plata.compras) : new Map<string, string[]>();
  // Arriba lo de la ronda abierta; lo anterior, agrupado por ronda (Felipe 2026-10-23).
  const lista = plata?.persona ? movimientosDeLaCompradora(plata, codigosPorCompra(envios ?? []), marcas, anotadas) : null;
  const historial = plata?.persona ? historialDeLaCompradora(lista?.antes ?? [], plata.ronda.cerradas ?? []) : [];
  const abierta = plata?.persona ? plata.ronda.abierta : null;
  const hoy = hoyLima();
  const voz = vozDe(modo.elegida);
  const desde = abierta ? desdeCuandoVa(abierta.abiertaEn, hoy) : null;
  const boton = !plata?.persona ? null : abierta ? (
    <BotonEnlace href="/compras/mi-plata/bolsa" peso="primario" className="mcs-grande" data-guia="mi-plata.compre">
      <span className="inline-flex items-center gap-2">
        <Plus aria-hidden className="h-4 w-4" />
        Anotar compra
      </span>
    </BotonEnlace>
  ) : (
    <BotonAbrirRonda className="mcs-grande" />
  );

  return (
    <div className="flex flex-col gap-6">
      <EnModoPorOtra modo={modo} anotadas={Object.fromEntries(anotadas)}>
        <EncabezadoPagina
          sede={persona.ubicacionEtiqueta}
          titulo={voz.tuya ? "Mis compras" : `Compras de ${voz.nombre}`}
          nombre="Mis compras"
          subtitulo="Lo que tienes para comprar, lo que compraste y lo que mandas a la tienda."
          // Qué es una ronda, una vez y detrás del «?» (prueba ciega 2026-11-30: «¿un periodo, un pedido, un presupuesto?»; Felipe aprobó dejar la palabra).
          ayuda="Una ronda va desde que te dan plata para comprar hasta que mandas todo a las tiendas y la cierras: ahí se ve si te sobró o te falta."
          detalle={abierta ? <span data-guia="mi-plata.ronda">{`Ronda ${abierta.texto}${desde ? `, ${desde}` : ""}`}</span> : undefined}
          detalleEnCelular
          acciones={
            boton || modo.candidatos ? (
              <span className="flex min-w-0 max-w-full flex-wrap items-center gap-2.5">
                <VerDeOtra candidatos={modo.candidatos} elegida={modo.elegida} />
                {boton}
              </span>
            ) : undefined
          }
          // En el celular el botón negro va pegado abajo, a la mano del pulgar.
          accionesCelular={boton ? <VerDeOtra candidatos={modo.candidatos} elegida={modo.elegida} /> : undefined}
        />

        {plata === null ? (
          <Aviso tono="error" titulo="No se pudo leer tu plata">
            Vuelve a intentarlo en un momento; si sigue, avísale a tu líder.
          </Aviso>
        ) : !plata.persona ? (
          <Vacio icono={<HandCoins aria-hidden />} titulo="Entra con tu cuenta" guia="mi-plata.vacio">
            La plata para compras es de cada persona: desde una terminal no hay «tu plata». Entra con tu correo para anotarla.
          </Vacio>
        ) : (
          <PortadaDeMisCompras
            plata={plata}
            bancos={bancos}
            cuentasDevolver={cuentasDevolver}
            actuales={lista?.actuales ?? []}
            historial={historial}
            envios={envios}
            marcas={marcas}
            // ADR-0660: aquí solo lo suyo (quien además ve «Revisar compras» define lo de todas allá).
            porDefinir={{ modelos: porDefinir?.modelos.filter((m) => m.mia) ?? [], categorias: porDefinir?.categorias ?? [] }}
            hoy={hoy}
            mandar={mandar === "1"}
            ver={ver ?? null}
          />
        )}
        {boton && (
          <BarraDeAbajo sola className="sm:hidden">
            {boton}
          </BarraDeAbajo>
        )}
      </EnModoPorOtra>
    </div>
  );
}
