"use client";

import { createContext, Fragment, useContext, useEffect, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Aviso } from "@/components/ui/Aviso";
import { UserRound } from "lucide-react";
import { Boton, Desplegable } from "@/components/ui/campos";
import { cookiePorOtra, leerValorPorOtra, personaPerdida, primerNombreDe, valorPorOtra } from "@/lib/por-otra-persona-reglas";
import type { ModoPorOtra } from "@/lib/por-otra-persona";
import type { Persona } from "@/lib/propietarios-reglas";

// «Anotar por otra persona» (ADR-0741): un Propietario mira las compras de alguien y lo que guarda queda a nombre de esa persona, con
// constancia de quién lo tecleó. La persona viaja en el contexto de la página, no se lee de la cookie al guardar: lo que dice el aviso de
// arriba es exactamente lo que se manda, aunque en otra pestaña se haya elegido a otra.
//
// La cookie es de todo el navegador y dura dos horas; la pestaña recuerda además por quién estaba anotando. Si la página vuelve con otra
// persona (o con ninguna), no se muestra nada que guardar hasta que quien anota diga qué hacer: nunca se pasa a lo propio en silencio.

const CLAVE_PESTANA = "cayla:por-otra";
/** El valor de «lo mío» en la lista de personas: ninguna persona lo usa. */
const MIAS = "mias";
// En el teléfono, los botones bajan debajo del texto: a su derecha lo dejaban en una letra por renglón (la pieza `Aviso` no cambia).
const BOTONES_ABAJO =
  "max-sm:grid-cols-[auto_minmax(0,1fr)] max-sm:[&>.aviso-linea-acc]:col-start-2 max-sm:[&>.aviso-linea-acc]:row-auto max-sm:[&>.aviso-linea-acc]:justify-self-start max-sm:[&>.aviso-linea-acc]:mt-1.5";
const oyentes = new Set<() => void>();

function suscribir(alCambiar: () => void) {
  oyentes.add(alCambiar);
  return () => {
    oyentes.delete(alCambiar);
  };
}

function leerPestana(yo: string | null): string | null {
  try {
    return leerValorPorOtra(window.sessionStorage.getItem(CLAVE_PESTANA), yo);
  } catch {
    return null; // relleno-a-proposito: sin almacenamiento de la pestaña no hay aviso de «dejaste de anotar»; el modo sigue a la vista
  }
}

function guardarPestana(yo: string, personaId: string | null) {
  try {
    if (personaId) window.sessionStorage.setItem(CLAVE_PESTANA, valorPorOtra(yo, personaId));
    else window.sessionStorage.removeItem(CLAVE_PESTANA);
  } catch {
    // relleno-a-proposito: sin almacenamiento de la pestaña no hay aviso de «dejaste de anotar»; el modo sigue a la vista
  }
  oyentes.forEach((avisar) => avisar());
}

type Contexto = { elegida: Persona | null; anotadas: Record<string, string>; elegir: (personaId: string | null) => void; cambiando: boolean };

const PorOtraContexto = createContext<Contexto>({ elegida: null, anotadas: {}, elegir: () => {}, cambiando: false });

/** La persona por la que se está anotando; `null` = las compras propias (y en cualquier pantalla fuera de Mis compras). */
export function usePorOtra(): Persona | null {
  return useContext(PorOtraContexto).elegida;
}

/** Quién anotó una fila en lugar de su dueña; `null` si la anotó ella. */
export function useAnotadoPor(filaId: string): string | null {
  return useContext(PorOtraContexto).anotadas[filaId] ?? null;
}

