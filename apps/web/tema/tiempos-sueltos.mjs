#!/usr/bin/env node
/**
 * Los cuatro tiempos con nombre en todo el ERP (ADR-0611, act. 2026-12-29). Definición única de qué es un «tiempo suelto»: la usan
 * `lib/tiempos-con-nombre.test.ts` (el candado) y `pnpm --filter web tema:tiempos` (la lista, para una persona).
 *
 * Un tiempo suelto es la DURACIÓN de una transición o una animación escrita con un número en vez de `var(--t-resp | cambio | hoja | momento)`.
 * No cuentan: lo que dura 20 ms o menos (la versión quieta), lo que está en bucle (una señal de espera), y las tres familias de abajo.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const WEB = join(fileURLToPath(new URL(".", import.meta.url)), "..");

/** Coreografías que Felipe aprobó (ADR-0136 y `.claude/rules/movimiento-excepciones.md`): conservan sus propios tiempos. Una hoja nueva entra solo si él la aprueba. */
export const EXCEPCIONES = {
  "observatorio.css": "Observatorio (ADR-0322)",
  "vidrio/observatorio.css": "Observatorio (ADR-0322)",
  "vista-rapida.css": "vista rápida de producto (act. 2026-10-05)",
  "historial-prenda.css": "su página «Historial» (ADR-0354)",
  "movimientos-sellos.css": "Movimientos (ADR-0353)",
  "traslados-pases.css": "Traslados, la billetera de pases (ADR-0355)",
  "analisis.css": "Análisis (ADR-0357)",
  "analisis-b.css": "Análisis (ADR-0357)",
  "analisis-ficha.css": "Análisis (ADR-0357)",
  "analisis-pedir.css": "Análisis (ADR-0357)",
  "analisis-quieta.css": "Análisis (ADR-0357)",
  "recordatorio-cierre.css": "aviso de cierre de caja (ADR-0359)",
  "ventas-sin-registrar.css": "Ventas sin registrar (ADR-0360)",
  "gasto-rapido.css": "gasto rápido de Caja (ADR-0368)",
  "guias.css": "guías interactivas (ADR-0389)",
  "login.css": "login y entrada (act. 2026-10-13)",
  "aventurero.css": "Aventurero (act. 2026-10-15)",
  "tienda-web.css": "Tienda web (ADR-0430)",
  "trafico.css": "Tráfico (ADR-0495)",
  "sellos.css": "Insignias (ADR-0481)",
  "campana-hoja.css": "hoja de una campaña (ADR-0488)",
  "campana-efectos.css": "efectos de campaña, copia igual a la de la tienda (ADR-0616)",
  "telar.css": "El telar de Finanzas (ADR-0493)",
  "finanzas-dinero.css": "El telar de Finanzas (ADR-0493)",
  "ajuste-modelo.css": "Ajustar stock (ADR-0494)",
  "avisos.css": "los avisos y la gota (ADR-0146, ADR-0422)",
  "recepcion-viva.css": "Recibir mercadería (ADR-0575)",
  "vidrio/recibir-mesa.css": "Recibir mercadería (ADR-0575, ADR-0604)",
  "perfil-vidrio.css": "Mi perfil (act. 2026-10-31)",
  "vidrio/vitrinas-sedes.css": "vitrinas de Empresa y tiendas (act. 2026-11-04)",
  "vidrio/config-vistas.css": "vistas de Configuración (act. 2026-11-05)",
  "vidrio/rendimiento.css": "Rendimiento (ADR-0610)",
  "vidrio/estados.css": "Estados financieros (ADR-0611)",
  "estados-financieros.css": "Estados financieros (ADR-0611)",
  "vidrio/fusionar.css": "Fusionar productos repetidos (ADR-0650)",
  "caja-cerrada.css": "la persiana de Caja cerrada (ADR-0301)",
  "inicio-almacen.css": "Inicio de Almacén (ADR-0292)",
  "rotulos-brother.css": "la Brother y su tira (ADR-0366)",
  "club-publico.css": "página pública del club, con su propia curva",
  "comprobantes-rebote.css": "Por pagar y la factura pagada (act. 2026-12-29)",
  "movimiento.css": "el modo quieto y sus señales (ADR-0625)",
};

/** La hoja, el cajón y el menú lateral: van en pareja con el gesto del dedo y con su temporizador (ADR-0479; /movimiento, reglas 8 y 9). El despliegue
 *  de un grupo del lateral va aquí porque Felipe lo pidió más pausado: el corto era «muy brusco» (vidrio/marco.css). */
