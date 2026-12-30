#!/usr/bin/env node
/**
 * Busca, en local y a varios anchos, textos que se cortan a la mitad («+ Color, 2 má»: Felipe, 2026-12-29). Pasa cuando un botón se encoge por debajo de lo que
 * dice o cuando una fila recorta lo que no le cabe, y a simple vista solo se nota si alguien mira ese ancho con esos datos.
 *
 *   pnpm --filter web textos:cortados -- [--base-url http://localhost:3010] [--sesion sesion.json] [/recibir,/recibir/envio/<id>]
 *
 * Mide cada trozo de texto contra la caja de su botón y contra todo lo que lo recorta más arriba, y el ejemplo de cada campo vacío contra su caja. Lo que se alcanza deslizando no cuenta. Un «…» puesto a propósito
 * (`text-overflow: ellipsis`) tampoco es una falla, pero se cuenta aparte y `--puntos` dice cuáles: si es un nombre, mejor que baje de línea. Sale con 1 si encuentra alguno. `CHROMIUM=<ruta>` usa ese navegador en vez del de Playwright. Entra con la cuenta del seed (datos inventados). Se niega a correr fuera de localhost.
 */
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { CLAVE_LOCAL, CUENTAS } from "../tema/cuentas.mjs";

const args = process.argv.slice(2).filter((a) => a !== "--");
const i = args.indexOf("--base-url");
const BASE = i >= 0 ? args.splice(i, 2)[1] : "http://localhost:3010";
if (!/^http:\/\/(([a-z0-9-]+\.)?localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) throw new Error("Solo corre contra localhost.");
const k = args.indexOf("--puntos");
const PUNTOS = k >= 0 && args.splice(k, 1).length > 0;
const j = args.indexOf("--sesion");
const SESION = j >= 0 ? args.splice(j, 2)[1] : null;
const RUTAS = args[0] ? args[0].split(",") : ["/recibir", "/vender", "/cambios", "/devoluciones", "/caja", "/inventario", "/compras"];
const ANCHOS = [360, 375, 430, 768, 1024, 1280, 1440, 1920];

/** Corre en la página. Devuelve cuántos textos midió y cada uno que se sale de su botón o que algo de más arriba corta por el costado. */
export function buscarCortados() {
  const CONTROL = "button,a[href],[role=button],[role=tab],[role=radio],summary,.btn-cayla";
  const paseo = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: (t) => (t.textContent.trim() ? 1 : 2) });
  const vistos = new Map();
  const conPuntos = new Set();
  let medidos = 0;
  for (let t = paseo.nextNode(); t; t = paseo.nextNode()) {
    const padre = t.parentElement;
    if (!padre || padre.closest("[hidden],nextjs-portal,script,style,noscript")) continue;
    if (!padre.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const rango = document.createRange();
    rango.selectNodeContents(t);
    const trozos = [...rango.getClientRects()].filter((r) => r.width > 1);
    if (!trozos.length) continue;
    medidos += 1;
    const control = padre.closest(CONTROL);
    const caja = control?.getBoundingClientRect();
    let izq = caja ? caja.left : -Infinity;
    let der = caja ? caja.right : Infinity;
    let callar = false;
    let seDesliza = false;
    for (let p = padre; p && p !== document.body; p = p.parentElement) {
      const c = getComputedStyle(p);
      const r = p.getBoundingClientRect();
      // Solo para el lector de pantalla (1 px), o un «…» puesto a propósito.
      if ((r.width <= 2 || r.height <= 2) && c.overflowX !== "visible") callar = true;
      if (c.textOverflow === "ellipsis" && c.overflowX !== "visible") {
        callar = true;
        if (r.width > 2 && p.scrollWidth > p.clientWidth + 1) conPuntos.add(p.textContent.trim().replace(/\s+/g, " ").slice(0, 60));
      }
      // Lo que se desliza a propósito (`auto`, `scroll`) corta en su borde y se alcanza deslizando: de ahí para arriba ya no cuenta.
      seDesliza = c.overflowX === "auto" || c.overflowX === "scroll";
      if (callar || seDesliza) break;
      if (c.overflowX === "hidden" || c.overflowX === "clip") {
        izq = Math.max(izq, r.left);
        der = Math.min(der, r.right);
      }
    }
    if (callar) continue;
    // El borde de la pantalla también corta: un botón más ancho que su columna se va por la derecha sin que nada de más arriba lo recorte.
    if (!seDesliza) {
      izq = Math.max(izq, 0);
      der = Math.min(der, document.documentElement.clientWidth);
    }
    // Del todo afuera no es un texto cortado: es algo guardado (la otra cara de un carrusel).
    const fuera = trozos.reduce((a, r) => (r.right <= izq || r.left >= der ? a : Math.max(a, izq - r.left, r.right - der)), 0);
    if (fuera <= 1) continue;
    const de = control ?? padre;
    vistos.set(de.textContent.trim().replace(/\s+/g, " ").slice(0, 48), { fuera: Math.round(fuera), clase: String(de.className?.baseVal ?? de.className ?? "").split(/\s+/).slice(0, 3).join(".") });
  }
  // El ejemplo de un campo vacío: el navegador lo corta en el borde de la caja, sin «…» y sin que haya un texto que medir.
  const pluma = document.createElement("canvas").getContext("2d");
  for (const campo of document.querySelectorAll("input[placeholder],textarea[placeholder]")) {
    if (campo.value || !campo.placeholder.trim() || campo.closest("[hidden],nextjs-portal") || !campo.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const c = getComputedStyle(campo, "::placeholder");
    const caja = getComputedStyle(campo);
    const libre = campo.clientWidth - parseFloat(caja.paddingLeft) - parseFloat(caja.paddingRight);
    if (libre <= 2) continue;
    medidos += 1;
    pluma.font = `${c.fontWeight} ${c.fontSize} ${c.fontFamily}`;
    // Un área de texto baja de línea: ahí solo se corta una palabra más larga que la caja.
    const trozos = campo.tagName === "TEXTAREA" ? campo.placeholder.split(/\s+/) : [campo.placeholder];
    const fuera = Math.max(...trozos.map((x) => pluma.measureText(x).width + (parseFloat(c.letterSpacing) || 0) * x.length)) - libre;
    if (fuera > 1) vistos.set(`(ejemplo) ${campo.placeholder}`.slice(0, 48), { fuera: Math.round(fuera), clase: String(campo.className).split(/\s+/).slice(0, 3).join(".") });
  }
  return { medidos, conPuntos: [...conPuntos], cortados: [...vistos].map(([texto, d]) => ({ texto, ...d })) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const navegador = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
  const page = await (await navegador.newContext({ viewport: { width: 1280, height: 900 }, ...(SESION ? { storageState: SESION } : {}) })).newPage();
  if (!SESION) {
    await page.goto(`${BASE}/login`);
    await page.locator("input[type=email], input[name=email]").first().fill(CUENTAS.find((c) => c.clave === "admin").correo);
    await page.locator("input[type=password]").first().fill(CLAVE_LOCAL);
    await page.keyboard.press("Enter");
    await page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 60000 });
  }

  let total = 0;
  let textos = 0;
  const puntos = new Map();
  for (const ruta of RUTAS) {
    for (const ancho of ANCHOS) {
      await page.setViewportSize({ width: ancho, height: 900 });
      await page.goto(BASE + ruta);
      await page.waitForLoadState("networkidle", { timeout: 20000 }).catch(() => {}); // relleno-a-proposito: una pantalla que sondea nunca queda quieta; se mide igual
      await page.waitForTimeout(1500);
      const { medidos, cortados, conPuntos } = await page.evaluate(buscarCortados);
      // Una pantalla que no cargó no tiene textos cortados: que no pase por buena.
      if (medidos < 15) throw new Error(`${ruta} a ${ancho} px solo tiene ${medidos} textos: ¿cargó la pantalla?`);
      textos += medidos;
      for (const t of conPuntos) puntos.set(`${ruta}: «${t}»`, [...(puntos.get(`${ruta}: «${t}»`) ?? []), ancho]);
      for (const c of cortados) {
        total += 1;
        console.log(`${ruta} a ${ancho} px: «${c.texto}» se sale ${c.fuera} px (.${c.clase})`);
      }
    }
  }
  await navegador.close();
  if (PUNTOS) for (const [t, anchos] of puntos) console.log(`Con «…» ${t} (${anchos.join(", ")} px)`);
  else if (puntos.size) console.log(`${puntos.size} textos terminan en «…» a propósito: --puntos dice cuáles.`);
  console.log(total ? `${total} textos cortados.` : `Ningún texto cortado entre ${textos} medidos en ${RUTAS.join(", ")} (${ANCHOS.join(", ")} px).`);
  process.exit(total ? 1 : 0);
}
