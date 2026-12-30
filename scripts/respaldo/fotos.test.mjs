/**
 * La copia de fotos y su vuelta (ADR-0783), contra un Storage de mentira en 127.0.0.1 que responde como el de verdad: las respuestas (el 409
 * «ya existe», el 500 de una fila sin archivo, el 206 de un byte) se tomaron del Storage local v1.77 el 2026-12-29.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { huellaDe, origenLimpio, perdidasGrandes, rutaLocal } from "./fotos-reglas.mjs";
import { clienteDeAlmacen, copiar, devolver, verificar } from "./fotos.mjs";

const LLAVE = "sb_secret_de_mentira";
const md5 = (b) => createHash("md5").update(b).digest("hex");

/** Un Storage en memoria. `fotos`: clave → {datos, tipo, cache}; con `datos: null` la lista la nombra pero el archivo no está. */
async function almacenFalso(almacenes = ["retail-productos-fotos", "retail-gastos-viaje", "contratos"]) {
  const s = { fotos: new Map(), pedidos: [], fallar: () => null, pagina: 1000 };
  const servidor = createServer(async (req, res) => {
    const partes = [];
    for await (const p of req) partes.push(p);
    const cuerpo = Buffer.concat(partes);
    const ruta = decodeURIComponent(new URL(req.url, "http://x").pathname).replace("/storage/v1", "");
    s.pedidos.push({ metodo: req.method, ruta, llave: req.headers.apikey, autorizacion: req.headers.authorization, upsert: req.headers["x-upsert"] });
    const json = (estado, dato) => res.writeHead(estado, { "content-type": "application/json" }).end(JSON.stringify(dato));
    const forzado = s.fallar(req, ruta);
    if (forzado) return json(forzado, { message: "forzado" });
    if (ruta === "/bucket") return json(200, almacenes.map((id) => ({ id, public: id === "retail-productos-fotos" })));
    if (ruta.startsWith("/object/list-v2/")) {
      const id = ruta.slice("/object/list-v2/".length);
      const { cursor = "0" } = JSON.parse(cuerpo);
      const todas = [...s.fotos].filter(([clave]) => clave.startsWith(`${id}/`)).sort(([a], [b]) => (a < b ? -1 : 1));
      const hasta = Number(cursor) + s.pagina;
      return json(200, {
        hasNext: hasta < todas.length,
        ...(hasta < todas.length ? { nextCursor: String(hasta) } : {}),
        folders: [],
        objects: todas.slice(Number(cursor), hasta).map(([clave, f]) => ({ name: clave.slice(id.length + 1), metadata: { eTag: `"${f.huella}"`, size: f.bytes, mimetype: f.tipo, cacheControl: f.cache } })),
      });
    }
    const clave = ruta.slice("/object/".length);
    const foto = s.fotos.get(clave);
    if (req.method === "GET") {
      if (!foto) return json(400, { statusCode: "404", error: "not_found" });
      if (!foto.datos) return json(500, { statusCode: "500", error: "Internal" });
      return res.writeHead(req.headers.range ? 206 : 200).end(req.headers.range ? foto.datos.subarray(0, 1) : foto.datos);
    }
    if (foto && req.headers["x-upsert"] !== "true") return json(400, { statusCode: "409", error: "Duplicate" });
    s.poner(clave, cuerpo, { tipo: req.headers["content-type"], cache: req.headers["cache-control"] });
    return json(200, { Key: clave });
  });
  await new Promise((listo) => servidor.listen(0, "127.0.0.1", listo));
  s.poner = (clave, datos, { tipo = "image/webp", cache = "max-age=3600" } = {}) => {
    const b = Buffer.from(datos);
    s.fotos.set(clave, { datos: b, bytes: b.length, huella: md5(b), tipo, cache });
  };
  s.origen = `http://127.0.0.1:${servidor.address().port}`;
  s.cliente = clienteDeAlmacen(s.origen, LLAVE, { esperas: [1, 1] });
  s.cerrar = () => new Promise((listo) => servidor.close(listo));
  return s;
}

let carpeta, destino, nube, dicho;
const decir = (linea) => dicho.push(linea);
const correrCopia = () => copiar({ destino, origen: nube.origen, almacen: nube.cliente, decir });
const manifiesto = async () => JSON.parse(await readFile(join(destino, "manifiesto.json"), "utf8"));
const subidas = (s) => s.pedidos.filter((p) => p.metodo === "POST" && !p.ruta.includes("list-v2"));

beforeEach(async () => {
  carpeta = await mkdtemp(join(tmpdir(), "copia-fotos-"));
  destino = join(carpeta, "copia");
  dicho = [];
  nube = await almacenFalso();
  nube.poner("retail-productos-fotos/fotos/a.webp", "foto a");
  nube.poner("retail-productos-fotos/fotos/b.webp", "foto b", { tipo: "image/png", cache: "max-age=31536000" });
  nube.poner("retail-gastos-viaje/2026/boleta.jpg", "papel");
  nube.poner("contratos/persona.pdf", "de Dynamic");
});
afterEach(async () => {
  await nube.cerrar();
  await rm(carpeta, { recursive: true, force: true });
});

