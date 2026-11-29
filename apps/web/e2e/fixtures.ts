// La pieza común de cada prueba del dinero (ADR-0723).
//
// `abrir(cuenta, sede)` da una pestaña ya con sesión y parada en la sede pedida (la misma cookie que pone el selector de la
// cabecera), con dos vigías:
//   · LA RED. Todo pedido del navegador que no vaya a esta máquina se corta y se anota en el informe. Del lado del servidor no
//     sale nada: los comprobantes van al Lucode FALSO de esta máquina (ADR-0378) y el padrón está apagado (`PADRON_SUNAT_PUBLICO=no`).
//   · LA BASE. Antes de la prueba se saca la foto de las invariantes de /chaos y, al terminar, se exige que no haya ninguna
//     violación nueva: lo grave de un camino del dinero no es la pantalla caída, es el descuadre que nadie ve.

import { test as base, expect, type Page } from "@playwright/test";
import { fotoDeInvariantes, idDeSede, invariantesNuevas } from "./base";
import { BASE_URL, esLocal, type Cuenta } from "./entorno";
import { archivoDeSesion } from "./sesiones";

type Abrir = (cuenta: Cuenta, sede: string) => Promise<Page>;

export const test = base.extend<{ abrir: Abrir; invariantes: void }>({
  // Lo que la prueba pidió con `test.use` (el ancho del celular, el toque) llega por estos fixtures, como en el `page` de siempre.
  abrir: async ({ browser, viewport, isMobile, hasTouch, locale, timezoneId }, usar, info) => {
    const afuera = new Set<string>();
    const contextos: Awaited<ReturnType<typeof browser.newContext>>[] = [];
    await usar(async (cuenta, sede) => {
      const contexto = await browser.newContext({ viewport, isMobile, hasTouch, locale, timezoneId, storageState: archivoDeSesion(cuenta) });
      contextos.push(contexto);
      await contexto.addCookies([{ name: "cayla_ubicacion_activa", value: idDeSede(sede), url: BASE_URL }]);
      await contexto.route("**/*", (ruta) => {
        const { protocol, host, hostname } = new URL(ruta.request().url());
        if (!/^https?:$/.test(protocol) || esLocal(hostname)) return ruta.continue();
        afuera.add(host);
        return ruta.abort("blockedbyclient");
      });
      return contexto.newPage();
    });
    for (const contexto of contextos) await contexto.close();
    if (afuera.size) info.annotations.push({ type: "red cortada", description: [...afuera].sort().join(", ") });
  },

  invariantes: [
    async ({}, usar) => {
      const foto = fotoDeInvariantes();
      await usar();
      expect(invariantesNuevas(foto), "el camino dejó la base en un estado que el negocio declara imposible").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
