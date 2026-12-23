import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { atributosDeFiesta, SCRIPT_DE_FIESTAS, temporadaDe, vestidoDe } from "./fiestas";

const lima = (texto: string) => Date.parse(`${texto}-05:00`);

describe("la temporada, por el día de Lima", () => {
  it("Navidad hasta el 30 a las 23:59; Año Nuevo desde el 31 a las 00:00; el 7 de enero no queda nada", () => {
    expect(temporadaDe(lima("2026-11-30T23:59:59"))).toBeNull();
    expect(temporadaDe(lima("2026-12-23T10:00:00"))).toBe("navidad");
    expect(temporadaDe(lima("2026-12-30T23:59:59"))).toBe("navidad");
    expect(temporadaDe(lima("2026-12-31T00:00:00"))).toBe("anio");
    expect(temporadaDe(lima("2027-01-06T23:59:59"))).toBe("anio");
    expect(temporadaDe(lima("2027-01-07T00:00:00"))).toBeNull();
  });
});

describe("el adorno de cada página (lo que eligió Felipe el 2026-12-23)", () => {
  it.each([
    ["/inicio", "hilo"], ["/catalogo", "hilo"], ["/catalogo/abc", "hilo"], ["/looks", "hilo"], ["/looks/abc", "hilo"], ["/looks/arma", "cinta"],
    ["/bolsa", "hilo"], ["/bolsa/separado/W-0001", "cinta"], ["/entrar", "luces"], ["/crear-cuenta", "luces"], ["/olvide-mi-contrasena", "luces"],
    ["/cuenta", "hilo"], ["/cuenta/pedidos/W-0001", "hilo"], ["/club", "hilo"], ["/tiendas", "cinta"], ["/privacidad", "hilo"], ["/una-que-no-existe", "cinta"],
  ])("%s lleva %s", (ruta, adorno) => expect(vestidoDe(ruta).adorno).toBe(adorno));

  it("toda página de la tienda está en la tabla: la cinta de «no está» es solo para lo que no existe", () => {
    const app = join(__dirname, "..", "app");
    const carpetas = [app, join(app, "(catalogo)")].flatMap((c) => readdirSync(c, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name));
    const paginas = carpetas.filter((c) => !["(catalogo)", "acciones", "api", "auth", "estilos"].includes(c));
    const sinRegla = paginas.filter((p) => p !== "tiendas" && vestidoDe(`/${p}`).adorno === "cinta");
    expect(sinRegla).toEqual([]);
  });
});

describe("el script del <head>", () => {
  const correr = (ahora: number, ruta: string) => {
    const puestos: Record<string, string> = {};
    const reloj = class extends Date { static now = () => ahora; };
    new Function("document", "location", "Date", SCRIPT_DE_FIESTAS)({ documentElement: { setAttribute: (k: string, v: string) => (puestos[k] = v) } }, { pathname: ruta }, reloj);
    delete puestos["data-fiesta-llega"];
    return puestos;
  };
  it("marca lo mismo que `atributosDeFiesta`, y nada fuera de temporada", () => {
    for (const ruta of ["/", "/inicio", "/bolsa", "/entrar", "/catalogo/x", "/tiendas", "/privacidad", "/nada"])
      for (const dia of ["2026-12-24T12:00:00", "2026-12-31T00:00:00", "2027-01-07T00:00:00"]) {
        const esperado = Object.fromEntries(Object.entries(atributosDeFiesta(lima(dia), ruta)).filter(([, v]) => v !== null));
        expect(correr(lima(dia), ruta), `${ruta} ${dia}`).toEqual(esperado);
      }
  });
});