test("la primera copia baja todo lo de retail y nada de Dynamic", async () => {
  const r = await correrCopia();
  assert.equal(r.ok, true);
  assert.equal(await readFile(join(destino, "retail-productos-fotos/fotos/a.webp"), "utf8"), "foto a");
  assert.equal(await readFile(join(destino, "retail-gastos-viaje/2026/boleta.jpg"), "utf8"), "papel");
  assert.equal(existsSync(join(destino, "contratos")), false);
  assert.equal(nube.pedidos.some((p) => p.ruta.includes("contratos")), false, "ni siquiera se pregunta por lo de Dynamic");
  assert.deepEqual(Object.keys((await manifiesto()).archivos).length, 3);
});

test("la segunda copia solo baja lo nuevo", async () => {
  await correrCopia();
  nube.poner("retail-productos-fotos/fotos/c.webp", "foto c");
  nube.pedidos.length = 0;
  await correrCopia();
  assert.deepEqual(nube.pedidos.filter((p) => p.metodo === "GET" && p.ruta.startsWith("/object/")).map((p) => p.ruta), ["/object/retail-productos-fotos/fotos/c.webp"]);
});

test("pide la lista entera aunque venga en varias páginas", async () => {
  nube.pagina = 2;
  for (let i = 0; i < 7; i++) nube.poner(`retail-productos-fotos/muchas/${i}.webp`, `foto ${i}`);
  await correrCopia();
  assert.equal(Object.keys((await manifiesto()).archivos).length, 10);
});

test("una foto que cambió se baja, y la anterior se conserva", async () => {
  await correrCopia();
  nube.poner("retail-productos-fotos/fotos/a.webp", "foto a retocada");
  await correrCopia();
  assert.equal(await readFile(join(destino, "retail-productos-fotos/fotos/a.webp"), "utf8"), "foto a retocada");
  const [anterior] = (await manifiesto()).archivos["retail-productos-fotos/fotos/a.webp"].anteriores;
  assert.equal(await readFile(join(destino, anterior.archivo), "utf8"), "foto a");
  assert.equal((await verificar({ destino, decir })).ok, true, "la versión vieja también se verifica");
});

test("lo que se borra en Supabase se queda en la copia, con la fecha en que faltó", async () => {
  await correrCopia();
  nube.fotos.delete("retail-productos-fotos/fotos/a.webp");
  const r = await correrCopia();
  assert.equal(r.ok, true, "una foto borrada no es una alarma");
  const falta = (await manifiesto()).archivos["retail-productos-fotos/fotos/a.webp"].noEsta;
  assert.ok(falta);
  assert.equal(await readFile(join(destino, "retail-productos-fotos/fotos/a.webp"), "utf8"), "foto a");
  await correrCopia();
  assert.equal((await manifiesto()).archivos["retail-productos-fotos/fotos/a.webp"].noEsta, falta, "la fecha es la de la primera vez que faltó");
});

test("si un almacén se vacía de golpe, termina en rojo y la copia queda entera", async () => {
  for (let i = 0; i < 20; i++) nube.poner(`retail-productos-fotos/muchas/${i}.webp`, `foto ${i}`);
  await correrCopia();
  for (const clave of [...nube.fotos.keys()]) if (clave.startsWith("retail-productos-fotos/")) nube.fotos.delete(clave);
  const r = await correrCopia();
  assert.equal(r.ok, false);
  assert.deepEqual(r.perdidas, [{ almacen: "retail-productos-fotos", perdio: 22, tenia: 22 }]);
  assert.equal((await verificar({ destino, decir })).ok, true);
});

test("un archivo que llega dañado o incompleto no entra a la copia, y los demás sí", async () => {
  nube.fotos.get("retail-productos-fotos/fotos/a.webp").datos = Buffer.from("f0to a");
  nube.fotos.get("retail-productos-fotos/fotos/b.webp").datos = Buffer.from("foto");
  const r = await correrCopia();
  assert.equal(r.ok, false);
  assert.deepEqual(r.fallos.map((f) => f.motivo).sort(), ["llegó dañado (la huella no coincide)", "llegó incompleto (4 de 6 bytes)"]);
  const { archivos, completa } = await manifiesto();
  assert.deepEqual(Object.keys(archivos), ["retail-gastos-viaje/2026/boleta.jpg"]);
  assert.equal(completa, false);
  assert.equal((await verificar({ destino, decir })).ok, false, "una copia a medias no se da por buena");
});

