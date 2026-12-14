"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Ayuda } from "@/components/Ayuda";
import { ComboResponsable } from "@/components/ComboResponsable";
import { CampoGuiado, PieGuia } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { Aviso } from "@/components/ui/Aviso";
import { avisar } from "@/components/ui/Avisos";
import { Boton, CampoMonto, CampoTexto } from "@/components/ui/campos";
import { enterNoGuarda } from "@/components/ui/enterNoGuarda";
import { Modal } from "@/components/ui/Modal";
import { ParDato, Pares } from "@/components/ui/ParDato";
import { useSalidaSinGuardar } from "@/components/ui/useSalidaSinGuardar";
import { cts } from "@/lib/cuenta-de-precio";
import { traducirError } from "@/lib/error-escritura";
import { huellaDe, marcaPara, type Marca } from "@/lib/intento-reglas";
import { MAX_MOTIVO_CAMBIO } from "@/lib/orden-pagina-reglas";
import {
  RPC_FIJAR_PRECIO_TALLER,
  RPC_PRECIO_TALLER_CONTEXTO,
  calcularSugerido,
  camposDelPrecio,
  leerContextoPrecioTaller,
  leerMesNormal,
  leerPrecio,
  paresDelPrecio,
  pideMotivo,
  problemaDelMesNormal,
  problemaDelMotivo,
  problemaDelPrecio,
  solesTaller,
  textoDeLaCuenta,
  textoPrecioGuardado,
  type ContextoPrecioTaller,
} from "@/lib/precio-taller-reglas";
import { firmar } from "@/lib/responsable-reglas";
import { createClient } from "@/lib/supabase/client";
import { ejemploDeMotivo } from "@/lib/sugerencias-precio-taller";
import { useResponsable } from "@/lib/useResponsable";

// «Precio del Taller» (ADR-0733, actividad 1; ficha docs/milimetro/precio-del-taller.md): a cuánto le entrega el Taller este modelo a las tiendas. Se abre sola al guardar un lote en el
// almacén del Taller y desde la tarjeta de la orden. La usa gente del Taller desde el teléfono y sin conocer el sistema: UN campo que importa, el sugerido a la vista con «Usar S/ X», y
// la cuenta detrás del «?». El mes normal se pregunta solo si la base no lo sabe; el porqué, solo si el modelo ya tenía otro precio. La base lo vuelve a comprobar todo
// (`fijar_precio_taller`: quién, muestra, orden sin terminar, motivo, el mismo token dos veces).

