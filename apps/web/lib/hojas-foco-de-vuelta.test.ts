import { describe, expect, it } from "vitest";
import { aQuienDevolverElFoco, cadenaAlAbrir, type Candidato } from "./hojas-foco-de-vuelta";

// «El foco vuelve a quien abrió la hoja» (ADR-0736). Los elementos son nombres: la decisión no necesita navegador.
// Lo que rompe cada prueba está en su nombre; las del navegador (Radix, el modo estricto de React, el teclado) se miden en la pantalla.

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