export const FAMILIA_HOJA = /\.anim-salida|\.anim-velo-salida|\.anim-modal-sale|\.cascada-modal|\.cajon-hoja|\.anim-cajon|\.cajon-lateral|\.hoja-cobro|\.marco-riel\[data-cajon|\.lateral-hij/;

/** Destellos de «mira aquí»: su tiempo es de lectura, no de movimiento (una fila recién guardada que hay que encontrar). Solo color, halo u opacidad. */
export const SENALES = new Set([
  "cayla-fila-recien", "cayla-tope", "cayla-brillo", "vivo-destello", "vivo-delta", "vivo-onda", "cayla-destello-fila", "cayla-destello-ok", "cayla-destello-lectura", "cayla-onda",
  "parecidas-aro", "hilo-llamado", "hilo-pulso", "hilo-destello", "hilo-aro", "acompana-onda", "taller-sellado", "taller-pulso", "rc-pulso", "cc-destello", "eqp-fila-leida",
  "compra-llega", "compra-pulso", "mcm-luz", "marca-destello", "cayla-aviso-linea-destello", "cfg-visto", "vg-visto-sale", "cayla-version-luz", "cayla-version-apaga",
]);

/** Componentes de esas mismas excepciones que llevan su tiempo en una utilidad. */
export const EXCEPCIONES_TSX = { "components/existencias/PanelTalla.tsx": "Ajustar stock (ADR-0494)", "components/historial-prenda/CostoPrenda.tsx": "Historial de la prenda (ADR-0354)" };

const archivos = (dir, fin) => readdirSync(join(WEB, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? archivos(`${dir}/${e.name}`, fin) : e.name.endsWith(fin) ? [`${dir}/${e.name}`] : []));
const blanco = (s) => s.replace(/[^\n]/g, " ");
const linea = (s, i) => s.slice(0, i).split("\n").length;

/** Parte «a 1s, b 2s» por las comas de afuera de un paréntesis. */
function tramos(valor) {
  const out = [];
  let hondo = 0, desde = 0;
  for (let i = 0; i <= valor.length; i++) {
    const c = valor[i];
    if (c === "(") hondo++;
    else if (c === ")") hondo--;
    else if ((c === "," && hondo === 0) || c === undefined) { out.push(valor.slice(desde, i)); desde = i + 1; }
  }
  return out;
}

/** Los tiempos sueltos de una hoja: `[{ linea, selector, texto, ms }]`. */
export function sueltosDeCss(css) {
  const s = css.replace(/\/\*[\s\S]*?\*\//g, blanco);
  const out = [];
  for (const m of s.matchAll(/(?<![\w-])(transition|animation)(-duration)?\s*:\s*([^;{}]+)/g)) {
    let k = m.index, hondo = 0;
    while (k-- > 0) { if (s[k] === "}") hondo++; else if (s[k] === "{" && hondo-- === 0) break; }
    const selector = s.slice(Math.max(s.lastIndexOf("}", k - 1), s.lastIndexOf("{", k - 1), s.lastIndexOf(";", k - 1)) + 1, k).trim().replace(/\s+/g, " ");
    if (FAMILIA_HOJA.test(selector)) continue;
    for (const t of tramos(m[3])) {
      if (/\binfinite\b/.test(t) || /var\(--t-/.test(t)) continue;
      const sinFunciones = t.replace(/[\w-]+\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)/g, blanco);
      const d = /(?<![\w.-])(\d*\.?\d+)(ms|s)\b/.exec(sinFunciones);
      if (!d) continue;
      const ms = Number(d[1]) * (d[2] === "s" ? 1000 : 1);
      if (ms <= 20 || sinFunciones.split(/\s+/).some((p) => SENALES.has(p))) continue;
      out.push({ linea: linea(s, m.index), selector, texto: t.trim().replace(/\s+/g, " "), ms });
    }
  }
  return out;
}

/** Los de un componente: `duration-200`, `duration-[420ms]`, `transition-all` y una `[animation:…]` con número que no esté en bucle. */
export function sueltosDeTsx(tsx) {
  return [...tsx.matchAll(/(?<![\w-])(?:duration-(?:\d+|\[[\d.]+m?s\])|transition-all(?![\w-])|\[animation:[^\]]*?\d+m?s[^\]]*\])/g)]
    .filter((m) => !/infinite/.test(m[0]))
    .map((m) => ({ linea: linea(tsx, m.index), texto: m[0] }));
}

export function sueltosDelErp() {
  const css = archivos("app", ".css").filter((r) => !(r.replace("app/estilos/", "") in EXCEPCIONES)).flatMap((r) => sueltosDeCss(readFileSync(join(WEB, r), "utf8")).map((x) => ({ archivo: r, ...x })));
  const tsx = [...archivos("components", ".tsx"), ...archivos("app", ".tsx")].filter((r) => !(r in EXCEPCIONES_TSX)).flatMap((r) => sueltosDeTsx(readFileSync(join(WEB, r), "utf8")).map((x) => ({ archivo: r, ...x })));
  return [...css, ...tsx];
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const lista = sueltosDelErp();
  for (const x of lista) console.log(`${relative(process.cwd(), join(WEB, x.archivo))}:${x.linea}  ${x.selector ?? ""}  ${x.texto}`);
  console.log(lista.length ? `\n${lista.length} tiempos sueltos: usa var(--t-resp | --t-cambio | --t-hoja | --t-momento) o duration-(--t-…).` : "✓ Ningún tiempo suelto fuera de las excepciones aprobadas.");
  process.exit(lista.length ? 1 : 0);
}
