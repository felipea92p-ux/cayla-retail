/**
 * ¿El PR toca los caminos del dinero? Decide si corren las pruebas de navegador de `apps/web/e2e/` (ADR-0723).
 *
 * EL PROBLEMA. Las pruebas de punta a punta levantan la base con login y API, el ERP y un Chrome: ~6 minutos de runner. Correrlas
 * en cada PR gastaría minutos en los que no pueden romper nada (un documento, la tienda online, una pantalla de Compras). Pero un
 * PR que «no toca Vender» puede romper el cobro igual: cambiando el `<Modal>` que usa el cobro, la función de la base que guarda la
 * venta o el seed. Por eso no se decide por carpetas, sino por lo que esas pantallas de verdad usan.
 *
 * QUÉ CUENTA COMO TOCARLOS (cualquiera basta):
 *   · un archivo de `apps/web` que alcanzan, siguiendo sus imports, las pantallas de los cuatro caminos (Vender, Caja,
 *     Devoluciones y Traslados), sus `layout.tsx`, el login, `proxy.ts` y las rutas `/api/…` que esos archivos llaman;
 *   · una migración que nombra una función que esos archivos llaman (`.rpc("…")`), una que las pruebas usan para preparar, o una
 *     tabla del dinero (ventas, pagos, stock, movimientos, caja, comprobantes, devoluciones, traslados);
 *   · lo que arma el entorno de las pruebas: las propias pruebas, el seed, la configuración de la base, el Lucode falso, el
 *     detector de invariantes de /chaos, los paquetes compartidos, las dependencias y el propio CI.
 * Ante la duda, sí: si este script no puede leer el grafo, las pruebas corren.
 */
import { construirGrafo, alcanzables } from "../focus/escanear.mjs";

const WEB = "apps/web/";

/** Las pantallas de los cuatro caminos del dinero (y el login, por donde entran las pruebas). */
export const PANTALLAS = [
  `${WEB}app/(app)/vender/page.tsx`,
  `${WEB}app/(app)/caja/page.tsx`,
  `${WEB}app/(app)/devoluciones/page.tsx`,
  `${WEB}app/(app)/inventario/traslados/nuevo/page.tsx`,
  `${WEB}app/(app)/inventario/traslados/(billetera)/page.tsx`,
  `${WEB}app/(app)/inventario/traslados/(billetera)/[id]/page.tsx`,
  `${WEB}app/login/page.tsx`,
];

/** Lo que envuelve a toda pantalla sin que ninguna lo importe. */
const SIEMPRE = [`${WEB}proxy.ts`, `${WEB}instrumentation.ts`, `${WEB}instrumentation-client.ts`, `${WEB}next.config.ts`];

/** Lo que arma el entorno de las pruebas: si cambia, pueden romperse aunque el ERP no cambie. */
const ENTORNO = [
  /^apps\/web\/e2e\//,
  /^apps\/web\/(package\.json|tsconfig\.json)$/,
  /^supabase\/(seed\.sql|config\.toml|0000_local_stub_dynamic\.sql\.example)$/,
  /^scripts\/pruebas\/lucode_falso\.mjs$/,
  /^scripts\/chaos\/invariantes\.mjs$/,
  /^scripts\/focus\/escanear\.mjs$/,
  /^scripts\/ci\/(alcance|caminos-del-dinero)\.mjs$/,
  /^packages\//,
  /^(package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|\.nvmrc)$/,
  /^\.github\/workflows\/ci\.yml$/,
];

/** Las funciones que las pruebas llaman directo para preparar su punto de partida (`apps/web/e2e/base.ts`, `venta.ts`). */
const FUNCIONES_DE_LAS_PRUEBAS = [
  "registrar_venta",
  "mover_interno",
  "ajustar_inventario",
  "abrir_caja",
  "cerrar_caja",
  "registrar_serie_comprobante",
  "fn_calcular_esperado_caja",
  "actualizar_transmision_comprobante",
];

/** Las tablas donde vive el dinero y el stock de estos caminos. Una migración que las nombra puede cambiar lo que dejan. */
const TABLAS_DEL_DINERO = [
  "ventas",
  "venta_items",
  "venta_pagos",
  "stock",
  "movimientos",
  "cajas",
  "comprobantes",
  "series_comprobantes",
  "devoluciones",
  "devolucion_items",
  "transferencias",
  "transferencia_items",
  "transferencia_recepciones",
];

