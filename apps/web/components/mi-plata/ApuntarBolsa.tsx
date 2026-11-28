"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { Boton, CampoMonto, CampoTexto } from "@/components/ui/campos";
import { BotonVer } from "@/components/ui/BotonDescargar";
import { enterNoGuarda } from "@/components/ui/enterNoGuarda";
import { FichasMedio } from "@/components/ui/FichasMedio";
import { CampoGuiado, PieGuia } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { ComboResponsable } from "@/components/ComboResponsable";
import { useSedeActiva } from "@/components/SedeActiva";
import { ChipsConOtra } from "@/components/mi-plata/ChipsConOtra";
import { TarjetaFoto } from "@/components/mi-plata/TarjetaFoto";
import { useResponsable } from "@/lib/useResponsable";
import { firmaOmitida } from "@/lib/responsable-omitido";
import { esFalloDeRed, traducirError } from "@/lib/error-escritura";
import { subirFotoPapel } from "@/lib/compra-rapida-acciones";
import { apuntarBolsas } from "@/lib/compra-bolsas-acciones";
import type { DatosCompraRapida } from "@/lib/compra-rapida";
import {
  MEDIOS_PAGO_COMPRA,
  TIPOS_PAPEL,
  candadoDeEnvio,
  marcasParaComprar,
  marcasRecientes,
  nombreCortoTienda,
  nombreSinSociedad,
  proveedoresDeLaMarca,
  type PagoCompra,
  type TipoPapel,
} from "@/lib/compra-rapida-reglas";
import {
  apunteParaBase,
  camposBolsa,
  pendienteConElProveedor,
  textoSticker,
  type ApunteBolsa,
  type BolsaDelPapel,
  type MarcaDeLaBolsa,
} from "@/lib/compra-bolsas-reglas";

// Compras ▸ Mis compras ▸ Apuntar una bolsa (ADR-0721, maqueta docs/maquetas/compras-por-bolsa-2026-11/): en el puesto del proveedor,
// lo mínimo de la bolsa que sale de Lima. Una sola hoja, de arriba abajo: la foto del ticket, la marca, el total y cuántas prendas,
// cuándo se paga (con «Ahora», cuánto y cómo; abajo, lo que queda pendiente con ese proveedor), a qué tienda va, qué papel dieron y el
// número del sticker que se le pegó a la bolsa. Al guardar, la tienda ya la ve en Recibir «por salir» y la bolsa sale con el fardo del día.

const PAGO_INICIAL: PagoCompra = { forma: "ahora", pagado: "", medio: null };
const CUANDO: readonly { forma: PagoCompra["forma"]; nombre: string }[] = [
  { forma: "ahora", nombre: "Ahora" },
  { forma: "despues", nombre: "Después" },
];

