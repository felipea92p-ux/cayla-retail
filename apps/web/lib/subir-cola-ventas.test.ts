import { describe, expect, it } from "vitest";
import type { ErrorEscritura } from "./error-escritura";
import { subirColaVentas } from "./subir-cola-ventas";
import { paraReintentar, type VentaEncolada } from "./ventas-offline";

const venta = (token: string, rechazo: string | null = null): VentaEncolada => ({
  token,
  ubicacionId: "s",
  creadoEn: "2026-12-29T18:00:00.000Z",
  items: [],
  params: {} as VentaEncolada["params"],
  rechazo,
});

type Respuesta = { data: string | null; error: ErrorEscritura; status?: number };
const ok = (id: string): Respuesta => ({ data: id, error: null, status: 200 });
const no = (message: string, code: string, status: number, hint?: string): Respuesta => ({ data: null, error: { message, code, hint }, status });

/** Una cola en memoria y una base que responde lo que diga `base(token, intento)`. */
function escena(inicial: VentaEncolada[], base: (token: string, intento: number) => Respuesta, sesion: () => boolean = () => true) {
  const cola = new Map(inicial.map((v) => [v.token, v]));
  const enviadas: string[] = [];
  const subidas: string[] = [];
  return {
    cola,
    enviadas,
    subidas,
    pasada: () =>
      subirColaVentas({
        leer: () => [...cola.values()],
        quitar: (v) => void cola.delete(v.token),
        rechazar: (v) => void cola.set(v.token, v),
        haySesion: async () => sesion(),
        registrar: async (v) => {
          enviadas.push(v.token);
          return base(v.token, enviadas.filter((t) => t === v.token).length);
        },
        alSubir: (id) => void subidas.push(id),
      }),
  };
}

describe("subirColaVentas", () => {
  it("sube en orden, saca cada una apenas entra y avisa su id", async () => {
    const e = escena([venta("a"), venta("b")], (t) => ok(`venta-${t}`));
    expect(await e.pasada()).toBe(true);
    expect([e.enviadas, e.subidas, e.cola.size]).toEqual([["a", "b"], ["venta-a", "venta-b"], 0]);
  });

  it("lo que se encola a mitad de la pasada no se pierde", async () => {
    const e = escena([venta("a")], (t) => (e.cola.set("nueva", venta("nueva")), ok(t)));
    await e.pasada();
    expect([...e.cola.keys()]).toEqual(["nueva"]);
  });

  it("sin sesión no manda nada: la venta sigue esperando, sin rechazo, y sube cuando la sesión vuelve", async () => {
    let sesion = false;
    const e = escena([venta("a")], () => ok("v"), () => sesion);
    expect(await e.pasada()).toBe(false);
    expect([e.enviadas, e.cola.get("a")!.rechazo]).toEqual([[], null]);
    sesion = true;
    await e.pasada();
    expect(e.cola.size).toBe(0);
  });

  it.each([
    ["la sesión venció justo al mandarla (401)", no("permission denied for function registrar_venta", "42501", 401)],
    ["la API recarga el esquema (404 PGRST202)", no("Could not find the function", "PGRST202", 404)],
    ["la caja está cerrada", no("No hay una caja abierta en esta ubicación — ábrela antes de registrar una venta", "P0001", 400, "sin_caja_abierta")],
    ["un choque de bloqueos", no("deadlock detected", "40P01", 400)],
    ["el servidor caído", no("", "", 503)],
  ])("%s: no queda rechazada y la pasada siguiente la sube", async (_caso, fallo) => {
    const e = escena([venta("a")], (_t, intento) => (intento === 1 ? fallo : ok("v")));
    expect(await e.pasada()).toBe(false);
    expect(e.cola.get("a")!.rechazo).toBeNull();
    await e.pasada();
    expect([e.cola.size, e.subidas]).toEqual([0, ["v"]]);
  });

  it("un «no» de verdad la aparta, no frena a las demás y no se repite sola", async () => {
    const e = escena([venta("a"), venta("b")], (t) => (t === "a" ? no("Stock insuficiente: hay 1 y se pide sacar 2", "P0001", 400) : ok(t)));
    await e.pasada();
    await e.pasada();
    expect(e.cola.get("a")!.rechazo).toContain("Stock insuficiente");
    expect(e.enviadas).toEqual(["a", "b"]);
  });

  it("«Reintentar» la devuelve a la cola con su mismo token y su misma hora", async () => {
    const e = escena([venta("a")], (_t, intento) => (intento === 1 ? no("Stock insuficiente", "P0001", 400) : ok("v")));
    await e.pasada();
    const antes = e.cola.get("a")!;
    e.cola.set("a", paraReintentar(antes));
    await e.pasada();
    expect([e.enviadas, e.cola.size]).toEqual([["a", "a"], 0]);
    expect(paraReintentar(antes)).toMatchObject({ token: "a", creadoEn: antes.creadoEn });
  });
});
