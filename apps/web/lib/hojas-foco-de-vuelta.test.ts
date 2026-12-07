import { readdirSync, readFileSync } from "node:fs";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { aQuienDevolverElFoco, cadenaAlAbrir, type Candidato } from "./hojas-foco-de-vuelta";

// «El foco vuelve a quien abrió la hoja» (ADR-0736). La primera mitad prueba la decisión: los elementos son nombres, no hace falta
// navegador, y lo que rompe cada prueba está en su nombre (Radix, el modo estricto de React y el teclado se miden en la pantalla).
// La segunda es el candado: toda pieza que arma su propio `Dialog.Content` devuelve el foco con `useFocoDeVuelta`.

const vivo = (el: string, enLaHojaDelFoco = false): Candidato<string> => ({ el, conectado: true, enLaHojaDelFoco });
const ido = (el: string): Candidato<string> => ({ el, conectado: false, enLaHojaDelFoco: false });
const nombres = (destinos: { el: string }[]) => destinos.map((d) => d.el);

describe("al cerrarse la hoja, el foco vuelve a quien la abrió", () => {
  it("con el foco perdido (se fue con la hoja), vuelve al botón que la abrió", () => {
    expect(aQuienDevolverElFoco({ cerrada: true, foco: "perdido", cadena: [vivo("boton-prendas-con-falla")] })).toEqual([
      { el: "boton-prendas-con-falla", tipo: "vuelta" },
    ]);
  });

  it("si quien la abrió ya no está (vivía en una hoja que se cerró antes), sigue con quien abrió esa", () => {
    // «¿Salir sin guardar?» → «Salir»: el formulario se va primero y la pregunta después; su botón ya no existe.
    const cadena = cadenaAlAbrir("boton-cancelar-del-formulario", ["boton-nuevo-gasto"]);
    expect(nombres(aQuienDevolverElFoco({ cerrada: true, foco: "perdido", cadena: [ido(cadena[0]), vivo(cadena[1])] }))).toEqual([
      "boton-nuevo-gasto",
    ]);
  });

  it("sin nadie que siga en la pantalla, no hay a quién devolverlo", () => {
    expect(aQuienDevolverElFoco({ cerrada: true, foco: "perdido", cadena: [ido("fila-borrada")] })).toEqual([]);
  });

  it("si otra hoja ya tiene el foco (una que reemplazó a esta), no se lo quita", () => {
    // Vender: el ticket se cierra en el mismo instante en que abre «Venta registrada», que ya enfocó su botón.
    expect(aQuienDevolverElFoco({ cerrada: true, foco: "en-otra-hoja", cadena: [vivo("boton-cobrar")] })).toEqual([]);
  });

  it("si la pantalla enfocó algo a propósito después del cierre, no se lo quita", () => {
    expect(aQuienDevolverElFoco({ cerrada: true, foco: "en-la-pantalla", cadena: [vivo("boton-editar")] })).toEqual([]);
  });

  it("si la hoja sigue en el documento no es un cierre: nadie se mueve", () => {
    // React, en desarrollo y en modo estricto, desmonta y vuelve a montar cada efecto al abrir: Radix avisa un «cierre» con la hoja abierta.
    expect(aQuienDevolverElFoco({ cerrada: false, foco: "perdido", pedido: vivo("escaner"), cadena: [vivo("boton-cobrar")] })).toEqual([]);
  });
});

