"use client";

import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { SearchX, Truck } from "lucide-react";
import { avisar } from "@/components/ui/Avisos";
import { BarraAvance } from "@/components/ui/BarraAvance";
import { Boton } from "@/components/ui/campos";
import { soltarPaginaEstable } from "@/components/ui/PaginaEstable";
import { SegmentoDeslizante } from "@/components/ui/SegmentoDeslizante";
import { Vacio } from "@/components/ui/Vacio";
import { Volver } from "@/components/ui/Volver";
import type { BolsaDelPapel } from "@/lib/compra-bolsas-reglas";
import type { DatosCompraRapida } from "@/lib/compra-rapida";
import { nombreCortoTienda } from "@/lib/compra-rapida-reglas";
import type { MarcasDeCompras } from "@/lib/marcas-de-compras-reglas";
import { EVENTO_MANDAR, type MiPlata, type MovimientoCompradora } from "@/lib/mi-plata-reglas";
import { filasDeMovimientos } from "@/lib/mis-compras-lista-reglas";
import { compraNueva, estaAMedias, plataEnVivo, stickersUsados, ultimaTienda, ultimoSticker } from "@/lib/mis-compras-mesa-reglas";
import { loQueEntro, prendasDichas, vozDe, type Voz } from "@/lib/mis-compras-portada-reglas";
import type { EnvioMio } from "@/lib/mis-envios-reglas";
import { MandarATienda } from "../MandarATienda";
import { usePorOtra } from "../PorOtra";
import { CompraHecha } from "./CompraHecha";
import { FormularioDeCompra } from "./FormularioDeCompra";
import { ListaDeLaMesa } from "./ListaDeLaMesa";
import { leerBorrador, ponerBorrador, useBorrador, useClaveDelBorrador, type Borrador } from "./useBorrador";
import { VerCompra } from "./VerCompra";

// La mesa de Mis compras (ADR-0782, docs/maquetas/mis-compras-mesa-2026-12, Felipe 2026-12-29): arriba, cuánta plata queda —en vivo, mientras se
// escribe—; a la izquierda, lo anotado en la ronda; a la derecha, la compra que se anota, la recién guardada o una ya anotada. En el celular se ve una
// cara a la vez. Medidas: app/estilos/vidrio/mis-compras-mesa.css (`mcm-…`). Una terminal no tiene «su» ronda: solo ve el formulario.

type Vista = { que: "anotar" } | { que: "hecha"; papelId: string; marca: string; bolsas: BolsaDelPapel[] } | { que: "ver"; papelId: string };

/** La mesa llena la ventana: dónde empieza depende de lo que tenga encima (la cabecera, «Anotando por…»). Lo mide, y otra vez si algo de eso cambia. */
function useAltoDeLaMesa() {
  const mesa = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = mesa.current;
    if (!el) return;
    const medir = () => el.style.setProperty("--mcm-arriba", `${el.getBoundingClientRect().top + window.scrollY}px`);
    medir();
    const obs = new ResizeObserver(medir);
    if (el.parentElement) obs.observe(el.parentElement);
    window.addEventListener("resize", medir);
    void document.fonts?.ready.then(medir);
    return () => {
      obs.disconnect();
      window.removeEventListener("resize", medir);
    };
  }, []);
  return mesa;
}