const MIGRACION = /^supabase\/migrations\/[^/]+\.sql$/;
const LAYOUTS = ["layout.tsx", "template.tsx", "loading.tsx", "error.tsx"];

/** Los `layout.tsx` (y sus hermanos) de cada carpeta desde `app/` hasta la pantalla: la envuelven sin que ella los importe. */
function envolturasDe(pagina, archivos) {
  const out = [];
  const partes = pagina.split("/");
  for (let i = partes.indexOf("app") + 1; i < partes.length; i++) {
    const dir = partes.slice(0, i).join("/");
    for (const nombre of LAYOUTS) if (archivos.has(`${dir}/${nombre}`)) out.push(`${dir}/${nombre}`);
  }
  return out;
}

/** Las rutas `/api/<grupo>/…` que un texto llama; se toma el grupo entero (`/api/lucode/**`): de más, nunca de menos. */
function gruposDeApi(texto) {
  return new Set([...texto.matchAll(/["'`]\/api\/([a-z0-9-]+)/gi)].map((m) => m[1]));
}

/**
 * Todo lo de `apps/web` que usan los caminos del dinero. `archivos` = `Map ruta → texto` de `apps/web` (lo arma `leerWeb` de
 * `scripts/focus/escanear.mjs`). Devuelve el conjunto de rutas y las funciones de la base que llaman.
 */
export function loQueUsan(archivos) {
  const grafo = construirGrafo(archivos);
  const raices = new Set([...PANTALLAS, ...SIEMPRE].filter((r) => archivos.has(r)));
  for (const p of PANTALLAS) for (const e of envolturasDe(p, archivos)) raices.add(e);
  const usados = new Set();
  const grupos = new Set();
  const visitar = (raiz) => {
    for (const r of alcanzables(grafo, raiz)) {
      if (usados.has(r)) continue;
      usados.add(r);
      for (const g of gruposDeApi(archivos.get(r) ?? "")) grupos.add(g);
    }
  };
  for (const r of raices) visitar(r);
  // Las rutas de la API que esos archivos llaman por `fetch` (no por import), y lo que ellas importan. Una ruta puede llamar a otra.
  let antes = -1;
  while (grupos.size !== antes) {
    antes = grupos.size;
    for (const ruta of archivos.keys()) {
      const grupo = ruta.match(/^apps\/web\/app\/api\/([^/]+)\/.*route\.ts$/)?.[1];
      if (grupo && grupos.has(grupo) && !usados.has(ruta)) visitar(ruta);
    }
  }
  const funciones = new Set(FUNCIONES_DE_LAS_PRUEBAS);
  for (const r of usados) for (const m of (archivos.get(r) ?? "").matchAll(/\.rpc\(\s*["'`]([a-z_0-9]+)["'`]/g)) funciones.add(m[1]);
  return { usados, funciones };
}

const nombra = (texto, nombre) => new RegExp(`(^|[^a-z_0-9])${nombre}([^a-z_0-9]|$)`, "i").test(texto);

/**
 * ¿Algún archivo cambiado toca los caminos del dinero? `cambiados` = rutas desde la raíz del repo (`git diff --name-only`).
 * `archivos` = el `Map` de `apps/web`; `leer(ruta)` = el texto de una migración (o `null` si se borró). Devuelve `{ toca, motivo }`.
 */
export function tocaLosCaminos(cambiados, { archivos, leer }) {
  const entorno = cambiados.find((a) => ENTORNO.some((r) => r.test(a)));
  if (entorno) return { toca: true, motivo: `arma el entorno de las pruebas: ${entorno}` };
  const { usados, funciones } = loQueUsan(archivos);
  const pantalla = cambiados.find((a) => usados.has(a));
  if (pantalla) return { toca: true, motivo: `lo usan las pantallas del dinero: ${pantalla}` };
  for (const a of cambiados.filter((x) => MIGRACION.test(x))) {
    const texto = leer(a);
    if (texto === null) return { toca: true, motivo: `se borró una migración: ${a}` };
    const nombre = [...funciones].find((f) => nombra(texto, f)) ?? TABLAS_DEL_DINERO.find((t) => nombra(texto, t));
    if (nombre) return { toca: true, motivo: `la migración ${a} nombra ${nombre}` };
  }
  return { toca: false, motivo: "nada de lo que usan Vender, Caja, Devoluciones ni Traslados" };
}