describe("`alCerrarEnfocar` (lo que pidió la pantalla) sigue mandando", () => {
  it("va primero, como pedido; quien abrió queda de respaldo, como vuelta", () => {
    // Después de guardar, la fila siguiente; si no toma el foco (se deshabilitó), el botón que abrió.
    expect(aQuienDevolverElFoco({ cerrada: true, foco: "perdido", pedido: vivo("fila-siguiente"), cadena: [vivo("boton-anular")] })).toEqual([
      { el: "fila-siguiente", tipo: "pedido" },
      { el: "boton-anular", tipo: "vuelta" },
    ]);
  });

  it("con su ref vacía, el foco vuelve a quien abrió", () => {
    expect(nombres(aQuienDevolverElFoco({ cerrada: true, foco: "perdido", pedido: null, cadena: [vivo("boton-abrir")] }))).toEqual([
      "boton-abrir",
    ]);
  });

  it("si lo pedido es quien abrió, se intenta una sola vez", () => {
    expect(aQuienDevolverElFoco({ cerrada: true, foco: "perdido", pedido: vivo("escaner"), cadena: [vivo("escaner")] })).toEqual([
      { el: "escaner", tipo: "pedido" },
    ]);
  });

  it("con el foco en otra hoja que no lo contiene, tampoco se lo quita", () => {
    expect(aQuienDevolverElFoco({ cerrada: true, foco: "en-otra-hoja", pedido: vivo("escaner"), cadena: [vivo("boton-cobrar")] })).toEqual([]);
  });

  it("con el foco en otra hoja que SÍ lo contiene, va a lo pedido (como hasta hoy), pero no a quien abrió", () => {
    expect(
      aQuienDevolverElFoco({ cerrada: true, foco: "en-otra-hoja", pedido: vivo("campo-cantidad", true), cadena: [vivo("boton-falla", true)] })
    ).toEqual([{ el: "campo-cantidad", tipo: "pedido" }]);
  });

  it("con el foco puesto a propósito en la pantalla, lo pedido manda (como hasta hoy) y quien abrió no", () => {
    expect(nombres(aQuienDevolverElFoco({ cerrada: true, foco: "en-la-pantalla", pedido: vivo("escaner"), cadena: [vivo("boton-cobrar")] }))).toEqual([
      "escaner",
    ]);
  });
});

describe("la cadena de quien abrió", () => {
  it("una hoja abierta desde la pantalla: solo quien la abrió", () => {
    expect(cadenaAlAbrir("boton-nuevo", undefined)).toEqual(["boton-nuevo"]);
  });

  it("una hoja abierta desde otra: quien la abrió y, después, la cadena de la de abajo", () => {
    expect(cadenaAlAbrir("boton-confirmar", ["boton-prendas-con-falla", "boton-orden"])).toEqual(["boton-confirmar", "boton-prendas-con-falla", "boton-orden"]);
  });

  it("abierta sin foco en ningún lado (un clic en Safari no enfoca botones): nadie", () => {
    expect(cadenaAlAbrir(null, ["boton-orden"])).toEqual([]);
  });
});

// ── El candado ──
// Una hoja que arma su propio `Dialog.Content` sin `onCloseAutoFocus` deja el foco en `<body>` al cerrarse, y quien usa el teclado
// vuelve a empezar desde arriba de la página (medido el 2026-12-07: así cerraban todas antes de ADR-0736). `<Modal>` lo resuelve con
// `useFocoDeVuelta`; este candado se lo pide a toda pieza nueva. La que todavía no lo hace va en `FALTAN`, que solo baja.
//
// Contrato (3 líneas). PROMETE: que cada `.tsx` de `components/` o `app/` con `<Dialog.Content` llama a `useFocoDeVuelta`, pone su
// `enlazar` en el ref y su `alCerrar` en el `onCloseAutoFocus` de cada `Dialog.Content`, salvo las de `FALTAN`, y que `FALTAN` no guarda
// una que ya cumple. ASUME: las hojas usan el `Dialog` de `@radix-ui/react-dialog` con ese nombre, como los candados de Escape y de
// «atrás». NO PROMETE: que el foco vuelva de verdad (se mide con el teclado), ni mira `Popover` ni `DropdownMenu`, que lo devuelven solos.

