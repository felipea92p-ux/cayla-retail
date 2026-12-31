"use client";

import { useMemo, useRef, useState, type FocusEvent } from "react";
import { useRouter } from "next/navigation";
import { Check, Plus, X } from "lucide-react";
import { ComboResponsable } from "@/components/ComboResponsable";
import { CampoGuiado } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { useSedeActiva } from "@/components/SedeActiva";
import { Aviso } from "@/components/ui/Aviso";
import { Chip } from "@/components/ui/Chip";
import { Boton, CampoMonto, CampoTexto, Desplegable } from "@/components/ui/campos";
import { enterNoGuarda } from "@/components/ui/enterNoGuarda";
import { SegmentoDeslizante } from "@/components/ui/SegmentoDeslizante";
import { apuntarBolsas } from "@/lib/compra-bolsas-acciones";
import { apunteParaBase, leerPrendas, repartoVigente, textoSticker, type BolsaDelPapel, type MarcaDeLaBolsa } from "@/lib/compra-bolsas-reglas";
import type { DatosCompraRapida } from "@/lib/compra-rapida";
import { subirFotoPapel } from "@/lib/compra-rapida-acciones";
import {
  MEDIOS_PAGO_COMPRA,
  TIPOS_PAPEL,
  candadoDeEnvio,
  marcasParaComprar,
  marcasRecientes,
  nombreCortoTienda,
  nombreSinSociedad,
  proveedoresDeLaMarca,
  type MedioPagoCompra,
  type TipoPapel,
} from "@/lib/compra-rapida-reglas";
import { corregirPorBolsas } from "@/lib/corregir-bolsas-acciones";
import { correccionParaBase, hayCorreccion, marcaQueTiene, type CompraPorBolsas } from "@/lib/corregir-bolsas-reglas";
import { esFalloDeRed, traducirError } from "@/lib/error-escritura";
import { PISTAS_DE_LA_FECHA } from "@/lib/fecha-del-papel-reglas";
import {
  apunteDe,
  camposDeLaMesa,
  costoDeCadaUna,
  loQueQuedaConElProveedor,
  pagoVigente,
  bolsasVigentes,
  proximoSticker,
  stickerRepetido,
  sumaDeLasBolsas,
  verboDeAnotar,
  type FilaDeBolsa,
  type UsoDeSticker,
} from "@/lib/mis-compras-mesa-reglas";
import type { Voz } from "@/lib/mis-compras-portada-reglas";
import { firmaOmitida } from "@/lib/responsable-omitido";
import { useResponsable } from "@/lib/useResponsable";
import { DiaDelPapel } from "../DiaDelPapel";
import { usePorOtra } from "../PorOtra";
import { TarjetaFoto } from "../TarjetaFoto";
import { alTitulo } from "./alTitulo";
import type { Borrador } from "./useBorrador";

// Anotar una compra en la mesa (ADR-0721 y ADR-0782, maqueta docs/maquetas/mis-compras-mesa-2026-12): en el puesto del proveedor, lo mínimo de la bolsa
// que sale de Lima. La foto al costado y, de arriba abajo, la marca, el total y las prendas, cómo se pagó, a qué tienda va con su sticker (o una bolsa por
// tienda) y qué papel dieron. Lo que falta lo dice el botón. Lo escrito vive en el borrador (`useBorrador`): mirar otra cosa no lo borra.
//
// Con `corrige`, la misma pantalla corrige una compra ya anotada: viene llena, lo que ya salió no se mueve y al guardar queda el rastro.

/** Lo que se llenó solo se reemplaza al escribir: entrar a la caja lo deja marcado. */
const seleccionar = (e: FocusEvent<HTMLInputElement>) => e.currentTarget.select();

