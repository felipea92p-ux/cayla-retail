"use client";

import { useState, type KeyboardEvent } from "react";
import { Punto } from "@/components/alta-producto/Punto";
import { CampoGuiado } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { Boton } from "@/components/ui/campos";
import { enterNoGuarda } from "@/components/ui/enterNoGuarda";
import { Modal } from "@/components/ui/Modal";
import { SegmentoDeslizante } from "@/components/ui/SegmentoDeslizante";
import { fraseDelPrecioDeHoy } from "@/lib/costo-y-precio-al-recibir";
import { costoComoTexto, type PrecioEditado } from "@/lib/recepcion-conteo-reglas";
import {
  cambiaAlgunPrecio,
  casillasPorLlenar,
  conCostoEnFilas,
  guardarDistinto,
  hoyDeLaFila,
  preciosDistintos,
  problemaDeCasilla,
  valorDeFila,
  type AlcanceDePrecio,
  type Distinto,
  type FilaDistinta,
  type ModoDistinto,
  type ValorDeFila,
} from "@/lib/recepcion-distinto-reglas";

// «Distinto por color o talla» (ADR-0781): el costo y el precio de cada color, o de cada talla, cuando no todas valen igual. Solo escribe: lo que se guarda en
// la base sale al tocar «Llevar al stock», con lo demás (`useLlevarAlStock`). Medidas: app/estilos/vidrio/recibir-prenda.css.

