import type { KnipConfig } from "knip";

// Knip (ADR-0406): busca el código que nadie usa —archivos que nadie importa, exportaciones que nadie lee, dependencias que nadie
// carga— en las tres piezas del monorepo y en los scripts de la raíz. Corre dos veces en el CI y cada una falla si aparece código
// muerto nuevo. Lo que está aquí abajo es lo único que se le enseña o se le perdona, cada cosa con su porqué.
//
// Las dos corridas. `pnpm knip` cuenta las pruebas como uso (toma cada `*.test.ts` como punto de entrada): ve lo que no usa NADIE.
// `pnpm knip:produccion` corre `knip --production`, que no cuenta las pruebas y parte solo de lo que llega a la tienda (las rutas de
// Next, `proxy.ts`, los dos archivos de `public/`): ve lo que SOLO usan las pruebas, la otra mitad (ADR-0406, actualización del
// 2026-10-14; antes la miraba `reglas-sin-uso.test.ts`, solo en `lib/*-reglas.ts`). Su deuda de antes vive en
// `scripts/knip/deuda-produccion.mjs` y solo baja. Una exportación que existe PARA su prueba (la constante que la prueba cruza con
// la migración, el tope de un placeholder, la lista de todos los valores de un tipo) se declara con `@internal` y el motivo en su
// comentario: Knip la perdona solo en la corrida de producción, y en la otra sigue exigiendo que la prueba la use.
//
// El `!` de los patrones. Con `--production`, Knip solo ANALIZA los archivos de `project` marcados con `!` (de los demás sigue los
// imports, pero no anota qué usan) y vuelve negación todo patrón sin `!`. Por eso lo que llega a la tienda lleva `!` y las
// herramientas no: sin el `!`, la corrida de producción daba por sobrantes todas las dependencias. Una carpeta nueva en
// `apps/web` se suma a uno de los dos grupos.
//
// Una exportación que se usa dentro de su propio archivo tampoco sale (`ignoreExportsUsedInFile`). No es código muerto —el valor
// se usa—, solo una puerta abierta de más: cerrarla tocaría ~150 archivos sin cambiar nada de lo que hace el ERP, y chocaría con
// cada PR abierto.
//
// Lo que se queda a propósito sin uso (una decisión de Felipe pendiente, una pieza recién elegida que aún no se adopta) se marca
// con `@public` en su comentario, junto al código y con el motivo escrito; o, si es un archivo entero, en `ignore` de aquí abajo.

