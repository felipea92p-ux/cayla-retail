"use client";

import "@/app/estilos/etiquetas-precio.css";
import { useId, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Banknote, Palette, Ruler, Tag, Tags, Trash2 } from "lucide-react";
import { Boton, CampoMonto, type BotonConfirma } from "@/components/ui/campos";
import { ComboBuscable } from "@/components/ui/ComboBuscable";
import { Encabezado, Tabla, celda, fila, type Columna } from "@/components/ui/Tabla";
import { TituloSeccion } from "@/components/ui/TituloSeccion";
import { LineaDeDatos } from "@/components/ui/LineaDeDatos";
import { MiniaturaPrenda } from "@/components/ui/PrendaCelda";
import { PasoCantidad } from "@/components/ui/PasoCantidad";
import { CapsulaColor, VARIOS_COLORES } from "@/components/ui/MuestraColor";
import { Vacio } from "@/components/ui/Vacio";
import { Aviso } from "@/components/ui/Aviso";
import { avisar } from "@/components/ui/Avisos";
import { IconoCategoria } from "@/components/IconoCategoria";
import { EtiquetaPrecio } from "@/components/EtiquetaPrecio";
import { ComboResponsable } from "@/components/ComboResponsable";
import { CampoGuiado, PieGuia } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { useResponsable } from "@/lib/useResponsable";
import { gruposDeTallas, opcionesDeColor, precioEscribible, tallasDeCategoria, type ListasPrendaLibre, type Talla } from "@/lib/prenda-sin-registrar-reglas";
import { sinonimosDeCategoria } from "@/lib/sugerir-categoria-sin-registrar";
import {
  agregarALaTanda,
  avisoDeGuardado,
  cambiarCantidad,
  etiquetaEnVivo,
  precioValido,
  claveDeLaTanda,
  etiquetasDeLaTanda,
  fraseDelErrorAlEtiquetar,
  frenoDeLaTanda,
  MAX_POR_LINEA,
  prendaLista,
  quedoIncierta,
  quitarDeLaTanda,
  textoGuardar,
  type Consignante,
  type LineaTanda,
  type PrendaConsignada,
  type PrendaEnForma,
} from "@/lib/consignacion-reglas";
import { camposGuiaPrenda, camposGuiaTanda } from "@/lib/consignacion-guia";
import { precioEnTexto, preciosSugeridos } from "@/lib/sugerencias-consignacion";
import { etiquetarPrendasConsignadas } from "@/lib/consignacion-acciones";

/** El título de un campo con su ícono (14 px, mudo): la marca de la guía la pone `CampoGuiado` a la izquierda. */
function Titulo({ icono, children }: { icono: ReactNode; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden className="text-tenue [&>svg]:h-3.5 [&>svg]:w-3.5">
        {icono}
      </span>
      {children}
    </span>
  );
}

const VACIA: PrendaEnForma = { categoriaId: null, tallaId: null, colorCodigo: null, precio: "" };

/** El cursor al precio: por el `data-campo` de su bloque (el ancla de la guía de foco), nunca por una clase de estilo. */
const enfocarPrecio = () => document.querySelector<HTMLInputElement>('[data-campo="precio"] input')?.focus();

/** La tanda: la prenda (con su talla y color), su precio, cuántas y quitarla. Bajo lo que piden las columnas, pasa sola a su forma de celular. */
const PLANTILLA = "sm:grid-cols-[minmax(0,1fr)_6rem_8.5rem_2.25rem]";
const COLUMNAS: Columna[] = [{ titulo: "Prenda" }, { titulo: "Precio", alinear: "der" }, { titulo: "Cuántas", alinear: "centro" }, { titulo: "" }];

/**
 * Etiquetar prendas de un dueño en consignación (ADR-0751): se arma la tanda prenda por prenda —categoría, talla, color y precio, y Enter— y
 * se guarda de una vez. Dos prendas iguales son una línea con su cantidad. Al agregar, la categoría, la talla y el color se quedan (la prenda
 * que sigue suele parecerse) y el precio se vacía: cada prenda lleva su precio a conciencia, con los ya usados en la categoría a un toque.
 *
 * Guardar viaja con un token por tanda: si no llega la respuesta, la tanda se queda quieta y volver a guardar es seguro (la base devuelve la
 * misma, no la guarda dos veces).
 */
