"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Truck } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Aviso } from "@/components/ui/Aviso";
import { Boton } from "@/components/ui/campos";
import { BotonVer } from "@/components/ui/BotonDescargar";
import { Casilla } from "@/components/ui/Casilla";
import { PasoCantidad } from "@/components/ui/PasoCantidad";
import { Vacio } from "@/components/ui/Vacio";
import { avisar } from "@/components/ui/Avisos";
import { firmaOmitida } from "@/lib/responsable-omitido";
import { quedaComoDe } from "@/lib/por-otra-persona-reglas";
import { usePorOtra } from "./PorOtra";
import { listaDicha } from "@/lib/lista-dicha";
import { esFalloDeRed, traducirError } from "@/lib/error-escritura";
import type { MarcasDeCompras } from "@/lib/marcas-de-compras-reglas";
import { mandarATienda } from "@/lib/mi-plata-acciones";
import { nombreCortoTienda } from "@/lib/compra-rapida-reglas";
import { prendasDichas } from "@/lib/mis-compras-portada-reglas";
import { etiquetasDeLaTienda, fardosDichos, tiendasPorMandar, tituloDeLoQueSalio, verboDeMandar, type TiendaPorMandar } from "@/lib/mis-compras-hojas-reglas";
import type { EnvioSalido } from "@/lib/mis-envios-reglas";
import { EVENTO_MANDAR, siglaTienda, type PorMandar } from "@/lib/mi-plata-reglas";
import { CodigoDeEnvio } from "./CodigoDeEnvio";
import { EtiquetaBolsa } from "./EtiquetaBolsa";

// «Mandar a las tiendas» (ADR-0782, parte 4): todas las tiendas que esperan, en una sola hoja y con un solo botón. Cada una llega marcada; la que se queda
// para después se desmarca. Por tienda se dice en cuántos fardos va, y la base arma un envío con todo lo pendiente de cada una
// (`mandar_compras_a_tienda`): el mismo que Recibir ya entiende. Al salir, la hoja muestra los códigos: uno por tienda, para escribirlo en sus fardos.
//
// Salen una por una, en orden. Si se corta la red se para ahí (no se sabe si salió: volver a tocar no lo repite, porque cada tienda guarda su marca hasta
// que sale); si la base rechaza una, las demás siguen, y la que falló queda en la hoja con su motivo.
//
// Solo con la cuenta de una persona (firma ella, sin combo). La pantalla la deja siempre montada: al salir el último envío, sigue mostrando los códigos.

export function MandarATienda({
  porMandar,
  marcas,
  abrirAlCargar = false,
  onVerEnvios,
}: {
  porMandar: PorMandar[];
  marcas?: MarcasDeCompras;
  /** `?mandar=1` (desde «Compra guardada»). */
  abrirAlCargar?: boolean;
  /** «Ver los envíos» desde la portada, que ya tiene la lista: cambia de pestaña. Sin esto, va a la portada. */
  onVerEnvios?: () => void;
}) {
  const [abierta, setAbierta] = useState(abrirAlCargar && porMandar.length > 0);
  const origen = useRef<HTMLElement | null>(null);
  const router = useRouter();
  const ruta = usePathname();
  // La placa de lo que sigue, el riel de la mesa y «Cerrar mi ronda» la abren desde otra parte de la pantalla.
  useEffect(() => {
    const abrir = () => {
      origen.current = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
      setAbierta(true);
    };
    window.addEventListener(EVENTO_MANDAR, abrir);
    return () => window.removeEventListener(EVENTO_MANDAR, abrir);
  }, []);
  if (!abierta) return null;
  return (
    <HojaMandar
      porMandar={porMandar}
      marcas={marcas}
      volverA={origen}
      onClose={() => {
        setAbierta(false);
        if (abrirAlCargar) router.replace(ruta, { scroll: false });
      }}
      onVerEnvios={onVerEnvios}
    />
  );
}