const RAICES = ["components", "app"];
const ARCHIVOS = RAICES.flatMap((raiz) => {
  const dir = new URL(`../${raiz}/`, import.meta.url);
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .map((f) => f.replaceAll("\\", "/"))
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
    .map((f) => ({ ruta: `${raiz}/${f}`, fuente: readFileSync(new URL(f, dir), "utf8") }));
});
const HOJAS = ARCHIVOS.filter(({ ruta, fuente }) => ruta.endsWith(".tsx") && fuente.includes("<Dialog.Content"));
const leer = (ruta: string, fuente: string) =>
  ts.createSourceFile(ruta, fuente, ts.ScriptTarget.Latest, true, ruta.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
const lineaDe = (archivo: ts.SourceFile, n: ts.Node) => archivo.getLineAndCharacterOfPosition(n.getStart(archivo)).line + 1;

// Las piezas que todavía cierran dejando el foco en `<body>`. Solo baja: la que aprende sale de aquí (la última prueba lo exige).
// Vacía desde que `<Cajon>` aprendió (2026-12-07): una hoja nueva devuelve el foco desde el primer día.
const FALTAN: string[] = [];

const veces = (texto: string, trozo: string) => texto.split(trozo).length - 1;

/** Lo que le falta a una hoja para devolver el foco, dicho como se arregla; vacío si ya lo hace. */
function loQueLeFalta(fuente: string): string[] {
  const foco = /const (\w+) = useFocoDeVuelta\(/.exec(fuente)?.[1];
  if (!foco) return ["const foco = useFocoDeVuelta() (components/ui/useFocoDeVuelta.ts)"];
  const cadaHoja = veces(fuente, `onCloseAutoFocus={${foco}.alCerrar}`) === veces(fuente, "<Dialog.Content");
  return [
    ...(fuente.includes(`${foco}.enlazar(`) ? [] : [`${foco}.enlazar(el) en el ref del Dialog.Content`]),
    ...(cadaHoja ? [] : [`onCloseAutoFocus={${foco}.alCerrar} en cada Dialog.Content`]),
  ];
}

describe("toda hoja devuelve el foco a quien la abrió (el candado)", () => {
  it("encuentra las hojas (no mira una carpeta vacía)", () => {
    expect(HOJAS.map((h) => h.ruta)).toEqual(expect.arrayContaining(["components/ui/Modal.tsx", "components/ui/Cajon.tsx"]));
  });

  it.each(HOJAS.filter((h) => !FALTAN.includes(h.ruta)).map((h) => [h.ruta, h.fuente] as const))("%s devuelve el foco al cerrarse", (ruta, fuente) => {
    expect(loQueLeFalta(fuente), `${ruta}: una hoja devuelve el foco como <Modal> (ADR-0736); le falta`).toEqual([]);
  });

  it("FALTAN solo guarda piezas que todavía no lo devuelven", () => {
    for (const ruta of FALTAN) {
      const hoja = HOJAS.find((h) => h.ruta === ruta);
      expect(hoja, `${ruta} ya no arma un Dialog.Content: sácala de FALTAN`).toBeDefined();
      expect(loQueLeFalta(hoja?.fuente ?? ""), `${ruta} ya devuelve el foco: sácala de FALTAN`).not.toEqual([]);
    }
  });
});

// ── Un cajón que pasa de registro dice a dónde vuelve el foco ──
// Con ↑ ↓ el cajón deja de mostrar el registro que lo abrió, y al cerrarse el foco volvía a la fila del PRIMERO (medido en Tráfico el
// 2026-12-07; en Libro y Recomendaciones, si las flechas cambiaban de página, a `<body>`). Lo arregla `alCerrarEnfocar`: la pantalla
// anota al cerrar la fila del registro que se miraba y el cajón la enfoca (ADR-0736).
//
// Contrato (3 líneas). PROMETE: que todo elemento de `components/` o `app/` que recibe `navegacion=` u `onNavegar=` (el `<Cajon>`, el
// cajón de una pantalla y la pantalla que se lo da) recibe también `alCerrarEnfocar=`, salvo los archivos de `SIN_VUELTA_A_LA_FILA`, y que
// esa lista no guarda uno que ya cumple. NO PROMETE: que la pantalla anote la fila correcta (se mide con el teclado; sin fila, vuelve a quien abrió).

type QuienPasa = { etiqueta: string; linea: number; vuelve: boolean };

/** Los elementos JSX que pasan de registro (reciben `navegacion` u `onNavegar`) y si reciben también `alCerrarEnfocar`. */
function quienesPasanDeRegistro(ruta: string, fuente: string): QuienPasa[] {
  if (!ruta.endsWith(".tsx") || (!fuente.includes("navegacion=") && !fuente.includes("onNavegar="))) return [];
  const archivo = leer(ruta, fuente);
  const hallados: QuienPasa[] = [];
  const visitar = (n: ts.Node) => {
    if (ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) {
      const props = n.attributes.properties.flatMap((p) => (ts.isJsxAttribute(p) ? [p.name.getText(archivo)] : []));
      if (props.includes("navegacion") || props.includes("onNavegar")) {
        hallados.push({ etiqueta: n.tagName.getText(archivo), linea: lineaDe(archivo, n), vuelve: props.includes("alCerrarEnfocar") });
      }
    }
    ts.forEachChild(n, visitar);
  };
  visitar(archivo);
  return hallados;
}

const PASAN_DE_REGISTRO = ARCHIVOS.map((a) => ({ ruta: a.ruta, elementos: quienesPasanDeRegistro(a.ruta, a.fuente) })).filter(
  (a) => a.elementos.length > 0,
);
const sinVuelta = (elementos: QuienPasa[]) => elementos.filter((e) => !e.vuelve).map((e) => `<${e.etiqueta}> (línea ${e.linea})`);

// Las pantallas cuyo cajón pasa de registro y todavía devuelve el foco a la fila que lo abrió. Solo baja: la que aprende sale de aquí
// (la última prueba lo exige). Cada cajón va con la pantalla que se lo da: los dos tienen que pedir la fila.
const SIN_VUELTA_A_LA_FILA = [
  "components/CajonMovimiento.tsx",
  "components/MovimientosLista.tsx",
  "components/GastosPanel.tsx",
  "components/PorPagarVistaRapida.tsx",
  "components/PorPagarLista.tsx",
  "components/ProveedorVistaRapida.tsx",
  "components/ProveedoresPanel.tsx",
  "components/RecepcionVistaRapida.tsx",
  "components/RecepcionesCompraLista.tsx",
];

describe("un cajón que pasa de registro dice a dónde vuelve el foco", () => {
  it("encuentra los cajones que pasan de registro (no mira una lista vacía)", () => {
    expect(PASAN_DE_REGISTRO.map((a) => a.ruta)).toEqual(
      expect.arrayContaining([
        "components/trafico/CajonPrendaTrafico.tsx",
        "components/trafico/usePrendaAbierta.tsx",
        "components/libro-reclamaciones/HojaCajon.tsx",
        "components/libro-reclamaciones/LibroPantalla.tsx",
        "components/recomendaciones/RecomendacionHoja.tsx",
        "components/recomendaciones/RecomendacionesPantalla.tsx",
      ]),
    );
  });

  it.each(PASAN_DE_REGISTRO.filter((a) => !SIN_VUELTA_A_LA_FILA.includes(a.ruta)).map((a) => [a.ruta, a.elementos] as const))(
    "%s pide la fila del registro que se miraba",
    (ruta, elementos) => {
      expect(sinVuelta(elementos), `${ruta}: con navegacion u onNavegar va también alCerrarEnfocar (ADR-0736); no lo recibe`).toEqual([]);
    },
  );

  it("SIN_VUELTA_A_LA_FILA solo guarda pantallas que todavía no la piden", () => {
    for (const ruta of SIN_VUELTA_A_LA_FILA) {
      const a = PASAN_DE_REGISTRO.find((x) => x.ruta === ruta);
      expect(a, `${ruta} ya no pasa de registro: sácala de SIN_VUELTA_A_LA_FILA`).toBeDefined();
      expect(sinVuelta(a?.elementos ?? []), `${ruta} ya pide la fila: sácala de SIN_VUELTA_A_LA_FILA`).not.toEqual([]);
    }
  });
});

// ── Nunca un temporizador propio que devuelva el foco ──
// La hoja devuelve el foco un tick después de irse. Un temporizador que enfoca algo «si el foco quedó en `<body>`» llega después y no
// hace nada: así perdió Tráfico su vuelta a la última prenda (2026-12-07, ADR-0736). El destino se le pide a la hoja con `alCerrarEnfocar`.
//
// Contrato (3 líneas). PROMETE: que ningún `setTimeout`, `requestAnimationFrame` ni `queueMicrotask` de `components/` o `app/` mira
// `document.activeElement` y `document.body` para enfocar algo. ASUME: la función va escrita en la llamada. NO PROMETE: mirar un efecto
// (`useEffect`) que lo haga: el loader (`Espera.tsx`) y la caja que abre (`CajaCerrada.tsx`) devuelven así el foco que ellos se llevaron.

const TEMPORIZADORES = new Set(["setTimeout", "requestAnimationFrame", "queueMicrotask"]);

/** Las líneas donde un temporizador enfoca algo si el foco quedó en `<body>`. */
function vueltasConTemporizador(ruta: string, fuente: string): number[] {
  if (!fuente.includes("document.body")) return [];
  const archivo = leer(ruta, fuente);
  const lineas: number[] = [];
  const visitar = (n: ts.Node) => {
    if (ts.isCallExpression(n)) {
      const quien = ts.isPropertyAccessExpression(n.expression) ? n.expression.name.text : ts.isIdentifier(n.expression) ? n.expression.text : "";
      const [hacer] = n.arguments;
      if (TEMPORIZADORES.has(quien) && hacer && (ts.isArrowFunction(hacer) || ts.isFunctionExpression(hacer))) {
        const cuerpo = hacer.getText(archivo);
        if (cuerpo.includes("activeElement") && cuerpo.includes("document.body") && cuerpo.includes(".focus(")) lineas.push(lineaDe(archivo, n));
      }
    }
    ts.forEachChild(n, visitar);
  };
  visitar(archivo);
  return lineas;
}

// Lo que tenía Tráfico hasta el 2026-12-07 (`components/trafico/usePrendaAbierta.tsx`), tal cual.
const TRAFICO_ANTES = `
  const cerrar = () => {
    const id = p?.id;
    setAbierta(null);
    setTimeout(() => {
      if (document.activeElement && document.activeElement !== document.body) return;
      contenedor.current?.querySelector<HTMLElement>(\`[data-prenda="\${id}"]\`)?.focus();
    }, 50);
  };`;

describe("nunca un temporizador propio que devuelva el foco", () => {
  it("reconoce la vuelta con temporizador que tenía Tráfico", () => {
    expect(vueltasConTemporizador("usePrendaAbierta.tsx", TRAFICO_ANTES)).toEqual([5]);
  });

  it("no confunde un temporizador que enfoca sin mirar dónde quedó el foco", () => {
    const fuente = "const b = document.body;\nsetTimeout(() => raiz.current?.focus({ preventScroll: true }), 80);";
    expect(vueltasConTemporizador("PanelTalla.tsx", fuente)).toEqual([]);
  });

  it("ningún archivo devuelve el foco con su propio temporizador", () => {
    const halladas = ARCHIVOS.flatMap(({ ruta, fuente }) => vueltasConTemporizador(ruta, fuente).map((l) => `${ruta}:${l}`));
    expect(halladas, "el destino se le pide a la hoja con alCerrarEnfocar (ADR-0736), no a un temporizador").toEqual([]);
  });
});