test("una copia cortada a la mitad sigue donde quedó, sin volver a bajar", async () => {
  await correrCopia();
  await rm(join(destino, "manifiesto.json"));
  nube.pedidos.length = 0;
  assert.equal((await correrCopia()).ok, true);
  assert.equal(nube.pedidos.some((p) => p.metodo === "GET" && p.ruta.startsWith("/object/")), false);
  assert.equal(Object.keys((await manifiesto()).archivos).length, 3);
});

test("verificar encuentra el archivo dañado y el que falta, y la copia siguiente los repone", async () => {
  await correrCopia();
  await writeFile(join(destino, "retail-productos-fotos/fotos/a.webp"), "f0to a");
  await rm(join(destino, "retail-productos-fotos/fotos/b.webp"));
  const r = await verificar({ destino, decir });
  assert.deepEqual(r.fallos.map((f) => f.motivo).sort(), ["está dañado", "no está en la carpeta"]);
  await correrCopia();
  assert.equal((await verificar({ destino, decir })).ok, true);
  assert.equal(existsSync(join(destino, "_anteriores")), false, "un archivo dañado no se guarda como si fuera una versión");
});

test("lo pasajero se reintenta; una llave mala se dice y no deja nada", async () => {
  let veces = 0;
  nube.fallar = (req, ruta) => (ruta.endsWith("/a.webp") && ++veces < 3 ? 503 : null);
  assert.equal((await correrCopia()).ok, true);
  nube.fallar = () => 400;
  await assert.rejects(correrCopia(), /no aceptó la llave/);
});

test("la llave no aparece en lo que se dice ni en la carpeta", async () => {
  await correrCopia();
  nube.fallar = (_, ruta) => (ruta.endsWith(".webp") ? 403 : null);
  await rm(join(destino, "retail-productos-fotos"), { recursive: true });
  await correrCopia();
  const textos = await Promise.all((await readdir(destino, { recursive: true, withFileTypes: true })).filter((f) => f.isFile()).map((f) => readFile(join(f.parentPath, f.name), "utf8")));
  assert.equal([...dicho, ...textos].some((t) => t.includes(LLAVE)), false);
  assert.ok(nube.pedidos.every((p) => p.llave === LLAVE && !p.autorizacion), "la llave nueva va solo en `apikey`");
});

test("sin el disco conectado, o con la carpeta de otro proyecto, no empieza", async () => {
  await assert.rejects(copiar({ destino: join(carpeta, "disco-que-no-esta", "copia"), origen: nube.origen, almacen: nube.cliente, decir }), /conectado el disco/);
  await correrCopia();
  await assert.rejects(copiar({ destino, origen: "https://otro.supabase.co", almacen: nube.cliente, decir }), /es la copia de/);
  await assert.rejects(verificar({ destino: carpeta, decir }), /no hay una copia/);
  const enElRepo = join(import.meta.dirname, "copia-de-ensayo");
  await assert.rejects(copiar({ destino: enElRepo, origen: nube.origen, almacen: nube.cliente, decir }), /dentro de un repositorio/);
  assert.equal(existsSync(enElRepo), false);
});

test("dos nombres que un disco de Mac confundiría no se pisan", async () => {
  nube.poner("retail-productos-fotos/fotos/A.webp", "otra foto");
  const r = await correrCopia();
  assert.equal(r.fallos.length, 1);
  assert.match(r.fallos[0].motivo, /choca con el de/);
  nube.poner("retail-productos-fotos/fotos/B.webp", "llegó después");
  assert.equal((await correrCopia()).fallos.length, 2);
  assert.equal(await readFile(join(destino, "retail-productos-fotos/fotos/b.webp"), "utf8"), "foto b", "la que ya estaba en la copia no se toca");
});

// ── La vuelta ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

async function conProyectoNuevo(tarea) {
  const nueva = await almacenFalso();
  try {
    await tarea(nueva, (mas = {}) => devolver({ destino, almacen: nueva.cliente, hacia: nueva.origen, decir, ...mas }));
  } finally {
    await nueva.cerrar();
  }
}

test("proyecto recién restaurado: la lista dice que las fotos están y no hay ni un archivo", async () => {
  await correrCopia();
  await conProyectoNuevo(async (nueva, volver) => {
    for (const [clave, f] of nube.fotos) nueva.fotos.set(clave, { ...f, datos: null });
    const simulacro = await volver();
    assert.equal(simulacro.porSubir, 3);
    assert.equal(subidas(nueva).length, 0, "sin --si no se sube nada");
    assert.equal(nueva.pedidos.filter((p) => p.metodo === "GET" && p.ruta.startsWith("/object/")).length, 3, "una sola pregunta por foto: aquí fallan todas");
    const r = await volver({ si: true });
    assert.equal(r.ok, true);
    assert.equal(r.subidas, 3);
    assert.equal(nueva.fotos.get("retail-productos-fotos/fotos/a.webp").datos.toString(), "foto a");
    assert.equal(nueva.fotos.get("contratos/persona.pdf").datos, null, "lo de Dynamic no se toca");
    assert.equal((await volver({ si: true })).porSubir, 0, "repetirla no hace nada");
  });
});

