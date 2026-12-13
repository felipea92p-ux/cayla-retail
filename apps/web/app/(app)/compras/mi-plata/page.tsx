import { HandCoins } from "lucide-react";
import { exigirModulo } from "@/lib/persona-actual";
import { getAnotaciones, getModoPorOtra } from "@/lib/por-otra-persona";
import { EnModoPorOtra, VerDeOtra } from "@/components/mi-plata/PorOtra";
import { getBancosParaPlata, getCuentasParaDevolver, getMiPlata, getMisEnvios } from "@/lib/mi-plata";
import { getMarcasDeCompras } from "@/lib/marcas-de-compras";
import { codigosPorCompra, enviosDeLaFila, rondasConEnvios } from "@/lib/mis-envios-reglas";
import { hoyLima } from "@/lib/fechas-lima";
import { PASOS_DE_LA_RONDA, historialDeLaCompradora, movimientosDeLaCompradora, pasoDeLaRonda, tituloDeLaLista, ultimaRondaDelHistorial } from "@/lib/mi-plata-reglas";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";
import { Vacio } from "@/components/ui/Vacio";
import { BotonVer } from "@/components/ui/BotonDescargar";
import { Aviso } from "@/components/ui/Aviso";
import { AbrirRonda } from "@/components/mi-plata/AbrirRonda";
import { AnotarPlata } from "@/components/mi-plata/AnotarPlata";
import { PrimeraRonda } from "@/components/mi-plata/RondaVacia";
import { Billetera } from "@/components/mi-plata/Billetera";
import { CaminoDePasos } from "@/components/mi-plata/CaminoDePasos";
import { ListaDelDia, RondasAnteriores } from "@/components/mi-plata/ListaDelDia";
import { UltimaRonda } from "@/components/mi-plata/UltimaRonda";
import { MandarATienda } from "@/components/mi-plata/MandarATienda";
import { ParaMandar } from "@/components/mi-plata/ParaMandar";
import { MesaDeLaRonda } from "@/components/mi-plata/MesaDeLaRonda";
import { PorDefinir } from "@/components/mi-plata/PorDefinir";
import { getPorDefinir } from "@/lib/por-definir";

