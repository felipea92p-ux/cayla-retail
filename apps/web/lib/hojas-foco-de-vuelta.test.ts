import { readdirSync, readFileSync } from "node:fs";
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
const HOJAS = RAICES.flatMap((raiz) => {
  const dir = new URL(`../${raiz}/`, import.meta.url);
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .map((f) => f.replaceAll("\\", "/"))
    .filter((f) => f.endsWith(".tsx"))
    .map((f) => ({ ruta: `${raiz}/${f}`, fuente: readFileSync(new URL(f, dir), "utf8") }));
}).filter(({ fuente }) => fuente.includes("<Dialog.Content"));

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