type Rechazo = { titulo: string; texto: string; tono: "error" | "atencion"; /** Se intentó y no llegó la respuesta: no se sabe si salió. */ sinRespuesta?: string };

function HojaMandar({
  porMandar: delServidor,
  marcas,
  onClose,
  onVerEnvios,
  volverA,
}: {
  porMandar: PorMandar[];
  marcas?: MarcasDeCompras;
  onClose: () => void;
  onVerEnvios?: () => void;
  volverA: RefObject<HTMLElement | null>;
}) {
  const router = useRouter();
  const por = usePorOtra();
  // Las tiendas que ya salieron desde esta hoja, con cuántas prendas salieron. La lista del servidor sigue vieja hasta que llega el refresco: sin esto se
  // volvía a ofrecer la que acababa de salir (auditoría 2026-11-12). Se esconde solo mientras el servidor la muestre IGUAL: si después llega otra compra
  // para esa tienda, sus prendas ya no coinciden y vuelve a la lista.
  const [yaSalieron, setYaSalieron] = useState<ReadonlyMap<string, number>>(() => new Map());
  const tiendas = useMemo(() => tiendasPorMandar(delServidor.filter((t) => yaSalieron.get(t.tiendaId) !== t.unidades), marcas), [delServidor, yaSalieron, marcas]);
  const [quedan, setQuedan] = useState<ReadonlySet<string>>(() => new Set());
  const [fardos, setFardos] = useState<Record<string, number>>({});
  // La marca de envío de cada tienda nace en su primer intento y se queda hasta que sale: un reintento manda la misma y la base no arma otro.
  const tokens = useRef<Record<string, string>>({});
  const [mandando, setMandando] = useState<string | null>(null);
  const [rechazos, setRechazos] = useState<Record<string, Rechazo>>({});
  const [salieron, setSalieron] = useState<EnvioSalido[]>([]);
  const [verCodigos, setVerCodigos] = useState(false);
  const enCurso = useRef(false);

  const van = tiendas.filter((t) => !quedan.has(t.tiendaId));
  // La respuesta se perdió, pero la pantalla ya se volvió a leer y a esa tienda no le falta nada: sí salió. Se dice, y su código se ve en sus envíos.
  const siSalieron = Object.entries(rechazos).flatMap(([id, r]) => (r.sinRespuesta && !delServidor.some((t) => t.tiendaId === id && t.unidades > 0) ? [r.sinRespuesta] : []));
  const alternar = (id: string) =>
    setQuedan((q) => {
      const n = new Set(q);
      if (!n.delete(id)) n.add(id);
      return n;
    });

  async function mandar() {
    if (enCurso.current || van.length === 0) return;
    enCurso.current = true;
    setRechazos({});
    const nuevos: EnvioSalido[] = [];
    let sinCodigo = 0;
    const fallos: Record<string, Rechazo> = {};
    for (const t of van) {
      setMandando(t.tienda);
      const token = (tokens.current[t.tiendaId] ??= crypto.randomUUID());
      const { error, envio } = await mandarATienda({ p_destino_id: t.tiendaId, p_bultos: fardos[t.tiendaId] ?? 1, p_token: token }, firmaOmitida("compra_mandar", por?.personaId));
      if (error) {
        const corte = esFalloDeRed(error);
        fallos[t.tiendaId] = corte
          ? { titulo: "Se cortó la conexión", texto: "No sabemos si salió. Vuelve a mandar: si ya salió, no se repite.", tono: "atencion", sinRespuesta: t.tienda }
          : { titulo: "No salió", texto: traducirError(error, "mandar a la tienda"), tono: "error" };
        if (!corte) continue;
        // Sin red, las que siguen fallarían igual: se para aquí, se dice cuáles faltan y se retoma con el mismo botón.
        for (const x of van.slice(van.indexOf(t) + 1)) fallos[x.tiendaId] = { titulo: "Todavía no salió", texto: "Se manda cuando vuelvas a intentar.", tono: "atencion" };
        break;
      }
      // Ya salió: lo que se compre después para esta tienda será otro envío, con otra marca.
      delete tokens.current[t.tiendaId];
      setYaSalieron((antes) => new Map(antes).set(t.tiendaId, t.unidades));
      if (envio) nuevos.push(envio);
      else sinCodigo += 1;
    }
    enCurso.current = false;
    setMandando(null);
    setRechazos(fallos);
    if (nuevos.length > 0 || sinCodigo > 0) router.refresh();
    if (sinCodigo > 0) avisar.exito("Listo: la tienda ya sabe que le llega tu envío", { detalle: "Su código está en «Mis envíos»." });
    if (nuevos.length > 0) {
      setSalieron((antes) => [...antes, ...nuevos]);
      setVerCodigos(true);
    } else if (sinCodigo > 0 && Object.keys(fallos).length === 0 && van.length === tiendas.length) onClose();
  }

  const listosParaVer = verCodigos || (tiendas.length === 0 && salieron.length > 0);
  if (listosParaVer) {
    const falta = tiendas.filter((t) => rechazos[t.tiendaId]);
    const { titulo, bajada } = tituloDeLoQueSalio(salieron);
    return (
      <Modal titulo={titulo} subtitulo={bajada} onClose={onClose} variante="hoja" tamano="mediana" conCerrar alCerrarEnfocar={volverA}>
        <div className="mch">
          <ul className="grid gap-2.5">
            {salieron.map((e) => (
              <li key={e.numero}>
                <CodigoDeEnvio
                  envio={e}
                  dice={`${nombreCortoTienda(e.destino)}, ${prendasDichas(e.prendas)} en ${fardosDichos(e.fardos)}`}
                  nota={e.fardos > 1 ? `El mismo en los ${e.fardos} fardos` : undefined}
                />
              </li>
            ))}
          </ul>
          {siSalieron.length > 0 && <SiSalieron tiendas={siSalieron} />}
          {falta.map((t) => (
            <Aviso key={t.tiendaId} tono={rechazos[t.tiendaId].tono} titulo={`Falta ${t.tienda}: ${rechazos[t.tiendaId].titulo.toLowerCase()}`}>
              {rechazos[t.tiendaId].texto}
            </Aviso>
          ))}
          <div className="mch-pie pie-hoja-fijo pie-acciones">
            {falta.length > 0 ? (
              <>
                <Boton type="button" peso="discreto" onClick={onClose}>
                  Listo
                </Boton>
                <Boton type="button" peso="primario" className="mcm-guardar" onClick={() => setVerCodigos(false)}>
                  Volver a intentar
                </Boton>
              </>
            ) : (
              <>
                {onVerEnvios ? (
                  <BotonVer
                    onClick={() => {
                      onClose();
                      onVerEnvios();
                    }}
                  >
                    Ver los envíos
                  </BotonVer>
                ) : (
                  <BotonVer href="/compras/mi-plata?ver=envios" alNavegar={onClose}>
                    Ver los envíos
                  </BotonVer>
                )}
                <Boton type="button" peso="primario" className="mcm-guardar" onClick={onClose}>
                  Listo
                </Boton>
              </>
            )}
          </div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal titulo="Mandar a las tiendas" subtitulo={quedaComoDe(por) ?? undefined} onClose={onClose} variante="hoja" tamano="ancha" conCerrar alCerrarEnfocar={volverA} bloqueado={mandando !== null}>
      {(cerrar) => (
        <div className="mch">
          {tiendas.length === 0 ? (
            <>
              {siSalieron.length > 0 && <SiSalieron tiendas={siSalieron} />}
              <Vacio icono={<Truck aria-hidden />} tamano="chico">
                Ya mandaste todo. Cuando anotes otra compra, aparece aquí.
              </Vacio>
            </>
          ) : (
            <>
              {siSalieron.length > 0 && <SiSalieron tiendas={siSalieron} />}
              <ul className="mch-tiendas" data-guia="mi-plata.tiendas">
                {tiendas.map((t, i) => (
                  <TarjetaDeTienda
                    key={t.tiendaId}
                    t={t}
                    va={!quedan.has(t.tiendaId)}
                    fardos={fardos[t.tiendaId] ?? 1}
                    ocupada={mandando !== null}
                    primera={i === 0}
                    rechazo={rechazos[t.tiendaId]}
                    onVa={() => alternar(t.tiendaId)}
                    onFardos={(n) => setFardos((f) => ({ ...f, [t.tiendaId]: n }))}
                  />
                ))}
              </ul>
              <div className="mch-pie pie-hoja-fijo pie-acciones">
                <Boton type="button" peso="fantasma" onClick={cerrar} disabled={mandando !== null}>
                  Cancelar
                </Boton>
                <Boton
                  type="button"
                  peso="primario"
                  className="mcm-guardar"
                  data-guia="mi-plata.mandar-uno"
                  cargando={mandando !== null}
                  textoCargando={mandando ? `Mandando a ${mandando}…` : undefined}
                  disabled={van.length === 0}
                  onClick={() => void mandar()}
                >
                  <Truck aria-hidden />
                  {verboDeMandar(van)}
                </Boton>
              </div>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}

/** Se cortó justo al mandar, pero sí salió: la base ya no espera nada para esa tienda. */
function SiSalieron({ tiendas }: { tiendas: readonly string[] }) {
  return (
    <Aviso tono="exito" titulo={`Lo de ${listaDicha(tiendas)} sí salió`}>
      {tiendas.length === 1 ? "Su código está" : "Sus códigos están"} en la pestaña «Mis envíos».
    </Aviso>
  );
}

/** Una tienda que espera: si va ahora, en cuántos fardos y las etiquetas de sus bolsas, que son las que lleva pegadas. */
function TarjetaDeTienda({
  t,
  va,
  fardos,
  ocupada,
  primera,
  rechazo,
  onVa,
  onFardos,
}: {
  t: TiendaPorMandar;
  va: boolean;
  fardos: number;
  ocupada: boolean;
  primera: boolean;
  rechazo?: Rechazo;
  onVa: () => void;
  onFardos: (n: number) => void;
}) {
  const { ver, mas } = etiquetasDeLaTienda(t.bolsas);
  return (
    <li className="mch-tienda" data-queda={va ? undefined : ""}>
      <label className="mch-va">
        <Casilla marcada={va} onCambio={onVa} etiqueta={`Mandar a ${t.tienda}`} disabled={ocupada} />
        <span>
          <b>{t.tienda}</b>
          <small>{t.lleva}</small>
        </span>
      </label>
      {va ? (
        <div className="mch-fardos" data-guia={primera ? "mi-plata.fardos" : undefined}>
          <span>¿En cuántos fardos?</span>
          <PasoCantidad
            menos={{ onClick: () => onFardos(Math.max(1, fardos - 1)), deshabilitado: fardos <= 1 || ocupada, etiqueta: `Un fardo menos para ${t.tienda}` }}
            mas={{ onClick: () => onFardos(Math.min(99, fardos + 1)), deshabilitado: fardos >= 99 || ocupada, etiqueta: `Un fardo más para ${t.tienda}` }}
          >
            {fardos}
          </PasoCantidad>
        </div>
      ) : (
        <span className="mch-despues">Queda para después</span>
      )}
      {va && ver.length > 0 && (
        <div className="mch-stickers">
          {ver.map((b) => (
            <EtiquetaBolsa key={b.clave} sigla={siglaTienda(t.tienda)} sticker={b.sticker} prendas={b.prendas} marca={b.marca} />
          ))}
          {mas > 0 && <span className="mch-mas">y {mas} más</span>}
        </div>
      )}
      {rechazo && (
        <Aviso tono={rechazo.tono} titulo={rechazo.titulo} chico>
          {rechazo.texto}
        </Aviso>
      )}
    </li>
  );
}