export function MesaDeCompras({
  datos,
  plata,
  actuales,
  envios,
  marcas,
  hoy,
  compra,
  quien,
}: {
  datos: DatosCompraRapida;
  /** `null`: una terminal, o no se pudo leer. Se anota igual, sin la lista ni la cifra. */
  plata: MiPlata | null;
  actuales: MovimientoCompradora[];
  envios: EnvioMio[];
  marcas: MarcasDeCompras;
  hoy: string;
  /** `?compra=<id>`: la que se pidió ver al entrar. */
  compra: string | null;
  /** De quién son las compras (`<VerDeOtra>`), si se puede elegir. */
  quien: ReactNode;
}) {
  const router = useRouter();
  const mesa = useAltoDeLaMesa();
  const voz = vozDe(usePorOtra());
  const clave = useClaveDelBorrador();
  const compras = useMemo(() => plata?.compras ?? [], [plata]);
  const filas = useMemo(() => (plata ? filasDeMovimientos(actuales, plata, marcas, voz).filter((f) => f.m.tipo === "compra") : []), [actuales, plata, marcas, voz.tuya, voz.nombre]); // eslint-disable-line react-hooks/exhaustive-deps -- `voz` se arma en cada vuelta; cambia solo si cambia de quién es

  const [vista, setVista] = useState<Vista>(compra && filas.some((f) => f.m.compraId === compra) ? { que: "ver", papelId: compra } : { que: "anotar" });
  const [cara, setCara] = useState<"compra" | "lista">("compra");
  const [nueva, setNueva] = useState<string | null>(null);
  // Lo guardado en esta visita que todavía no llega con la página: su sticker ya no está libre.
  const [recientes, setRecientes] = useState<{ marca: string; bolsas: BolsaDelPapel[] }[]>([]);

  const usados = useMemo(() => {
    const m = stickersUsados(compras, marcas);
    for (const r of recientes) for (const b of r.bolsas) if (!m.has(b.sticker)) m.set(b.sticker, { marca: b.marca ?? r.marca, tienda: nombreCortoTienda(b.tienda), salio: false });
    return m;
  }, [compras, marcas, recientes]);
  const ultimaGuardada = recientes.at(-1);
  const ultimo = ultimaGuardada ? Math.max(...ultimaGuardada.bolsas.map((b) => b.sticker)) : ultimoSticker(compras);

  // La compra en blanco nace aquí; recién pasa a borrador cuando se escribe algo.
  const [enBlanco, setEnBlanco] = useState<Borrador>(() => compraNueva<File>(crypto.randomUUID(), ultimaTienda(compras, datos.tiendas)));
  const guardado = useBorrador(clave);
  const borrador = guardado ?? enBlanco;
  const cambiar = (cambio: Partial<Borrador>) => ponerBorrador(clave, { ...(leerBorrador(clave) ?? enBlanco), ...cambio });

  const porMandar = plata ? plata.porMandar.reduce((s, t) => s + t.unidades, 0) : null;
  const mandar = () => window.dispatchEvent(new Event(EVENTO_MANDAR));

  function ver(papelId: string) {
    setVista({ que: "ver", papelId });
    setCara("compra");
    setNueva(null);
  }
  function otra() {
    setVista({ que: "anotar" });
    setCara("compra");
    setNueva(null);
  }
  function cancelar() {
    const tenia = leerBorrador(clave);
    ponerBorrador(clave, null);
    if (estaAMedias(tenia)) {
      avisar.aviso("Compra descartada", {
        accion: {
          texto: "Deshacer",
          onClick: () => {
            ponerBorrador(clave, tenia);
            router.push("/compras/mi-plata/bolsa");
          },
        },
      });
    }
    router.push("/compras/mi-plata");
  }

  // Pasar de la compra a la lista, o de una compra a otra, es otra vista: en el celular empieza arriba.
  const cualSeVe = `${cara}|${vista.que}|${vista.que === "anotar" ? "" : vista.papelId}`;
  const seVeia = useRef(cualSeVe);
  useLayoutEffect(() => {
    if (seVeia.current === cualSeVe) return;
    seVeia.current = cualSeVe;
    soltarPaginaEstable();
    window.scrollTo({ top: 0, behavior: "instant" });
    return soltarPaginaEstable;
  }, [cualSeVe]);

  const mirada = vista.que === "ver" ? filas.find((f) => f.m.compraId === vista.papelId) : undefined;
  const suCompra = mirada ? compras.find((c) => c.id === mirada.m.compraId) : undefined;
  const anotando = vista.que === "anotar";

  return (
    <div ref={mesa} className="mcm" data-cara={cara} data-sola={plata ? undefined : ""}>
      <header className="mcm-cab">
        <Volver href="/compras/mi-plata" a="Mis compras" />
        <div className="mcm-cab-tit">
          <h1>{voz.tuya ? "Mis compras" : `Compras de ${voz.nombre}`}</h1>
          {plata?.ronda.abierta && <p>Ronda {plata.ronda.abierta.texto}</p>}
        </div>
        {plata && <Avance plata={plata} borrador={anotando ? borrador : null} voz={voz} />}
        <div className="mcm-cab-der">
          {quien}
          {plata && (
            <Boton type="button" className="mcm-mandar" onClick={mandar} disabled={!porMandar} data-guia="mesa.mandar">
              <span className="inline-flex items-center gap-2">
                <Truck aria-hidden className="h-4 w-4" />
                {porMandar ? `Mandar ${prendasDichas(porMandar)}` : "Todo mandado"}
              </span>
            </Boton>
          )}
        </div>
        {plata && (
          <SegmentoDeslizante
            forma="modo"
            className="mcm-seg mcm-caras"
            etiqueta="Qué ver"
            valor={cara}
            onCambio={(v) => setCara(v as "compra" | "lista")}
            opciones={[
              { clave: "compra", etiqueta: vista.que === "ver" ? "La compra" : "Anotar" },
              { clave: "lista", etiqueta: "Anotadas", conteo: filas.length },
            ]}
          />
        )}
      </header>
      <div className="mcm-mitades">
        {plata && (
          <ListaDeLaMesa
            compras={filas}
            hoy={hoy}
            elegida={vista.que === "ver" ? vista.papelId : null}
            anotando={anotando}
            nueva={nueva}
            porMandar={porMandar ?? 0}
            onVer={ver}
            onOtra={otra}
            onMandar={mandar}
          />
        )}
        <section className="mcm-panel mcm-compra" aria-label={anotando ? "La compra que estás anotando" : "La compra"}>
          {vista.que === "hecha" ? (
            <CompraHecha bolsas={vista.bolsas} marca={vista.marca} porMandar={porMandar} onMandar={mandar} onOtra={otra} />
          ) : vista.que === "ver" ? (
            mirada && suCompra ? (
              <VerCompra key={suCompra.id} c={suCompra} fila={mirada} compras={compras} marcas={marcas} envios={envios} hoy={hoy} voz={voz} />
            ) : (
              <Vacio icono={<SearchX aria-hidden />} titulo="Esa compra no está en esta ronda" />
            )
          ) : (
            <FormularioDeCompra
              key={borrador.id}
              datos={datos}
              b={borrador}
              onCambio={cambiar}
              usados={usados}
              ultimo={ultimo}
              hoy={hoy}
              voz={voz}
              onCancelar={cancelar}
              onGuardada={({ papelId, marca, bolsas, tiendaId }) => {
                ponerBorrador(clave, null);
                // La tienda se queda: casi siempre la siguiente bolsa va a la misma.
                setEnBlanco(compraNueva<File>(crypto.randomUUID(), tiendaId));
                setRecientes((r) => [...r, { marca, bolsas }]);
                setNueva(papelId);
                setVista({ que: "hecha", papelId, marca, bolsas });
              }}
              onYaEstaba={(papelId) => {
                ponerBorrador(clave, null);
                setEnBlanco(compraNueva<File>(crypto.randomUUID(), ultimaTienda(compras, datos.tiendas)));
                router.refresh();
                ver(papelId);
              }}
            />
          )}
        </section>
      </div>
      {plata && <MandarATienda porMandar={plata.porMandar} marcas={marcas} />}
    </div>
  );
}

/** Cuánto queda para comprar. Mientras se anota, ya dice cuánto quedaría: la plata se ve antes de guardar, no después. */
function Avance({ plata, borrador, voz }: { plata: MiPlata; borrador: Borrador | null; voz: Voz }) {
  const p = plataEnVivo(plata, borrador, voz);
  const entro = loQueEntro(plata);
  const pct = entro > 0 ? Math.min(100, Math.max(0, ((entro - p.queda) / entro) * 100)) : 0;
  return (
    <div className="mcm-avance" data-guia="mesa.plata">
      <p aria-live="polite" data-falta={p.falta || undefined}>
        <b>{p.monto}</b> {p.frase}
      </p>
      <BarraAvance pct={pct} tono={p.falta ? "ambar" : "verde"} decorativa />
    </div>
  );
}
