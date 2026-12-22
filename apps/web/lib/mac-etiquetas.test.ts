import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ANCHO_BOLETA_MM,
  avisoDelAyudante,
  ayudanteImprimeBoletas,
  BORRAR_MARCA_SIN_CONEXION_MS,
  COMANDO_INSTALAR,
  documentoDeBoleta,
  documentoParaAyudante,
  equipoConAyudante,
  estadoDelAyudante,
  HOLGURA_MM,
  LARGO_MAX_MM,
  LARGO_MIN_MM,
  largoDeLaBoleta,
  marcaTrasLaPregunta,
  PREFIJO_DOCUMENTO,
  resultadoDeBoleta,
  resultadoDeImpresion,
  resultadoDeLaFalla,
  resultadoDeLaRespuesta,
  seLePreguntaAlAyudante,
  URL_AYUDANTE,
  VERSION_CON_BOLETAS,
} from "./mac-etiquetas";

const SERVIDOR = readFileSync(join(__dirname, "../public/mac-etiquetas/servidor.sh"), "utf8");
const INSTALAR = readFileSync(join(__dirname, "../public/mac-etiquetas/instalar.sh"), "utf8");

/** Lo que contesta `GET /estado` el ayudante de Windows (ADR-0750, 2026-12-21): el mismo contrato que el de la Mac, sin ticketera. */
const ESTADO_WINDOWS = { ok: true, version: 1, sistema: "windows", chrome: true, impresora: true, ticketera: false };

describe("equipoConAyudante: qué equipo le pregunta al ayudante (ADR-0304, ADR-0750)", () => {
  const CHROME_MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";
  const CHROME_WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";
  const EDGE_WINDOWS = `${CHROME_WINDOWS} Edg/142.0.0.0`;
  const ANDROID = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36";
  const TABLET_ANDROID = "Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";
  const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
  const IPAD = "Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
  // Desde iPadOS 13 el iPad pide la versión de escritorio y se presenta como una Mac.
  const IPAD_ESCRITORIO = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";
  const LINUX = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";
  const CHROMEBOOK = "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";

  it("una Mac, como siempre", () => {
    expect(equipoConAyudante(CHROME_MAC, "MacIntel", 0)).toBe("mac");
    expect(equipoConAyudante(CHROME_MAC)).toBe("mac");
  });

  it("una computadora con Windows de escritorio también (el user agent dice «Windows NT»), con Chrome o con Edge", () => {
    expect(equipoConAyudante(CHROME_WINDOWS, "Win32", 0)).toBe("windows");
    expect(equipoConAyudante(EDGE_WINDOWS, "Win32")).toBe("windows");
    // Una laptop táctil con Windows sigue siendo una computadora con su impresora.
    expect(equipoConAyudante(CHROME_WINDOWS, "Win32", 10)).toBe("windows");
  });

  it("nunca un celular ni una tablet: ahí no hay ayudante (sistemaDelEquipo los da por «windows»)", () => {
    expect(equipoConAyudante(ANDROID, "Linux armv8l", 5)).toBeNull();
    expect(equipoConAyudante(TABLET_ANDROID, "Linux aarch64", 5)).toBeNull();
    expect(equipoConAyudante(IPHONE, "iPhone", 5)).toBeNull();
    expect(equipoConAyudante(IPAD, "iPad", 5)).toBeNull();
    expect(equipoConAyudante(IPAD_ESCRITORIO, "MacIntel", 5)).toBeNull();
  });

  it("otro sistema, o nada que leer: no pregunta", () => {
    expect(equipoConAyudante(LINUX, "Linux x86_64")).toBeNull();
    expect(equipoConAyudante(CHROMEBOOK, "Linux x86_64")).toBeNull();
    expect(equipoConAyudante("", "")).toBeNull();
    expect(equipoConAyudante(undefined)).toBeNull();
    expect(equipoConAyudante(null, null, null)).toBeNull();
  });
});

