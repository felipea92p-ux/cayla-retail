"use client";

import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import { useCantidadEscrita } from "@/components/alta-producto/useCantidadEscrita";
import { CampoGuiado } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { Aviso } from "@/components/ui/Aviso";
import { Boton } from "@/components/ui/campos";
import { enterNoGuarda } from "@/components/ui/enterNoGuarda";
import { Modal } from "@/components/ui/Modal";
import { reglaDeEntero } from "@/lib/cantidad-escrita-reglas";
import { gruposDeCategorias } from "@/lib/recepcion-cual-es-reglas";
import { TOPES_CONTEO } from "@/lib/recepcion-conteo-reglas";
import { CampoDeLista, dibujoDe } from "./CampoDeLista";

const MAX_CONTADAS = TOPES_CONTEO.contadas;
const CUANTAS_LLEGARON = reglaDeEntero(String(MAX_CONTADAS).length);
type Categoria = { id: string; nombre: string; prefijo: string | null; familia: string | null };

/**
 * «Contar sin decir cuál» (ADR-0781): hay mucho y no da el tiempo. Se dice qué son y cuántas, y la fila queda «Por terminar». En una fila que ya existe solo se
 * escribe cuántas llegaron.
 */
export function SinDecirCual({
  fija,
  inicial,
  minimo,
  cuantas,
  categorias,
  uso,
  proveedores,
  onGuardar,
  onCerrar,
}: {
  /** La categoría de la fila: no se pregunta. */
  fija: Categoria | null;
  inicial: string;
  /** Lo que ya entró al stock no se descuenta. */
  minimo: number;
  cuantas: number;
  categorias: readonly Categoria[];
  uso: Readonly<Record<string, number>>;
  /** Con guía de dos o más, de cuál es. Con uno solo, vacío. */
  proveedores: readonly { id: string; nombre: string }[];
  /** Devuelve qué pasó si no se pudo. */
  onGuardar: (x: { categoriaId: string; proveedorId: string | null; cantidad: number }) => Promise<string | null>;
  onCerrar: () => void;
}) {
  const [categoriaId, setCategoriaId] = useState(fija?.id ?? inicial);
  const [proveedorId, setProveedorId] = useState("");
  const [texto, setTexto] = useState(String(Math.max(cuantas, minimo, 1)));
  const escrita = useCantidadEscrita(CUANTAS_LLEGARON);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const categoria = fija ?? categorias.find((c) => c.id === categoriaId) ?? null;
  const n = Math.max(0, Number(texto) || 0);
  const pideProveedor = !fija && proveedores.length > 1;
  const guia = useGuiaCampos([
    ...(fija ? [] : [{ id: "sin-cual-categoria", nombre: "Qué son", requerido: true, hecho: categoria !== null, pendiente: "Elige qué son." }]),
    ...(pideProveedor ? [{ id: "sin-cual-proveedor", nombre: "De qué proveedor", requerido: true, hecho: proveedorId !== "", pendiente: "Elige de qué proveedor son." }] : []),
    { id: "sin-cual-cuantas", nombre: "Cuántas", requerido: true, hecho: n >= Math.max(1, minimo), pendiente: minimo > 1 ? `Ya entraron ${minimo}: escribe ese número o más.` : "Escribe cuántas llegaron." },
  ]);
  const poner = (x: number) => {
    escrita.olvidar();
    setTexto(String(Math.min(MAX_CONTADAS, Math.max(minimo, 1, x))));
  };

  async function guardar(cerrar: () => void) {
    if (guardando) return;
    if (escrita.frenar()) return;
    if (!guia.puedeConfirmar) return void guia.revisar();
    setGuardando(true);
    setError(null);
    const fallo = await onGuardar({ categoriaId: categoria?.id ?? "", proveedorId: proveedorId || null, cantidad: n });
    setGuardando(false);
    if (fallo) setError(fallo);
    else cerrar();
  }

  return (
    <Modal titulo={fija ? "¿Cuántas llegaron?" : "Contar sin decir cuál"} subtitulo="Queda por terminar en este envío" tamano="mediana" bloqueado={guardando} onClose={onCerrar} focoEnLaHoja>
      {(cerrar) => (
        <form
          noValidate
          onKeyDown={enterNoGuarda}
          onSubmit={(e) => {
            e.preventDefault();
            void guardar(cerrar);
          }}
          className="rq-hoja"
        >
          {!fija && (
            <CampoGuiado id="sin-cual-categoria" guia={guia} titulo="¿Qué son?">
              <CampoDeLista
                etiqueta="¿Qué son?"
                titulo="Qué son"
                valor={categoriaId}
                texto={categoria?.nombre ?? ""}
                marcador="Elige la categoría"
                grupos={gruposDeCategorias(categorias, uso)}
                icono={categoria ? dibujoDe(categoria) : undefined}
                iconoDe={(id) => dibujoDe(categorias.find((c) => c.id === id))}
                onElegir={setCategoriaId}
              />
            </CampoGuiado>
          )}
          {pideProveedor && (
            <CampoGuiado id="sin-cual-proveedor" guia={guia} titulo="¿De qué proveedor?">
              <CampoDeLista
                etiqueta="¿De qué proveedor?"
                titulo="De qué proveedor"
                valor={proveedorId}
                texto={proveedores.find((p) => p.id === proveedorId)?.nombre ?? ""}
                marcador="Elige el proveedor"
                grupos={[{ titulo: "", opciones: proveedores.map((p) => ({ valor: p.id, texto: p.nombre })) }]}
                onElegir={setProveedorId}
              />
            </CampoGuiado>
          )}
          <CampoGuiado id="sin-cual-cuantas" guia={guia}>
            <div className="rq-cuantos">
              <button type="button" aria-label="Quitar 1" disabled={n <= Math.max(1, minimo)} onClick={() => poner(n - 1)}>
                <Minus aria-hidden className="h-4 w-4" />
              </button>
              <input // unificar-fijo: la cifra grande que se escribe a mano, como el contador de Recibir (ADR-0781)
                aria-label="Cuántas llegaron"
                size={Math.max(2, (escrita.texto("cuantas") ?? texto).length)}
                {...escrita.campo("cuantas", texto, setTexto)}
              />
              <button type="button" aria-label="Sumar 1" disabled={n >= MAX_CONTADAS} onClick={() => poner(n + 1)}>
                <Plus aria-hidden className="h-4 w-4" />
              </button>
            </div>
          </CampoGuiado>
          {escrita.problema && (
            <Aviso tono="error" chico>
              {escrita.problema}
            </Aviso>
          )}
          {error && <Aviso tono="error">{error}</Aviso>}
          <div className="pie-acciones pie-hoja-fijo pt-1">
            <Boton type="button" peso="fantasma" disabled={guardando} onClick={cerrar}>
              Cancelar
            </Boton>
            <Boton type="submit" peso="primario" cargando={guardando} textoCargando="Guardando…" confirma={guia}>
              {categoria ? "Guardar" : "Elige qué son"}
            </Boton>
          </div>
        </form>
      )}
    </Modal>
  );
}
