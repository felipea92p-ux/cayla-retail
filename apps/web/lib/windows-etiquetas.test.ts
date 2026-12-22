import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { COMANDO_INSTALAR, PREFIJO_DOCUMENTO, URL_AYUDANTE } from "./mac-etiquetas";
import { ACCESO_DIRECTO_WINDOWS, COMANDO_INSTALAR_WINDOWS, COMANDO_QUITAR_WINDOWS } from "./windows-etiquetas";

/* El ayudante de Windows (ADR-0750) y la web hablan el contrato del de la Mac (ADR-0304): mismo puerto, mismo prefijo del documento,
   mismo dominio y mismos orígenes. Están repetidos en tres lenguajes (TypeScript, sh y PowerShell): esta prueba los cruza. */

const PUBLICO = join(__dirname, "../public");
const RUTA_SERVIDOR = "windows-etiquetas/servidor.ps1";
const RUTA_INSTALAR = "windows-etiquetas/instalar.ps1";
const leer = (ruta: string) => (existsSync(join(PUBLICO, ruta)) ? readFileSync(join(PUBLICO, ruta), "utf8") : "");

const SERVIDOR_MAC = leer("mac-etiquetas/servidor.sh");
const SERVIDOR = leer(RUTA_SERVIDOR);
const INSTALAR = leer(RUTA_INSTALAR);
const PROXY = readFileSync(join(__dirname, "../proxy.ts"), "utf8");

/** El código de un .ps1 sin sus comentarios (`<# … #>` y las líneas que empiezan con `#`): un dominio citado en un comentario no cuenta.
 *  Cada comentario queda como una línea en blanco, así los números de línea siguen siendo los del archivo. */