test("proyecto vacío: vuelve con su tipo y su tiempo de caché", async () => {
  await correrCopia();
  await conProyectoNuevo(async (nueva, volver) => {
    assert.equal((await volver({ si: true })).subidas, 3);
    const { tipo, cache } = nueva.fotos.get("retail-productos-fotos/fotos/b.webp");
    assert.deepEqual({ tipo, cache }, { tipo: "image/png", cache: "max-age=31536000" });
    assert.ok(subidas(nueva).every((p) => p.upsert === "false"), "lo que no figura se sube sin permiso de pisar");
  });
});

test("una foto que hoy tiene otro contenido nunca se pisa", async () => {
  await correrCopia();
  await conProyectoNuevo(async (nueva, volver) => {
    nueva.poner("retail-productos-fotos/fotos/a.webp", "la foto buena de hoy");
    const r = await volver({ si: true });
    assert.deepEqual(r.plan.distintas, ["retail-productos-fotos/fotos/a.webp"]);
    assert.equal(nueva.fotos.get("retail-productos-fotos/fotos/a.webp").datos.toString(), "la foto buena de hoy");
  });
});

test("lo que ya se había borrado solo vuelve si se pide, y se puede devolver una sola foto", async () => {
  await correrCopia();
  nube.fotos.delete("retail-productos-fotos/fotos/a.webp");
  await correrCopia();
  const volver = (mas) => devolver({ destino, almacen: nube.cliente, hacia: nube.origen, decir, si: true, ...mas });
  assert.equal((await volver()).subidas, 0);
  assert.equal((await volver({ incluirBorradas: true, solo: "retail-productos-fotos/fotos/a.webp" })).subidas, 1);
  assert.equal(nube.fotos.get("retail-productos-fotos/fotos/a.webp").datos.toString(), "foto a");
});

test("no sube un archivo dañado de la copia, ni a un proyecto sin ese almacén", async () => {
  await correrCopia();
  await writeFile(join(destino, "retail-productos-fotos/fotos/a.webp"), "f0to a");
  await conProyectoNuevo(async (nueva, volver) => {
    const r = await volver({ si: true });
    assert.equal(r.ok, false);
    assert.equal(r.subidas, 2);
    assert.equal(nueva.fotos.has("retail-productos-fotos/fotos/a.webp"), false);
  });
  const sinGastos = await almacenFalso(["retail-productos-fotos"]);
  await assert.rejects(devolver({ destino, almacen: sinGastos.cliente, hacia: sinGastos.origen, decir, si: true }), /retail-gastos-viaje \(privado\)/);
  assert.equal(subidas(sinGastos).length, 0);
  await sinGastos.cerrar();
});

// ── Las reglas sueltas ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────

test("ningún nombre se sale de la carpeta ni se confunde con otro", () => {
  assert.equal(rutaLocal("retail-x", "fotos/a-1.webp"), "retail-x/fotos/a-1.webp");
  assert.equal(rutaLocal("retail-x", "../../etc/b"), "retail-x/%2E%2E/%2E%2E/etc/b");
  assert.equal(rutaLocal("retail-x", "a b?:*ñ.jpg"), "retail-x/a%20b%3F%3A%2A%C3%B1.jpg");
  const nombres = ["a b", "a%20b", "a//b", "a/b", ".", "..", "a/%/b"].map((n) => rutaLocal("r", n));
  assert.equal(new Set(nombres).size, nombres.length);
});

test("la huella de una subida por partes no se usa para comparar", () => {
  assert.equal(huellaDe('"432994D66EDB79789CEED0A801DB9345"'), "432994d66edb79789ceed0a801db9345");
  assert.equal(huellaDe('"432994d66edb79789ceed0a801db9345-3"'), null);
  assert.equal(huellaDe(undefined), null);
});

test("un par de fotos de paso que el ERP borra no son una alarma", () => {
  const conocidos = Object.fromEntries(["a", "b"].map((n) => [`retail-fotos-por-qr/${n}`, {}]));
  assert.deepEqual(perdidasGrandes(Object.keys(conocidos), conocidos), []);
});

test("la llave nunca viaja sin cifrar fuera de este equipo", () => {
  assert.equal(origenLimpio("https://abc.supabase.co/storage/v1"), "https://abc.supabase.co");
  assert.equal(origenLimpio("http://127.0.0.1:54321"), "http://127.0.0.1:54321");
  assert.throws(() => origenLimpio("http://abc.supabase.co"), /https/);
  assert.throws(() => origenLimpio("abc"), /no es una dirección/);
});