describe("documentoParaAyudante", () => {
  const doc = documentoParaAyudante({
    estilos: ['<link rel="stylesheet" href="/_next/static/css/a.css">', "<style>.x{color:red}</style>", '<script src="/malo.js"></script>'],
    base: "https://cayla-retail.vercel.app/",
    clases: "__variable_a __variable_b",
    hoja: '<div id="etiquetas-precio-print" data-modo="girada"><div class="etq-hoja">…</div></div>',
  });

  it("empieza EXACTO con el prefijo que el ayudante exige (si no, contesta 400)", () => {
    expect(doc.startsWith(PREFIJO_DOCUMENTO)).toBe(true);
    // El mismo prefijo, con su largo, vive en servidor.sh: `head -c 27` y `tail -c +28`.
    expect(SERVIDOR).toContain(`PREFIJO='${PREFIJO_DOCUMENTO}'`);
    expect(PREFIJO_DOCUMENTO.length).toBe(27);
    expect(SERVIDOR).toContain('head -c 27 "$TMP/recibido.html"');
    expect(SERVIDOR).toContain('tail -c +28 "$TMP/recibido.html"');
  });

  it("lleva la base de la app, las hojas de estilo y las clases de las fuentes en el body", () => {
    expect(doc).toContain('<base href="https://cayla-retail.vercel.app/">');
    expect(doc).toContain('href="/_next/static/css/a.css"');
    expect(doc).toContain("<style>.x{color:red}</style>");
    expect(doc).toContain('<body class="__variable_a __variable_b">');
    expect(doc).toContain('data-modo="girada"');
    expect(doc.endsWith("</body></html>")).toBe(true);
  });

  it("no copia scripts de la pantalla", () => {
    expect(doc).not.toMatch(/<script/i);
  });

  it("escapa comillas en los atributos", () => {
    const raro = documentoParaAyudante({ estilos: [], base: 'https://a"b/', clases: 'x" onload="y', hoja: "" });
    expect(raro).toContain('<base href="https://a&quot;b/">');
    expect(raro).toContain('class="x&quot; onload=&quot;y"');
  });
});

describe("seLePreguntaAlAyudante: en Windows, el marco solo con la marca (ADR-0750)", () => {
  it("Windows sin la marca: el marco no pregunta (Chrome no le muestra «acceso a la red local» a cada caja)", () => {
    expect(seLePreguntaAlAyudante("windows", "marco", false)).toBe(false);
  });
  it("Windows con la marca: el marco pregunta", () => {
    expect(seLePreguntaAlAyudante("windows", "marco", true)).toBe(true);
  });
  it("la pantalla de Etiquetas (y Rótulos, Recibir) pregunta en Windows aunque no haya marca: es la que lo descubre", () => {
    expect(seLePreguntaAlAyudante("windows", "pantalla", false)).toBe(true);
    expect(seLePreguntaAlAyudante("windows", "pantalla", true)).toBe(true);
  });
  it("la Mac, igual que antes: el marco y la pantalla preguntan siempre, con marca o sin ella", () => {
    for (const marca of [false, true]) {
      expect(seLePreguntaAlAyudante("mac", "marco", marca)).toBe(true);
      expect(seLePreguntaAlAyudante("mac", "pantalla", marca)).toBe(true);
    }
  });
  it("un celular o una tablet, nunca", () => {
    for (const desde of ["marco", "pantalla"] as const) for (const marca of [false, true]) expect(seLePreguntaAlAyudante(null, desde, marca)).toBe(false);
  });
});

