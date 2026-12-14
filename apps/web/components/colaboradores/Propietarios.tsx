"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { AvatarPersona } from "@/components/ui/AvatarPersona";
import { Aviso } from "@/components/ui/Aviso";
import { Boton } from "@/components/ui/campos";
import { ComboBuscable } from "@/components/ui/ComboBuscable";
import { TituloSeccion } from "@/components/ui/TituloSeccion";
import { firmar, type Firma } from "@/lib/responsable-reglas";
import type { Persona, Propietarios as DatosPropietarios } from "@/lib/propietarios-reglas";
import type { ResultadoAccion } from "@/lib/colaboradores-acciones";

type Ejecutar = (
  idOcupado: string | null,
  verbo: string,
  llamada: (firma: Firma | null) => Promise<ResultadoAccion>,
  exito: string,
  opciones?: { detalle?: string; deshacer?: () => void },
) => Promise<boolean>;

/**
 * Colaboradores ▸ Roles y accesos ▸ Propietarios (ADR-0741): quién puede anotar compras, gastos y plata por otra persona. Solo se
 * dibuja para un Propietario (la base devuelve `null` al resto y rechaza cualquier cambio). Guarda con el responsable de la pantalla
 * (`ejecutar`), y quitar se deshace desde el aviso.
 */
export function Propietarios({ datos, falla, ejecutar, ocupadoId }: { datos: DatosPropietarios | null; falla: boolean; ejecutar: Ejecutar; ocupadoId: string | null }) {
  const [elegido, setElegido] = useState("");
  if (falla) return <Aviso tono="error">No se pudo leer la lista de Propietarios. Lo demás de esta pantalla sí está al día.</Aviso>;
  if (!datos) return null;

  const cambiar = (funcion: "agregar_propietario" | "quitar_propietario", personaId: string) => (firma: Firma | null) =>
    firmar(createClient().rpc(funcion as never, { p_persona_id: personaId } as never), firma) as unknown as Promise<ResultadoAccion>;

  const agregar = (p: Persona) => ejecutar(p.personaId, "agregar el Propietario", cambiar("agregar_propietario", p.personaId), `${p.nombre} ya es Propietario`);
  const quitar = (p: Persona) =>
    ejecutar(p.personaId, "quitar el Propietario", cambiar("quitar_propietario", p.personaId), `${p.nombre} ya no es Propietario`, {
      deshacer: () => void agregar(p),
    });

  const unico = datos.propietarios.length === 1;
  const candidato = datos.candidatos.find((c) => c.personaId === elegido);

  return (
    <section aria-label="Propietarios" className="vd-placa flex flex-col gap-4 rounded-tarjeta p-5">
      <TituloSeccion cuenta={datos.propietarios.length} ayuda="Pueden anotar compras, gastos y plata por cualquier persona. Todo queda con su nombre.">
        Propietarios
      </TituloSeccion>
      <ul className="flex flex-col divide-y divide-sand">
        {datos.propietarios.map((p) => (
          <li key={p.personaId} className="flex items-center gap-3 py-2.5">
            <AvatarPersona personaId={p.personaId} nombre={p.nombre} tamano={32} />
            <span className="min-w-0 flex-1 text-base text-tinta">
              {p.nombre}
              {p.personaId === datos.yo && <span className="text-secundario"> (tú)</span>}
            </span>
            {unico ? (
              <span className="text-sm text-secundario">Tiene que quedar uno</span>
            ) : (
              <Boton peso="peligro" cargando={ocupadoId === p.personaId} textoCargando="Quitando…" onClick={() => void quitar(p)}>
                Quitar
              </Boton>
            )}
          </li>
        ))}
      </ul>
      {datos.candidatos.length > 0 && (
        <div className="flex flex-wrap items-end gap-2.5">
          <div className="min-w-56 flex-1">
            <ComboBuscable
              valor={elegido}
              onValor={setElegido}
              opciones={datos.candidatos.map((c) => ({ valor: c.personaId, texto: c.nombre }))}
              marcador="Sumar un Líder"
              etiquetaAccesible="Líder que va a ser Propietario"
            />
          </div>
          {/* Aparece al elegir: un «Agregar» apagado no dice qué le falta, y el combo ya lo dice. */}
          {candidato && (
            <Boton
              peso="fantasma"
              cargando={ocupadoId === candidato.personaId}
              textoCargando="Agregando…"
              onClick={() => void agregar(candidato).then((bien) => bien && setElegido(""))}
            >
              Agregar
            </Boton>
          )}
        </div>
      )}
    </section>
  );
}
