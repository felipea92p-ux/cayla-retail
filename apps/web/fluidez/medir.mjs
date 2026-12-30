#!/usr/bin/env node
/**
 * Mide, en local y como un celular (375 × 812, pantalla táctil), qué le cuesta al navegador cada cuadro mientras un dedo baja una hoja
 * y mientras se despliega un grupo del menú lateral (ADR-0778). El dedo va por el protocolo del navegador (`Input.dispatchTouchEvent`):
 * son toques de verdad, no eventos inventados en la página.
 *
 *   pnpm --filter web fluidez:medir -- [--base http://localhost:3010] [--cpu 4] [--gpu no] [--ruta /clientas] [--boton "Nuevo cliente"]
 *
 * QUÉ MIRAR. Los CONTEOS no dependen de la máquina y son lo que hay que cuidar:
 *   · «elementos por recálculo»: a cuántos elementos les rehace el estilo cada cuadro. Mover una hoja debe dar 4 o 5 (la hoja, el velo y
 *     lo de atrás). Si da cientos, un selector está haciendo rehacer la página: `pnpm --filter web fluidez:selectores`.
 *   · «layouts»: cuántas veces recalcula posiciones. Mientras el dedo lleva la hoja deben ser pocos (solo el asa que se estira).
 * Los TIEMPOS (cuadros por segundo, tirones) dependen de qué más corre en la máquina: sirven para comparar dos corridas seguidas, no
 * como número absoluto. `--cpu 4 --gpu no` simula un equipo modesto (el método de ADR-0623).
 *
 * Entra con la cuenta del seed (la de `tema/cuentas.mjs`), enciende las animaciones en ese navegador y se niega a correr fuera de
 * localhost. No guarda nada en la base: abre una hoja y la cierra sin llenarla.
 */
import { chromium } from "playwright";
import { CUENTAS } from "../tema/cuentas.mjs";
import { abrirContexto } from "../tema/motor/sesion.mjs";

const arg = (n, d) => {
  const i = process.argv.indexOf(`--${n}`);
  return i >= 0 ? process.argv[i + 1] : d;
};
const BASE = arg("base", "http://localhost:3010");
const CPU = Number(arg("cpu", "4"));
const GPU = arg("gpu", "no") === "si";
const RUTA = arg("ruta", "/clientas");
const BOTON = arg("boton", "Nuevo cliente");

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const navegador = await chromium.launch({ args: GPU ? [] : ["--disable-gpu"] });
const ctx = await abrirContexto(navegador, CUENTAS.find((c) => c.clave === "admin"), { baseUrl: BASE, tema: "claro", viewport: { width: 375, height: 812 }, escala: 2 });
await ctx.addInitScript(() => {
  try {
    localStorage.setItem("cayla-movimiento", "vivo");
    localStorage.setItem("cayla-liviano", "no");
  } catch {
    // ventana privada: se mide con lo que haya
  }
});
const page = await ctx.newPage();
const cdp = await ctx.newCDPSession(page);
await cdp.send("Performance.enable");
const metricas = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));

/** Corre `accion` y devuelve lo que costó: cuadros, recálculos de estilo (y a cuántos elementos), layouts. */
async function medir(nombre, accion) {
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU });
  await page.evaluate(() => {
    const m = (window.__fluidez = { cuadros: [], sigue: true });
    const paso = (t) => {
      m.cuadros.push(t);
      if (m.sigue) requestAnimationFrame(paso);
    };
    requestAnimationFrame(paso);
  });
  await navegador.startTracing(page, { categories: ["devtools.timeline"] });
  const antes = await metricas();
  const t0 = Date.now();
  await accion();
  const ms = Date.now() - t0;
  const despues = await metricas();
  const eventos = JSON.parse((await navegador.stopTracing()).toString()).traceEvents;
  const cuadros = await page.evaluate(() => {
    window.__fluidez.sigue = false;
    return window.__fluidez.cuadros;
  });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  const d = cuadros.slice(1).map((t, i) => t - cuadros[i]);
  const elementos = eventos.filter((e) => e.name === "UpdateLayoutTree" && e.ph === "X").map((e) => e.args?.elementCount ?? 0).sort((a, b) => a - b);
  return {
    caso: nombre,
    "cuadros/s": +(d.length / (ms / 1000)).toFixed(1),
    "tirones (>33 ms)": d.filter((x) => x > 33.4).length,
    "(>50 ms)": d.filter((x) => x > 50).length,
    "elementos por recálculo": elementos[Math.floor(elementos.length / 2)] ?? 0,
    "el mayor": elementos[elementos.length - 1] ?? 0,
    "estilo ms": Math.round((despues.RecalcStyleDuration - antes.RecalcStyleDuration) * 1000),
    layouts: despues.LayoutCount - antes.LayoutCount,
  };
}

/** Un dedo: baja (o corre) en `ms`, se queda `quieto` y suelta. */
async function dedo({ x, y, dx = 0, dy = 0, ms = 600, quieto = 80 }) {
  const n = Math.max(8, Math.round(ms / 16));
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let i = 1; i <= n; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + (dx * i) / n, y: y + (dy * i) / n }] });
    await dormir(ms / n);
  }
  await dormir(quieto);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

const filas = [];

// ---------- La hoja ----------
await page.goto(BASE + RUTA, { waitUntil: "networkidle" });
await dormir(1500);
const total = await page.evaluate(() => document.querySelectorAll("*").length);
const abrir = async () => {
  await page.getByRole("button", { name: new RegExp(BOTON, "i") }).first().tap();
  await page.locator("[role=dialog]").first().waitFor({ state: "visible" });
  await dormir(1200);
};
await abrir();
const caja = await page.locator("[role=dialog]").first().boundingBox();
const x = 187;
const y = Math.round(caja.y + 60);
filas.push(await medir("hoja: el dedo la baja 120 px y la suelta (vuelve)", async () => {
  await dedo({ x, y, dy: 120, ms: 700 });
  await dormir(600);
}));
filas.push(await medir("hoja: el dedo la pasea 2 s sin soltar", async () => {
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  for (let i = 1; i <= 120; i++) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + 28 + (130 * (1 - Math.cos((i / 120) * Math.PI * 4))) / 2 }] });
    await dormir(16);
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y: y + 30 }] });
  await dormir(120);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await dormir(600);
}));
filas.push(await medir("hoja: el dedo la tira y se cierra", async () => {
  await dedo({ x, y, dy: 380, ms: 260, quieto: 0 });
  await dormir(900);
}));
if ((await page.locator("[role=dialog]").count()) > 0) console.log("⚠ La hoja no se cerró con el tirón: revisa el gesto antes de creer los números.");

// ---------- El menú lateral ----------
await page.getByRole("button", { name: /abrir.*men|^men[uú]/i }).first().tap();
await dormir(1300);
const grupos = page.locator("aside nav button[aria-expanded]");
for (const i of [0, 1].filter((k) => k < 2)) {
  const g = grupos.nth(i);
  const texto = (await g.innerText()).replace(/\s+/g, " ").trim();
  filas.push(await medir(`menú: desplegar «${texto}»`, async () => {
    await g.tap();
    await dormir(900);
  }));
}
filas.push(await medir("menú: el dedo lo lleva a la izquierda y se cierra", async () => {
  await dedo({ x: 220, y: 500, dx: -200, ms: 420, quieto: 0 });
  await dormir(800);
}));

console.log(`\n${RUTA} a 375 px · ${total} elementos en la página · procesador ${CPU}× más lento · ${GPU ? "con" : "sin"} tarjeta gráfica\n`);
console.table(filas);
await navegador.close();
