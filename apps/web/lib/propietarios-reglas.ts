// Propietarios (ADR-0741): quién puede anotar compras, gastos y plata por otra persona. Lógica pura; la base decide de verdad
// (`retail.fn_es_propietario`), esto solo lee lo que ella manda para dibujarlo.

export type Persona = { personaId: string; nombre: string };
export type Propietarios = {
  /** La persona de la cuenta que mira (para decir «tú»). */
  yo: string;
  propietarios: Persona[];
  /** Líderes activos que todavía no son Propietarios. */
  candidatos: Persona[];
};

const esTexto = (v: unknown): v is string => typeof v === "string" && v !== "";

function leerPersonas(v: unknown): Persona[] | null {
  if (!Array.isArray(v)) return null;
  const salida: Persona[] = [];
  for (const x of v) {
    const f = x as { persona_id?: unknown; nombre?: unknown } | null;
    if (!f || !esTexto(f.persona_id) || !esTexto(f.nombre)) return null;
    salida.push({ personaId: f.persona_id, nombre: f.nombre });
  }
  return salida;
}

/** Lo que devuelve `fn_propietarios`. `null` si no tiene la forma esperada (nunca una lista a medias). */
export function leerPropietarios(v: unknown): Propietarios | null {
  const f = v as { yo?: unknown; propietarios?: unknown; candidatos?: unknown } | null;
  if (!f || !esTexto(f.yo)) return null;
  const propietarios = leerPersonas(f.propietarios);
  const candidatos = leerPersonas(f.candidatos);
  return propietarios && candidatos ? { yo: f.yo, propietarios, candidatos } : null;
}