// Tailwind v4 se carga desde el CSS (`@import "tailwindcss"` en `app/globals.css`), no desde un `.ts`: sin esto Knip daría por
// sobrantes `tailwindcss` y `tw-animate-css`. De paso, un `.css` de `app/estilos/` que ya nadie importe sale como archivo sin uso.
const importsDelCss = (texto: string) =>
  [...texto.matchAll(/@import\s+(?:url\(\s*)?["']([^"']+)["']/g)].map(([, ruta]) => `import "${ruta}";`).join("\n");

const produccion = process.argv.includes("--production");

const config: KnipConfig = {
  compilers: { css: importsDelCss },
  ignoreExportsUsedInFile: true,
  // `supabase` es la CLI (en el CI va por `npx supabase`, no como dependencia) y `uptime`, el comando del sistema que lee la carga
  // de la máquina en `scripts/carga/carga.mjs`; `openssl`, el del sistema, que arma el certificado de prueba del experimento
  // `scripts/investigacion/reintento-post-cortado.mjs`; `vercel`, la CLI de cada máquina (`vercel login`), con que
  // `apps/tienda/scripts/medicion-leer.mjs` baja el registro de la tienda (ADR-0447); `pkill`, el del sistema, con que
  // `scripts/windows-etiquetas/servidor.prueba.mjs` cierra al terminar un Chrome sin ventana que el ayudante haya dejado vivo (ADR-0750).
  ignoreBinaries: ["supabase", "uptime", "openssl", "vercel", "pkill"],
  workspaces: {
    ".": {
      // Los scripts de la raíz se corren a mano, desde las skills o desde el CI: cada uno es un punto de entrada, y también lo que
      // un script lee como texto para armar una página (`flujo-de-negocio/guia/motor.css` y `motor.js`, que `generar-guia.mjs` pega
      // en el HTML). Se suman para que lo que importan de `apps/web/lib` (p. ej. `codigo128.ts`, que lee
      // `scripts/etiquetas/hoja-de-prueba.mjs`) cuente como usado.
      entry: ["scripts/**/*.{mjs,js,ts,css}"],
      // `css` en los tres `project` aunque solo la web tenga hojas importadas: el compilador de arriba es de todo el repo, y sin la
      // extensión Knip avisa en cada corrida que no seguiría los `@import` de un CSS que naciera aquí.
      project: ["scripts/**/*.{mjs,js,ts,css}"],
    },
    "apps/web": {
      // La letra de las cifras (`lib/letra-cifras.ts`, ADR-0691) toma su archivo de este paquete POR RUTA (`next/font/local` pide una
      // ruta, no un import), así que Knip no ve que se usa.
      ignoreDependencies: ["@fontsource-variable/inter"],
      // Las rutas de Next (`app/**`, `proxy.ts`), las pruebas de Vitest y los CLI de `package.json` los encuentra Knip solo. Estos no:
      entry: [
        // Se carga por URL desde el navegador: `navigator.serviceWorker.register("/sw.js")` (ADR-0210). Llega a la tienda: lleva `!`.
        "public/sw.js!",
        // Se leen como texto y se inyectan en la página que se mide (`tema/cli.mjs`, `unificar/cli.mjs`, `unificar/fotos.mjs`).
        "tema/motor/escaner-en-pagina.js",
        "unificar/motor/censo-en-pagina.js",
        // CLI de /unificar que se corre a mano (`node unificar/elegir.mjs <especificacion.json>`).
        "unificar/elegir.mjs",
      ],
      project: [
        // Lo que llega a la tienda.
        "{app,components,lib}/**/*.{ts,tsx,css}!",
        "public/**/*.js!",
        "*.{ts,mjs,js}!",
        // Las herramientas de desarrollo (/tema, /unificar, /guia, /multi-view-responsive) y las pruebas de punta a punta del dinero
        // (`e2e/`, ADR-0723): solo en la corrida normal.
        "{tema,unificar,guias,responsive,e2e}/**/*.{ts,tsx,mjs,js,css}",
      ],
      // Archivos que existen PARA las pruebas: los registros de deuda que leen sus candados y los datos de prueba compartidos. En
      // producción no son sobrantes; en la corrida normal no hace falta perdonarlos (los importan sus pruebas), y perdonarlos ahí
      // haría que Knip avisara de un `ignoreFiles` de más.
      ...(produccion
        ? {
            ignoreFiles: [
              "lib/{guia-de-foco-pantallas,sugerir-archivos,tema-colores-archivos,beige-plano-archivos,letra-suelta-archivos,esquina-suelta-archivos,relleno-silencioso-archivos}.ts",
              "lib/*-fixture{,s}.ts",
              // La ayuda de precio de «Nueva orden de compra» (`docs/pantallas/compras-ordenes-precio-y-stock.md`, actividad 1 de 7): las reglas
              // puras nacen antes que su pantalla, que las importa en la actividad 4 (`components/ordenes-compra/NuevaOrdenCompra.tsx`).
              // SE SACA DE AQUÍ al conectarla: este candado es justo para que «lo uso después» no se quede.
              "lib/orden-compra-precio-ayuda.ts",
            ],
          }
        : {}),
      ignore: [
        // «Mis partes de compras» dejó de dibujarse con ADR-0387 (2026-10-12), que dice que se retira junto con
        // `lib/compras-mi-parte*.ts` y la página `/compras/parte/[compraId]`. Su lectura es la única que llama
        // `fn_mis_partes_de_compras`: quitarla deja esa función de la base sin llamador (`pruebas:roles-cobertura` lo marca),
        // así que el retiro va entero, con su migración y el OK de Felipe.
        "components/MisPartesDeCompras.tsx",
      ],
    },
    // La tienda online (ADR-0408), una app aparte. Sus rutas y pruebas las encuentra Knip solo, como en la web.
    "apps/tienda": {
      // `next.config.ts` importa `lib/redirecciones-shopify.ts` (ADR-0595), pero en producción Knip no sigue la configuración de Next:
      // el archivo sí llega a la tienda publicada (las redirecciones) y solo en este modo parece que lo usan las pruebas.
      // `lib/union-auditoria-pixeles.ts` es el auditor de la unión del probador (ADR-0449, act. 2026-11-17): solo lo usan sus pruebas y `pnpm --filter tienda union:auditar`;
      // existe PARA verificar en píxeles lo que la figura dibuja, no para dibujarlo.
      ...(produccion ? { ignoreFiles: ["lib/redirecciones-shopify.ts", "lib/union-auditoria-pixeles.ts"] } : {}),
      project: [
        // Lo que llega a la tienda publicada.
        "{app,components,lib}/**/*.{ts,tsx,css}!",
        "*.{ts,mjs,js}!",
        // `scripts/rol-local.mjs` crea el usuario de la base LOCAL (`pnpm --filter tienda rol-local`): solo en la corrida normal.
        "scripts/**/*.mjs",
      ],
    },
    "packages/shared": {
      project: ["src/**/*.{ts,css}!"],
      // La hoja de los efectos de las campañas es la FUENTE de dos copias (`apps/web/app/estilos` y `apps/tienda/app/estilos`) que una prueba
      // (`apps/web/lib/campana-efectos.test.ts`) lee como texto y mantiene idénticas: ningún archivo la importa.
      ignore: ["src/campana-efectos.css"],
    },
    "packages/*": {
      project: ["src/**/*.{ts,css}!"],
    },
  },
};

export default config;
