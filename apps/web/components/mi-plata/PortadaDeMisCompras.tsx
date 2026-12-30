"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { CategoriaParaComprar } from "@/lib/compra-rapida-reglas";
import type { CuentaOpcion } from "@/lib/fondos-reglas";
import type { MarcasDeCompras } from "@/lib/marcas-de-compras-reglas";
import { ultimaRondaDelHistorial, type EntradaHistorial, type MiPlata, type MovimientoCompradora } from "@/lib/mi-plata-reglas";
import { filaDeEnvio, filasDeMovimientos, filasDeRondas, stickersPorEnvio, vistaDeLaDireccion, type FilaDeRonda } from "@/lib/mis-compras-lista-reglas";
import { bolsasPorSalir, vozDe } from "@/lib/mis-compras-portada-reglas";
import { enviosDeLaFila, enviosDeLaRonda, rondasConEnvios, type EnvioMio } from "@/lib/mis-envios-reglas";
import { prefiereQuieto } from "@/lib/movimiento-cliente";
import type { ModeloPorDefinir } from "@/lib/por-definir-reglas";
import { DetalleDeFila } from "./DetalleDeFila";
import { HojaDeRonda } from "./HojaDeRonda";
import { HojaEnvio } from "./HojaEnvio";
import { ListaDeMisCompras, type EstadoDeLaLista, type PestanaDeLaLista, type QueSeAbre } from "./ListaDeMisCompras";
import { MandarATienda } from "./MandarATienda";
import { PlacaDeLaPlata, PlacaDeLoQueSigue } from "./PlacasDeMisCompras";
import { DefinirPrendas } from "./PorDefinir";
import { usePorOtra } from "./PorOtra";