function sinComentarios(ps1: string): string {
  return ps1
    .replace(/<#[\s\S]*?#>/g, (bloque) => bloque.replace(/[^\n]/g, ""))
    .split("\n")
    .map((l) => (l.trim().startsWith("#") ? "" : l))
    .join("\n");
}

/** Los orígenes que acepta el de la Mac: los de su `origen_permitido()`, sin las líneas de comentario. */
function origenesDeLaMac(): string[] {
  const cuerpo = SERVIDOR_MAC.match(/origen_permitido\(\) \{([\s\S]*?)\n\}/)?.[1] ?? "";
  const codigo = cuerpo
    .split("\n")
    .filter((l) => !l.trim().startsWith("#"))
    .join("\n");
  return [...new Set(codigo.match(/https?:\/\/[^\s|)'"]+/g) ?? [])].sort();
}

/** Los orígenes escritos en el .ps1: textos entre comillas que son SOLO un origen (esquema, host y puerto, sin ruta ni barra). */
function origenesDe(ps1: string): string[] {
  const puerto = new URL(URL_AYUDANTE).port;
  const encontrados = [...sinComentarios(ps1).matchAll(/["'](https?:\/\/[A-Za-z0-9.-]+(?::\d+)?)["']/g)].map((m) => m[1]);
  // La dirección del propio ayudante no es un origen permitido: es donde escucha.
  return [...new Set(encontrados.filter((o) => !o.endsWith(`:${puerto}`)))].sort();
}

/** La dirección del instalador que pide una línea de PowerShell, y el archivo de `public/` al que corresponde. */
function instaladorDe(comando: string): { url: URL; archivo: string } {
  const texto = comando.match(/https:\/\/[^\s)]+/)?.[0] ?? "";
  const url = new URL(texto);
  return { url, archivo: join(PUBLICO, url.pathname) };
}

describe("los scripts del ayudante de Windows", () => {
  it("existen en public/windows-etiquetas/", () => {
    expect(existsSync(join(PUBLICO, RUTA_SERVIDOR)), `falta apps/web/public/${RUTA_SERVIDOR}`).toBe(true);
    expect(existsSync(join(PUBLICO, RUTA_INSTALAR)), `falta apps/web/public/${RUTA_INSTALAR}`).toBe(true);
  });
});

describe("la línea de instalar y la de quitar", () => {
  it("son las que dicen la guía, el ADR-0750 y la operación", () => {
    expect(COMANDO_INSTALAR_WINDOWS).toBe("irm https://cayla-retail.vercel.app/windows-etiquetas/instalar.ps1 | iex");
    expect(COMANDO_QUITAR_WINDOWS).toBe("& ([scriptblock]::Create((irm https://cayla-retail.vercel.app/windows-etiquetas/instalar.ps1))) quitar");
  });

  it("apuntan a un archivo que existe, en el mismo dominio que la línea de la Mac", () => {
    const mac = instaladorDe(COMANDO_INSTALAR);
    for (const comando of [COMANDO_INSTALAR_WINDOWS, COMANDO_QUITAR_WINDOWS]) {
      const { url, archivo } = instaladorDe(comando);
      expect(url.origin).toBe(mac.url.origin);
      expect(url.pathname).toBe(`/${RUTA_INSTALAR}`);
      expect(existsSync(archivo), `${comando} baja un archivo que no está en public/`).toBe(true);
    }
  });

  it("se bajan sin sesión: la sesión de proxy.ts deja pasar windows-etiquetas/ (si no, PowerShell recibe la pantalla de login)", () => {
    const matcher = PROXY.match(/matcher:\s*\[\s*"([^"]+)"/)?.[1] ?? "";
    expect(matcher).toContain("mac-etiquetas/");
    expect(matcher).toContain("windows-etiquetas/");
  });

  it("el instalador sabe quitar, baja el servidor del mismo dominio y deja el acceso directo que nombra la guía", () => {
    expect(INSTALAR).toMatch(/\bquitar\b/);
    expect(INSTALAR).toContain(instaladorDe(COMANDO_INSTALAR).url.origin);
    expect(INSTALAR).toContain("windows-etiquetas/servidor.ps1");
    expect(INSTALAR).toContain(ACCESO_DIRECTO_WINDOWS);
  });

  it("su código es ASCII puro: Windows PowerShell 5.1 no lo lee como UTF-8", () => {
    // `powershell -File` lee un .ps1 sin BOM como ANSI (Windows-1252): los bytes de «—», «→», «✓» o «Ó» en UTF-8 incluyen 0x91–0x94,
    // que ahí son comillas tipográficas, y PowerShell las toma como comillas: el texto se corta y el script no arranca. `irm … | iex`, sin
    // el charset en la respuesta, decodifica como ISO-8859-1, y un BOM puede quedar como «ï»¿» al comienzo. Solo ASCII sirve en los dos
    // caminos. Una tilde en un texto se escribe `$([char]0x00F3)` o se deja sin tilde. Los comentarios de línea entera y los `<# … #>` no
    // cuentan: ahí una comilla de más no corta nada.
    for (const [ruta, texto] of [
      [RUTA_SERVIDOR, SERVIDOR],
      [RUTA_INSTALAR, INSTALAR],
    ] as const) {
      expect(texto.startsWith("﻿"), `${ruta} empieza con BOM`).toBe(false);
      const lineas = sinComentarios(texto).split("\n");
      const linea = lineas.findIndex((l) => /[^\t\r -~]/.test(l));
      expect(linea, `${ruta}, línea ${linea + 1}: ${lineas[linea]?.trim()}`).toBe(-1);
    }
  });

  it("no pide administrador: se instala desde el PowerShell de siempre", () => {
    expect(INSTALAR).not.toMatch(/RunAsAdministrator|-Verb\s+RunAs/i);
    expect(SERVIDOR).not.toMatch(/RunAsAdministrator|-Verb\s+RunAs/i);
  });
});

describe("el ayudante y la web dicen lo mismo", () => {
  it("el puerto de URL_AYUDANTE, y solo ese", () => {
    const puerto = new URL(URL_AYUDANTE).port;
    expect(sinComentarios(SERVIDOR)).toMatch(new RegExp(`\\b${puerto}\\b`));
    // Si un script le pone nombre al puerto ($Puerto, $PUERTO, $script:Puerto, $port), vale lo mismo en los dos.
    for (const ps1 of [SERVIDOR, INSTALAR]) {
      for (const m of sinComentarios(ps1).matchAll(/\$(?:script:|global:)?(?:puerto|port)\s*=\s*(\d+)/gi)) expect(m[1]).toBe(puerto);
    }
  });

  it("escucha solo en esta computadora (127.0.0.1), nunca en la red", () => {
    const codigo = sinComentarios(SERVIDOR);
    expect(codigo).not.toMatch(/https?:\/\/[+*]:/);
    expect(codigo).not.toMatch(/0\.0\.0\.0|\[(?:System\.Net\.)?IPAddress\]::(?:Any|IPv6Any)\b/i);
  });

  it("exige el mismo prefijo del documento que la web (detrás cuela la CSP que apaga JavaScript)", () => {
    expect(SERVIDOR).toContain(PREFIJO_DOCUMENTO);
    // Dentro de un texto entre comillas simples de PowerShell, la comilla va doble: `script-src ''none''`.
    expect(SERVIDOR).toMatch(/script-src '{1,2}none'{1,2}/);
  });

  it("acepta los mismos orígenes que el de la Mac, ni uno más ni uno menos", () => {
    const mac = origenesDeLaMac();
    // El dominio de Vercel y el propio del ERP (sin este, la tienda no le hablaba al ayudante: 2026-11-16).
    expect(mac).toEqual(expect.arrayContaining(["https://cayla-retail.vercel.app", "https://retail.cayla.pe"]));
    expect(origenesDe(SERVIDOR)).toEqual(mac);
  });

  it("su /estado dice que es Windows y que no imprime boletas", () => {
    const codigo = sinComentarios(SERVIDOR);
    expect(codigo).toMatch(/["']?sistema["']?\s*[=:]\s*["']windows["']/);
    expect(codigo).toMatch(/["']?ticketera["']?\s*[=:]\s*(?:\$false|false)\b/);
  });
});
