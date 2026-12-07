"use client";

import { useId, useRef, useState, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { Check, Layers, MapPin } from "lucide-react";
import { ComboResponsable } from "@/components/ComboResponsable";
import { CampoGuiado, PieGuia } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { Aviso, AvisoNoSeDeshace } from "@/components/ui/Aviso";
import { avisar } from "@/components/ui/Avisos";
import { Boton, CampoTexto } from "@/components/ui/campos";
import { enterNoGuarda } from "@/components/ui/enterNoGuarda";
import { LineaDeDatos } from "@/components/ui/LineaDeDatos";
import { Modal, campoEtiqueta } from "@/components/ui/Modal";
import { Vacio } from "@/components/ui/Vacio";
import { MiniaturaPrenda, categoriaDe } from "@/components/ui/PrendaCelda";
import { DESTINOS_SEGUNDA } from "@/lib/destino-segundas-reglas";
import { esRespuestaIncierta, traducirError } from "@/lib/error-escritura";
import {
  BORRADOR_DESENLACE_VACIO,
  MAX_NOTA_FALLA,
  cajaDeNota,
  camposDeResolver,
  cuantasIguales,
  detalleDeLasFallas,
  eleccionViva,
  envioDeResolver,
  filasDeFallas,
  filaTrasResolver,
  nombreDeLaFalla,
  textosDelDesenlace,
  tituloDeLasFallas,
  trasElError,
  type BorradorDesenlace,
  type Desenlace,
  type FallaDelTaller,
} from "@/lib/fallas-del-taller-reglas";
import { huellaDe, marcaPara, TEXTO_INCIERTO, type Marca } from "@/lib/intento-reglas";
import { firmar } from "@/lib/responsable-reglas";
import type { Tolerado } from "@/lib/resultado";
import { createClient } from "@/lib/supabase/client";
import { useResponsable, type ControlResponsable } from "@/lib/useResponsable";

// Las prendas con falla que esperan en la cuarentena del Taller (ADR-0734, 3d; decisión 41). Una tienda devolvió al Taller una prenda que salió
// con falla (3c): el Taller la recibe en su cuarentena y no la puede enviar hasta que alguien de Producción diga, prenda por prenda, «Se arregló»
// (vuelve al almacén del Taller) o «Dar de baja» (sale como pérdida del Taller). Aquí se ve el aviso, la lista y la confirmación de cada una.
//
// La gente del Taller usa el celular y no conoce el sistema: el aviso solo aparece si hay algo que decidir, cada prenda dice lo que la tienda
// anotó y los dos botones dicen lo que pasa. Toda escritura es `retail.resolver_falla_del_taller` (firma con el responsable, un token que sigue
// a lo que se manda, el candado de la prenda); si otra persona la resolvió antes, la base lo dice y la lista se vuelve a leer. Un error se
// dice dentro de la confirmación, junto al botón que se tocó, y al cerrarla el foco vuelve a la lista (ficha al milímetro, 2026-12-07).
// La baja dice a dónde va la prenda, con los mismos cuatro destinos y la misma nota que las segundas de una orden (decisión 43, ADR-0732).

/** Todavía no está en los tipos generados de la base (`packages/database`): entra con `datos:generar:produccion` al pegarse la 3d. */
const RPC_RESOLVER_FALLA = "resolver_falla_del_taller";

export function FallasDelTaller({ fallas, tallerId, tallerNombre }: { fallas: Tolerado<FallaDelTaller[]>; tallerId: string; tallerNombre: string }) {
  const [abierta, setAbierta] = useState(false);
  // Al cerrar la hoja, el foco vuelve a «Revisar»: `<Modal>` no tiene disparador y, sin esto, cae en la página entera.
  const revisar = useRef<HTMLElement | null>(null);
  // Las que la base ya resolvió en esta visita: dejan la lista apenas responde, sin esperar a que el servidor la vuelva a leer.
  const [resueltas, setResueltas] = useState<ReadonlySet<string>>(() => new Set());
  const pendientes = (fallas.datos ?? []).filter((f) => !resueltas.has(f.id));

  // Una lectura que falló se dice como en el resto de Producción (`tono="info"`): lo demás de la pantalla sigue al día, y la base igual
  // impide enviar una prenda en cuarentena.
  if (fallas.fallo)
    return (
      <Aviso tono="info" chico>
        {fallas.fallo}
      </Aviso>
    );
  // Con la hoja abierta se sigue dibujando aunque ya no quede ninguna: dice «listo» y se cierra con su ×, sin desaparecer bajo el dedo.
  if (pendientes.length === 0 && !abierta) return null;

  return (
    <>
      {pendientes.length > 0 && (
        <Aviso
          tono="atencion"
          titulo={tituloDeLasFallas(pendientes.length)}
          guia="prod-ordenes.fallas"
          accion={
            <Boton
              type="button"
              peso="fantasma"
              aria-haspopup="dialog"
              data-guia="prod-ordenes.fallas-revisar"
              onClick={(e) => {
                revisar.current = e.currentTarget;
                setAbierta(true);
              }}
            >
              Revisar
            </Boton>
          }
        >
          {detalleDeLasFallas(pendientes.length)}
        </Aviso>
      )}
      {abierta && (
        <HojaFallas
          pendientes={pendientes}
          tallerId={tallerId}
          tallerNombre={tallerNombre}
          alCerrarEnfocar={revisar}
          onResuelta={(id) => setResueltas((antes) => new Set(antes).add(id))}
          onClose={() => setAbierta(false)}
        />
      )}
    </>
  );
}

function HojaFallas({
  pendientes,
  tallerId,
  tallerNombre,
  alCerrarEnfocar,
  onResuelta,
  onClose,
}: {
  pendientes: FallaDelTaller[];
  tallerId: string;
  tallerNombre: string;
  alCerrarEnfocar: RefObject<HTMLElement | null>;
  onResuelta: (id: string) => void;
  onClose: () => void;
}) {
  // Quién lo anota se elige una vez por visita: vive aquí y no en cada confirmación, para no pedirlo de nuevo en cada prenda.
  const responsable = useResponsable({ ubicacionId: tallerId, etiqueta: tallerNombre });
  const [eleccion, setEleccion] = useState<{ falla: FallaDelTaller; desenlace: Desenlace; fila: string; iguales: number } | null>(null);
  const lista = useRef<HTMLUListElement>(null);
  // Adónde vuelve el foco al cerrarse la confirmación: al botón que la abrió (Cancelar) o, si la prenda se resolvió, a la que queda en su
  // lugar. Sin esto caía en la página entera, detrás de la hoja, y quien usa el teclado perdía su lugar (/chaos, 2026-12-07).
  const focoAlCerrar = useRef<HTMLElement | null>(null);
  // Dos prendas que se verían idénticas van en una fila que dice «2 iguales»; sus botones resuelven la primera (/formidable, 2026-12-07).
  const filas = filasDeFallas(pendientes);
  // La confirmación dice la prenda como la lista la tiene ahora: si la base la frena porque cambió la pérdida, la lista se vuelve a leer
  // y la confirmación pasa a decir la cifra nueva, sin perder lo elegido (decisión 44).
  const confirmando = eleccion && eleccionViva(filas, eleccion);

  function elegir(fila: (typeof filas)[number], desenlace: Desenlace, boton: HTMLElement) {
    focoAlCerrar.current = boton;
    setEleccion({ falla: fila.prendas[0], desenlace, fila: fila.clave, iguales: fila.prendas.length });
  }

  function trasResolver(fila: string, id: string) {
    const ul = lista.current;
    const siguiente = filaTrasResolver(filas, fila);
    focoAlCerrar.current =
      (siguiente ? ul?.querySelector<HTMLElement>(`[data-fila="${CSS.escape(siguiente)}"] [data-desenlace]`) : null) ??
      ul?.closest('[role="dialog"]')?.querySelector<HTMLElement>(".cerrar-hoja") ??
      null;
    onResuelta(id);
  }

  return (
    <Modal conCerrar titulo="Prendas con falla" tamano="mediana" onClose={onClose} alCerrarEnfocar={alCerrarEnfocar}>
      {pendientes.length === 0 && (
        <Vacio tamano="chico" alinear="izquierda" className="px-0" icono={<Check />}>
          Listo: no queda ninguna por decidir.
        </Vacio>
      )}
      <ul ref={lista} className="mt-2 divide-y divide-sand" data-guia="prod-ordenes.fallas-lista">
        {filas.map((fila) => {
          const f = fila.prendas[0];
          return (
            <li key={fila.clave} data-fila={fila.clave} className="flex flex-col gap-3 py-3">
              <div className="flex min-w-0 items-start gap-3">
                <MiniaturaPrenda fotoUrl={f.foto} colorHex={f.colorHex} tamano="md" {...categoriaDe(f)} />
                <div className="min-w-0 space-y-0.5">
                  <p id={`falla-${f.id}`} className="text-sm font-semibold text-tinta">
                    {nombreDeLaFalla(f)}
                  </p>
                  {f.queTiene && <p className="text-detalle text-tinta">{f.queTiene}</p>}
                  <LineaDeDatos
                    datos={[
                      { icono: MapPin, rotulo: "Volvió de", valor: f.tienda },
                      { icono: Layers, rotulo: "Cuántas", valor: cuantasIguales(fila) },
                    ]}
                  />
                </div>
              </div>
              {/* Los botones van bajo el texto, alineados con él (44 px de la miniatura y 12 de separación): en el celular a lo ancho. */}
              <div className="flex gap-2 sm:pl-14">
                <Boton
                  type="button"
                  peso="primario"
                  className="flex-1 sm:flex-none"
                  data-desenlace="se_arreglo"
                  aria-describedby={`falla-${f.id}`}
                  onClick={(e) => elegir(fila, "se_arreglo", e.currentTarget)}
                >
                  Se arregló
                </Boton>
                <Boton
                  type="button"
                  peso="peligro"
                  className="flex-1 sm:flex-none"
                  data-desenlace="de_baja"
                  aria-describedby={`falla-${f.id}`}
                  onClick={(e) => elegir(fila, "de_baja", e.currentTarget)}
                >
                  Dar de baja
                </Boton>
              </div>
            </li>
          );
        })}
      </ul>
      {confirmando && (
        <ConfirmarDesenlace
          key={`${confirmando.falla.id}-${confirmando.desenlace}`}
          falla={confirmando.falla}
          desenlace={confirmando.desenlace}
          iguales={confirmando.iguales}
          responsable={responsable}
          alCerrarEnfocar={focoAlCerrar}
          onResuelta={() => trasResolver(confirmando.fila, confirmando.falla.id)}
          onClose={() => setEleccion(null)}
        />
      )}
    </Modal>
  );
}

function ConfirmarDesenlace({
  falla,
  desenlace,
  iguales,
  responsable,
  alCerrarEnfocar,
  onResuelta,
  onClose,
}: {
  falla: FallaDelTaller;
  desenlace: Desenlace;
  /** Cuántas iguales hay en su fila: con más de una, el título dice que se resuelve una. */
  iguales: number;
  responsable: ControlResponsable;
  alCerrarEnfocar: RefObject<HTMLElement | null>;
  onResuelta: () => void;
  onClose: () => void;
}) {
  const router = useRouter();
  // El token sigue a lo que se manda (`marcaPara`): el mismo toque repetido tras un corte lleva el mismo token y la base devuelve lo que ya
  // guardó; con otro destino u otra nota es otro intento. La base resuelve una prenda una sola vez, así que nada se anota dos veces.
  const marca = useRef<Marca | null>(null);
  // Dos toques en el mismo instante, antes de que el botón alcance a decir «Guardando…», mandan un solo pedido (caos, 2026-12-07).
  const enviando = useRef(false);
  const [borrador, setBorrador] = useState<BorradorDesenlace>(BORRADOR_DESENLACE_VACIO);
  const cambiar = (cambio: Partial<BorradorDesenlace>) => setBorrador((b) => ({ ...b, ...cambio }));
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Se cortó la conexión y no se sabe si llegó: hasta saberlo, solo se reenvía lo mismo (como toda pantalla con token, ADR-0410).
  const [incierto, setIncierto] = useState(false);
  const guia = useGuiaCampos(camposDeResolver({ desenlace, borrador, responsableListo: responsable.listo }));
  // La baja dice cuánto pierde el Taller (lo que la prenda le cuesta): quien ve esta lista ve los costos de la orden (Felipe 2026-12-07).
  const textos = textosDelDesenlace(desenlace, falla, iguales);
  // En la baja, el título, el pie y el ejemplo de la nota siguen al destino elegido (como en las segundas).
  const caja = cajaDeNota(desenlace, borrador.destino);
  const idDestino = useId();
  const nombre = nombreDeLaFalla(falla);
  const quieto = cargando || incierto;

  async function confirmar(cerrar: () => void) {
    if (enviando.current) return;
    enviando.current = true;
    try {
      await guardar(cerrar);
    } finally {
      enviando.current = false;
    }
  }

  async function guardar(cerrar: () => void) {
    const envio = envioDeResolver(falla, desenlace, borrador);
    marca.current = marcaPara(marca.current, huellaDe(envio), () => crypto.randomUUID());
    setCargando(true);
    setError(null);
    const { error: fallo } = await firmar(
      createClient().rpc(RPC_RESOLVER_FALLA as never, { ...envio, p_token: marca.current.token } as never),
      responsable.firma(),
    );
    responsable.despues(fallo);
    setCargando(false);
    if (fallo) {
      setIncierto(esRespuestaIncierta(fallo));
      if (esRespuestaIncierta(fallo)) return setError(TEXTO_INCIERTO);
      const sigue = trasElError(fallo.hint);
      if (sigue !== "releer") {
        setError(traducirError(fallo, textos.queSeIntenta));
        // La pérdida cambió desde que se mostró: la lista se vuelve a leer y esta confirmación pasa a decir la nueva (decisión 44).
        if (sigue === "revisar") router.refresh();
        return;
      }
      // La resolvió otra persona, o ya no está: la base dice cómo quedó y la lista se vuelve a leer. Un envío propio que se repite (se
      // perdió la respuesta, o llegó dos veces) no cae aquí: la base devuelve lo que ya hizo, como un éxito.
      avisar.aviso(traducirError(fallo, textos.queSeIntenta), { detalle: nombre });
    } else {
      avisar.exito(textos.exito, { detalle: nombre });
    }
    // Resuelta: la lista deja de ofrecerla, la confirmación se va con su salida de siempre y el servidor vuelve a leer.
    onResuelta();
    cerrar();
    router.refresh();
  }

  return (
    // `focoEnLaHoja`: el foco va a la hoja y no a la nota (opcional). En el celular, el cursor en la nota abría el teclado y tapaba lo que se lee.
    <Modal titulo={textos.titulo} subtitulo={nombre} onClose={onClose} bloqueado={cargando} focoEnLaHoja alCerrarEnfocar={alCerrarEnfocar}>
      {(cerrar) => (
        <form
          className="mt-4 space-y-5"
          onKeyDown={enterNoGuarda}
          onSubmit={(e) => {
            e.preventDefault();
            void confirmar(cerrar);
          }}
        >
          <p className="text-sm text-secundario">{textos.consecuencia}</p>
          {desenlace === "de_baja" && (
            <CampoGuiado id="destino" guia={guia} className="space-y-2">
              <span id={`${idDestino}-titulo`} className={campoEtiqueta}>
                {guia.etiqueta("destino", "A dónde va")}
              </span>
              <div role="group" aria-labelledby={`${idDestino}-titulo`} className="flex flex-wrap gap-2">
                {DESTINOS_SEGUNDA.map((d) => (
                  <button
                    key={d.valor}
                    type="button"
                    className="pildora-cayla"
                    aria-pressed={borrador.destino === d.valor}
                    disabled={quieto}
                    onClick={() => cambiar({ destino: d.valor })}
                  >
                    {d.texto}
                  </button>
                ))}
              </div>
            </CampoGuiado>
          )}
          <CampoGuiado id="nota" guia={guia}>
            <CampoTexto
              etiqueta={guia.etiqueta("nota", caja.etiqueta)}
              pie={caja.pie ?? undefined}
              placeholder={caja.ejemplo || undefined}
              value={borrador.nota}
              onChange={(e) => cambiar({ nota: e.target.value })}
              maxLength={MAX_NOTA_FALLA}
              disabled={quieto}
            />
          </CampoGuiado>
          <CampoGuiado id="quien" guia={guia}>
            <ComboResponsable control={responsable} deshabilitado={quieto} compacto />
          </CampoGuiado>
          {guia.faltan.length > 0 && <PieGuia guia={guia} conFrase />}
          <div className="pie-hoja-fijo">
            {error && (
              <Aviso tono="error" className="mb-3">
                {error}
              </Aviso>
            )}
            {desenlace === "de_baja" && <AvisoNoSeDeshace className="mb-3" />}
            <div className="pie-acciones border-t border-sand pt-3">
              <Boton type="button" peso="fantasma" onClick={cerrar} disabled={cargando}>
                Cancelar
              </Boton>
              <Boton
                type="submit"
                peso="primario"
                cargando={cargando}
                textoCargando={textos.guardando}
                confirma={guia}
                title={guia.frase ?? responsable.motivo ?? undefined}
                className={guia.claseConfirmar}
              >
                {textos.boton}
              </Boton>
            </div>
          </div>
        </form>
      )}
    </Modal>
  );
}
