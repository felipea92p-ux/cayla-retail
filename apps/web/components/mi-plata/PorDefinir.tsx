"use client";

import { enterNoGuarda } from "@/components/ui/enterNoGuarda";
import { useMemo, useState, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { Aviso } from "@/components/ui/Aviso";
import { Boton, CampoMonto, Desplegable } from "@/components/ui/campos";
import { avisar } from "@/components/ui/Avisos";
import { Chip } from "@/components/ui/Chip";
import { Modal } from "@/components/ui/Modal";
import { MiniaturaPrenda } from "@/components/ui/PrendaCelda";
import { TituloSeccion } from "@/components/ui/TituloSeccion";
import { useSalidaSinGuardar } from "@/components/ui/useSalidaSinGuardar";
import { ComboResponsable } from "@/components/ComboResponsable";
import { useSedeActiva } from "@/components/SedeActiva";
import { CampoGuiado } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { createClient } from "@/lib/supabase/client";
import { firmar } from "@/lib/responsable-reglas";
import { firmaOmitida } from "@/lib/responsable-omitido";
import { quedaComoDe } from "@/lib/por-otra-persona-reglas";
import { usePorOtra } from "./PorOtra";
import { useResponsable } from "@/lib/useResponsable";
import { esFalloDeRed, traducirError } from "@/lib/error-escritura";
import { soles } from "@/lib/compras-reglas";
import { nombreSinSociedad, type CategoriaParaComprar } from "@/lib/compra-rapida-reglas";
import { prendasDichas } from "@/lib/mis-compras-portada-reglas";
import {
  RPC_DEFINIR_PRENDA,
  camposDefinir,
  definirParaBase,
  faltasDelModelo,
  gananciaDefinida,
  modeloQueSigue,
  partesDelModelo,
  textoAvisoPorDefinir,
  type BorradorDefinir,
  type ModeloPorDefinir,
} from "@/lib/por-definir-reglas";

// «Por definir» (ADR-0660, Felipe 2026-11-13: «Hay que crear esa opción de por definir y un aviso en pantalla. Ejemplo: 3 productos a la
// espera de definir categoría»). La sección que lo cuenta y lleva a cada prenda, y la hoja «Definir» que llena lo que falta. Vive en «Revisar
// compras» (Compras define cualquiera); en «Mis compras» la compradora ve las suyas en su pestaña y abre esta misma hoja (ADR-0782). Lo que nadie define antes de
// que llegue lo dice la tienda al recibirla.

export function PorDefinir({
  modelos,
  categorias,
  guia,
}: {
  modelos: ModeloPorDefinir[];
  categorias: CategoriaParaComprar[];
  guia: string;
}) {
  const [abierto, setAbierto] = useState<ModeloPorDefinir | null>(null);
  const aviso = textoAvisoPorDefinir(modelos);
  if (!aviso) return null;
  const detalle = aviso.detalle ? `${aviso.detalle.charAt(0).toUpperCase()}${aviso.detalle.slice(1)}. ` : "";
  return (
    <section id="por-definir" className="scroll-mt-8 space-y-3" data-guia={guia}>
      <TituloSeccion cuenta={modelos.length}>Por definir</TituloSeccion>
      <Aviso tono="atencion" titulo={aviso.titulo} chico>
        {detalle}Lo que nadie defina antes, lo dice la tienda al recibirlo.
      </Aviso>
      <ul className="@container divide-y divide-sand">
        {modelos.map((m) => (
          <li key={m.ids.join(",")} className="grid grid-cols-[3rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2 py-3 @min-[32rem]:grid-cols-[3rem_minmax(0,1fr)_auto]">
            <MiniaturaPrenda fotoUrl={null} tamano="lg" categoria={m.categoria} />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold leading-tight text-tinta">{m.nombre}</p>
              <p className="texto-detalle mt-0.5 text-secundario">{[prendasDichas(m.cantidad), ...partesDelModelo(m)].join(", ")}</p>
              <span className="mt-1.5 flex flex-wrap gap-1.5">
                {faltasDelModelo(m).map((f) => (
                  <Chip key={f} tono="ambar" title={f === "Sin categoría" ? "Todavía no se sabe qué es" : "A la espera de precio sugerido"}>
                    {f}
                  </Chip>
                ))}
              </span>
            </div>
            <div className="col-start-2 flex justify-start @min-[32rem]:col-start-3 @min-[32rem]:justify-end">
              <Boton type="button" peso="fantasma" onClick={() => setAbierto(m)}>
                Definir
              </Boton>
            </div>
          </li>
        ))}
      </ul>
      {abierto && <DefinirPrendas modelos={modelos} inicial={abierto} categorias={categorias} onClose={() => setAbierto(null)} />}
    </section>
  );
}

const claveDe = (m: ModeloPorDefinir) => m.ids.join(",");

/**
 * La hoja «Definir» sobre toda la lista: al guardar pasa a la que sigue y «Saltar» la deja para después. Recuerda las ya guardadas: mientras la
 * pantalla se vuelve a leer, la lista todavía las trae y volvería a pedir una que ya quedó.
 */
export function DefinirPrendas({ modelos, inicial, categorias, onClose, volverA }: { modelos: readonly ModeloPorDefinir[]; inicial: ModeloPorDefinir; categorias: CategoriaParaComprar[]; onClose: () => void; volverA?: RefObject<HTMLElement | null> }) {
  const [actual, setActual] = useState(inicial);
  const [listas, setListas] = useState<readonly string[]>([]);
  const siguiente = modeloQueSigue(modelos, actual, listas);
  return (
    <HojaDefinir
      key={claveDe(actual)}
      modelo={actual}
      categorias={categorias}
      onClose={onClose}
      volverA={volverA}
      onSaltar={siguiente ? () => setActual(siguiente) : undefined}
      onGuardada={() => {
        setListas((l) => [...l, claveDe(actual)]);
        if (siguiente) setActual(siguiente);
        else onClose();
      }}
    />
  );
}

function HojaDefinir({
  modelo: m,
  categorias,
  onClose,
  onGuardada,
  onSaltar,
  volverA,
}: {
  modelo: ModeloPorDefinir;
  categorias: CategoriaParaComprar[];
  onClose: () => void;
  onGuardada: () => void;
  /** Solo si queda otra por definir. */
  onSaltar?: () => void;
  volverA?: RefObject<HTMLElement | null>;
}) {
  const router = useRouter();
  const por = usePorOtra();
  const [b, setB] = useState<BorradorDefinir>({ categoriaId: null, precio: "" });
  const [guardando, setGuardando] = useState(false);
  const [rechazo, setRechazo] = useState<{ titulo: string; texto: string; tono: "error" | "atencion" } | null>(null);
  // Uno por hoja abierta: un reintento tras un corte vuelve con el mismo y la base devuelve lo que ya quedó, sin anotarlo dos veces.
  const token = useMemo(() => crypto.randomUUID(), []);
  const esPersona = Boolean(useSedeActiva()?.personaSesionId);
  const responsable = useResponsable();
  const admiteCeroElegida = categorias.find((c) => c.id === b.categoriaId)?.admitePrecioCero === true;
  const admiteCero = m.categoriaPorDefinir ? admiteCeroElegida : m.admitePrecioCero;
  const guia = useGuiaCampos(camposDefinir(m, b, admiteCeroElegida, { esPersona, listo: responsable.listo, motivo: responsable.motivo }));
  const ganancia = m.precioPorDefinir ? gananciaDefinida(m.costo, b.precio, admiteCero) : null;
  const salida = useSalidaSinGuardar(
    b.categoriaId !== null || b.precio.trim() !== "",
    "Empezaste a definir esta prenda y todavía no lo guardas. Si cierras ahora, se pierde lo que elegiste.",
    { soloAlCerrar: true },
  );
  const opciones = useMemo(() => categorias.map((c) => ({ valor: c.id, texto: c.nombre })), [categorias]);
  const cambiar = (cambio: Partial<BorradorDefinir>) => {
    setRechazo(null);
    setB((x) => ({ ...x, ...cambio }));
  };

  async function confirmar() {
    if (guardando || !guia.revisar()) return;
    const args = definirParaBase(m, b, admiteCeroElegida);
    if (!args) return;
    setGuardando(true);
    const { error } = await firmar(
      createClient().rpc(RPC_DEFINIR_PRENDA as never, { ...args, p_token: token } as never),
      esPersona ? firmaOmitida("compra_definir", por?.personaId) : responsable.firma(),
    );
    setGuardando(false);
    if (!esPersona) responsable.despues(error);
    if (error) {
      return setRechazo(
        esFalloDeRed(error)
          ? { titulo: "Se cortó la conexión", texto: "No sabemos si se guardó. Vuelve a tocar el botón: si ya se guardó, no se repite.", tono: "atencion" }
          : { titulo: "No se guardó", texto: traducirError(error, "definir la prenda"), tono: "error" },
      );
    }
    const que = [args.p_categoria_id ? "qué es" : null, args.p_precio_venta != null ? "su precio" : null].filter(Boolean).join(" y ");
    avisar.exito(`«${m.nombre}» ya tiene ${que}`, {
      detalle: m.categoriaPorDefinir && !args.p_categoria_id ? "Todavía espera saber qué es." : m.precioPorDefinir && args.p_precio_venta == null ? "Todavía espera su precio." : undefined,
    });
    onGuardada();
    router.refresh();
  }

  const cuanta = `${prendasDichas(m.cantidad)}${m.costo != null ? ` a ${soles(m.costo)} cada una` : ""}`;
  return (
    <Modal
      titulo={m.nombre}
      subtitulo={[m.categoria, nombreSinSociedad(m.proveedor), cuanta].filter(Boolean).join(", ")}
      onClose={onClose}
      variante="hoja"
      tamano="mediana"
      conCerrar
      alCerrarEnfocar={volverA}
      bloqueado={guardando}
      antesDeCerrar={salida.pedirAccion}
    >
      <form
        className="mch"
        onKeyDown={enterNoGuarda}
        onSubmit={(e) => {
          e.preventDefault();
          void confirmar();
        }}
      >
        {por && <p className="mch-nota">{quedaComoDe(por)}</p>}
        <div className="mch-campos">
          {/* Esperan juntas pero basta una: van en un solo grupo, y lo que falte se define después o lo dice la tienda. */}
          <CampoGuiado id="definir" guia={guia} titulo={m.categoriaPorDefinir ? "¿Qué es?" : "Se vende a"}>
            <div className="grid gap-5">
              {m.categoriaPorDefinir && (
                <Desplegable
                  etiquetaAccesible="¿Qué es?"
                  valor={b.categoriaId ?? ""}
                  onValor={(v) => cambiar({ categoriaId: v || null })}
                  opciones={opciones}
                  marcador="Elige la categoría"
                  deshabilitado={guardando}
                />
              )}
              {m.precioPorDefinir && (
                <div className="mch-monto">
                  {m.categoriaPorDefinir && <p className="mb-1.5 text-sm font-semibold text-tinta">Se vende a</p>}
                  <CampoMonto
                    etiqueta="Se vende a"
                    etiquetaOculta
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0.00"
                    value={b.precio}
                    disabled={guardando}
                    onChange={(e) => cambiar({ precio: e.target.value })}
                    pie={ganancia == null ? undefined : ganancia > 0 ? `Ganas ${soles(ganancia)} por prenda` : ganancia < 0 ? `Pierdes ${soles(-ganancia)} por prenda` : "La vendes a lo que costó"}
                    tono={ganancia != null && ganancia < 0 ? "aviso" : undefined}
                  />
                </div>
              )}
            </div>
          </CampoGuiado>
          {!esPersona && (
            <CampoGuiado id="responsable" guia={guia} titulo="Quién define">
              <ComboResponsable control={responsable} deshabilitado={guardando} />
            </CampoGuiado>
          )}
        </div>
        {rechazo && (
          <Aviso tono={rechazo.tono} titulo={rechazo.titulo}>
            {rechazo.texto}
          </Aviso>
        )}
        <div className="mch-pie pie-hoja-fijo pie-acciones">
          {onSaltar && (
            <Boton type="button" peso="discreto" onClick={() => salida.pedirAccion(onSaltar)} disabled={guardando}>
              Saltar
            </Boton>
          )}
          <Boton type="submit" peso="primario" confirma={guia} cargando={guardando} title={guia.frase ?? undefined} className={`mcm-guardar ${guia.claseConfirmar}`} data-falta={guia.puedeConfirmar ? undefined : ""}>
            {onSaltar ? "Guardar y seguir" : "Guardar"}
          </Boton>
        </div>
        {salida.aviso}
      </form>
    </Modal>
  );
}