export function EtiquetarPrendas({
  ubicacionId,
  sede,
  consignante,
  listas,
  enTienda,
  impreso,
  imprimiendo,
  onGuardadas,
}: {
  ubicacionId: string;
  sede: string;
  consignante: Consignante;
  listas: ListasPrendaLibre;
  /** Las prendas en tienda de la sede: de ellas salen los precios ya usados en cada categoría. */
  enTienda: readonly PrendaConsignada[];
  /** La fecha que dice el papel, para la vista previa. */
  impreso: string;
  /** Las etiquetas recién guardadas se están mandando a la impresora. */
  imprimiendo: boolean;
  /** Lo que se guardó, para imprimirlo (`PantallaConsignacion`). */
  onGuardadas: (prendas: readonly PrendaConsignada[]) => void;
}) {
  const router = useRouter();
  const responsable = useResponsable({ ubicacionId, etiqueta: sede });
  const [prenda, setPrenda] = useState<PrendaEnForma>(VACIA);
  const [tanda, setTanda] = useState<LineaTanda[]>([]);
  const [recien, setRecien] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [errorGuardar, setErrorGuardar] = useState<string | null>(null);
  // El token de la tanda y su huella: mientras la tanda no cambie, un reintento viaja con el mismo token (la base no guarda dos veces).
  const [envio, setEnvio] = useState<{ token: string; huella: string } | null>(null);
  // La respuesta no llegó: pudo haberse guardado. Hasta reintentar, la tanda no se toca (solo se puede reenviar la misma).
  const [incierta, setIncierta] = useState(false);
  const idAgregar = useId();

  const categoria = listas.categorias.find((c) => c.id === prenda.categoriaId) ?? null;
  const tallasDe = (categoriaId: string | null): Talla[] =>
    tallasDeCategoria(categoriaId ? (listas.tallasPorCategoria?.[categoriaId] ?? undefined) : undefined, listas.tallas, listas.tallasPorCategoria !== null);
  const tallas = categoria ? tallasDe(categoria.id) : [];
  const grupos = gruposDeTallas(tallas, categoria ? listas.habitualesPorCategoria[categoria.id] : undefined);

  const opcionesCategoria = useMemo(
    () =>
      listas.categorias.map((c) => ({
        valor: c.id,
        texto: c.nombre,
        claves: sinonimosDeCategoria(c.prefijo),
        icono: <IconoCategoria prefijo={c.prefijo} familia={c.familia} className="h-4 w-4 text-secundario" />,
      })),
    [listas.categorias],
  );
  const opcionesColor = useMemo(
    () =>
      opcionesDeColor(listas.colores, undefined).map((c) => ({
        valor: c.valor,
        texto: c.texto,
        detalle: c.detalle,
        claves: c.claves,
        // `inline-block`: la lista del combo la pone en línea, y sin esto la cápsula no tiene ancho.
        icono: <CapsulaColor fondo={c.hex ?? VARIOS_COLORES} compacta className="inline-block align-middle" />,
      })),
    [listas.colores],
  );
  const colorDe = (codigo: string) => listas.colores.find((c) => c.codigo === codigo) ?? null;
  const categoriaDe = (id: string) => listas.categorias.find((c) => c.id === id) ?? null;
  const tallaDe = (id: string) => listas.tallas.find((t) => t.id === id)?.valor ?? "";

  const etiquetas = etiquetasDeLaTanda(tanda);
  const colorElegido = prenda.colorCodigo ? colorDe(prenda.colorCodigo) : null;
  const previa = etiquetaEnVivo({
    sigla: consignante.sigla,
    categoria: categoria?.nombre ?? null,
    talla: prenda.tallaId ? tallaDe(prenda.tallaId) : null,
    color: colorElegido?.nombre ?? null,
    colorHex: colorElegido?.hex ?? null,
    precio: precioValido(prenda.precio),
  });
  const sugeridos = preciosSugeridos(prenda.categoriaId, tanda, enTienda);
  const guiaPrenda = useGuiaCampos(camposGuiaPrenda(prenda), { enModal: false });
  const guiaTanda = useGuiaCampos(camposGuiaTanda({ etiquetas, responsableListo: responsable.listo, responsableMotivo: responsable.motivo }), { enModal: false });

  function elegirCategoria(id: string) {
    const suyas = tallasDe(id);
    setPrenda((p) => ({
      ...p,
      categoriaId: id,
      // Una categoría de una sola talla la pone sola; si la de antes no es de la nueva, se borra (nunca una talla ajena).
      tallaId: suyas.length === 1 ? suyas[0]!.id : suyas.some((t) => t.id === p.tallaId) ? p.tallaId : null,
    }));
  }

  function agregar() {
    if (incierta) return;
    const lista = prendaLista(prenda);
    if (!lista) {
      guiaPrenda.revisar();
      return;
    }
    setTanda((t) => agregarALaTanda(t, lista));
    setRecien(lista.clave);
    setErrorGuardar(null);
    // Lo que se parece se queda; el precio se vacía y el cursor vuelve a él: cada prenda lleva su precio a conciencia.
    setPrenda((p) => ({ ...p, precio: "" }));
    requestAnimationFrame(enfocarPrecio);
  }

  async function guardar() {
    const freno = frenoDeLaTanda(tanda);
    if (freno) {
      setErrorGuardar(freno);
      return;
    }
    const huella = claveDeLaTanda(tanda);
    const token = envio?.huella === huella ? envio.token : crypto.randomUUID();
    setEnvio({ token, huella });
    setGuardando(true);
    setErrorGuardar(null);
    const { prendas, error } = await etiquetarPrendasConsignadas({ ubicacionId, consignanteId: consignante.id, tanda, token }, responsable.firma());
    setGuardando(false);
    responsable.despues(error);
    if (error || !prendas) {
      setIncierta(quedoIncierta(error));
      setErrorGuardar(fraseDelErrorAlEtiquetar(error));
      return;
    }
    setIncierta(false);
    setEnvio(null);
    setTanda([]);
    setRecien(null);
    avisar.exito(avisoDeGuardado(prendas.map((p) => p.codigo), consignante.sigla));
    onGuardadas(prendas);
    router.refresh();
  }

  // «Guardar» no se apaga por lo que falta (ADR-0611): con la tanda vacía lleva a lo que sigue arriba (la prenda, o «Agregar» si ya está
  // completa); con prendas, a quién etiqueta.
  const confirmaGuardar: BotonConfirma = {
    puedeConfirmar: guiaTanda.puedeConfirmar,
    revisar: () => {
      if (etiquetas > 0) return guiaTanda.revisar();
      if (guiaPrenda.revisar()) {
        document.getElementById(idAgregar)?.focus();
        avisar.aviso("Toca «Agregar» para sumar la prenda a la tanda.");
      }
      return false;
    },
  };

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <section aria-labelledby="consignacion-etiquetar" className="vd-placa rounded-tarjeta p-5 sm:p-6" data-guia="consignacion.etiquetar">
        <TituloSeccion id="consignacion-etiquetar">Etiquetar</TituloSeccion>
        <div className="mt-4 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_auto]">
          <div className="space-y-4">
            <CampoGuiado id="categoria" guia={guiaPrenda} titulo={<Titulo icono={<Tag />}>Categoría</Titulo>}>
              <ComboBuscable
                valor={prenda.categoriaId ?? ""}
                onValor={elegirCategoria}
                opciones={opcionesCategoria}
                // sugerir-fijo: no es un ejemplo, es la instrucción del combo mientras no hay categoría
                marcador="Busca la categoría"
                etiquetaAccesible="Categoría"
                caja
              />
            </CampoGuiado>

            <CampoGuiado id="talla" guia={guiaPrenda} retiene="fila" titulo={<Titulo icono={<Ruler />}>Talla</Titulo>}>
              {!categoria ? (
                <p className="text-sm text-secundario">Primero la categoría: las tallas salen de ella.</p>
              ) : grupos.unica ? (
                // Una sola talla: ya quedó puesta (`elegirCategoria`), y se ve como lo que es, una talla elegida.
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="Talla">
                  <button type="button" className="pildora-cayla" aria-pressed>
                    {grupos.unica.valor}
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5" role="group" aria-label="Talla">
                  <div className="flex flex-wrap gap-1.5">
                    {[...grupos.habituales, ...(grupos.estandar ? [grupos.estandar] : [])].map((t) => (
                      <button key={t.id} type="button" className="pildora-cayla" aria-pressed={prenda.tallaId === t.id} onClick={() => setPrenda((p) => ({ ...p, tallaId: t.id }))}>
                        {t.valor}
                      </button>
                    ))}
                  </div>
                  {grupos.otras.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-detalle text-secundario">Otras de {categoria.nombre.toLowerCase()}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {grupos.otras.map((t) => (
                          <button key={t.id} type="button" className="pildora-cayla" aria-pressed={prenda.tallaId === t.id} onClick={() => setPrenda((p) => ({ ...p, tallaId: t.id }))}>
                            {t.valor}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </CampoGuiado>

            <CampoGuiado id="color" guia={guiaPrenda} titulo={<Titulo icono={<Palette />}>Color</Titulo>}>
              <ComboBuscable
                valor={prenda.colorCodigo ?? ""}
                onValor={(codigo) => setPrenda((p) => ({ ...p, colorCodigo: codigo }))}
                opciones={opcionesColor}
                // sugerir-fijo: no es un ejemplo, es la instrucción del combo mientras no hay color
                marcador="Busca el color"
                etiquetaAccesible="Color"
                caja
              />
            </CampoGuiado>

            <CampoGuiado id="precio" guia={guiaPrenda} titulo={<Titulo icono={<Banknote />}>Precio</Titulo>}>
              <CampoMonto
                etiqueta="Precio"
                etiquetaOculta
                value={prenda.precio}
                onChange={(e) => setPrenda((p) => ({ ...p, precio: precioEscribible(e.target.value) }))}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    agregar();
                  }
                }}
                inputMode="decimal"
                autoComplete="off"
                // sugerir-fijo: el formato de un monto en soles, no depende de nada elegido antes
                placeholder="0.00"
                sinPie
              />
              {sugeridos.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={`Precios ya usados en ${categoria?.nombre.toLowerCase() ?? "esta categoría"}`}>
                  {sugeridos.map((n) => (
                    <button
                      key={precioEnTexto(n)}
                      type="button"
                      className="pildora-cayla tabular-nums"
                      aria-pressed={prenda.precio === precioEnTexto(n)}
                      onClick={() => {
                        setPrenda((p) => ({ ...p, precio: precioEnTexto(n) }));
                        enfocarPrecio();
                      }}
                    >
                      S/&nbsp;{precioEnTexto(n)}
                    </button>
                  ))}
                </div>
              )}
            </CampoGuiado>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pt-1" data-guia="consignacion.agregar">
              <PieGuia guia={guiaPrenda} listo="Lista para agregar." />
              <Boton id={idAgregar} type="button" className={`ml-auto ${guiaPrenda.claseConfirmar}`} onClick={agregar} confirma={guiaPrenda} disabled={incierta}>
                + Agregar
              </Boton>
            </div>
          </div>
          {/* La etiqueta tal como va a salir (el papel de verdad, `EtiquetaPrecio`): se arma con cada elección. */}
          <figure className="justify-self-center" data-guia="consignacion.vista-previa" aria-label="Así va a salir la etiqueta">
            <EtiquetaPrecio etiqueta={previa} impreso={impreso} vistaPrevia />
          </figure>
        </div>
      </section>

      <section aria-labelledby="consignacion-tanda" className="space-y-4" data-guia="consignacion.tanda">
        <TituloSeccion id="consignacion-tanda" cuenta={etiquetas}>
          Tanda
        </TituloSeccion>
        <CampoGuiado id="tanda" guia={guiaTanda}>
          {tanda.length === 0 ? (
            <Tabla>
              <div className="px-5 py-4">
                <Vacio tamano="chico" icono={<Tags aria-hidden />}>
                  Agrega prendas y aparecen aquí.
                </Vacio>
              </div>
            </Tabla>
          ) : (
            <Tabla>
              <Encabezado columnas={COLUMNAS} plantilla={PLANTILLA} />
              {tanda.map((l) => {
                const cat = categoriaDe(l.categoriaId);
                const color = colorDe(l.colorCodigo);
                const nombre = `${cat?.nombre ?? "Prenda"} ${tallaDe(l.tallaId)} ${color?.nombre ?? ""}`.trim();
                return (
                  <div key={l.clave} className={fila(PLANTILLA, "items-center")} data-recien={recien === l.clave || undefined}>
                    <span className={celda("izq", "flex items-center gap-3")}>
                      <MiniaturaPrenda fotoUrl={null} colorHex={color?.hex ?? null} prefijo={cat?.prefijo ?? null} familia={cat?.familia ?? null} categoria={cat?.nombre ?? null} />
                      <span className="min-w-0">
                        <span className="block truncate text-sm text-tinta">{cat?.nombre ?? "Prenda"}</span>
                        <LineaDeDatos
                          datos={[
                            { icono: Ruler, rotulo: "Talla", valor: tallaDe(l.tallaId) },
                            { icono: Palette, rotulo: "Color", valor: color?.nombre ?? l.colorCodigo },
                          ]}
                        />
                      </span>
                    </span>
                    <span className={celda("der", "text-sm text-tinta")}>S/&nbsp;{l.precio.toFixed(2)}</span>
                    <span className="flex min-w-0 justify-start sm:justify-center">
                      <PasoCantidad
                        menos={{
                          onClick: () => setTanda((t) => cambiarCantidad(t, l.clave, l.cantidad - 1)),
                          deshabilitado: incierta || l.cantidad <= 1,
                          etiqueta: `Una menos de ${nombre}`,
                        }}
                        mas={{
                          onClick: () => setTanda((t) => cambiarCantidad(t, l.clave, l.cantidad + 1)),
                          deshabilitado: incierta || l.cantidad >= MAX_POR_LINEA,
                          etiqueta: `Una más de ${nombre}`,
                        }}
                      >
                        <span className="tabular-nums">{l.cantidad}</span>
                      </PasoCantidad>
                    </span>
                    <span className="flex min-w-0 justify-end">
                      <button
                        type="button"
                        className="etq-tacho"
                        aria-label={`Quitar ${nombre}`}
                        title="Quitar de la tanda"
                        disabled={incierta}
                        onClick={() => setTanda((t) => quitarDeLaTanda(t, l.clave))}
                      >
                        <Trash2 aria-hidden />
                      </button>
                    </span>
                  </div>
                );
              })}
            </Tabla>
          )}
        </CampoGuiado>

        <CampoGuiado id="responsable" guia={guiaTanda}>
          <div data-guia="consignacion.responsable">
            <ComboResponsable control={responsable} deshabilitado={guardando} />
          </div>
        </CampoGuiado>

        {errorGuardar && (
          <Aviso tono="error" titulo={incierta ? "No sabemos si se guardó" : "No se guardó"}>
            {errorGuardar}
          </Aviso>
        )}

        <div className="flex flex-wrap items-center gap-x-3 gap-y-2" data-guia="consignacion.guardar">
          <PieGuia guia={guiaTanda} listo="Todo listo para guardar." />
          <Boton
            type="button"
            peso="primario"
            className={`ml-auto ${etiquetas > 0 ? guiaTanda.claseConfirmar : ""}`}
            cargando={guardando || imprimiendo}
            // Mientras guarda dice lo de siempre («Guardando…»); después, mientras las etiquetas van a la impresora, «Imprimiendo…».
            textoCargando={imprimiendo && !guardando ? "Imprimiendo…" : undefined}
            confirma={confirmaGuardar}
            title={responsable.motivo ?? undefined}
            onClick={guardar}
          >
            {textoGuardar(etiquetas)}
          </Boton>
        </div>
      </section>
    </div>
  );
}
