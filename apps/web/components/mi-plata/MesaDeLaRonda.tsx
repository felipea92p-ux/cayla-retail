import { ShoppingBag, Tag } from "lucide-react";
import type { CuentaOpcion } from "@/lib/fondos-reglas";
import type { CategoriaParaComprar } from "@/lib/compra-rapida-reglas";
import { enviosDeLaRonda, type EnvioMio } from "@/lib/mis-envios-reglas";
import { textoAvisoPorDefinir, type ModeloPorDefinir } from "@/lib/por-definir-reglas";
import type { MiPlata, MovimientoCompradora, RondaAbierta } from "@/lib/mi-plata-reglas";
import { AccionDelDia } from "./AccionDelDia";
import { AnotarGasto } from "./AnotarGasto";
import { AnotarPlata } from "./AnotarPlata";
import { Billetera } from "./Billetera";
import { ListaPorDia } from "./ListaPorDia";
import { LoQueSigue } from "./LoQueSigue";
import { loQueSigue } from "@/lib/mi-plata-reglas";
import { MandarATienda } from "./MandarATienda";
import { PlegableEnCelular } from "./PlegableEnCelular";
import { PorDefinir } from "./PorDefinir";

// «La mesa de la ronda»: Mis compras con la ronda abierta, en su versión compacta (maqueta docs/maquetas/mis-compras-compacto-2026-11/,
// Felipe 2026-11-30: «más compacto, más entendible, más amigable»; antes, la de docs/maquetas/mis-compras-pc-mesa-2026-10/, ADR-0559). Dos filas:
//   1. Lo de ahora: tu plata (`Billetera`), «Lo que sigue» (el camino, mandar y cerrar en UNA tarjeta) y las tres acciones en columna.
//   2. Lo que pasó: «En esta ronda» por día y, a su derecha, «Por definir» si hay algo. Los envíos y las rondas anteriores viven en sus
//      pantallas, a un botón desde la cabecera («Mis envíos», «Historial de rondas»; Felipe 2026-11-30: la tarjeta repetía lo de esos botones).
// El DOM sigue el orden del celular (plata · lo que sigue · acciones · pendientes · lista · anteriores), en una sola columna; desde `lg` las dos
// primeras van lado a lado con las acciones debajo, y desde `xl` (1280 px) cada fila se reparte en sus columnas. Sin ronda abierta la pantalla
// es otra (la de `page.tsx`): aquí no se decide nada, solo se coloca.

export function MesaDeLaRonda({
  plata,
  ronda,
  bancos,
  cuentasDevolver,
  actuales,
  envios,
  hoy,
  mandar,
  porDefinir,
}: {
  plata: MiPlata;
  ronda: RondaAbierta;
  bancos: CuentaOpcion[];
  /** Los bancos y cajas fuertes de CAYLA a los que se puede devolver lo que sobró al cerrar la ronda. */
  cuentasDevolver: CuentaOpcion[];
  /** Lo anotado en esta ronda, lo más nuevo primero. */
  actuales: MovimientoCompradora[];
  /** Todos los envíos (para el avance de «Lo que sigue»); `null` si «Mis envíos» no se pudo leer. */
  envios: EnvioMio[] | null;
  hoy: string;
  /** `?mandar=1` (desde «Compra guardada»): abre «Mandar a la tienda» al llegar. */
  mandar: boolean;
  /** Lo que ella anotó «por definir» (ADR-0660); vacío, la tarjeta no se dibuja. */
  porDefinir: { modelos: ModeloPorDefinir[]; categorias: CategoriaParaComprar[] } | null;
}) {
  const enviosRonda = envios === null ? null : enviosDeLaRonda(envios, ronda.id);
  const hayPorDefinir = porDefinir ? textoAvisoPorDefinir(porDefinir.modelos) !== null : false;
  // Un solo negro (prueba ciega 2026-11-30): mientras «Lo que sigue» pide mandar, su botón es el negro y «Apuntar una bolsa» va como las otras dos.
  const pideMandar = Boolean(loQueSigue(plata)?.mandar);
  return (
    <div className="flex flex-col gap-4 lg:gap-5">
      <div className="grid gap-4 lg:grid-cols-2 lg:gap-5 xl:grid-cols-[minmax(0,4fr)_minmax(0,5fr)_minmax(0,3fr)]">
        {/* La ronda va en la tarjeta de su plata, no en la cabecera, donde parecía un botón (prueba ciega 2026-11-30). */}
        <Billetera plata={plata} />
        {/* En el celular las tres acciones van justo bajo la plata, como en una app de banco: antes «Apuntar una bolsa» caía bajo el primer
            pliegue (868 px a 375). Desde `lg` vuelven al final (`lg:order-last`): la tercera columna en `xl`, la fila de abajo en `lg`. */}
        <section aria-label="¿Qué hiciste?" className="grid grid-cols-3 gap-2.5 lg:order-last lg:col-span-2 xl:col-span-1 xl:flex xl:flex-col">
          <AccionDelDia
            grande={!pideMandar}
            compacta
            // ADR-0721 (Felipe 2026-11-28): reemplaza a «Apunte de compras», que pedía prenda por prenda.
            href="/compras/mi-plata/bolsa"
            guia="mi-plata.compre"
            // «Anotar», como el paso «Anota» del camino (prueba ciega 2026-11-30: «¿qué es una bolsa?»); la bolsa con su sticker sigue adentro.
            titulo="Anotar una compra"
            detalle="El ticket, la marca y su sticker"
            icono={<ShoppingBag className="h-5 w-5" aria-hidden />}
          />
          <AnotarPlata puedeYaTenia={plata.puedeYaTenia} bancos={bancos} cuentas={cuentasDevolver} compacta />
          <AnotarGasto compacta />
        </section>
        <LoQueSigue plata={plata} envios={enviosRonda} hoy={hoy} cuentasDevolver={cuentasDevolver} />
      </div>
      {/* La hoja «Mandar a la tienda» vive aquí sin su franja: «Lo que sigue» trae el botón que la abre. */}
      <MandarATienda porMandar={plata.porMandar} abrirAlCargar={mandar} sinFranja />
      {/* Sin nada por definir, la lista va a todo el ancho. En el celular, «Por definir» (plegado en una fila) va antes de la lista. */}
      <div className={`grid gap-4 lg:gap-5 ${hayPorDefinir ? "xl:grid-cols-[minmax(0,8fr)_minmax(0,4fr)] xl:items-start" : ""}`}>
        {porDefinir && hayPorDefinir && (
          <div className="min-w-0 xl:col-start-2 xl:row-start-1">
            <PlegableEnCelular
              icono={<Tag className="h-5 w-5" aria-hidden />}
              titulo="Por definir"
              resumen="Opcional"
              cuenta={porDefinir.modelos.length}
              ayuda="Opcional: qué es o a cuánto se vende. Lo que nadie defina antes, lo dice la tienda al recibirlo."
            >
              <PorDefinir modelos={porDefinir.modelos} categorias={porDefinir.categorias} guia="mi-plata.por-definir" enColumna />
            </PlegableEnCelular>
          </div>
        )}
        <div className="min-w-0 xl:col-start-1 xl:row-start-1">
          <ListaPorDia actuales={actuales} hoy={hoy} />
        </div>
      </div>
    </div>
  );
}
