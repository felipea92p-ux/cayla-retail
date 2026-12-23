import { describe, expect, it } from "vitest";
import { leerDiario } from "./diario-entero";
import { ORDEN_DIARIO } from "./resultados-reglas";

// El libro diario en una lectura (ADR-0761): la web pide `fn_diario_entero` y, si la base todavía no la tiene, lee `fn_diario` por páginas
// como antes. Aquí se prueba esa decisión con un cliente de mentira; que la puerta devuelve las mismas filas que `fn_diario` lo prueba la
// base (`scripts/pruebas/diario_en_una_lectura.mjs`).

type Respuesta = { data: unknown; error: { message: string; code?: string } | null };
const ARGUMENTOS = { p_desde: "2026-12-01", p_hasta: "2026-12-22", p_ubicacion_id: null };
const linea = (n: number) => ({ fecha: "2026-12-01", asiento: `venta:${n}`, cuenta: "7011", debe: 0, haber: n });

/** Un cliente que anota cada llamada. `entero` es lo que contesta `fn_diario_entero`; `paginas`, cada página de `fn_diario`. */
function cliente(entero: Respuesta, paginas: Respuesta[] = []) {
  const llamadas: { nombre: string; argumentos: unknown; orden: string[]; rango: [number, number] | null }[] = [];
  let pagina = 0;
  const rpc = (nombre: string, argumentos: unknown) => {
    const llamada = { nombre, argumentos, orden: [] as string[], rango: null as [number, number] | null };
    llamadas.push(llamada);
    const constructor = {
      order(columna: string) {
        llamada.orden.push(columna);
        return constructor;
      },
      range(desde: number, hasta: number) {
        llamada.rango = [desde, hasta];
        return Promise.resolve(paginas[pagina++] ?? { data: [], error: null });
      },
      then(resolver: (r: Respuesta) => unknown) {
        return Promise.resolve(entero).then(resolver);
      },
    };
    return constructor;
  };
  return { supabase: { rpc } as never, llamadas };
}

describe("leerDiario", () => {
  it("pide el diario UNA vez, con los argumentos de fn_diario, y devuelve sus filas tal cual", async () => {
    const filas = [linea(1), linea(2), linea(3)];
    const { supabase, llamadas } = cliente({ data: filas, error: null });
    const r = await leerDiario(supabase, ARGUMENTOS);
    expect(r).toEqual({ data: filas, error: null });
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0]).toMatchObject({ nombre: "fn_diario_entero", argumentos: ARGUMENTOS, rango: null });
  });

  it("pasa de 1.000 líneas sin paginar: es un solo valor, PostgREST no lo corta", async () => {
    const filas = Array.from({ length: 5400 }, (_, i) => linea(i));
    const { supabase, llamadas } = cliente({ data: filas, error: null });
    const r = await leerDiario(supabase, ARGUMENTOS);
    expect(r.data).toHaveLength(5400);
    expect(llamadas).toHaveLength(1);
  });

  it("un rango sin líneas es un diario vacío, no un error", async () => {
    const { supabase } = cliente({ data: [], error: null });
    expect(await leerDiario(supabase, ARGUMENTOS)).toEqual({ data: [], error: null });
  });

  it.each(["PGRST202", "42883"])("si la base todavía no tiene la puerta (%s), lee fn_diario por páginas con el orden de siempre", async (code) => {
    const { supabase, llamadas } = cliente({ data: null, error: { message: "no existe", code } }, [{ data: [linea(1), linea(2)], error: null }]);
    const r = await leerDiario(supabase, ARGUMENTOS);
    expect(r).toEqual({ data: [linea(1), linea(2)], error: null });
    const porPaginas = llamadas.filter((l) => l.nombre === "fn_diario");
    for (const p of porPaginas) expect(p).toMatchObject({ argumentos: ARGUMENTOS, orden: [...ORDEN_DIARIO] });
    // De a tres desde el inicio (LECTURA_GRANDE, ADR-0766): un mes ya se sabe que pasa de 1.000 líneas.
    expect(porPaginas.map((p) => p.rango)).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });

  it("otro error (sin permiso, tope de tiempo) se devuelve tal cual y NO se reintenta por páginas", async () => {
    const error = { message: "No puedes ver los números de esa ubicación.", code: "42501" };
    const { supabase, llamadas } = cliente({ data: null, error });
    expect(await leerDiario(supabase, ARGUMENTOS)).toEqual({ data: null, error });
    expect(llamadas.map((l) => l.nombre)).toEqual(["fn_diario_entero"]);
  });

  it("una respuesta que no es un arreglo de filas es una falla, nunca una lista a medias", async () => {
    for (const data of [null, undefined, { fecha: "2026-12-01" }, "[]", [linea(1), null], [[1, 2]], [1, 2]]) {
      const { supabase } = cliente({ data, error: null });
      const r = await leerDiario(supabase, ARGUMENTOS);
      expect(r.data).toBeNull();
      expect(r.error?.message).toMatch(/forma que no se esperaba/);
    }
  });
});