describe("cómo terminó la pregunta: resultadoDeLaRespuesta y resultadoDeLaFalla", () => {
  it("contestó: listo, instalado sin la Brother o sin Chrome, o algo que no es el ayudante", () => {
    expect(resultadoDeLaRespuesta(ESTADO_WINDOWS)).toBe("listo");
    expect(resultadoDeLaRespuesta({ ...ESTADO_WINDOWS, impresora: false })).toBe("instalado");
    expect(resultadoDeLaRespuesta({ ...ESTADO_WINDOWS, chrome: false })).toBe("instalado");
    expect(resultadoDeLaRespuesta({ ok: false })).toBe("ajeno");
    expect(resultadoDeLaRespuesta("hola")).toBe("ajeno");
  });
  it("falló: el tope de espera es pasajero; lo que no es JSON no es el ayudante; lo demás, sin conexión", () => {
    expect(resultadoDeLaFalla(new DOMException("tarde", "TimeoutError"))).toBe("tarde");
    expect(resultadoDeLaFalla(new DOMException("cortada", "AbortError"))).toBe("tarde");
    expect(resultadoDeLaFalla(new SyntaxError("Unexpected token <"))).toBe("ajeno");
    expect(resultadoDeLaFalla(new TypeError("Failed to fetch"))).toBe("sin-conexion");
    expect(resultadoDeLaFalla(null)).toBe("sin-conexion");
  });
});

describe("marcaTrasLaPregunta: la marca de Windows se pone con «listo» y solo se borra cuando el ayudante ya no está", () => {
  const T = 1_000_000;
  it("«listo» la pone y olvida las fallas", () => {
    expect(marcaTrasLaPregunta("listo", T - 60_000, T)).toEqual({ accion: "poner", fallandoDesde: null });
  });
  it("un ayudante que contesta sin la Brother (apagada de noche) la deja: la estación vuelve sola al prenderla", () => {
    expect(marcaTrasLaPregunta("instalado", T - 60_000, T)).toEqual({ accion: "dejar", fallandoDesde: null });
  });
  it("algo que no es el ayudante la borra en el acto", () => {
    expect(marcaTrasLaPregunta("ajeno", null, T).accion).toBe("borrar");
  });
  it("un tope de espera no la borra ni reinicia la cuenta", () => {
    expect(marcaTrasLaPregunta("tarde", null, T)).toEqual({ accion: "dejar", fallandoDesde: null });
    expect(marcaTrasLaPregunta("tarde", T - 60_000, T)).toEqual({ accion: "dejar", fallandoDesde: T - 60_000 });
  });
  it("sin conexión la borra solo tras 5 minutos seguidos (al prender la computadora, Chrome puede abrir antes que el ayudante)", () => {
    expect(marcaTrasLaPregunta("sin-conexion", null, T)).toEqual({ accion: "dejar", fallandoDesde: T });
    expect(marcaTrasLaPregunta("sin-conexion", T, T + BORRAR_MARCA_SIN_CONEXION_MS - 1).accion).toBe("dejar");
    expect(marcaTrasLaPregunta("sin-conexion", T, T + BORRAR_MARCA_SIN_CONEXION_MS).accion).toBe("borrar");
  });
  it("una respuesta en medio reinicia la cuenta", () => {
    const tras = marcaTrasLaPregunta("instalado", T, T + 4 * 60_000);
    expect(marcaTrasLaPregunta("sin-conexion", tras.fallandoDesde, T + 6 * 60_000).accion).toBe("dejar");
  });
});

describe("estadoDelAyudante", () => {
  it("sin respuesta o con basura: no está instalado", () => {
    expect(estadoDelAyudante(null)).toBe("sin-ayudante");
    expect(estadoDelAyudante("hola")).toBe("sin-ayudante");
    expect(estadoDelAyudante({ ok: false })).toBe("sin-ayudante");
  });
  it("lee lo que le falta a la Mac", () => {
    expect(estadoDelAyudante({ ok: true, chrome: true, impresora: true })).toBe("listo");
    expect(estadoDelAyudante({ ok: true, chrome: false, impresora: true })).toBe("sin-chrome");
    expect(estadoDelAyudante({ ok: true, chrome: true, impresora: false })).toBe("sin-impresora");
  });
  it("lee igual al ayudante de Windows (ADR-0750): mismo contrato", () => {
    expect(estadoDelAyudante(ESTADO_WINDOWS)).toBe("listo");
    expect(estadoDelAyudante({ ...ESTADO_WINDOWS, impresora: false })).toBe("sin-impresora");
    expect(estadoDelAyudante({ ...ESTADO_WINDOWS, chrome: false })).toBe("sin-chrome");
  });
  it("solo «listo» y «comprobando» callan; el resto dice qué hacer", () => {
    expect(avisoDelAyudante("listo")).toBeNull();
    expect(avisoDelAyudante("comprobando")).toBeNull();
    for (const e of ["sin-ayudante", "sin-impresora", "sin-chrome"] as const) expect(avisoDelAyudante(e)?.titulo).toBeTruthy();
  });
  it("lo que se ve es una línea que dice que SÍ se puede imprimir, sin jerga (Formidable 2026-10-09)", () => {
    for (const e of ["sin-ayudante", "sin-impresora", "sin-chrome"] as const) {
      const r = avisoDelAyudante(e)!.resumen;
      expect(r).toMatch(/^Puedes imprimir igual\./);
      expect(r).not.toMatch(/Terminal|curl|instalar\.sh|red local/);
      expect(r.length).toBeLessThanOrEqual(110);
    }
  });
});