const AUN_NO = "aun-no";
const MEDIOS = [
  ...MEDIOS_PAGO_COMPRA.map((m) => ({
    clave: m.clave as string,
    etiqueta: m.corta ? (
      <>
        <span className="max-sm:hidden">{m.etiqueta}</span>
        <span className="sm:hidden" aria-hidden>
          {m.corta}
        </span>
      </>
    ) : (
      m.etiqueta
    ),
  })),
  { clave: AUN_NO, etiqueta: "Aún no" },
];
const PAPELES = (Object.keys(TIPOS_PAPEL) as TipoPapel[]).map((k) => ({ clave: k, etiqueta: TIPOS_PAPEL[k].nombre }));

/** Lo que la base rechaza porque la compra ya no está como se abrió: sirve de poco insistir, hay que verla de nuevo. */
const YA_NO_ESTA_ASI: ReadonlySet<string> = new Set([
  "compra_corregir_cambio_antes",
  "compra_corregir_marca_salio",
  "compra_corregir_bolsa_salio",
  "compra_corregir_bolsa_abierta",
  "compra_corregir_bolsa_ajena",
  "compra_corregir_completada",
  "compra_corregir_facturada",
  "compra_corregir_ronda_cerrada",
]);

export function FormularioDeCompra({
  datos,
  b: escrito,
  onCambio,
  usados,
  ultimo,
  hoy,
  voz,
  corrige,
  onGuardada,
  onYaEstaba,
  onCancelar,
}: {
  datos: DatosCompraRapida;
  b: Borrador;
  onCambio: (cambio: Partial<Borrador>) => void;
  /** Los stickers que ya están en otra bolsa y el último que se pegó: para avisar y para poner el que sigue. */
  usados: ReadonlyMap<number, UsoDeSticker>;
  ultimo: number | null;
  hoy: string;
  voz: Voz;
  /** Corregir esta compra en vez de anotar una nueva: cómo está hoy, qué hacer al guardarla y cómo volver a leerla si cambió. */
  corrige?: { compra: CompraPorBolsas; onCorregida: (cambio: boolean) => void; onVerla: () => void; /** Ya se guardó y se está trayendo de nuevo. */ trayendo: boolean };
  onGuardada?: (hecha: { papelId: string; marca: string; bolsas: BolsaDelPapel[]; tiendaId: string | null }) => void;
  /** Un intento anterior sí se guardó, con otros datos: se muestra esa. Al corregir no se usan ni esta ni la de arriba: está `corrige`. */
  onYaEstaba?: (papelId: string) => void;
  onCancelar: () => void;
}) {
  const router = useRouter();
  // Lo que se ve y se guarda: en una compra nueva, el sticker que nadie tocó es el que sigue en el rollo. Lo escrito (`escrito`) es lo que se cambia.
  const b = useMemo(() => (corrige ? escrito : { ...escrito, bolsas: bolsasVigentes(escrito.bolsas, usados, ultimo) }), [corrige, escrito, usados, ultimo]);
  const por = usePorOtra();
  const esPersona = Boolean(useSedeActiva()?.personaSesionId);
  const responsable = useResponsable();
  const [mandando, setGuardando] = useState(false);
  const guardando = mandando || Boolean(corrige?.trayendo);
  const [rechazo, setRechazo] = useState<{ titulo: string; texto: string; tono: "error" | "atencion"; yaEstaba?: boolean } | null>(null);
  const [candado] = useState(candadoDeEnvio);

  // La marca primero (ADR-0644): las que se pueden comprar, con su proveedor. Si los vínculos marca–proveedor no cargaron, se elige el proveedor y la
  // bolsa va sin marca.
  const marcas = useMemo(() => marcasParaComprar(datos.marcasConProveedores, datos.proveedores), [datos.marcasConProveedores, datos.proveedores]);
  const porMarca = marcas.length > 0;
  const opcionesDeMarca = useMemo(() => {
    const ultimas = marcasRecientes(marcas, 5);
    const resto = marcas.filter((m) => !ultimas.includes(m)).sort((x, y) => x.nombre.localeCompare(y.nombre));
    return [
      ...ultimas.map((m) => ({ valor: m.id, texto: m.nombre, grupo: "Las últimas que compraste" })),
      ...resto.map((m) => ({ valor: m.id, texto: m.nombre, grupo: ultimas.length > 0 ? "Todas" : undefined })),
    ];
  }, [marcas]);
  const elegida = marcas.find((m) => m.id === b.marcaId) ?? null;
  const deQuien = elegida ? proveedoresDeLaMarca(elegida) : [];
  const proveedor = datos.proveedores.find((p) => p.id === b.proveedorId) ?? null;
  const compra = corrige?.compra ?? null;
  // La marca que ya tenía vale aunque hoy no esté entre las que se pueden comprar.
  const laQueTenia = compra !== null && b.marcaId === compra.marcaId && b.proveedorId === compra.proveedorId ? marcaQueTiene(compra) : null;
  const marca: MarcaDeLaBolsa | null = laQueTenia ?? (proveedor
    ? { id: elegida?.id ?? null, nombre: elegida?.nombre ?? nombreSinSociedad(proveedor.nombre), proveedorId: proveedor.id, proveedorNombre: proveedor.nombre }
    : null);
  const marcaAparte = compra?.marcaId && !marcas.some((m) => m.id === compra.marcaId) ? { valor: compra.marcaId, texto: marcaQueTiene(compra).nombre } : null;
  const yaSalio = b.bolsas.some((x) => x.salio);
  // Todas abiertas en su tienda: lo que llevan ya no lo decide ella.
  const todasAbiertas = b.bolsas.every((x) => x.abierta);
  // El mismo guardado lleva la misma marca; si cambió algo entre un intento y otro, es otro guardado.
  const intento = useRef<{ de: string; lote: string } | null>(null);

  const campos = camposDeLaMesa(b, marca, usados, { esPersona, listo: responsable.listo, motivo: responsable.motivo }, hoy);
  const guia = useGuiaCampos(campos, { enModal: false });
  const pago = pagoVigente(b);
  const queda = loQueQuedaConElProveedor(b.total, pago, marca ? nombreSinSociedad(marca.proveedorNombre) : null);
  const cadaUna = costoDeCadaUna(b.total, b.prendas);
  const varias = b.bolsas.length > 1;
  // Algún sticker lo puso el sistema: se pide mirarlo contra el que está pegado.
  const puesto = !corrige && b.bolsas.some((x) => !x.stickerPropio && x.sticker.trim() !== "");
  const suma = sumaDeLasBolsas(b);
  const apunte = apunteDe(b, marca, hoy);
  const reparto = varias ? repartoVigente(apunte.tiendaIds, b.prendas, b.total, apunte.reparto) : {};
  const libres = datos.tiendas.filter((t) => !b.bolsas.some((x) => x.tiendaId === t.id));

  const cambiar = (cambio: Partial<Borrador>) => {
    setRechazo(null);
    onCambio(cambio);
  };
  const cambiarBolsa = (i: number, cambio: Partial<FilaDeBolsa>) => cambiar({ bolsas: escrito.bolsas.map((x, j) => (j === i ? { ...x, ...cambio } : x)) });

  async function guardar() {
    if (guardando || !guia.revisar() || !candado.tomar()) return;
    try {
      await enviar();
    } finally {
      candado.soltar();
    }
  }

  async function enviar() {
    setRechazo(null);
    if (corrige && !hayCorreccion(corrige.compra, b, hoy)) return corrige.onCorregida(false);
    setGuardando(true);
    let ruta: string | null = null;
    if (b.foto) {
      if (b.subida?.foto === b.foto) ruta = b.subida.ruta;
      else {
        const r = await subirFotoPapel(b.foto);
        if (!r.ruta) {
          setGuardando(false);
          return setRechazo({ titulo: "No se subió la foto", texto: r.motivo ?? "Vuelve a tomarla.", tono: "error" });
        }
        ruta = r.ruta;
        onCambio({ subida: { foto: b.foto, ruta } });
      }
    }
    if (corrige) return corregir(corrige, ruta);
    const firma = esPersona ? firmaOmitida("compra_rapida", por?.personaId) : responsable.firma();
    const { bolsas, error } = await apuntarBolsas({ p_id: b.id, p_foto_ruta: ruta, ...apunteParaBase(apunte) }, firma);
    setGuardando(false);
    if (!esPersona) responsable.despues(error);
    if (error) {
      senalar(error);
      if (error.hint === "compra_rapida_otros_datos") {
        // Ya se guardó antes con otros datos (un corte, y después se cambió algo): esta compra no puede repetirse con el mismo identificador.
        return setRechazo({ titulo: "Esta compra ya estaba guardada", texto: "Se guardó antes, con otros datos.", tono: "atencion", yaEstaba: true });
      }
      return setRechazo(
        esFalloDeRed(error)
          ? { titulo: "Se cortó la conexión", texto: "No sabemos si se guardó. Toca otra vez «Anotar la compra»: si ya se guardó, no se repite.", tono: "atencion" }
          : { titulo: "No se guardó", texto: traducirError(error, "anotar la compra"), tono: "error" },
      );
    }
    onGuardada?.({ papelId: b.id, marca: marca?.nombre ?? "", bolsas, tiendaId: b.bolsas[0]?.tiendaId ?? null });
    router.refresh();
  }

  /** Lo que la base dice de un campo se marca en ese campo. */
  function senalar(error: { hint?: string | null; message?: string | null }) {
    if (error.hint === "bolsa_sticker_repetido") guia.marcarError("bolsas", error.message ?? "Ese sticker ya está en otra bolsa.");
    if (error.hint && PISTAS_DE_LA_FECHA.has(error.hint) && b.fecha !== null) guia.marcarError("fecha", error.message ?? "Revisa el día de la compra.");
  }

  async function corregir({ compra: suya, onCorregida }: NonNullable<typeof corrige>, ruta: string | null) {
    if (!marca) return setGuardando(false);
    const args = { ...correccionParaBase(suya, b, marca, hoy), p_foto_ruta: ruta };
    const de = JSON.stringify(args);
    if (intento.current?.de !== de) intento.current = { de, lote: crypto.randomUUID() };
    const { error } = await corregirPorBolsas({ ...args, p_lote: intento.current.lote }, por?.personaId);
    setGuardando(false);
    if (!error) return onCorregida(true);
    if (error.hint === "compra_corregir_sin_cambios") return onCorregida(false);
    senalar(error);
    setRechazo(
      esFalloDeRed(error)
        ? { titulo: "Se cortó la conexión", texto: "No sabemos si se guardó. Toca otra vez «Guardar los cambios»: si ya se guardó, no se repite.", tono: "atencion" }
        : error.hint && YA_NO_ESTA_ASI.has(error.hint)
          ? { titulo: "La compra ya no está como la abriste", texto: traducirError(error, "corregir la compra"), tono: "atencion", yaEstaba: true }
          : { titulo: "No se guardó", texto: traducirError(error, "corregir la compra"), tono: "error" },
    );
  }

  return (
    <form
      className="mcm-form"
      onKeyDown={enterNoGuarda}
      onSubmit={(e) => {
        e.preventDefault();
        void guardar();
      }}
    >
      <header className="mcm-tit">
        {compra ? (
          <h2 tabIndex={-1} ref={alTitulo}>
            Corregir {marcaQueTiene(compra).nombre}
          </h2>
        ) : (
          <h2>{voz.tuya ? "¿Qué compraste?" : `¿Qué compró ${voz.nombre}?`}</h2>
        )}
      </header>
      <div className="mcm-cuerpo">
        <div className="mcm-nueva">
          <CampoGuiado id="foto" guia={guia} titulo="Foto del papel" className="mcm-foto">
            <TarjetaFoto
              forma="camara"
              guia="bolsa.foto"
              titulo="Tomar foto"
              ayuda="Que se lean las prendas y el total"
              archivo={b.foto}
              yaTiene={b.yaConFoto}
              deshabilitada={guardando}
              onArchivo={(foto) => cambiar({ foto })}
            />
            {!b.foto && !b.yaConFoto && !b.sinFoto && b.tipo !== "sin_comprobante" && (
              <button
                type="button"
                className="btn-cayla btn-enlace mcm-sin-foto"
                onClick={() => {
                  cambiar({ sinFoto: true });
                  guia.ir("marca");
                }}
              >
                Seguir sin foto
              </button>
            )}
          </CampoGuiado>

          <div className="mcm-campos">
            <CampoGuiado id="marca" guia={guia} titulo={porMarca ? "Marca" : voz.tuya ? "¿A quién le compraste?" : "¿A quién le compró?"}>
              <div className="mcm-marca" data-dos={(deQuien.length > 1 && !yaSalio) || undefined} data-guia="bolsa.marca">
                {yaSalio && marca ? (
                  <span className="caja-campo mcm-fija">
                    <b>{marca.nombre}</b>
                  </span>
                ) : porMarca ? (
                  <Desplegable
                    valor={b.marcaId ?? ""}
                    onValor={(id) => {
                      if (marcaAparte && id === marcaAparte.valor) return cambiar({ marcaId: id, proveedorId: compra!.proveedorId });
                      const m = marcas.find((x) => x.id === id);
                      const quienes = m ? proveedoresDeLaMarca(m) : [];
                      // Con un solo proveedor queda puesto; con varios, se pregunta quién la vendió esta vez.
                      cambiar({ marcaId: id, proveedorId: quienes.length === 1 ? quienes[0].id : null });
                    }}
                    opciones={marcaAparte ? [marcaAparte, ...opcionesDeMarca] : opcionesDeMarca}
                    marcador={laQueTenia && laQueTenia.id === null ? laQueTenia.nombre : "Elige la marca"}
                    etiquetaAccesible="Marca"
                    deshabilitado={guardando}
                  />
                ) : (
                  <Desplegable
                    valor={b.proveedorId ?? ""}
                    onValor={(id) => cambiar({ proveedorId: id })}
                    opciones={datos.proveedores.map((p) => ({ valor: p.id, texto: p.nombre }))}
                    marcador="Elige el proveedor"
                    etiquetaAccesible="Proveedor"
                    deshabilitado={guardando}
                  />
                )}
                {deQuien.length > 1 && !yaSalio && (
                  <Desplegable
                    valor={b.proveedorId ?? ""}
                    onValor={(id) => cambiar({ proveedorId: id })}
                    opciones={deQuien.map((p) => ({ valor: p.id, texto: p.nombre, corto: `La vendió ${nombreSinSociedad(p.nombre)}` }))}
                    marcador="¿Quién la vendió?"
                    etiquetaAccesible="Quién la vendió"
                    deshabilitado={guardando}
                  />
                )}
              </div>
              {yaSalio ? (
                <p className="mcm-nota">Ya salió una bolsa: la marca no cambia</p>
              ) : (
                deQuien.length <= 1 && <p className="mcm-nota">{elegida && proveedor ? `La vende ${nombreSinSociedad(proveedor.nombre)}` : ""}</p>
              )}
            </CampoGuiado>

            <div className="mcm-par">
              <CampoGuiado id="total" guia={guia} titulo="Total del papel">
                <CampoMonto
                  etiqueta="Total del papel"
                  etiquetaOculta
                  sinPie
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0.00"
                  value={b.total}
                  disabled={guardando}
                  data-guia="bolsa.total"
                  onChange={(e) => cambiar({ total: e.target.value })}
                />
              </CampoGuiado>
              <CampoGuiado id="prendas" guia={guia} titulo="Prendas">
                <CampoTexto
                  etiqueta="Cuántas prendas"
                  caja
                  sinPie
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={4}
                  placeholder="0"
                  value={b.prendas}
                  disabled={guardando || todasAbiertas}
                  data-guia="bolsa.prendas"
                  onChange={(e) => cambiar({ prendas: e.target.value })}
                />
                <p className="mcm-nota">{todasAbiertas ? "La tienda ya la abrió: no cambian" : cadaUna}</p>
              </CampoGuiado>
            </div>

            <CampoGuiado id="pago" guia={guia} titulo={voz.tuya ? "¿Cómo pagaste?" : "¿Cómo pagó?"}>
              <div data-guia="bolsa.pago">
                <SegmentoDeslizante
                  forma="modo"
                  className="mcm-seg"
                  etiqueta={voz.tuya ? "Cómo pagaste" : "Cómo pagó"}
                  valor={b.pago.forma === "despues" ? AUN_NO : (b.pago.medio ?? "")}
                  onCambio={(v) => cambiar({ pago: v === AUN_NO ? { ...b.pago, forma: "despues", medio: null } : { ...b.pago, forma: "ahora", medio: v as MedioPagoCompra } })}
                  opciones={MEDIOS.map((m) => ({ ...m, deshabilitada: guardando }))}
                />
              </div>
              {b.pago.forma === "ahora" && b.pago.medio !== null ? (
                <div className="mcm-pagaste" data-guia="bolsa.pagado">
                  <span>{voz.tuya ? "Pagaste" : "Pagó"}</span>
                  <CampoMonto
                    etiqueta={voz.tuya ? "Cuánto pagaste" : "Cuánto pagó"}
                    etiquetaOculta
                    sinPie
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0.00"
                    value={pago.pagado}
                    onFocus={seleccionar}
                    disabled={guardando}
                    onChange={(e) => cambiar({ pagadoPropio: true, pago: { ...b.pago, pagado: e.target.value } })}
                  />
                  {queda && (
                    <span role="status" data-mal={queda.mal || undefined}>
                      {queda.texto}
                    </span>
                  )}
                </div>
              ) : b.pago.forma === "despues" && queda ? (
                <p className="mcm-nota" role="status">
                  {queda.texto}
                </p>
              ) : null}
            </CampoGuiado>

            <CampoGuiado id="bolsas" guia={guia} titulo={varias ? "Una bolsa por tienda" : "¿A qué tienda va?"} ayuda={varias ? (puesto ? "Revisa que cada número sea el pegado" : "El número del sticker de cada una") : undefined} retiene="fila">
              <div className="mcm-bolsas" data-varias={varias || undefined} data-guia="bolsa.tienda">
                {b.bolsas.map((x, i) => {
                  const nombre = nombreCortoTienda(datos.tiendas.find((t) => t.id === x.tiendaId)?.nombre ?? "") || `la bolsa ${i + 1}`;
                  const sigue = x.sticker.trim() ? null : proximoSticker(b.bolsas, i, usados, ultimo);
                  const repetido = stickerRepetido(b.bolsas, i, usados);
                  const suya = x.tiendaId ? reparto[x.tiendaId] : undefined;
                  return (
                    <div key={i} className="mcm-bolsa">
                      <div className="mcm-a-tienda">
                        {x.salio ? (
                          <span className="caja-campo mcm-fija" title="Ya salió: no cambia de tienda">
                            <b>{nombre}</b>
                            <small>{x.abierta ? "Ya la abrió" : "Ya salió"}</small>
                          </span>
                        ) : (
                          <Desplegable
                            valor={x.tiendaId ?? ""}
                            onValor={(id) => cambiarBolsa(i, { tiendaId: id })}
                            opciones={datos.tiendas.filter((t) => t.id === x.tiendaId || libres.includes(t)).map((t) => ({ valor: t.id, texto: nombreCortoTienda(t.nombre) }))}
                            marcador="Elige la tienda"
                            etiquetaAccesible={varias ? `Tienda de la bolsa ${i + 1}` : "A qué tienda va"}
                            deshabilitado={guardando}
                          />
                        )}
                      </div>
                      <div className="mcm-sticker" data-guia={i === 0 ? "bolsa.sticker" : undefined}>
                        <CampoTexto
                          etiqueta={`Número del sticker de ${nombre}`}
                          caja
                          sinPie
                          antes="Sticker n.º"
                          inputMode="numeric"
                          autoComplete="off"
                          maxLength={6}
                          value={x.sticker}
                          disabled={guardando || x.abierta}
                          // Los otros quedan escritos como se veían: un número que ya se miró contra su bolsa no cambia porque se corrigió este.
                          onChange={(e) => cambiar({ bolsas: b.bolsas.map((y, j) => (j === i ? { ...y, sticker: e.target.value, stickerPropio: true } : y)) })}
                        />
                        {sigue !== null && !guardando && (
                          <button type="button" className="mcm-usar" onClick={() => cambiarBolsa(i, { sticker: textoSticker(sigue), stickerPropio: false })}>
                            Usar el {textoSticker(sigue)}
                          </button>
                        )}
                      </div>
                      {repetido && (
                        <p className="mcm-repetido" role="status">
                          {repetido}
                        </p>
                      )}
                      {varias && (
                        <>
                          <div className="mcm-lleva">
                            <CampoTexto
                              etiqueta={`Prendas a ${nombre}`}
                              caja
                              sinPie
                              inputMode="numeric"
                              autoComplete="off"
                              maxLength={4}
                              value={suya?.prendas ?? ""}
                              onFocus={seleccionar}
                              disabled={guardando || !x.tiendaId || x.abierta}
                              data-guia={i === 0 ? "bolsa.reparto" : undefined}
                              onChange={(e) => cambiarBolsa(i, { prendas: e.target.value })}
                            />
                            <span aria-hidden>{leerPrendas(suya?.prendas ?? "") === 1 ? "prenda" : "prendas"}</span>
                          </div>
                          <div className="mcm-parte">
                            <CampoTexto
                              etiqueta={`Cuánto del papel va a ${nombre}`}
                              caja
                              sinPie
                              antes="S/"
                              inputMode="decimal"
                              autoComplete="off"
                              value={suya?.monto ?? ""}
                              onFocus={seleccionar}
                              disabled={guardando || !x.tiendaId}
                              onChange={(e) => cambiarBolsa(i, { monto: e.target.value })}
                            />
                          </div>
                          {x.salio ? (
                            <span />
                          ) : (
                            <button
                              type="button"
                              className="mcm-quita"
                              aria-label={`Quitar la bolsa de ${nombre}`}
                              disabled={guardando}
                              onClick={() => {
                                const quedan = b.bolsas.filter((_, j) => j !== i);
                                // Con una sola bolsa, todo va ahí: lo repartido a mano ya no cuenta. Si la tienda ya la abrió, el papel queda con lo que ella lleva.
                                const [sola] = quedan;
                                cambiar(quedan.length > 1 ? { bolsas: quedan } : { bolsas: [{ ...sola, prendas: undefined, monto: undefined }], ...(sola.abierta && sola.prendas ? { prendas: sola.prendas } : {}) });
                              }}
                            >
                              <X aria-hidden className="h-4 w-4" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="mcm-bajo-bolsas">
                {libres.length > 0 && b.bolsas.every((x) => x.tiendaId !== null) && (
                  <span className="mcm-otra-tienda">
                    <Plus aria-hidden className="h-4 w-4" />
                    <Desplegable
                      key={b.bolsas.length}
                      forma="pildora"
                      valor=""
                      // Lo que la tienda ya abrió no se reparte de nuevo: la bolsa que se suma lleva lo demás.
                      onValor={(id) => cambiar({ bolsas: [...escrito.bolsas.map((x) => (x.abierta && x.prendas === undefined ? { ...x, prendas: b.prendas } : x)), { tiendaId: id, sticker: "" }] })}
                      opciones={libres.map((t) => ({ valor: t.id, texto: nombreCortoTienda(t.nombre) }))}
                      marcador="Otra tienda"
                      etiquetaAccesible="Agregar otra tienda"
                      deshabilitado={guardando}
                    />
                  </span>
                )}
                {varias ? (
                  suma && (
                    <Chip tono={suma.cuadra ? "verde" : "ambar"} versalitas={false}>
                      {suma.cuadra && <Check aria-hidden className="h-3 w-3" />}
                      {suma.texto}
                    </Chip>
                  )
                ) : (
                  <span className="mcm-nota">{yaSalio ? "La tienda la busca por ese número" : puesto ? "Revisa que sea el pegado en la bolsa" : "Pégalo en la bolsa: la tienda la busca por ese número"}</span>
                )}
              </div>
            </CampoGuiado>

            <CampoGuiado id="tipo" guia={guia} titulo={voz.tuya ? "¿Qué papel te dieron?" : "¿Qué papel le dieron?"}>
              <div data-guia="bolsa.tipo">
                <SegmentoDeslizante
                  forma="modo"
                  className="mcm-seg mcm-seg-papel"
                  etiqueta="Qué papel dieron"
                  valor={b.tipo ?? ""}
                  onCambio={(v) => cambiar({ tipo: v as TipoPapel })}
                  opciones={PAPELES.map((p) => ({ ...p, deshabilitada: guardando }))}
                />
              </div>
            </CampoGuiado>

            <DiaDelPapel guia={guia} fecha={b.fecha} guardado={compra?.fecha} onFecha={(fecha) => cambiar({ fecha })} disabled={guardando} />

            {!esPersona && (
              <CampoGuiado id="responsable" guia={guia} titulo="Quién compró">
                <ComboResponsable control={responsable} deshabilitado={guardando} />
              </CampoGuiado>
            )}
          </div>
        </div>
      </div>
      {rechazo && (
        <Aviso
          tono={rechazo.tono}
          titulo={rechazo.titulo}
          className="mcm-rechazo"
          accion={
            rechazo.yaEstaba ? (
              <Boton type="button" onClick={() => (corrige ? corrige.onVerla() : onYaEstaba?.(b.id))}>
                Verla
              </Boton>
            ) : undefined
          }
        >
          {rechazo.texto}
        </Aviso>
      )}
      <footer className="mcm-pie">
        {/* No es el pie de una hoja: en la mesa va suelto a la izquierda, lejos del botón negro (maqueta aprobada, ADR-0782). */}
        <Boton type="button" peso="discreto" onClick={onCancelar} disabled={guardando} /* unificar-fijo: el pie de la mesa, ADR-0782 */>
          {corrige ? (
            <>
              <span className="max-sm:hidden">Dejarla como estaba</span>
              <span className="sm:hidden">No cambiar</span>
            </>
          ) : (
            "Cancelar"
          )}
        </Boton>
        <Boton
          type="submit"
          peso="primario"
          cargando={guardando}
          textoCargando={corrige ? undefined : "Anotando…"}
          confirma={guia}
          title={guia.frase ?? undefined}
          className={`mcm-guardar ${guia.claseConfirmar}`}
          data-falta={guia.puedeConfirmar ? undefined : ""}
          data-guia="bolsa.guardar"
        >
          {verboDeAnotar(campos, corrige ? "Guardar los cambios" : undefined)}
        </Boton>
      </footer>
    </form>
  );
}