// Mis compras (ADR-0782, docs/maquetas/mis-compras-mesa-2026-12, Felipe 2026-12-29): dos placas —cuánto queda y qué sigue— y una sola tarjeta con todo
// lo anotado, los envíos y las rondas anteriores. Aquí vive lo que comparten: qué pestaña se mira, qué filtra y qué hoja está abierta. Tocar una parte
// de la plata deja en la lista solo eso; tocar una etiqueta abre su compra. La pestaña va en la dirección (`?ver=envios`): «atrás» y un enlace
// guardado vuelven a ella.
export function PortadaDeMisCompras({
  plata,
  bancos,
  cuentasDevolver,
  actuales,
  historial,
  envios,
  marcas,
  porDefinir,
  hoy,
  mandar,
  ver,
}: {
  plata: MiPlata;
  bancos: CuentaOpcion[];
  /** Los bancos y cajas fuertes de CAYLA a los que se puede devolver lo que sobró al cerrar la ronda. */
  cuentasDevolver: CuentaOpcion[];
  /** Lo de la ronda abierta (o lo anotado desde que cerró la última), lo más nuevo primero. */
  actuales: MovimientoCompradora[];
  historial: EntradaHistorial[];
  /** Todos los envíos; `null` si no se pudieron leer. */
  envios: EnvioMio[] | null;
  marcas: MarcasDeCompras;
  porDefinir: { modelos: ModeloPorDefinir[]; categorias: CategoriaParaComprar[] };
  hoy: string;
  /** `?mandar=1` (desde «Compra guardada»): abre «Mandar» al llegar. */
  mandar: boolean;
  /** `?ver=envios`: la pestaña que pide la dirección. */
  ver: string | null;
}) {
  const router = useRouter();
  const voz = vozDe(usePorOtra());
  const abierta = plata.ronda.abierta;
  const lista = useRef<HTMLElement>(null);
  const [estado, setEstado] = useState<Omit<EstadoDeLaLista, "vista"> & { vista: string | null }>({ vista: ver, filtros: [], q: "" });
  const [hoja, setHoja] = useState<QueSeAbre | null>(null);
  // Quien abrió la hoja recibe el foco al cerrarla.
  const origen = useRef<HTMLElement | null>(null);

  const bolsas = useMemo(() => bolsasPorSalir(plata.porMandar, marcas), [plata.porMandar, marcas]);
  const movimientos = useMemo(() => filasDeMovimientos(actuales, plata, marcas, voz), [actuales, plata, marcas, voz.tuya, voz.nombre]); // eslint-disable-line react-hooks/exhaustive-deps -- `voz` se arma en cada pintada; cuentan sus dos datos
  const filasEnvios = useMemo(() => envios?.map((e) => filaDeEnvio(e, hoy)) ?? null, [envios, hoy]);
  const ultima = useMemo(() => (abierta ? null : ultimaRondaDelHistorial(historial)), [abierta, historial]);
  const porRonda = useMemo(() => (envios === null ? null : rondasConEnvios(envios, abierta?.id ?? null)), [envios, abierta]);
  const stickers = useMemo(() => stickersPorEnvio(plata.compras), [plata.compras]);
  const filasRondas = useMemo(() => {
    const sueltas = historial.flatMap((e) => (e.tipo === "plata" ? [e.mov] : []));
    return filasDeRondas(historial, new Map(plata.compras.map((c) => [c.id, c.prendas])), filasDeMovimientos(sueltas, plata, marcas, voz), voz);
  }, [historial, plata, marcas, voz.tuya, voz.nombre]); // eslint-disable-line react-hooks/exhaustive-deps -- igual que arriba

  // La primera vez no hay nada que listar: la tarjeta espera a que haya algo.
  const pestanas: PestanaDeLaLista[] = [
    ...(abierta || movimientos.length > 0 ? [{ clave: "ronda" as const, etiqueta: abierta ? "Esta ronda" : "Para la próxima", conteo: movimientos.length, guia: "mi-plata.esta" }] : []),
    ...(abierta || envios === null || envios.length > 0 || filasRondas.length > 0
      ? [
          { clave: "envios" as const, etiqueta: voz.tuya ? "Mis envíos" : "Sus envíos", conteo: envios?.length, guia: "mi-plata.mis-envios" },
          { clave: "rondas" as const, etiqueta: "Rondas anteriores", conteo: filasRondas.filter((f) => f.tipo === "ronda").length, guia: "mi-plata.historial" },
        ]
      : []),
    ...(porDefinir.modelos.length > 0 ? [{ clave: "definir" as const, etiqueta: "Prendas por completar", conteo: porDefinir.modelos.length, guia: "mi-plata.completar" }] : []),
  ];
  const vista = vistaDeLaDireccion(estado.vista, pestanas.map((p) => p.clave));

  function cambiar(cambio: Partial<EstadoDeLaLista>) {
    setEstado((e) => ({ ...e, ...cambio }));
    if (!cambio.vista) return;
    const url = new URL(window.location.href);
    url.search = cambio.vista === pestanas[0]?.clave ? "" : `?ver=${cambio.vista}`;
    window.history.replaceState(null, "", url);
  }
  function irALaLista(cambio: Partial<EstadoDeLaLista>) {
    cambiar(cambio);
    lista.current?.scrollIntoView({ behavior: prefiereQuieto() ? "auto" : "smooth", block: "start" });
  }
  function abrir(que: QueSeAbre, desde: HTMLElement) {
    // Una compra de la ronda abierta se ve en la mesa, con las demás al lado. Lo de antes, la plata y los otros gastos, en su hoja.
    if (que.que === "movimiento" && que.m.compraId && abierta && actuales.some((m) => m.compraId === que.m.compraId)) {
      router.push(`/compras/mi-plata/bolsa?compra=${que.m.compraId}`);
      return;
    }
    origen.current = desde;
    setHoja(que);
  }
  const cerrar = () => setHoja(null);

  return (
    <div className="mcs">
      <div className="mcs-dos">
        <PlacaDeLaPlata plata={plata} voz={voz} bancos={bancos} cuentasDevolver={cuentasDevolver} onVer={(que) => irALaLista({ vista: "ronda", filtros: [`q:${que}`], q: "" })} />
        <PlacaDeLoQueSigue
          plata={plata}
          bolsas={bolsas}
          voz={voz}
          ultima={ultima}
          envios={envios === null || !abierta ? null : enviosDeLaRonda(envios, abierta.id)}
          hoy={hoy}
          cuentasDevolver={cuentasDevolver}
          onBolsa={(papelId, desde) => {
            const fila = movimientos.find((f) => f.m.compraId === papelId);
            if (!fila) return false;
            abrir({ que: "movimiento", m: fila.m }, desde);
            return true;
          }}
          onUltima={(desde) => ultima && abrir({ que: "ronda", e: ultima.ronda }, desde)}
        />
      </div>
      {vista && (
        <ListaDeMisCompras
          ref={lista}
          estado={{ ...estado, vista }}
          onEstado={cambiar}
          pestanas={pestanas}
          movimientos={movimientos}
          conRonda={abierta !== null}
          envios={filasEnvios}
          rondaId={abierta?.id ?? null}
          stickers={stickers}
          rondas={filasRondas}
          porDefinir={porDefinir.modelos}
          hoy={hoy}
          voz={voz}
          onAbrir={abrir}
        />
      )}
      {/* La hoja «Mandar»: la placa trae el botón que la abre. */}
      <MandarATienda porMandar={plata.porMandar} marcas={marcas} abrirAlCargar={mandar} onVerEnvios={() => irALaLista({ vista: "envios", filtros: [], q: "" })} />
      {hoja?.que === "movimiento" && <DetalleDeFila m={hoja.m} hoy={hoy} onClose={cerrar} volverA={origen} />}
      {hoja?.que === "envio" && <HojaEnvio e={hoja.e} hoy={hoy} compras={plata.compras} marcas={marcas} onClose={cerrar} volverA={origen} />}
      {hoja?.que === "definir" && <DefinirPrendas modelos={porDefinir.modelos} inicial={hoja.modelo} categorias={porDefinir.categorias} onClose={cerrar} volverA={origen} />}
      {hoja?.que === "ronda" && (
        <HojaDeRonda
          e={hoja.e}
          fila={filasRondas.find((f) => f.tipo === "ronda" && f.clave === hoja.e.clave) as Extract<FilaDeRonda, { tipo: "ronda" }> | undefined}
          envios={enviosDeLaFila(porRonda, hoja.e.clave) ?? []}
          hoy={hoy}
          onClose={cerrar}
          volverA={origen}
          onVerEnvios={() => {
            cerrar();
            irALaLista({ vista: "envios", filtros: [], q: hoja.e.titulo.replace(/^Ronda\s+/, "") });
          }}
        />
      )}
    </div>
  );
}