describe("resultadoDeImpresion", () => {
  it("éxito con la cantidad", () => {
    expect(resultadoDeImpresion(200, { ok: true, trabajo: "Brother_QL-13" }, 1)).toEqual({ ok: true, texto: "Etiqueta enviada a la Brother" });
    expect(resultadoDeImpresion(200, { ok: true }, 5)).toEqual({ ok: true, texto: "5 etiquetas enviadas a la Brother" });
  });
  it("los rótulos hablan de rótulos", () => {
    expect(resultadoDeImpresion(200, { ok: true }, 1, "rotulo")).toEqual({ ok: true, texto: "Rótulo enviado a la Brother" });
    expect(resultadoDeImpresion(200, { ok: true }, 3, "rotulo")).toEqual({ ok: true, texto: "3 rótulos enviados a la Brother" });
    expect(resultadoDeImpresion(500, { ok: false, error: "x" }, 3, "rotulo")).toMatchObject({ texto: "Los rótulos no se imprimieron" });
  });
  it("sin conexión con el ayudante: habla de «esta computadora», que también puede ser Windows (ADR-0750)", () => {
    const r = resultadoDeImpresion(null, null, 3);
    expect(r).toMatchObject({ ok: false, texto: "No se pudo hablar con el ayudante de esta computadora" });
    expect(JSON.stringify(r)).not.toMatch(/Mac/);
  });
  it("repite el motivo del ayudante", () => {
    const r = resultadoDeImpresion(500, { ok: false, error: "la Mac no tiene la Brother agregada" }, 1);
    expect(r).toMatchObject({ ok: false, detalle: "El ayudante dijo: la Mac no tiene la Brother agregada." });
  });
});

describe("el ayudante y la web dicen lo mismo", () => {
  it("puerto, dominio y origen permitido", () => {
    const puerto = new URL(URL_AYUDANTE).port;
    expect(INSTALAR).toContain(`PUERTO=${puerto}`);
    expect(COMANDO_INSTALAR).toContain("https://cayla-retail.vercel.app/mac-etiquetas/instalar.sh");
    expect(SERVIDOR).toContain("https://cayla-retail.vercel.app");
    // El ERP también vive en su dominio propio: sin él, el ayudante no le contesta y todo sale por el cuadro.
    expect(SERVIDOR).toContain("https://retail.cayla.pe");
  });
  it("la medida que manda a la Brother es la del corte (ADR-0180)", () => {
    expect(SERVIDOR).toContain("Custom.62x40.1mm");
  });
  it("la versión que imprime boletas y los topes del largo", () => {
    expect(Number(SERVIDOR.match(/^VERSION=(\d+)$/m)?.[1])).toBeGreaterThanOrEqual(VERSION_CON_BOLETAS);
    expect(SERVIDOR).toContain(`-lt ${LARGO_MIN_MM} ]`);
    expect(SERVIDOR).toContain(`-gt ${LARGO_MAX_MM} ]`);
    // El ancho del papel de la Epson es el del cabezal (72 mm): uno de 80 la hacía imprimir más lento (Trujillo, 2026-11-16).
    expect(SERVIDOR).toContain(`MEDIA="Custom.${ANCHO_BOLETA_MM}x\${LARGO_TICKET}mm"`);
  });
});