// Compras ▸ Mis compras (ADR-0480, Compras simple): la pantalla de quien compra. Todo pasa dentro de una RONDA DE COMPRAS (20261023183000,
// Felipe 2026-10-23): sin una abierta, la pantalla pide abrirla (y cuenta cómo terminó la última) y solo deja anotar la plata que le dieron.
// Con la ronda abierta es «La mesa de la ronda» (`MesaDeLaRonda`, maqueta docs/maquetas/mis-compras-pc-mesa-2026-10/, Felipe 2026-10-28, ADR-0559):
// el camino de la ronda, su plata y lo que hace («Apunte de compras», «Me dieron plata», «Gasté en otra cosa»), lo que pasó en la ronda y lo que
// falta mandar, «Cerrar mi ronda» y las rondas anteriores; en el celular una sola columna y en PC una rejilla. Si la lectura falla, lo dice
// (principio 9): nunca «tienes S/ 0» inventado. Una terminal no tiene «tu plata». `?mandar=1` (desde «Compra guardada») abre «Mandar a la tienda».
export default async function MiPlataPage({ searchParams }: { searchParams: Promise<{ mandar?: string }> }) {
  const persona = await exigirModulo("ordenes_compra");
  // ADR-0741: un Propietario puede estar mirando las compras de otra persona; entonces todo lo «suyo» de aquí es de ella.
  const modo = await getModoPorOtra();
  const por = modo.elegida?.personaId ?? null;
  const [plata, bancos, cuentasDevolver, envios, porDefinir, anotadas, { mandar }] = await Promise.all([
    getMiPlata(por),
    getBancosParaPlata(),
    getCuentasParaDevolver(),
    getMisEnvios(por),
    getPorDefinir(por),
    getAnotaciones(por),
    searchParams,
  ]);
  // ADR-0660: aquí solo lo suyo (quien además ve «Revisar compras» define lo de todas allá).
  const misPorDefinir = porDefinir?.modelos.filter((m) => m.mia) ?? [];
  // Arriba lo de la ronda abierta; lo anterior, agrupado por ronda (Felipe 2026-10-23). Cada compra ya mandada dice el código de su envío
  // (Felipe 2026-10-26); si «Mis envíos» no se pudo leer, Mis compras sigue sin ellos.
  // La marca primero (ADR-0644): cada compra dice sus marcas como título; si no se pudieron leer, «Compra a …» como antes.
  const marcas = plata?.persona ? await getMarcasDeCompras({ papeles: plata.compras.map((c) => c.id) }) : new Map<string, string[]>();
  const lista = plata?.persona ? movimientosDeLaCompradora(plata, codigosPorCompra(envios ?? []), marcas, anotadas) : null;
  const rondaAbierta = plata?.persona ? plata.ronda.abierta : null;
  const hoy = hoyLima();
  // «Manda» (lo que falta mandar) sin ronda abierta: solo si hay prendas por mandar de una ronda ya cerrada; baja sobre el registro (Felipe 2026-10-26).
  const conManda = plata?.persona === true && plata.porMandar.length > 0;
  const anteriores = plata?.persona ? historialDeLaCompradora(lista?.antes ?? [], plata.ronda.cerradas ?? []) : [];
  // Sin ronda abierta (Felipe 2026-10-27, «muy básico»): lo primero es cómo terminó la última, y el resto del historial se ve de una vez en
  // vez de plegado tras un «Ver 2». La lista de «Antes de abrir tu ronda» solo se dibuja si hay algo anotado.
  const ultima = plata?.persona && !rondaAbierta ? ultimaRondaDelHistorial(anteriores) : null;
  const rondasEnvios = envios === null ? null : rondasConEnvios(envios, rondaAbierta?.id ?? null);
  const sinHistoria = plata?.persona === true && !rondaAbierta && !ultima && (lista?.actuales.length ?? 0) === 0 && anteriores.length === 0;

  return (
    <div className="flex flex-col gap-6">
      <EnModoPorOtra modo={modo} anotadas={Object.fromEntries(anotadas)}>
        <EncabezadoPagina
          sede={persona.ubicacionEtiqueta}
          titulo="Mis compras"
          subtitulo="Lo que tienes para comprar, lo que compraste y lo que mandas a la tienda."
          // Qué es una ronda, una vez y detrás del «?» (prueba ciega 2026-11-30: «¿un periodo, un pedido, un presupuesto?»; Felipe aprobó dejar la palabra).
          ayuda="Una ronda va desde que te dan plata para comprar hasta que mandas todo a las tiendas y la cierras: ahí se ve si te sobró o te falta."
          // Mis envíos, a un toque: ahí viven los códigos de antes. El número de la ronda va en la tarjeta de su plata (prueba ciega 2026-11-30).
          // Con la ronda abierta, las rondas anteriores también van a un toque, a la izquierda de Mis envíos (Felipe 2026-11-30): en la mesa eran
          // una tarjeta más. Sin ronda abierta siguen en la pantalla, porque ahí son lo que hay que ver.
          acciones={
            modo.candidatos || rondaAbierta || (plata?.persona && envios !== null && envios.length > 0) ? (
              <span className="flex min-w-0 max-w-full flex-wrap items-center gap-2.5">
                <VerDeOtra candidatos={modo.candidatos} elegida={modo.elegida} />
                {rondaAbierta && anteriores.length > 0 && (
                  <BotonVer href="/compras/mi-plata/rondas" guia="mi-plata.historial">
                    {/* En el celular, la palabra corta: así entra al lado de «Mis envíos» en una fila. */}
                    <span className="sm:hidden">Historial</span>
                    <span className="max-sm:hidden">Historial de rondas</span>
                  </BotonVer>
                )}
                {envios !== null && envios.length > 0 && (
                  <BotonVer href="/compras/mi-plata/envios" guia="mi-plata.mis-envios">
                    Mis envíos
                  </BotonVer>
                )}
              </span>
            ) : undefined
          }
        />

        {/* ADR-0660: lo que anotó «por definir» (qué es o a cuánto se vende): lo define ella misma cuando lo sepa. Con la ronda abierta va en la
            columna de lo pendiente (la versión compacta): arriba de todo empujaba la pantalla. */}
        {plata?.persona && !rondaAbierta && porDefinir && misPorDefinir.length > 0 && (
          <PorDefinir modelos={misPorDefinir} categorias={porDefinir.categorias} guia="mi-plata.por-definir" />
        )}

        {plata === null ? (
          <Aviso tono="error" titulo="No se pudo leer tu plata">
            Vuelve a intentarlo en un momento; si sigue, avísale a tu líder.
          </Aviso>
        ) : !plata.persona ? (
          <Vacio icono={<HandCoins aria-hidden />} titulo="Entra con tu cuenta" guia="mi-plata.vacio">
            La plata para compras es de cada persona: desde una terminal no hay «tu plata». Entra con tu correo para anotarla.
          </Vacio>
        ) : plata.ronda.abierta ? (
          <MesaDeLaRonda
            plata={plata}
            ronda={plata.ronda.abierta}
            bancos={bancos}
            cuentasDevolver={cuentasDevolver}
            actuales={lista?.actuales ?? []}
            envios={envios}
            hoy={hoy}
            mandar={mandar === "1"}
            porDefinir={porDefinir && misPorDefinir.length > 0 ? { modelos: misPorDefinir, categorias: porDefinir.categorias } : null}
          />
        ) : (
          // Sin ronda abierta: a la izquierda tu plata y abrir la ronda; a la derecha cómo terminó la última (o la lista de lo anotado) y las
          // rondas anteriores. Bajo 1280 px (celular y tablet, con el menú fijo al lado) una sola columna, en el mismo orden. Con prendas por mandar de una ronda cerrada, «Para mandar» baja
          // sobre el registro (Felipe 2026-10-26: no desaparece en PC mientras en el celular sí se ve).
          <div className="grid gap-4 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] xl:items-start xl:gap-x-7">
            <div className="contents xl:flex xl:flex-col xl:gap-4">
              <div className="flex flex-col gap-3.5">
                <CaminoDePasos pasos={PASOS_DE_LA_RONDA} ahora={pasoDeLaRonda(plata)} etiqueta="Tu ronda, paso a paso" guia="mi-plata.camino" />
                <Billetera plata={plata} />
              </div>
              {/* Sin ronda: abrirla es lo único que se pide. La plata que le dieron se puede anotar igual (Compras a veces la manda antes). */}
              <div className="flex flex-col gap-2.5">
                <AbrirRonda ultimaCerrada={plata.ronda.ultimaCerrada} />
                <div className="grid grid-cols-2 gap-2.5">
                  <AnotarPlata puedeYaTenia={plata.puedeYaTenia} bancos={bancos} cuentas={cuentasDevolver} ancha />
                </div>
              </div>
            </div>
            <div className="contents xl:flex xl:min-w-0 xl:flex-col xl:gap-4">
              {/* La hoja «Mandar a la tienda» vive aquí sin su franja: la tarjeta de abajo trae el botón que la abre. */}
              <MandarATienda porMandar={plata.porMandar} abrirAlCargar={mandar === "1"} sinFranja />
              {conManda && <ParaMandar porMandar={plata.porMandar} envios={null} texto={null} hoy={hoy} />}
              {ultima && (
                <div className="min-w-0">
                  <UltimaRonda u={ultima} envios={enviosDeLaFila(rondasEnvios, ultima.ronda.clave)} hoy={hoy} ultimaCerrada={plata.ronda.ultimaCerrada} />
                </div>
              )}
              {sinHistoria && <PrimeraRonda />}
              {/* Sin nada anotado, la lista no dibuja nada: tampoco su caja, que sumaba un hueco de más entre las tarjetas. */}
              {(lista?.actuales.length ?? 0) > 0 && (
                <div className="min-w-0">
                  <ListaDelDia actuales={lista?.actuales ?? []} titulo={tituloDeLaLista(plata.ronda)} desde={null} ocultarSiVacia />
                </div>
              )}
              {(ultima ? ultima.resto : anteriores).length > 0 && (
                <RondasAnteriores historial={ultima ? ultima.resto : anteriores} envios={rondasEnvios} hoy={hoy} visibles={4} />
              )}
            </div>
          </div>
        )}
      </EnModoPorOtra>
    </div>
  );
}
