// Junta la maqueta en un solo archivo (caja-clara.html), para abrirla con doble clic o mandarla. Uso: node docs/maquetas/caja-clara-2026-12/armar.mjs
import { readFileSync, writeFileSync } from "node:fs";
const D = new URL("./", import.meta.url), lee = f => readFileSync(new URL(f, D), "utf8");
const letras = t => t.replace(/url\((letras\/[a-z]+\.woff2)\)/g, (_, f) => `url(data:font/woff2;base64,${readFileSync(new URL(f, D)).toString("base64")})`);
const js = t => JSON.stringify(t).replace(/<\/(script)/gi, "<\\/$1").replace(/<!--/g, "<\\!--");
const hojas = { "erp.css": letras(lee("erp.css")), "caja.css": letras(lee("caja.css")) };
// Cada página guarda el hueco de sus estilos, para que viajen una sola vez.
const pagina = f => lee(f).replace(/<link rel="stylesheet" href="([a-z]+\.css)">/g, "<style>/*$1*/</style>").replace(/<script src="([a-z]+\.js)"><\/script>/g, (_, s) => `<script>${lee(s).replace(/<\/script/gi, "<\\/script")}</script>`);
const paginas = Object.fromEntries(["pantalla.html", "hoy-computadora.html", "hoy-celular.html"].map(f => [f, pagina(f)]));
let i = letras(lee("index.html"));
const antes = "if(carga)v.src=", donde = i.indexOf(antes); if (donde < 0) throw new Error("index.html cambió: no encuentro dónde se carga la pantalla");
i = i.replace(antes, "if(carga)v.srcdoc=arma(").replace("'pantalla.html';}", "'pantalla.html');}");
i = i.replace("<script>\nconst M=", () => `<script>\nconst HOJAS=${js(hojas)},PAGINAS=${js(paginas)},arma=f=>PAGINAS[f].replace(/\\/\\*([a-z]+\\.css)\\*\\//g,(_,h)=>HOJAS[h]);\nconst M=`);
if (!i.includes("const HOJAS=") || !i.includes("'pantalla.html');}")) throw new Error("index.html cambió: no pude armar el archivo");
writeFileSync(new URL("caja-clara.html", D), i); console.log("caja-clara.html", Math.round(i.length / 1024), "KB");
