"use client";

import { useEffect, useRef, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { cargarCorrecciones } from "@/lib/corregir-compra-acciones";
import { partesDeCambio, type CorreccionHecha } from "@/lib/corregir-compra-reglas";
import { horaLima } from "@/lib/fechas-lima";
import { cuandoSeAnoto } from "@/lib/mis-compras-mesa-reglas";

// «Corregida una vez», bajo el nombre de la compra (ADR-0782, maqueta docs/maquetas/mis-compras-mesa-2026-12): abre qué cambió, quién y cuándo. Se lee al
// abrir la compra; sin correcciones, o si no se pudo leer, no dibuja nada.
export function QueSeCorrigio({ papelId, compra, hoy }: { papelId: string; /** El nombre de la compra, para el subtítulo de la hoja. */ compra: string; hoy: string }) {
  const [lista, setLista] = useState<CorreccionHecha[]>([]);
  const [abierta, setAbierta] = useState(false);
  const boton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    let vigente = true;
    void cargarCorrecciones(papelId).then((c) => {
      if (vigente) setLista(c);
    });
    return () => {
      vigente = false;
    };
  }, [papelId]);
  if (lista.length === 0) return null;
  return (
    <>
      <button ref={boton} type="button" className="btn-cayla btn-enlace" onClick={() => setAbierta(true)}>
        Corregida {lista.length === 1 ? "una vez" : `${lista.length} veces`}
      </button>
      {abierta && (
        <Modal titulo="Qué se corrigió" subtitulo={compra} onClose={() => setAbierta(false)} variante="hoja" tamano="mediana" conCerrar alCerrarEnfocar={boton}>
          <div className="mch">
            {lista.map((c) => (
              <section key={c.lote}>
                <h3 className="mch-t">
                  {c.quien ?? "Alguien"}
                  <small>{cuandoSeAnoto(c.cuando, hoy, horaLima(c.cuando))}</small>
                </h3>
                <ul className="mch-filas mch-cambios">
                  {c.cambios.map((x, i) => {
                    const { dato, cambio } = partesDeCambio(x);
                    return (
                      <li key={i}>
                        <span className="mch-que">
                          <span>{dato.charAt(0).toUpperCase() + dato.slice(1)}</span>
                        </span>
                        <strong>{cambio}</strong>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}
