// Arma `recibir-tres-toques.html`: la maqueta entera en un solo archivo (fotos, letras y código adentro) para mandarla o abrirla en el teléfono.
// Uso: node docs/maquetas/recibir-tres-toques-2026-12/armar.mjs [salida.html]
import { readFileSync as leer, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const aqui = dirname(fileURLToPath(import.meta.url)), b64 = f => leer(join(aqui, f)).toString('base64');
const css = leer(join(aqui, 'estilos.css'), 'utf8').replace(/url\(["']?(letras\/[^"')]+)["']?\)/g, (_, f) => `url(data:font/woff2;base64,${b64(f)})`);
const fotos = Object.fromEntries(readdirSync(join(aqui, 'fotos')).filter(f => f.endsWith('.webp')).map(f => [f.replace('.webp', ''), `data:image/webp;base64,${b64('fotos/' + f)}`]));
const js = f => `<script>${leer(join(aqui, f), 'utf8').replace(/<\/script/g, '<\\/script')}</script>`;
const html = leer(join(aqui, 'index.html'), 'utf8')
  .replace('<link rel="stylesheet" href="estilos.css">', () => `<style>${css}</style>`)
  .replace('<script src="iconos.js"></script>', () => `<script>window.ISOTIPO='data:image/png;base64,${b64('isotipo.png')}';window.FOTOS=${JSON.stringify(fotos)}</script>${js('iconos.js')}`)
  .replace('<script src="datos.js"></script>', () => js('datos.js')).replace('<script src="app.js"></script>', () => js('app.js')).replace('<script src="funciones.js"></script>', () => js('funciones.js'));
const salida = process.argv[2] || join(aqui, 'recibir-tres-toques.html');
writeFileSync(salida, html); console.log(salida, Math.round(html.length / 1024) + ' KB');
