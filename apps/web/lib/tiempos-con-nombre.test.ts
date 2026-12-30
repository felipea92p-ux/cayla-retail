import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EXCEPCIONES, EXCEPCIONES_TSX, SENALES, WEB, sueltosDeCss, sueltosDeTsx, sueltosDelErp } from "../tema/tiempos-sueltos.mjs";
import { T_CAMBIO, T_HOJA, T_MOMENTO } from "./tiempos-con-nombre";

// Los cuatro tiempos con nombre en TODO el ERP (ADR-0611 y su extensión del 2026-12-29). Felipe: «quiero pasar todo lo que ya tenemos en el ERP de una
// sola vez, no quiero ir parte por parte». Había 72 duraciones distintas; quedan cuatro, más las coreografías que él aprobó. `pnpm --filter web tema:tiempos`
// lista lo que falte.

describe("los cuatro tiempos con nombre, en todo el ERP", () => {
  it("ninguna hoja ni componente escribe una duración con un número (fuera de las excepciones aprobadas)", () => {
    expect(sueltosDelErp().map((x: { archivo: string; linea: number; texto: string }) => `${x.archivo}:${x.linea} ${x.texto}`)).toEqual([]);
  });

  it("los de JavaScript son los mismos que los del CSS", () => {
    const css = readFileSync(join(WEB, "app/globals.css"), "utf8");
    const de = (n: string) => Number(css.match(new RegExp(`--t-${n}: (\\d+)ms;`))?.[1]);
    expect([T_CAMBIO, T_HOJA, T_MOMENTO]).toEqual([de("cambio"), de("hoja"), de("momento")]);
  });

  it("un `transition-colors` sin duración responde en --t-resp", () => {
    expect(readFileSync(join(WEB, "app/globals.css"), "utf8")).toMatch(/--default-transition-duration: var\(--t-resp\);/);
  });

  it("cada excepción nombra una hoja que existe y dice qué la aprobó", () => {
    for (const [hoja, motivo] of Object.entries(EXCEPCIONES)) {
      expect(existsSync(join(WEB, "app/estilos", hoja)), hoja).toBe(true);
      expect(motivo.length, hoja).toBeGreaterThan(10);
    }
    for (const r of Object.keys(EXCEPCIONES_TSX)) expect(existsSync(join(WEB, r)), r).toBe(true);
  });

  it("cada señal de «mira aquí» existe: una que ya nadie usa sale de la lista", () => {
    const hojas = (d: string): string[] => readdirSync(join(WEB, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? hojas(`${d}/${e.name}`) : e.name.endsWith(".css") ? [readFileSync(join(WEB, d, e.name), "utf8")] : []));
    const todo = hojas("app").join("\n");
    for (const s of SENALES) expect(todo.includes(`@keyframes ${s}`), s).toBe(true);
  });

  it("al quitar una etiqueta de precio, un doble clic no se lleva dos: el guardia no depende de cuánto dura la salida", () => {
    const f = readFileSync(join(WEB, "components/ImprimirEtiquetasPrecio.tsx"), "utf8");
    expect(Number(f.match(/MS_DOBLE_TOQUE = (\d+)/)?.[1])).toBeGreaterThanOrEqual(400);
    expect(f).toMatch(/ultimoQuitar\.current < MS_DOBLE_TOQUE/);
  });
});

describe("el detector", () => {
  const css = (s: string) => sueltosDeCss(s).map((x: { ms: number }) => x.ms);
  it("ve el número suelto, aunque la curva lleve su token", () => {
    expect(css(".a { transition: color 200ms var(--ease-cayla), transform var(--t-cambio); }")).toEqual([200]);
    expect(css(".a { animation: entra 0.5s var(--ease-cayla) backwards; }")).toEqual([500]);
    expect(css(".a { animation-duration: 420ms, 1ms; }")).toEqual([420]);
  });
  it("no cuenta la espera, el bucle, lo quieto, un comentario ni una señal", () => {
    expect(css(".a { transition: opacity var(--t-cambio) 80ms; animation-delay: calc(var(--i) * 18ms); }")).toEqual([]);
    expect(css(".a { animation: late 2s infinite; } .b { transition-duration: 1ms !important; } /* 300ms */ .c { animation: hilo-pulso 900ms; }")).toEqual([]);
  });
  it("en un componente ve la utilidad con número y `transition-all`", () => {
    expect(sueltosDeTsx(`"transition-colors duration-200" "duration-[420ms]" "transition-all" "duration-(--t-resp)" "[animation:x_1.1s_linear_infinite]"`)).toHaveLength(3);
  });
});