const TITULO: Record<keyof ValorDeFila, string> = { costo: "Costo", precio: "Precio de venta" };
const soles = (n: number) => `S/\u00a0${n.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function DistintoPor({
  nombre,
  filas,
  inicial,
  puesto,
  ultimoCosto,
  hoy,
  alcance,
  sede,
  soloSede,
  onGuardar,
  onQuitar,
  onCerrar,
}: {
  nombre: string;
  filas: Readonly<Record<ModoDistinto, readonly FilaDistinta[]>>;
  inicial: Distinto;
  /** Ya había costos o precios distintos: se puede volver a uno solo. */
  puesto: boolean;
  /** Lo que costó antes, para decirlo y ponerlo de un toque. `null`: nadie lo sabe. */
  ultimoCosto: { frase: string; monto: number } | null;
  hoy: PrecioEditado | undefined;
  alcance: AlcanceDePrecio;
  sede: string;
  soloSede: boolean;
  onGuardar: (d: Distinto, alcance: AlcanceDePrecio) => void;
  onQuitar: () => void;
  onCerrar: () => void;
}) {
  const [d, setD] = useState(inicial);
  const [vale, setVale] = useState<AlcanceDePrecio>(soloSede ? "sede" : alcance);
  const deEsto = filas[d.modo];
  const faltan = casillasPorLlenar(deEsto, d);
  // Llegó en un solo color: «Por color» sería una fila, que no es distinta de nada. Con un solo modo no hay qué elegir.
  const modos = (["color", "talla"] as const).filter((m) => filas[m].length > 1 || m === d.modo);
  const porVariante = hoy?.porVariante ?? null;
  const poner = (clave: string, que: keyof ValorDeFila, texto: string) => setD((x) => ({ ...x, valores: { ...x.valores, [clave]: { ...valorDeFila(x, clave), [que]: texto } } }));

  const faltaDe = (f: FilaDistinta): string | null => {
    const v = valorDeFila(d, f.clave);
    for (const que of ["costo", "precio"] as const) {
      const problema = problemaDeCasilla(que, v[que]);
      if (problema) return problema;
    }
    if (v.costo.trim() === "") return v.precio.trim() === "" ? "Escribe su costo y su precio." : "Escribe su costo.";
    return v.precio.trim() === "" ? "Escribe su precio." : null;
  };
  const guia = useGuiaCampos(
    deEsto.map((f) => {
      const falta = faltaDe(f);
      return { id: `distinto-${f.clave}`, nombre: f.nombre, requerido: true, hecho: falta === null, pendiente: falta ?? "" };
    }),
  );

  const fraseHoy = hoy ? fraseDelPrecioDeHoy({ ...hoy, alcance: vale }, sede, soles) : null;
  const hayPrecioDeHoy = deEsto.some((f) => hoyDeLaFila(f, porVariante, vale) !== null);
  const cambia = cambiaAlgunPrecio(preciosDistintos(deEsto, d, []), porVariante, vale);

  /** Enter pasa a la casilla que sigue y, en la última, al botón: se llena sin soltar el teclado. */
  const seguir = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const hoja = e.currentTarget.form;
    const casillas = [...(hoja?.querySelectorAll<HTMLInputElement>("input[data-distinto]") ?? [])];
    (casillas[casillas.indexOf(e.currentTarget) + 1] ?? hoja?.querySelector<HTMLButtonElement>("button[type=submit]"))?.focus();
  };

  return (
    <Modal titulo="Distinto por color o talla" subtitulo={nombre} tamano="mediana" onClose={onCerrar} focoEnLaHoja>
      {(cerrar) => (
        <form
          noValidate
          className="rq-hoja rd-hoja"
          data-guia="recepcion.distinto-hoja"
          onKeyDown={enterNoGuarda}
          onSubmit={(e) => {
            e.preventDefault();
            if (guia.puedeConfirmar) onGuardar(guardarDistinto(deEsto, d), vale);
          }}
        >
          {modos.length > 1 && (
            <SegmentoDeslizante
              forma="modo"
              className="rd-seg"
              etiqueta="Distinto por"
              valor={d.modo}
              onCambio={(modo) => setD((x) => ({ ...x, modo: modo as ModoDistinto }))}
              opciones={modos.map((m) => ({ clave: m, etiqueta: `Por ${m}` }))}
            />
          )}
          <div className="rd-filas">
            <div className="rd-fila rd-cab">
              <span />
              <span>
                <b>{TITULO.costo}</b>
                {ultimoCosto && (
                  <>
                    <small>{ultimoCosto.frase}</small>
                    <button type="button" className="btn-cayla btn-enlace" onClick={() => setD((x) => conCostoEnFilas(x, deEsto.map((f) => f.clave), costoComoTexto(ultimoCosto.monto)))}>
                      Costó igual
                    </button>
                  </>
                )}
              </span>
              <span>
                <b>{TITULO.precio}</b>
                {fraseHoy && (
                  <small>
                    {fraseHoy.antes} {fraseHoy.monto}
                  </small>
                )}
                {hayPrecioDeHoy && (
                  <button
                    type="button"
                    className="btn-cayla btn-enlace"
                    onClick={() =>
                      deEsto.forEach((f) => {
                        const n = hoyDeLaFila(f, porVariante, vale);
                        if (n !== null) poner(f.clave, "precio", costoComoTexto(n));
                      })
                    }
                  >
                    Queda igual
                  </button>
                )}
              </span>
            </div>
            {deEsto.map((f) => {
              const v = valorDeFila(d, f.clave);
              return (
                <CampoGuiado key={f.clave} id={`distinto-${f.clave}`} guia={guia}>
                  <div className="rd-fila">
                    <span className="rd-que">
                      {d.modo === "color" && <Punto hex={f.hex} grande />}
                      <b>{f.nombre}</b>
                    </span>
                    {(["costo", "precio"] as const).map((que) => (
                      <label key={que} className="rm-caja" data-mal={problemaDeCasilla(que, v[que]) ? "" : undefined}>
                        <span aria-hidden>S/</span>
                        <input // unificar-fijo: la caja del dinero de la mesa de Recibir (maqueta aprobada, ADR-0781), la misma del pie de la prenda
                          data-distinto
                          aria-label={`${TITULO[que]} de ${f.nombre}`}
                          inputMode="decimal"
                          autoComplete="off"
                          enterKeyHint="next"
                          value={v[que]}
                          onChange={(e) => poner(f.clave, que, e.target.value)}
                          onKeyDown={seguir}
                        />
                      </label>
                    ))}
                  </div>
                </CampoGuiado>
              );
            })}
          </div>
          {cambia && !soloSede && (
            <div>
              <p className="rd-titulo">El precio nuevo vale en</p>
              <SegmentoDeslizante
                forma="modo"
                className="rd-seg"
                etiqueta="El precio nuevo vale en"
                valor={vale}
                onCambio={(a) => setVale(a as AlcanceDePrecio)}
                opciones={[
                  { clave: "sede", etiqueta: `Solo ${sede}` },
                  { clave: "todas", etiqueta: "Todas las sedes" },
                ]}
              />
            </div>
          )}
          {puesto && (
            <button type="button" className="btn-cayla btn-enlace justify-self-start" onClick={onQuitar}>
              Volver a un solo costo y precio {/* unificar-fijo: junta los valores distintos en uno; no es la vuelta a otra pantalla */}
            </button>
          )}
          <div className="pie-acciones pie-hoja-fijo">
            <Boton type="button" peso="fantasma" onClick={cerrar}>
              Cancelar
            </Boton>
            <Boton type="submit" peso="primario" className="rd-guardar" data-falta={faltan > 0 ? "" : undefined} confirma={guia}>
              {faltan > 0 ? `Falta llenar ${faltan}` : "Guardar"}
            </Boton>
          </div>
        </form>
      )}
    </Modal>
  );
}