/** Envuelve una página de Mis compras: el aviso fijo de por quién se anota, la persona para todo lo que guarda dentro y quién anotó qué. */
export function EnModoPorOtra({ modo, anotadas = {}, children }: { modo: ModoPorOtra; anotadas?: Record<string, string>; children: ReactNode }) {
  const { yo, candidatos, elegida } = modo;
  const router = useRouter();
  const [cambiando, empezar] = useTransition();
  const [resolviendo, setResolviendo] = useState(false);
  const id = elegida?.personaId ?? null;
  const recordada = useSyncExternalStore(suscribir, () => leerPestana(yo), () => null);
  const perdida = personaPerdida(recordada, id);

  const cambiarA = (personaId: string | null, desdeElAviso: boolean) => {
    setResolviendo(desdeElAviso);
    if (yo) {
      document.cookie = cookiePorOtra(yo, personaId);
      guardarPestana(yo, personaId);
    }
    empezar(() => router.refresh());
  };

  // Mientras se usa, no caduca a media tarea: cada pantalla que se abre vuelve a contar las dos horas. Si no cuadra con lo que la
  // pestaña recordaba, no se pisa: lo decide quien anota.
  useEffect(() => {
    if (!yo || !id) return;
    const antes = leerPestana(yo);
    if (antes && antes !== id) return;
    document.cookie = cookiePorOtra(yo, id);
    if (antes !== id) guardarPestana(yo, id);
  }, [yo, id]);

  // Mientras se cambia de persona desde el selector, la pestaña y la página difieren un instante: ahí no se avisa.
  if (perdida && (!cambiando || resolviendo)) {
    const era = candidatos?.find((c) => c.personaId === perdida) ?? null;
    return (
      <Aviso
        tono="atencion"
        className={BOTONES_ABAJO}
        titulo={era ? `Dejaste de anotar por ${primerNombreDe(era.nombre)}` : "Dejaste de anotar por otra persona"}
        accion={
          <span className="flex flex-wrap justify-end gap-2 max-sm:justify-start">
            {era && (
              <Boton type="button" cargando={cambiando} textoCargando="Volviendo…" onClick={() => cambiarA(perdida, true)}>
                Volver a {primerNombreDe(era.nombre)}
              </Boton>
            )}
            <Boton type="button" peso="fantasma" onClick={() => cambiarA(null, false)}>
              Seguir con lo mío
            </Boton>
          </span>
        }
      >
        Pasó el tiempo o cambió en otra pestaña.
      </Aviso>
    );
  }

  return (
    <PorOtraContexto.Provider value={{ elegida, anotadas, elegir: (v) => cambiarA(v, false), cambiando }}>
      {elegida && (
        <Aviso
          tono="atencion"
          titulo={`Anotando por ${primerNombreDe(elegida.nombre)}`}
          accion={
            <Boton type="button" peso="fantasma" cargando={cambiando} textoCargando="Saliendo…" onClick={() => cambiarA(null, false)}>
              Salir
            </Boton>
          }
        >
          Entra en su plata, con tu nombre.
        </Aviso>
      )}
      {/* Al cambiar de persona, todo se monta de nuevo: ningún campo a medio llenar pasa de una a otra. */}
      <Fragment key={id ?? "mias"}>{children}</Fragment>
    </PorOtraContexto.Provider>
  );
}

/** De quién son las compras que se miran: la píldora de la cabecera, con su inicial. Solo la ve un Propietario (`candidatos` llega en `null` para los demás). */
export function VerDeOtra({ candidatos, elegida }: { candidatos: Persona[] | null; elegida: Persona | null }) {
  const { elegir } = useContext(PorOtraContexto);
  if (!candidatos || candidatos.length === 0) return null;
  return (
    <span className="mcs-quien" title={elegida ? `Compra ${elegida.nombre}` : "Ver las compras de otra persona"}>
      <i aria-hidden>{elegida ? primerNombreDe(elegida.nombre).charAt(0) : <UserRound className="h-4 w-4" />}</i>
      <Desplegable
        key={elegida?.personaId ?? "mias"}
        valor={elegida?.personaId ?? MIAS}
        onValor={(v) => elegir(v === MIAS ? null : v)}
        opciones={[{ valor: MIAS, texto: "Mis compras", corto: "Lo mío" }, ...candidatos.map((c) => ({ valor: c.personaId, texto: c.nombre, corto: primerNombreDe(c.nombre) }))]}
        etiquetaAccesible="Ver las compras de otra persona"
        forma="pildora"
        alineacion="derecha"
        conBuscador
      />
    </span>
  );
}
