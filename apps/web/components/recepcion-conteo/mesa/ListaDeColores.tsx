"use client";

import { useEffect, useMemo, useState, type CSSProperties, type RefObject } from "react";
import { Check, ChevronDown } from "lucide-react";
import { ResponsableEnHoja, useFirmaDeMitad } from "@/components/alta-producto/IdentidadAlta";
import { NuevoColorAlta } from "@/components/alta-producto/NuevoColorAlta";
import { Punto } from "@/components/alta-producto/Punto";
import { Aviso } from "@/components/ui/Aviso";
import { avisar } from "@/components/ui/Avisos";
import { Boton } from "@/components/ui/campos";
import { Modal } from "@/components/ui/Modal";
import { fondoDeColor } from "@/components/ui/MuestraColor";
import { PaletaDeColor } from "@/components/ui/PaletaDeColor";
import type { ColorAlta } from "@/lib/alta-producto";
import { coloresQueYaExisten, familiaSugerida, faltaParaCrear, nombreDeColor } from "@/lib/color-alta-reglas";
import { sugerirCodigoColor } from "@/lib/color-codigo";
import { componentesDeMezcla, esCombinado, fondoDeMezcla, mezclaExistente, nombreDeMezcla, tonosDeMezcla } from "@/lib/color-combinado";
import { esColorClaro } from "@/lib/color-escala";
import { esEstampado } from "@/lib/color-estampado-reglas";
import { bordeDeMuestra, textoDeFamilia } from "@/lib/colores-familias";
import { listaDicha } from "@/lib/lista-dicha";
import {
  alternarEnMezcla,
  cartaDeColores,
  cuantasHay,
  filtrarGrupos,
  gruposDeColores,
  leerMezcla,
  MAX_EN_LA_MEZCLA,
  pistaDeLaMezcla,
  TONOS,
  yaEsta,
} from "@/lib/recepcion-campo-lista-reglas";
import { crearColorAlContar } from "@/lib/recepcion-color-cliente";
import { createClient } from "@/lib/supabase/client";
import { BuscarEnLaLista, CrearDeLaLista, OpcionesDeCampo } from "./OpcionesDeCampo";
import { PanelDeCampo } from "./PanelDeCampo";

// «Colores que llegaron» (ADR-0781): buscar, ver todos en su carta, combinar («Negro con crema») y crear el que falta, en la misma lista y sin otra hoja. Lo que se
// marca se aplica entero al cerrar (`onListo`): un color que la prenda no tenía se crea una sola vez, con todas sus tallas.

/** Qué se está haciendo en la lista: elegir, armar una mezcla, darle su tono a un color nuevo, o la ficha entera del color (estampados). */
type Modo = { tipo: "elegir" } | { tipo: "mezcla"; lleva: readonly string[] } | { tipo: "tono"; nombre: string; hex: string | null; paleta: boolean } | { tipo: "ficha"; nombre: string; estampado: boolean };
const ELEGIR: Modo = { tipo: "elegir" };