export function ApuntarBolsa({ datos }: { datos: DatosCompraRapida }) {
  const router = useRouter();
  const sede = useSedeActiva();
  const esPersona = Boolean(sede?.personaSesionId);
  const responsable = useResponsable();
  const [id, setId] = useState(() => crypto.randomUUID());
  const [archivo, setArchivo] = useState<File | null>(null);
  const [subida, setSubida] = useState<{ archivo: File; ruta: string } | null>(null);
  const [marcaId, setMarcaId] = useState<string | null>(null);
  const [proveedorId, setProveedorId] = useState<string | null>(null);
  const [total, setTotal] = useState("");
  const [prendas, setPrendas] = useState("");
  const [pago, setPago] = useState<PagoCompra>(PAGO_INICIAL);
  // Lo pagado sigue al total hasta que la persona lo cambia (Felipe 2026-11-28: «que el monto se pueda modificar»).
  const [pagadoPropio, setPagadoPropio] = useState(false);
  const [tiendaId, setTiendaId] = useState<string | null>(datos.tiendas.length === 1 ? datos.tiendas[0].id : null);
  const [tipo, setTipo] = useState<TipoPapel | null>(null);
  const [sticker, setSticker] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [rechazo, setRechazo] = useState<{ titulo: string; texto: string; tono: "error" | "atencion" } | null>(null);
  const [guardada, setGuardada] = useState<{ bolsas: BolsaDelPapel[]; tienda: string } | null>(null);
  const [candado] = useState(candadoDeEnvio);

  // La marca primero (ADR-0644): las marcas que se pueden comprar, con su proveedor. Sin los vínculos marca–proveedor (no cargaron), se elige
  // el proveedor y la bolsa va sin marca.
  const marcas = useMemo(() => marcasParaComprar(datos.marcasConProveedores, datos.proveedores), [datos.marcasConProveedores, datos.proveedores]);
  const porMarca = marcas.length > 0;
  const recientes = useMemo(() => marcasRecientes(marcas, 4).map((m) => m.id), [marcas]);
  const marcaElegida = marcas.find((m) => m.id === marcaId) ?? null;
  const deQuien = marcaElegida ? proveedoresDeLaMarca(marcaElegida) : [];
  const proveedor = datos.proveedores.find((p) => p.id === proveedorId) ?? null;
  const marca: MarcaDeLaBolsa | null = proveedor
    ? { id: marcaElegida?.id ?? null, nombre: marcaElegida?.nombre ?? nombreSinSociedad(proveedor.nombre), proveedorId: proveedor.id, proveedorNombre: proveedor.nombre }
    : null;

  const pagoVigente: PagoCompra = pago.forma === "ahora" && !pagadoPropio ? { ...pago, pagado: total } : pago;
  const apunte: ApunteBolsa = { conFoto: archivo !== null, marca, total, prendas, pago: pagoVigente, tiendaId, tipo, sticker };
  const guia = useGuiaCampos(camposBolsa(apunte, { esPersona, listo: responsable.listo, motivo: responsable.motivo }), { enModal: false });
  const pendiente = pendienteConElProveedor(total, pagoVigente, marca ? nombreSinSociedad(marca.proveedorNombre) : null);
  const nombreTienda = (id: string | null) => nombreCortoTienda(datos.tiendas.find((t) => t.id === id)?.nombre ?? "");

  function elegirMarca(id: string) {
    setRechazo(null);
    setMarcaId(id);
    const m = marcas.find((x) => x.id === id);
    const quienes = m ? proveedoresDeLaMarca(m) : [];
    // Con un solo proveedor queda puesto; con varios, se pregunta quién la trajo esta vez.
    setProveedorId(quienes.length === 1 ? quienes[0].id : null);
  }

  async function guardar() {
    if (guardando) return;
    if (!guia.revisar()) return;
    if (!candado.tomar()) return;
    try {
      await enviar();
    } finally {
      candado.soltar();
    }
  }

  async function enviar() {
    setRechazo(null);
    setGuardando(true);
    let ruta: string | null = null;
    if (archivo) {
      if (subida?.archivo === archivo) ruta = subida.ruta;
      else {
        const r = await subirFotoPapel(archivo);
        if (!r.ruta) {
          setGuardando(false);
          return setRechazo({ titulo: "No se subió la foto", texto: r.motivo ?? "Vuelve a tomarla.", tono: "error" });
        }
        setSubida({ archivo, ruta: r.ruta });
        ruta = r.ruta;
      }
    }
    const firma = esPersona ? firmaOmitida("compra_rapida") : responsable.firma();
    const { bolsas, error } = await apuntarBolsas({ p_id: id, p_foto_ruta: ruta, ...apunteParaBase(apunte) }, firma);
    setGuardando(false);
    if (!esPersona) responsable.despues(error);
    if (error) {
      if (error.hint === "bolsa_sticker_repetido") guia.marcarError("sticker", error.message ?? "Ese sticker ya está en otra bolsa.");
      if (error.hint === "compra_rapida_otros_datos") {
        // Ya se guardó antes con otros datos (un corte, y después se cambió algo): esta hoja no puede repetirla con el mismo identificador.
        return setRechazo({ titulo: "Esta bolsa ya estaba guardada", texto: "Se guardó antes, con otros datos. Mírala en Mis compras.", tono: "atencion" });
      }
      return setRechazo(
        esFalloDeRed(error)
          ? { titulo: "Se cortó la conexión", texto: "No sabemos si se guardó. Vuelve a tocar «Guardar bolsa»: si ya se guardó, no se repite.", tono: "atencion" }
          : { titulo: "No se guardó", texto: traducirError(error, "guardar la bolsa"), tono: "error" },
      );
    }
    setGuardada({ bolsas, tienda: nombreTienda(tiendaId) });
    router.refresh();
  }

  function otraBolsa() {
    setId(crypto.randomUUID());
    setArchivo(null);
    setSubida(null);
    setMarcaId(null);
    setProveedorId(null);
    setTotal("");
    setPrendas("");
    setPago(PAGO_INICIAL);
    setPagadoPropio(false);
    setTipo(null);
    setSticker("");
    setRechazo(null);
    setGuardada(null);
    // La tienda se queda: casi siempre la siguiente bolsa va a la misma.
  }

  if (guardada) {
    return (
      <div className="mx-auto flex w-full max-w-md flex-col items-center gap-5 py-6 text-center">
        <span className="grid h-14 w-14 place-items-center rounded-full bg-verde/15 text-verde">
          <Check aria-hidden className="h-7 w-7" />
        </span>
        <h2 className="font-display text-3xl leading-tight text-tinta">La bolsa va a {guardada.tienda}</h2>
        {guardada.bolsas.map((b) => (
          <div key={b.id} className="vd-placa flex w-52 -rotate-2 flex-col gap-0.5 rounded-campo border-2 border-tinta px-4 py-4">
            <span className="text-sm font-bold uppercase tracking-widest text-secundario">Bolsa a {nombreCortoTienda(b.tienda)}</span>
            <span className="text-5xl font-bold tabular-nums leading-none text-tinta">{textoSticker(b.sticker)}</span>
            <span className="text-sm font-semibold text-tinta">
              {b.marca ?? marca?.nombre}, {b.prendas === 1 ? "1 prenda" : `${b.prendas} prendas`}
            </span>
          </div>
        ))}
        <p className="text-base text-secundario">La tienda ya la ve en Recibir. Sale con el fardo de hoy.</p>
        <div className="flex w-full flex-col gap-2">
          <Boton peso="primario" onClick={otraBolsa}>
            Apuntar otra bolsa
          </Boton>
          <BotonVer href="/compras/mi-plata">Ver Mis compras</BotonVer>
        </div>
      </div>
    );
  }

  return (
    <form
      className="mx-auto flex w-full max-w-xl flex-col gap-5"
      onKeyDown={enterNoGuarda}
      onSubmit={(e) => {
        e.preventDefault();
        void guardar();
      }}
    >
      <CampoGuiado id="foto" guia={guia} titulo="Foto del ticket" ayuda="· conviene">
        <TarjetaFoto
          guia="bolsa.foto"
          archivo={archivo}
          deshabilitada={guardando}
          ayuda="Que se lean las prendas y el total"
          onArchivo={(f) => {
            setRechazo(null);
            setArchivo(f);
          }}
        />
      </CampoGuiado>

      <CampoGuiado id="marca" guia={guia} titulo={porMarca ? "¿De qué marca?" : "¿A quién le compraste?"}>
        {porMarca ? (
          <ChipsConOtra
            todas={marcas.map((m) => ({ id: m.id, nombre: m.nombre }))}
            habituales={recientes}
            valor={marcaId}
            onValor={elegirMarca}
            opciones={marcas.map((m) => ({ valor: m.id, texto: m.nombre }))}
            etiqueta="¿De qué marca?"
            marcadorSinChips="Elige la marca"
            guia="bolsa.marca"
          />
        ) : (
          <ChipsConOtra
            todas={datos.proveedores.map((p) => ({ id: p.id, nombre: nombreSinSociedad(p.nombre) }))}
            habituales={datos.proveedores.slice(0, 4).map((p) => p.id)}
            valor={proveedorId}
            onValor={(v) => setProveedorId(v)}
            opciones={datos.proveedores.map((p) => ({ valor: p.id, texto: p.nombre }))}
            etiqueta="¿A quién le compraste?"
            marcadorSinChips="Elige el proveedor"
            guia="bolsa.marca"
          />
        )}
        {marcaElegida && deQuien.length > 1 && (
          <div role="group" aria-label="¿Quién te la trajo esta vez?" className="mt-2 flex flex-wrap gap-2">
            {deQuien.map((p) => (
              <button key={p.id} type="button" aria-pressed={proveedorId === p.id} onClick={() => setProveedorId(p.id)} className="pildora-cayla">
                {nombreSinSociedad(p.nombre)}
              </button>
            ))}
          </div>
        )}
        {marca && marcaElegida && <p className="mt-1.5 text-sm text-secundario">Te la vende {nombreSinSociedad(marca.proveedorNombre)}</p>}
      </CampoGuiado>

      <div className="grid grid-cols-2 gap-3">
        <CampoGuiado id="total" guia={guia} titulo="Total del ticket">
          <CampoMonto
            etiqueta="Total del ticket"
            etiquetaOculta
            sinPie
            inputMode="decimal"
            autoComplete="off"
            value={total}
            disabled={guardando}
            data-guia="bolsa.total"
            onChange={(e) => {
              setRechazo(null);
              setTotal(e.target.value);
            }}
          />
        </CampoGuiado>
        <CampoGuiado id="prendas" guia={guia} titulo="¿Cuántas prendas?">
          <CampoTexto
            etiqueta="¿Cuántas prendas?"
            caja
            sinPie
            inputMode="numeric"
            autoComplete="off"
            maxLength={4}
            value={prendas}
            disabled={guardando}
            data-guia="bolsa.prendas"
            onChange={(e) => {
              setRechazo(null);
              setPrendas(e.target.value);
            }}
          />
        </CampoGuiado>
      </div>

      <div className="flex flex-col gap-2" data-guia="bolsa.pago">
        <span className="campo-etiqueta">¿Cuándo se paga?</span>
        <div role="group" aria-label="¿Cuándo se paga?" className="flex flex-wrap gap-2">
          {CUANDO.map((c) => (
            <button
              key={c.forma}
              type="button"
              aria-pressed={pago.forma === c.forma}
              disabled={guardando}
              onClick={() => {
                setRechazo(null);
                setPago((p) => ({ ...p, forma: c.forma }));
              }}
              className="pildora-cayla"
            >
              {c.nombre}
            </button>
          ))}
        </div>
        <p className="text-sm text-secundario">¿Pagaste solo una parte? Toca «Ahora» y cambia el monto.</p>
      </div>

      {pago.forma === "ahora" && (
        <>
          <CampoGuiado id="pagado" guia={guia} titulo="¿Cuánto pagaste?">
            <CampoMonto
              etiqueta="¿Cuánto pagaste?"
              etiquetaOculta
              sinPie
              inputMode="decimal"
              autoComplete="off"
              value={pagoVigente.pagado}
              disabled={guardando}
              data-guia="bolsa.pagado"
              onChange={(e) => {
                setRechazo(null);
                setPagadoPropio(true);
                setPago((p) => ({ ...p, pagado: e.target.value }));
              }}
            />
          </CampoGuiado>
          {/* `self-stretch!`: sin él la caja de la guía se encoge a su contenido y corta «Efectivo» (como en «Compré ropa»). */}
          <CampoGuiado id="medio" guia={guia} titulo="¿Cómo pagaste?" className="self-stretch!">
            <FichasMedio
              opciones={MEDIOS_PAGO_COMPRA}
              valor={pago.medio}
              onValor={(m) => {
                setRechazo(null);
                setPago((p) => ({ ...p, medio: m }));
              }}
              etiqueta="¿Cómo pagaste?"
              guia={(m) => (m === "yape" ? "bolsa.medio" : undefined)}
              deshabilitado={guardando}
            />
          </CampoGuiado>
        </>
      )}
      {pendiente && (
        <p
          role="status"
          className={`-mt-1 rounded-md px-3 py-2.5 text-sm font-semibold ${
            pendiente.tono === "debe" ? "bg-ambar/10 text-ambar" : pendiente.tono === "listo" ? "bg-verde/10 text-verde" : "bg-rojo/10 text-rojo-profundo"
          }`}
        >
          {pendiente.texto}
        </p>
      )}

      <CampoGuiado id="tienda" guia={guia} titulo="¿A qué tienda va?">
        <div role="group" aria-label="¿A qué tienda va?" className="flex flex-wrap gap-2" data-guia="bolsa.tienda">
          {datos.tiendas.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={tiendaId === t.id}
              disabled={guardando}
              onClick={() => {
                setRechazo(null);
                setTiendaId(t.id);
              }}
              className="pildora-cayla"
            >
              {nombreCortoTienda(t.nombre)}
            </button>
          ))}
        </div>
      </CampoGuiado>

      <CampoGuiado id="tipo" guia={guia} titulo="¿Qué papel te dieron?">
        <div role="group" aria-label="¿Qué papel te dieron?" className="flex flex-wrap gap-2" data-guia="bolsa.tipo">
          {(Object.keys(TIPOS_PAPEL) as TipoPapel[]).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={tipo === k}
              disabled={guardando}
              onClick={() => {
                setRechazo(null);
                setTipo(k);
              }}
              className="pildora-cayla"
            >
              {TIPOS_PAPEL[k].nombre}
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-sm text-secundario">La serie y el número salen de la foto después</p>
      </CampoGuiado>

      <CampoGuiado id="sticker" guia={guia} titulo="Número del sticker">
        <CampoTexto
          etiqueta="Número del sticker"
          caja
          sinPie
          inputMode="numeric"
          autoComplete="off"
          maxLength={6}
          placeholder="El que pegaste en la bolsa" // sugerir-fijo: el número sale del rollo, no de lo elegido antes
          value={sticker}
          disabled={guardando}
          data-guia="bolsa.sticker"
          onChange={(e) => {
            setRechazo(null);
            setSticker(e.target.value);
          }}
        />
        <p className="mt-1.5 text-sm text-secundario">Los stickers vienen numerados en un rollo. Si un número ya se usó, te avisa.</p>
      </CampoGuiado>

      {!esPersona && (
        <CampoGuiado id="responsable" guia={guia} titulo="Quién compró">
          <ComboResponsable control={responsable} deshabilitado={guardando} />
        </CampoGuiado>
      )}

      {rechazo && (
        <Aviso tono={rechazo.tono} titulo={rechazo.titulo}>
          {rechazo.texto}
        </Aviso>
      )}
      <PieGuia guia={guia} listo="Todo listo para guardar." conFrase />
      <Boton
        type="submit"
        peso="primario"
        cargando={guardando}
        textoCargando="Guardando…"
        confirma={guia}
        title={guia.frase ?? undefined}
        className={guia.claseConfirmar}
        data-guia="bolsa.guardar"
      >
        Guardar bolsa
      </Boton>
    </form>
  );
}