describe("ayudanteImprimeBoletas", () => {
  it("el ayudante de Windows nunca imprime boletas (ADR-0750): la caja de Windows sigue con «CAYLA Caja»", () => {
    expect(ayudanteImprimeBoletas(ESTADO_WINDOWS)).toBe(false);
    // Ni aunque dijera, por error, que tiene ticketera y una versión alta.
    expect(ayudanteImprimeBoletas({ ...ESTADO_WINDOWS, version: 9, ticketera: true })).toBe(false);
  });
  it("solo con la versión 3, Chrome y la ticketera", () => {
    expect(ayudanteImprimeBoletas({ ok: true, version: 3, chrome: true, impresora: false, ticketera: true })).toBe(true);
    expect(ayudanteImprimeBoletas({ ok: true, version: 4, chrome: true, ticketera: true })).toBe(true);
  });
  it("un ayudante viejo, sin ticketera, sin Chrome o sin respuesta sigue con el cuadro", () => {
    expect(ayudanteImprimeBoletas({ ok: true, version: 2, chrome: true, impresora: true })).toBe(false);
    expect(ayudanteImprimeBoletas({ ok: true, chrome: true, impresora: true })).toBe(false);
    expect(ayudanteImprimeBoletas({ ok: true, version: 3, chrome: true, ticketera: false })).toBe(false);
    expect(ayudanteImprimeBoletas({ ok: true, version: 3, chrome: false, ticketera: true })).toBe(false);
    expect(ayudanteImprimeBoletas({ ok: false, version: 3, ticketera: true })).toBe(false);
    expect(ayudanteImprimeBoletas(null)).toBe(false);
    expect(ayudanteImprimeBoletas("ok")).toBe(false);
  });
});

describe("largoDeLaBoleta", () => {
  it("pasa los píxeles a milímetros, redondea hacia arriba y suma la holgura", () => {
    // 96 px = 25,4 mm → 26 + holgura
    expect(largoDeLaBoleta(96)).toBe(26 + HOLGURA_MM < LARGO_MIN_MM ? LARGO_MIN_MM : 26 + HOLGURA_MM);
    // 567 px ≈ 150,0 mm
    expect(largoDeLaBoleta(567)).toBe(151 + HOLGURA_MM);
  });
  it("nunca menos ni más de lo que acepta el ayudante", () => {
    expect(largoDeLaBoleta(10)).toBe(LARGO_MIN_MM);
    expect(largoDeLaBoleta(0)).toBe(LARGO_MIN_MM);
    expect(largoDeLaBoleta(Number.NaN)).toBe(LARGO_MIN_MM);
    expect(largoDeLaBoleta(1_000_000)).toBe(LARGO_MAX_MM);
  });
});

describe("documentoDeBoleta", () => {
  it("lleva la página exacta y empieza con el prefijo que exige el ayudante", () => {
    const doc = documentoDeBoleta({ estilos: ["<style>a{}</style>"], base: "https://x/", clases: "c", boleta: '<div id="comprobante-print">B</div>', largo: 154 });
    expect(doc.startsWith(PREFIJO_DOCUMENTO)).toBe(true);
    expect(doc).toContain("@page{size:72mm 154mm;margin:0}");
    expect(doc).toContain('<div id="comprobante-print">B</div>');
  });
});

describe("resultadoDeBoleta", () => {
  it("calla si salió y explica si no", () => {
    expect(resultadoDeBoleta(200, { ok: true })).toBeNull();
    expect(resultadoDeBoleta(null, null)?.detalle).toMatch(/Recarga/);
    expect(resultadoDeBoleta(null, null)?.detalle).toMatch(/esta computadora/);
    expect(resultadoDeBoleta(500, { ok: false, error: "la Mac no tiene la ticketera agregada" })?.detalle).toBe("El ayudante dijo: la Mac no tiene la ticketera agregada.");
    expect(resultadoDeBoleta(400, {})?.detalle).toBe("El ayudante dijo: respuesta 400.");
  });
});