export function ListaDeColores({
  control,
  colores,
  uso,
  suyos,
  elegidos,
  onListo,
  onColorNuevo,
  onCerrar,
  enCarta = false,
}: {
  control: RefObject<HTMLElement | null>;
  colores: readonly ColorAlta[];
  /** Cuánto llegó cada color en esta categoría. */
  uso: Readonly<Record<string, number>>;
  /** Los que la prenda ya tiene: sus mezclas se ofrecen solo aquí (ADR-0649). */
  suyos: readonly string[];
  elegidos: readonly string[];
  /** Aplica lo marcado. Devuelve qué pasó si no se pudo; `null` si quedó. */
  onListo: (codigos: string[]) => Promise<string | null>;
  onColorNuevo: (c: ColorAlta) => void;
  onCerrar: () => void;
  /** Abre con la carta completa ya desplegada. */
  enCarta?: boolean;
}) {
  const [marcas, setMarcas] = useState<readonly string[]>(elegidos);
  const [q, setQ] = useState("");
  const [carta, setCarta] = useState(enCarta);
  const [modo, setModo] = useState<Modo>(ELEGIR);
  const [senalado, setSenalado] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  // Los códigos ocupados, también los de colores desactivados: solo hacen falta para crear uno.
  const [ocupados, setOcupados] = useState<ReadonlySet<string>>(new Set());
  const firma = useFirmaDeMitad("alta_producto_color");

  const porCodigo = useMemo(() => new Map(colores.map((c) => [c.codigo, c])), [colores]);
  const disponibles = useMemo(() => new Set([...suyos, ...marcas]), [suyos, marcas]);
  const armando = modo.tipo === "mezcla" ? modo.lleva : null;
  // Una mezcla se arma con colores lisos: ni otra mezcla ni un estampado.
  const ofrecidos = useMemo(() => (armando ? colores.filter((c) => !esCombinado(c) && !esEstampado(c)) : colores), [armando, colores]);
  const grupos = useMemo(() => gruposDeColores(ofrecidos, uso, disponibles), [ofrecidos, uso, disponibles]);
  const filtrados = filtrarGrupos(grupos, q);
  const total = cuantasHay(grupos);
  const escrita = armando ? null : leerMezcla(q, colores);
  const nuevo = nombreDeColor(q);
  const puestos = armando ?? marcas;
  const lleno = !!armando && armando.length >= MAX_EN_LA_MEZCLA;

  const creando = modo.tipo === "tono";
  useEffect(() => {
    if (!creando) return;
    let vigente = true;
    void createClient()
      .from("colores")
      .select("codigo")
      .then(({ data }) => {
        // Sin la lista completa se sugiere con los que hay a la vista; si el código choca, lo dice la base.
        if (vigente && data) setOcupados(new Set(data.map((c) => c.codigo)));
      });
    return () => {
      vigente = false;
    };
  }, [creando]);

  const tonos = (codigos: readonly string[]) => codigos.map((c) => porCodigo.get(c)?.hex ?? "").filter(Boolean);
  const fondoDe = (c: ColorAlta) => {
    const t = tonosDeMezcla(c, porCodigo);
    return t && t.length >= 2 ? fondoDeMezcla(t) : fondoDeColor(c.hex, c.familiaColor, c.tipo);
  };
  const nombreDeLoArmado = (codigos: readonly string[]) => {
    const [base, ...resto] = codigos.map((c) => porCodigo.get(c)).filter((c): c is ColorAlta => !!c);
    return base ? nombreDeMezcla(base, resto) : "Combinar colores";
  };

  function volver() {
    setModo(ELEGIR);
    setQ("");
    setError(null);
  }
  function marcar(codigo: string) {
    setMarcas((m) => (m.includes(codigo) ? m : [...m, codigo]));
    volver();
  }
  function tocar(codigo: string) {
    setError(null);
    setSenalado(codigo);
    if (armando) return setModo({ tipo: "mezcla", lleva: alternarEnMezcla(armando, codigo) });
    setMarcas((m) => (m.includes(codigo) ? m.filter((x) => x !== codigo) : [...m, codigo]));
  }

  async function crear(pedido: Parameters<typeof crearColorAlContar>[0]) {
    if (guardando) return;
    if (!firma.listo) return setError(firma.motivo ?? "Elige quién recibe.");
    setGuardando(true);
    setError(null);
    const r = await crearColorAlContar(pedido, firma.encabezados());
    setGuardando(false);
    if (r.error !== null) return setError(r.error);
    onColorNuevo(r.color);
    marcar(r.color.codigo);
  }
  function usarMezcla(codigos: readonly string[]) {
    const [base, ...resto] = codigos;
    if (!base || resto.length === 0) return;
    const componentes = componentesDeMezcla(base, resto);
    const existe = mezclaExistente(colores, componentes);
    if (existe) return marcar(existe.codigo);
    void crear({ componentes });
  }

  /** Todo cierre pasa por aquí: con lo mismo que había, o sin ninguno, se va sin tocar nada. */
  async function alCerrar(desde: "listo" | "afuera"): Promise<boolean> {
    if (guardando) return false;
    const igual = marcas.length === elegidos.length && marcas.every((c) => elegidos.includes(c));
    if (igual || marcas.length === 0) return true;
    // Ya se dijo qué falló: tocar afuera es dejarlo como estaba.
    if (error && desde === "afuera") return true;
    setGuardando(true);
    const fallo = await onListo([...marcas]);
    setGuardando(false);
    setError(fallo);
    return fallo === null;
  }

  if (modo.tipo === "ficha")
    return (
      <Modal tamano="ancha" titulo="Nuevo color" onClose={volver}>
        {(cerrar) => (
          <NuevoColorAlta
            enModal
            colores={[...colores]}
            elegidos={[...marcas]}
            nombreInicial={modo.nombre}
            formaInicial={modo.estampado ? "estampado" : "liso"}
            onCerrar={cerrar}
            onElegir={marcar}
            onCreado={(c) => {
              onColorNuevo(c);
              marcar(c.codigo);
            }}
          />
        )}
      </Modal>
    );

  const visto = senalado ? (porCodigo.get(senalado) ?? null) : null;
  const elPunto = (c: ColorAlta) => <Punto hex={c.hex} familia={c.familiaColor} tipo={c.tipo} tonos={tonosDeMezcla(c, porCodigo)} grande />;
  return (
    <PanelDeCampo control={control} titulo="Colores que llegaron" carta={carta && modo.tipo !== "tono"} alto={modo.tipo === "elegir" ? 430 : 520} bloqueado={guardando} alCerrar={alCerrar} onCerrar={onCerrar}>
      {(listo) => (
        <>
          {armando && (
            <div className="rf-mezcla" aria-live="polite">
              <span aria-hidden data-color-dato className="rf-circulo" data-vacio={armando.length === 0 || undefined} style={armando.length > 0 ? { background: armando.length > 1 ? fondoDeMezcla(tonos(armando)) : (tonos(armando)[0] ?? undefined) } : undefined} />
              <div>
                <b>{nombreDeLoArmado(armando)}</b>
                <small>{pistaDeLaMezcla(armando.length)}</small>
              </div>
            </div>
          )}
          {modo.tipo === "tono" ? (
            <ElTono modo={modo} colores={colores} puesto={(c) => marcas.includes(c)} onModo={setModo} onUsar={marcar} />
          ) : (
            <>
              <BuscarEnLaLista
                total={total}
                q={q}
                onQ={setQ}
                onEnter={() => {
                  if (escrita) return usarMezcla(escrita);
                  const primera = filtrados[0]?.opciones[0];
                  if (!primera) return;
                  tocar(primera.valor);
                  setQ("");
                }}
                alLado={
                  <button type="button" className="rf-todos" aria-expanded={carta} onClick={() => setCarta((v) => !v)}>
                    Todos
                    <ChevronDown aria-hidden className="h-4 w-4" />
                  </button>
                }
              />
              {carta && !q.trim() ? (
                <>
                  <p aria-hidden className="rf-dice">
                    {visto ? (
                      <>
                        <Punto hex={visto.hex} familia={visto.familiaColor} tipo={visto.tipo} tonos={tonosDeMezcla(visto, porCodigo)} grande />
                        <b>{visto.nombre}</b>
                        <small>{esCombinado(visto) ? "Combinado" : esEstampado(visto) ? "Estampado" : visto.familiaColor ? textoDeFamilia(visto.familiaColor) : "Varios"}</small>
                      </>
                    ) : puestos.length > 0 ? (
                      <b>{listaDicha(puestos.map((c) => porCodigo.get(c)?.nombre ?? c))}</b>
                    ) : (
                      "Toca los que llegaron"
                    )}
                  </p>
                  <div className="rf-carta" onMouseLeave={() => setSenalado(null)}>
                    {cartaDeColores(ofrecidos, disponibles).map((f) => (
                      <div key={f.familia} role="group" aria-label={f.texto} className="rf-familia" data-por-nombre={f.porNombre || undefined}>
                        <p>{f.texto}</p>
                        <div>
                          {f.colores.map((c) => {
                            const puesta = puestos.includes(c.codigo);
                            return f.porNombre ? (
                              <button key={c.codigo} type="button" data-op aria-pressed={puesta} className="rf-estampado" onClick={() => tocar(c.codigo)}>
                                {elPunto(c)}
                                {c.nombre}
                              </button>
                            ) : (
                              <button
                                key={c.codigo}
                                type="button"
                                data-op
                                data-color-dato
                                aria-pressed={puesta}
                                aria-label={c.nombre}
                                disabled={lleno && !puesta}
                                className={`rf-tono ${esColorClaro(c.hex) ? "text-tinta-fija" : "text-crema-fija"}`}
                                style={{ background: fondoDe(c), "--filo": bordeDeMuestra(c.hex) } as CSSProperties}
                                onMouseEnter={() => setSenalado(c.codigo)}
                                onFocus={() => setSenalado(c.codigo)}
                                onClick={() => tocar(c.codigo)}
                              >
                                {puesta && <Check aria-hidden className="h-4 w-4" />}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <OpcionesDeCampo
                  key={q.trim()}
                  varias
                  grupos={escrita ? [] : filtrados}
                  elegidos={puestos}
                  icono={(o) => {
                    const c = porCodigo.get(o.valor);
                    return c ? elPunto(c) : null;
                  }}
                  notaDe={(o) => (armando && o.valor === armando[0] ? "Base" : null)}
                  sinTocar={(o) => lleno && !puestos.includes(o.valor)}
                  onTocar={tocar}
                  nada={escrita ? "" : `Nada con «${q.trim()}»`}
                >
                  {escrita ? (
                    <CrearDeLaLista
                      texto={nombreDeLoArmado(escrita)}
                      detalle="Combinado"
                      icono={<span aria-hidden data-color-dato className="rf-mitades" style={{ background: fondoDeMezcla(tonos(escrita)) }} />}
                      deshabilitado={guardando}
                      onClick={() => usarMezcla(escrita)}
                    />
                  ) : (
                    !armando && nuevo && !yaEsta(grupos, q) && <CrearDeLaLista texto={`Crear el color «${nuevo}»`} onClick={() => setModo({ tipo: "tono", nombre: nuevo, hex: null, paleta: false })} />
                  )}
                </OpcionesDeCampo>
              )}
            </>
          )}

          {!firma.listo && modo.tipo !== "elegir" && (
            <div className="px-3 pb-2">
              <ResponsableEnHoja deshabilitado={guardando} />
            </div>
          )}
          {error && (
            <Aviso tono="error" chico className="mx-3 mb-2 flex-none">
              {error}
            </Aviso>
          )}
          <footer className="rf-pie pie-hoja-fijo" data-dos>
            {modo.tipo === "elegir" ? (
              <>
                <Boton type="button" peso="fantasma" disabled={guardando} onClick={() => { setModo({ tipo: "mezcla", lleva: [] }); setQ(""); setError(null); setSenalado(null); }}>
                  <span className="inline-flex items-center gap-2">
                    <span aria-hidden className="rf-mitades rf-mitades-tinta" />
                    Combinar
                  </span>
                </Boton>
                <Boton type="button" peso="primario" cargando={guardando} onClick={listo}>
                  {error ? "Reintentar" : "Listo"}
                </Boton>
              </>
            ) : (
              <>
                <Boton type="button" peso="discreto" disabled={guardando} onClick={volver}>
                  Volver
                </Boton>
                {armando ? (
                  <Boton type="button" peso="primario" cargando={guardando} disabled={armando.length < 2} onClick={() => usarMezcla(armando)}>
                    Usar
                  </Boton>
                ) : (
                  modo.tipo === "tono" && (
                    <Boton
                      type="button"
                      peso="primario"
                      cargando={guardando}
                      disabled={!modo.hex}
                      onClick={() => {
                        const familiaColor = familiaSugerida(modo.hex, colores);
                        const codigo = sugerirCodigoColor(modo.nombre, new Set([...ocupados, ...porCodigo.keys()]));
                        const falta = faltaParaCrear({ nombre: modo.nombre, hex: modo.hex, familia: familiaColor, codigo });
                        // Lo que esta lista no pide (la familia o el código) se dice en la ficha entera.
                        if (falta) {
                          avisar.exito("Completa el color", { detalle: falta });
                          return setModo({ tipo: "ficha", nombre: modo.nombre, estampado: false });
                        }
                        void crear({ nombre: modo.nombre, codigo, familiaColor, hex: modo.hex! });
                      }}
                    >
                      Crear color
                    </Boton>
                  )
                )}
              </>
            )}
          </footer>
        </>
      )}
    </PanelDeCampo>
  );
}

/** El tono de un color que falta: 36 a la vista, o la paleta entera; y si ya hay uno casi igual, se dice y se puede usar ese. */
function ElTono({ modo, colores, puesto, onModo, onUsar }: { modo: Extract<Modo, { tipo: "tono" }>; colores: readonly ColorAlta[]; puesto: (codigo: string) => boolean; onModo: (m: Modo) => void; onUsar: (codigo: string) => void }) {
  const parecido = coloresQueYaExisten(modo.nombre, modo.hex, familiaSugerida(modo.hex, colores) || null, colores)[0]?.item ?? null;
  return (
    <>
      <div className="rf-mezcla" aria-live="polite">
        <span aria-hidden data-color-dato className="rf-circulo" data-vacio={!modo.hex || undefined} style={modo.hex ? { background: modo.hex } : undefined} />
        <div>
          <b>{modo.nombre}</b>
          <small>{parecido ? `Se parece mucho a ${parecido.nombre}` : modo.hex ? "Color nuevo" : "¿Qué tono es?"}</small>
          {parecido && !puesto(parecido.codigo) && (
            <button type="button" className="btn-cayla btn-enlace" onClick={() => onUsar(parecido.codigo)}>
              Usar {parecido.nombre}
            </button>
          )}
        </div>
      </div>
      <div className="rf-corre">
        {modo.paleta ? (
          <div className="px-3 pb-1 pt-3">
            <PaletaDeColor hex={modo.hex} onHex={(hex) => onModo({ ...modo, hex })} />
          </div>
        ) : (
          <div className="rf-tonos" role="group" aria-label="Tono">
            {TONOS.map((t, i) => (
              <button key={t} type="button" data-op data-color-dato aria-pressed={modo.hex === t} aria-label={`Tono ${i + 1}`} className="rf-tono" style={{ background: t }} onClick={() => onModo({ ...modo, hex: t })} />
            ))}
          </div>
        )}
        <div className="rf-otro-tono">
          <button type="button" className="btn-cayla btn-enlace" onClick={() => onModo({ ...modo, paleta: !modo.paleta })}>
            {modo.paleta ? "Volver a los tonos" : "Otro tono"}
          </button>
          <button type="button" className="btn-cayla btn-enlace" onClick={() => onModo({ tipo: "ficha", nombre: modo.nombre, estampado: true })}>
            Es estampado
          </button>
        </div>
      </div>
    </>
  );
}