export function PrecioDelTallerModal({
  produccionId,
  ubicacionId,
  ubicacionNombre,
  onClose,
  refrescarAlCerrar = false,
}: {
  produccionId: string;
  ubicacionId: string;
  ubicacionNombre: string;
  onClose: () => void;
  /** Se abrió justo después de guardar la orden en el almacén: la página todavía la muestra abierta, así que se refresca al cerrar (con o sin precio). */
  refrescarAlCerrar?: boolean;
}) {
  const router = useRouter();
  const responsable = useResponsable({ ubicacionId, etiqueta: ubicacionNombre });
  const [ctx, setCtx] = useState<ContextoPrecioTaller | null>(null);
  const [falla, setFalla] = useState(false);
  const [precio, setPrecio] = useState("");
  const [mes, setMes] = useState("");
  const [motivo, setMotivo] = useState("");
  const [intentado, setIntentado] = useState(false);
  const [cargando, setCargando] = useState(false);
  const enVuelo = useRef(false);
  // Un toque, un precio: si la red se corta y se vuelve a tocar LO MISMO, la base devuelve el que ya quedó. La marca viaja con lo que se manda: si
  // cambias el precio antes de reintentar, es otro intento (/chaos 2026-12-10: la base devolvía el de antes y lo escrito se perdía con un «listo»).
  const marca = useRef<Marca | null>(null);

  // Lo que la hoja necesita para sugerir se lee al abrir (el loader de la app lo cubre: la RPC empieza con `fn_`). Sin respuesta, la hoja lo dice y no inventa un precio.
  useEffect(() => {
    let viva = true;
    void (async () => {
      const { data, error } = await leerContexto(produccionId);
      if (!viva) return;
      const leido = error ? null : leerContextoPrecioTaller(data);
      if (!leido) {
        if (error) console.error(`${RPC_PRECIO_TALLER_CONTEXTO}: ${error.message}`);
        setFalla(true);
        return;
      }
      setCtx(leido);
    })();
    return () => {
      viva = false;
    };
  }, [produccionId]);

  const preguntaMes = ctx !== null && ctx.prendasMesNormal === null;
  const mesEscrito = preguntaMes ? leerMesNormal(mes) : null;
  const sugerido = useMemo(() => (ctx ? calcularSugerido(ctx, mesEscrito) : null), [ctx, mesEscrito]);
  const precioEscrito = leerPrecio(precio);
  const conMotivo = ctx !== null && pideMotivo(ctx.vigente, precioEscrito);
  const pares = ctx && sugerido ? paresDelPrecio(ctx, sugerido) : [];
  const problemaPrecio = problemaDelPrecio(precio);
  const problemaMes = preguntaMes ? problemaDelMesNormal(mes) : null;
  const problemaMotivo = conMotivo ? problemaDelMotivo(motivo) : null;
  const guia = useGuiaCampos(camposDelPrecio({ precio, preguntaMes, mes, conMotivo, motivo, responsableListo: responsable.listo }));

  const avisoSalida = useSalidaSinGuardar(precio !== "" || mes !== "" || motivo !== "", "Escribiste un precio y todavía no se guardó. Si cierras ahora, se pierde.");
  function cerrar() {
    onClose();
    if (refrescarAlCerrar) router.refresh();
  }

  async function guardar() {
    if (enVuelo.current || !ctx || !sugerido) return;
    const problema = problemaPrecio ?? problemaMotivo ?? problemaMes;
    if (problema || precioEscrito === null) {
      setIntentado(true);
      avisar.error(problema ?? "Escribe el precio por prenda.");
      return;
    }
    if (!responsable.listo) {
      if (responsable.motivo) avisar.error(responsable.motivo);
      return;
    }
    enVuelo.current = true;
    setCargando(true);
    const motivoQueVa = conMotivo ? motivo.trim() : null;
    marca.current = marcaPara(marca.current, huellaDe([precioEscrito, motivoQueVa, mesEscrito]), () => crypto.randomUUID());
    let resultado;
    try {
      resultado = await firmar(
        createClient().rpc(
          RPC_FIJAR_PRECIO_TALLER as never,
          {
            p_produccion_id: produccionId,
            p_precio: precioEscrito,
            p_motivo: motivoQueVa,
            // Lo que vio quien fijó el precio: queda como referencia, no como regla.
            p_sugerido: sugerido.precio,
            p_costo_material: sugerido.material,
            p_gasto_fijo: sugerido.gastoFijo,
            p_margen_pct: sugerido.margenPct,
            p_prendas_mes_normal: mesEscrito,
            p_token: marca.current.token,
          } as never
        ),
        responsable.firma()
      );
    } finally {
      enVuelo.current = false;
    }
    const { data, error } = resultado as { data: { precio?: number; cambio?: boolean } | null; error: Parameters<typeof traducirError>[0] };
    responsable.despues(error);
    setCargando(false);
    if (error) {
      // Otra persona fijó un precio con la hoja abierta: se vuelve a leer, aparece el campo del motivo con el precio de ahora y lo escrito se queda.
      if (error.hint === "precio_cambio_sin_motivo") {
        const releido = await leerContexto(produccionId);
        const nuevo = releido.error ? null : leerContextoPrecioTaller(releido.data);
        if (nuevo) {
          setCtx(nuevo);
          avisar.aviso(nuevo.vigente ? `Mientras tenías la hoja abierta se fijó ${solesTaller(nuevo.vigente.precio)}. Di por qué cambia y vuelve a guardar.` : traducirError(error, "guardar el precio"));
          return;
        }
      }
      avisar.error(traducirError(error, "guardar el precio", { confirmarAntesDeRepetir: true }));
      return;
    }
    avisar.exito(textoPrecioGuardado(ctx.referencia, Number(data?.precio ?? precioEscrito), data?.cambio !== false));
    const guardiaFuera = avisoSalida.retirarYa();
    onClose();
    void guardiaFuera.then(() => router.refresh());
  }

  return (
    <Modal titulo="Precio del Taller" subtitulo={ctx ? `${ctx.referencia}: a cuánto se lo entregas a las tiendas` : "A cuánto se lo entregas a las tiendas"} variante="hoja" onClose={cerrar} antesDeCerrar={avisoSalida.pedirAccion} bloqueado={cargando}>
      {falla && (
        <Aviso tono="error" className="mt-3.5">
          No pude leer lo que costó la orden. Cierra la hoja y vuelve a abrirla desde la orden.
        </Aviso>
      )}
      {ctx && sugerido && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void guardar();
          }}
          onKeyDown={enterNoGuarda}
          className="mt-3.5 space-y-5"
        >
          <div data-guia="prod-orden-precio.precio">
            <CampoGuiado id="precio" guia={guia} className="space-y-3">
              <CampoMonto
                etiqueta={guia.etiqueta("precio", "Precio por prenda")}
                ayuda={<Ayuda titulo="el sugerido">{textoDeLaCuenta(sugerido)}</Ayuda>}
                inputMode="decimal"
                enterKeyHint="done"
                value={precio}
                onChange={(e) => setPrecio(e.target.value)}
                placeholder={sugerido.precio !== null ? String(sugerido.precio) : undefined}
                leer={leerPrecio}
                pie={intentado && problemaPrecio ? problemaPrecio : undefined}
                tono={intentado && problemaPrecio ? "error" : undefined}
                disabled={cargando}
              />
              {sugerido.precio !== null && (precioEscrito === null || cts(precioEscrito) !== cts(sugerido.precio)) && (
                <button type="button" className="btn-cayla btn-sutil btn-chico" disabled={cargando} onClick={() => setPrecio(String(sugerido.precio))}>
                  Usar {solesTaller(sugerido.precio)}
                </button>
              )}
              {sugerido.falta === "costo" && <p className="text-sm text-secundario">Todavía no se puede sugerir: la orden no tiene costo.</p>}
              {pares.length > 0 && (
                <Pares>
                  {pares.map((p) => (
                    <ParDato key={p.clave} rotulo={p.nombre}>
                      {p.valor}
                    </ParDato>
                  ))}
                </Pares>
              )}
            </CampoGuiado>
          </div>

          {preguntaMes && (
            <CampoGuiado id="mes" guia={guia}>
              <CampoTexto
                etiqueta={guia.etiqueta("mes", "¿Cuántas prendas cose el Taller en un mes normal?")}
                inputMode="numeric"
                value={mes}
                onChange={(e) => setMes(e.target.value)}
                pie={problemaMes ?? "Se pregunta una vez."}
                tono={problemaMes ? "error" : undefined}
                disabled={cargando}
              />
            </CampoGuiado>
          )}

          {conMotivo && ctx.vigente && (
            <CampoGuiado id="motivo" guia={guia}>
              <CampoTexto
                etiqueta={guia.etiqueta("motivo", `Antes: ${solesTaller(ctx.vigente.precio)}. ¿Por qué cambia?`)}
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                placeholder={ejemploDeMotivo(ctx.vigente.precio, precioEscrito)}
                maxLength={MAX_MOTIVO_CAMBIO}
                pie={intentado && problemaMotivo ? problemaMotivo : undefined}
                tono={intentado && problemaMotivo ? "error" : undefined}
                disabled={cargando}
              />
            </CampoGuiado>
          )}

          <div data-guia="prod-orden-precio.cierre" className="space-y-3">
            <CampoGuiado id="quien" guia={guia}>
              <ComboResponsable control={responsable} deshabilitado={cargando} compacto />
            </CampoGuiado>
            <PieGuia guia={guia} listo="Todo listo para guardar el precio." conFrase />
          </div>

          <div className="pie-hoja-fijo">
            <div className="pie-acciones border-t border-sand pt-3">
              {/* Mientras guarda no se sale: «Salir sin guardar» decía que se perdía y la base igual lo guardaba (/chaos 2026-12-10). */}
              <Boton type="button" onClick={() => avisoSalida.pedirAccion(cerrar)} disabled={cargando}>
                Ahora no
              </Boton>
              <Boton type="submit" peso="primario" cargando={cargando} textoCargando="Guardando…" confirma={guia} title={guia.frase ?? responsable.motivo ?? undefined} className={guia.claseConfirmar}>
                Guardar precio
              </Boton>
            </div>
          </div>
        </form>
      )}
      {avisoSalida.aviso}
    </Modal>
  );
}

function leerContexto(produccionId: string) {
  return createClient().rpc(RPC_PRECIO_TALLER_CONTEXTO as never, { p_produccion_id: produccionId } as never) as unknown as PromiseLike<{ data: unknown; error: { message: string } | null }>;
}
