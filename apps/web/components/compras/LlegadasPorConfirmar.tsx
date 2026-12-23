"use client";

import { useRef, useState, type RefObject } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { Aviso } from "@/components/ui/Aviso";
import { avisar } from "@/components/ui/Avisos";
import { Boton, Campo } from "@/components/ui/campos";
import { ComboBuscable } from "@/components/ui/ComboBuscable";
import { enterNoGuarda } from "@/components/ui/enterNoGuarda";
import { ComboResponsable } from "@/components/ComboResponsable";
import { CampoGuiado, PieGuia } from "@/components/guia-de-foco/CampoGuiado";
import { useGuiaCampos } from "@/components/guia-de-foco/useGuiaCampos";
import { useResponsable } from "@/lib/useResponsable";
import { mensajeAlGuardar } from "@/lib/recepcion-conteo-reglas";
import { decirDeQuienLlego } from "@/lib/llegadas-por-confirmar-acciones";
import { camposDeLaHoja, claveDeLlegada, comoSeLlaman, dondeLlego, queLlego, tituloDelAviso, type LlegadaPorConfirmar } from "@/lib/llegadas-por-confirmar-reglas";

// Lo que llegó sin aviso y se cerró sin saber de quién era (ADR-0752; ficha: docs/milimetro/llegadas-por-confirmar.md). La tienda no espera a Compras para
// cerrar: las prendas ya están en el stock, en el lote «Por confirmar», y aquí se dice de quién son. Se puede completar una y dejar las demás.

type Proveedor = { id: string; nombre: string };

export function LlegadasPorConfirmar({ llegadas, proveedores }: { llegadas: readonly LlegadaPorConfirmar[]; proveedores: readonly Proveedor[] }) {
  const [abierta, setAbierta] = useState(false);
  const origen = useRef<HTMLElement | null>(null);
  return (
    <>
      {llegadas.length > 0 && (
        <Aviso
          tono="atencion"
          guia="todas.por-confirmar"
          titulo={tituloDelAviso(llegadas)}
          accion={
            <Boton
              type="button"
              peso="fantasma"
              onClick={(e) => {
                origen.current = e.currentTarget;
                setAbierta(true);
              }}
            >
              Completar
            </Boton>
          }
        />
      )}
      {abierta && <HojaDeLlegadas llegadas={llegadas} proveedores={proveedores} onClose={() => setAbierta(false)} volverA={origen} />}
    </>
  );
}

function HojaDeLlegadas({ llegadas, proveedores, onClose, volverA }: { llegadas: readonly LlegadaPorConfirmar[]; proveedores: readonly Proveedor[]; onClose: () => void; volverA: RefObject<HTMLElement | null> }) {
  const router = useRouter();
  const responsable = useResponsable();
  const [elegido, setElegido] = useState<Readonly<Record<string, string>>>({});
  // Lo que ya se guardó sale de la lista en el acto, aunque la página todavía no se haya vuelto a leer.
  const [listas, setListas] = useState<ReadonlySet<string>>(new Set());
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<{ clave: string; que: string; texto: string } | null>(null);
  const enVuelo = useRef(false);

  const quedan = llegadas.filter((l) => !listas.has(claveDeLlegada(l)));
  const porGuardar = quedan.filter((l) => elegido[claveDeLlegada(l)]);
  const guia = useGuiaCampos(camposDeLaHoja({ elegidas: porGuardar.length, responsable: responsable.listo, motivo: responsable.motivo }));

  async function guardar() {
    if (guardando || enVuelo.current || !guia.puedeConfirmar) return;
    enVuelo.current = true;
    setGuardando(true);
    setError(null);
    const firma = responsable.firma();
    let prendas = 0;
    try {
      // De a una: cada una es su propia operación en la base, y si la segunda falla la primera ya quedó bien.
      for (const l of porGuardar) {
        const clave = claveDeLlegada(l);
        const { error: e } = await decirDeQuienLlego(l, elegido[clave], firma);
        if (e) {
          responsable.despues(e);
          setError({ clave, que: queLlego(l), texto: mensajeAlGuardar(e, "guardar de quién llegó") });
          if (prendas > 0) router.refresh();
          return;
        }
        prendas += l.prendas;
        setListas((s) => new Set([...s, clave]));
      }
      responsable.despues(null);
      avisar.exito(prendas === 1 ? "1 prenda ya tiene su proveedor" : `${prendas.toLocaleString("es-PE")} prendas ya tienen su proveedor`);
      router.refresh();
      onClose();
    } finally {
      enVuelo.current = false;
      setGuardando(false);
    }
  }

  return (
    <Modal titulo="De quién llegaron" subtitulo="Ya están en el stock: ni el stock ni el costo cambian." tamano="mediana" focoEnLaHoja bloqueado={guardando} onClose={onClose} alCerrarEnfocar={volverA}>
      {(cerrar) => (
        <form
          noValidate
          onKeyDown={enterNoGuarda}
          onSubmit={(e) => {
            e.preventDefault();
            void guardar();
          }}
          className="space-y-5"
        >
          <CampoGuiado id="llegadas" guia={guia}>
            <ul className="divide-y divide-sand">
              {quedan.map((l) => {
                const clave = claveDeLlegada(l);
                const id = `llegada-${clave}`;
                return (
                  <li key={clave} className="flex flex-col gap-3 py-4 first:pt-0 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <p className="font-medium text-tinta">{queLlego(l)}</p>
                      <p className="text-sm text-secundario">{comoSeLlaman(l)}</p>
                      <p className="text-sm text-secundario">{dondeLlego(l)}</p>
                    </div>
                    <div className="w-full shrink-0 sm:w-72">
                      <Campo etiqueta="Proveedor" htmlFor={id} sinPie>
                        <fieldset disabled={guardando} className="contents">
                          <ComboBuscable
                            id={id}
                            etiquetaAccesible={`Proveedor de ${queLlego(l)}, ${dondeLlego(l)}`}
                            valor={elegido[clave] ?? ""}
                            onValor={(v) => setElegido((s) => ({ ...s, [clave]: v }))}
                            opciones={proveedores.map((p) => ({ valor: p.id, texto: p.nombre }))}
                            marcador="Busca el proveedor"
                          />
                        </fieldset>
                      </Campo>
                    </div>
                  </li>
                );
              })}
            </ul>
          </CampoGuiado>
          <p className="text-sm text-secundario">
            ¿No está en la lista?{" "}
            <Link href="/compras/proveedores" className="btn-cayla btn-enlace">
              Agrégalo en Proveedores
            </Link>
          </p>
          <CampoGuiado id="llegadas-quien" guia={guia}>
            <p className="mb-1.5 text-sm font-semibold text-tinta">{guia.etiqueta("llegadas-quien", "Quién lo dice")}</p>
            <ComboResponsable control={responsable} compacto deshabilitado={guardando} />
          </CampoGuiado>
          {error && (
            <Aviso tono="error" titulo={`No se guardó: ${error.que}`}>
              {error.texto}
            </Aviso>
          )}
          <PieGuia guia={guia} listo="Todo listo para guardar." />
          <div className="pie-hoja-fijo pie-acciones">
            <Boton type="button" peso="fantasma" onClick={cerrar} disabled={guardando}>
              Cancelar
            </Boton>
            <Boton type="submit" peso="primario" cargando={guardando} textoCargando="Guardando…" confirma={guia} title={guia.frase ?? undefined} className={guia.claseConfirmar}>
              Guardar
            </Boton>
          </div>
        </form>
      )}
    </Modal>
  );
}
