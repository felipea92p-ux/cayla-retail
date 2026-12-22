// Prueba del ayudante de etiquetas para Windows (ADR-0750): `node scripts/windows-etiquetas/servidor.prueba.mjs`.
//
// Corre `servidor.ps1` de verdad, con PowerShell 7 (`pwsh`), en un puerto de prueba (9641 o el siguiente libre: en esta Mac
// el ayudante de Mac puede tener el 9631) y con la impresora falsa (`CAYLA_AYUDANTE_SALIDA`): el PDF que iría a la Brother
// queda en una carpeta y aquí se comprueba que mida 62 × 40,1 mm y tenga una página por etiqueta. Chrome sí es el real.
// Además revisa que los dos `.ps1` corran en Windows PowerShell 5.1: el analizador de PowerShell sin errores, nada que
// solo exista en PowerShell 7 o en .NET moderno, y solo ASCII.
//
// Lo que NO se puede correr fuera de Windows (el lector de PDF de Windows, System.Drawing.Printing, el acceso directo,
// la carpeta Inicio) queda detrás de la impresora falsa o en el instalador: se prueba en la PC del almacén con `-Prueba`.
//
// `PWSH=/ruta/a/pwsh` si `pwsh` no está en el PATH; `CAYLA_AYUDANTE_CHROME` si Chrome no está en /Applications.
// Sin pwsh o sin Chrome, sale con aviso y código 0 (como la prueba del de Mac).
import { spawn, spawnSync } from "node:child_process";
import { connect, createServer } from "node:net";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const aqui = dirname(fileURLToPath(import.meta.url));
const CARPETA_PS = join(aqui, "../../apps/web/public/windows-etiquetas");
const SERVIDOR = join(CARPETA_PS, "servidor.ps1");
const INSTALAR = join(CARPETA_PS, "instalar.ps1");
const CHROME = process.env.CAYLA_AYUDANTE_CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const PWSH = process.env.PWSH || "pwsh";

const tienePwsh = spawnSync(PWSH, ["-NoProfile", "-Command", "$PSVersionTable.PSVersion.Major"], { encoding: "utf8" });
if (tienePwsh.status !== 0 || !existsSync(CHROME)) {
  console.log("Omitida: hace falta PowerShell 7 (`pwsh`, o PWSH=/ruta) y Google Chrome.");
  process.exit(0);
}

const ERP = "https://cayla-retail.vercel.app";
const PREFIJO = "<!doctype html><html><head>";
let n = 0;
const ok = (nombre) => console.log(`  ✓ ${++n}. ${nombre}`);

// ---- 1. Los dos .ps1 corren en Windows PowerShell 5.1 ------------------------------------------------------------------
// El analizador de PowerShell 7 acepta más que el de 5.1: además de sus errores, se buscan en el árbol las construcciones
// que 5.1 no entiende y las de .NET moderno que en .NET Framework no existen o hacen otra cosa.
const REVISOR = String.raw`
param([string]$Ruta)
$tokens = $null; $errores = $null
$ast = [System.Management.Automation.Language.Parser]::ParseFile($Ruta, [ref]$tokens, [ref]$errores)
$h = [System.Collections.Generic.List[string]]::new()
function Anotar($nodo, [string]$que) { $h.Add("linea $($nodo.Extent.StartLineNumber): $que") }
foreach ($e in $errores) { Anotar $e "error de sintaxis: $($e.Message)" }
$soloSiete = @('iswindows', 'islinux', 'ismacos', 'iscoreclr', 'psstyle')
$automaticas = @('host', 'input', 'error', 'sender', 'event', 'eventargs', 'matches', 'this')
$parametros = @('parallel', 'asbytestream', 'ashashtable', 'skipcertificatecheck', 'skiphttperrorcheck', 'noproxy',
  'statuscodevariable', 'responseheadersvariable', 'additionalchildpath', 'asutc', 'unixtimeseconds')
foreach ($nodo in $ast.FindAll({ $true }, $true)) {
  switch ($nodo.GetType().Name) {
    'TernaryExpressionAst' { Anotar $nodo 'operador ternario (solo PowerShell 7)' }
    'PipelineChainAst' { Anotar $nodo '&& o || entre comandos (solo PowerShell 7)' }
    'TypeDefinitionAst' { Anotar $nodo 'clase o enum' }
    'UsingStatementAst' { Anotar $nodo 'using' }
    'BinaryExpressionAst' { if ("$($nodo.Operator)" -eq 'QuestionQuestion') { Anotar $nodo '?? (solo PowerShell 7)' } }
    'AssignmentStatementAst' { if ("$($nodo.Operator)" -eq 'QuestionQuestionEquals') { Anotar $nodo '??= (solo PowerShell 7)' } }
    'IndexExpressionAst' { if ($nodo.NullConditional) { Anotar $nodo '?[ ] (solo PowerShell 7)' } }
    'CommandParameterAst' { if ($parametros -contains $nodo.ParameterName.ToLowerInvariant()) { Anotar $nodo "-$($nodo.ParameterName) (solo PowerShell 7)" } }
    'VariableExpressionAst' {
      $nombre = $nodo.VariablePath.UserPath.ToLowerInvariant()
      if ($soloSiete -contains $nombre) { Anotar $nodo "variable $nombre (no existe en 5.1)" }
      if ($automaticas -contains $nombre) { Anotar $nodo "variable automatica $nombre" }
      if ($nombre -eq 'args' -and -not $nodo.Splatted) { Anotar $nodo 'args (solo se usa como @args)' }
    }
    'ScriptBlockAst' { if ($nodo.PSObject.Properties['CleanBlock'] -and $nodo.CleanBlock) { Anotar $nodo 'bloque clean (solo PowerShell 7)' } }
    { $_ -in 'MemberExpressionAst', 'InvokeMemberExpressionAst' } {
      if ($nodo.NullConditional) { Anotar $nodo '?. (solo PowerShell 7)' }
      $miembro = "$($nodo.Member.Value)".ToLowerInvariant()
      $tipo = ''
      if ($nodo.Static -and $nodo.Expression.TypeName) { $tipo = $nodo.Expression.TypeName.FullName.ToLowerInvariant() -replace '^system\.', '' }
      if (-not $nodo.Static -and $miembro -eq 'split') { Anotar $nodo '.Split(): en .NET Framework parte por cada letra; usa -split' }
      if (-not $nodo.Static -and $miembro -eq 'argumentlist') { Anotar $nodo 'ProcessStartInfo.ArgumentList (solo .NET moderno)' }
      if ($tipo -eq 'text.encoding' -and $miembro -eq 'latin1') { Anotar $nodo 'Encoding.Latin1 (solo .NET moderno)' }
      if ($tipo -eq 'io.path' -and $miembro -eq 'join') { Anotar $nodo 'Path.Join (solo .NET moderno)' }
      if ($nodo.GetType().Name -eq 'InvokeMemberExpressionAst' -and $miembro -eq 'kill' -and $nodo.Arguments.Count -gt 0) { Anotar $nodo 'Kill(true) (solo .NET moderno)' }
    }
    'CommandAst' {
      if ($nodo.GetCommandName() -eq 'Join-Path') {
        $sueltos = @($nodo.CommandElements | Select-Object -Skip 1 | Where-Object { $_.GetType().Name -ne 'CommandParameterAst' })
        if ($sueltos.Count -gt 2) { Anotar $nodo 'Join-Path con mas de dos partes (solo PowerShell 7)' }
      }
    }
  }
}
# Una linea que empieza con | (seguir la tuberia en la linea de abajo) es de PowerShell 7.
for ($i = 1; $i -lt $tokens.Count; $i++) {
  if ("$($tokens[$i].Kind)" -ne 'Pipe') { continue }
  $j = $i - 1
  while ($j -ge 0 -and "$($tokens[$j].Kind)" -eq 'Comment') { $j-- }
  if ($j -ge 0 -and "$($tokens[$j].Kind)" -eq 'NewLine') { Anotar $tokens[$i] 'linea que empieza con | (solo PowerShell 7)' }
}
foreach ($t in $tokens) {
  if ("$($t.Kind)" -eq 'StringExpandable' -and $t.Text -match '\x60u\{') { Anotar $t 'escape de unicode (solo PowerShell 7)' }
}
ConvertTo-Json -InputObject @($h) -Compress
`;

const tmp = mkdtempSync(join(tmpdir(), "cayla-win-prueba-"));
const revisor = join(tmp, "revisor.ps1");
writeFileSync(revisor, REVISOR);
const revisar = (ruta) => {
  const r = spawnSync(PWSH, ["-NoProfile", "-NonInteractive", "-File", revisor, ruta], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout.trim() || "[]");
};
const soloAscii = (ruta) => {
  const bytes = readFileSync(ruta);
  const fuera = [];
  bytes.toString("latin1").split("\n").forEach((linea, i) => {
    if (/[^\x09\x0d\x20-\x7e]/.test(linea)) fuera.push(`línea ${i + 1}`);
  });
  return fuera;
};

let servidor = null;
let salidaServidor = "";
let fallo = false;
try {
  // El revisor se prueba a sí mismo: un archivo con cada trampa tiene que salir marcado.
  const malo = join(tmp, "malo.ps1");
  writeFileSync(
    malo,
    [
      "$a = $b ?? 1",
      "$c = $true ? 1 : 2",
      "Get-Item x && Get-Item y",
      "$d = ${o}?.Nombre",
      "1..3 | ForEach-Object -Parallel { $_ }",
      "class Caja { }",
      "Get-ChildItem",
      "  | Where-Object { $_ }",
      "if ($IsWindows) { }",
      "$p = 'a,b'.Split(',')",
      "$l = [System.Text.Encoding]::Latin1",
      "$host.UI",
      "# ñ",
    ].join("\n"),
  );
  const marcas = revisar(malo).join("\n");
  for (const trampa of ["??", "ternario", "&&", "?.", "-Parallel", "clase", "empieza con |", "iswindows", ".Split()", "Latin1", "automatica host"]) {
    assert.ok(marcas.includes(trampa), `el revisor no marcó «${trampa}»:\n${marcas}`);
  }
  assert.deepEqual(soloAscii(malo), ["línea 13"]);
  ok("el revisor de PowerShell 5.1 marca cada trampa de un archivo hecho para fallar");

  for (const ruta of [SERVIDOR, INSTALAR]) {
    const nombre = ruta.split("/").pop();
    assert.deepEqual(revisar(ruta), [], `${nombre} no correría en Windows PowerShell 5.1`);
    assert.deepEqual(soloAscii(ruta), [], `${nombre} tiene caracteres fuera de ASCII (5.1 lo leería como ANSI)`);
  }
  ok("servidor.ps1 e instalar.ps1: sin errores de sintaxis, nada de PowerShell 7 ni de .NET moderno, solo ASCII");

  // El instalador corre con «irm | iex» en la ventana de quien lo pega: no puede cerrarla con un `exit`, y «quitar» le llega.
  const iex = spawnSync(
    PWSH,
    ["-NoProfile", "-NonInteractive", "-Command", `Get-Content -Raw '${INSTALAR}' | iex; 'SIGUE'; & ([scriptblock]::Create((Get-Content -Raw '${INSTALAR}'))) quitar; 'SIGUE 2'`],
    { encoding: "utf8" },
  );
  assert.equal(iex.status, 0, iex.stderr);
  assert.match(iex.stdout, /solo para Windows[\s\S]*SIGUE\n[\s\S]*Nada que quitar[\s\S]*SIGUE 2/);
  ok("instalar.ps1 con «irm | iex» no cierra la ventana, y «quitar» llega como argumento");

  // ---- 2. El servidor de verdad, con la impresora falsa -----------------------------------------------------------------
  const puerto = await puertoLibre(9641);
  const datos = join(tmp, "carpeta");
  const salida = join(tmp, "salida");
  mkdirSync(datos);
  mkdirSync(salida);
  // origenes.txt como lo guarda el Bloc de notas: con BOM y fin de línea CRLF.
  writeFileSync(join(datos, "origenes.txt"), "﻿http://otra.local:4000\r\n# un comentario\r\n\r\n");
  // Un log de 1,1 MB: el primer pedido lo tiene que rotar.
  writeFileSync(join(datos, "ayudante.log"), "x".repeat(1_150_000));
  const env = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    TMPDIR: tmp,
    CAYLA_AYUDANTE_PUERTO: String(puerto),
    CAYLA_AYUDANTE_DIR: datos,
    CAYLA_AYUDANTE_SALIDA: salida,
    CAYLA_AYUDANTE_CHROME: CHROME,
  };
  const correr = (extra = []) => {
    const h = spawn(PWSH, ["-NoProfile", "-NonInteractive", "-File", SERVIDOR, ...extra], { env, stdio: ["ignore", "pipe", "pipe"] });
    h.texto = "";
    h.stdout.on("data", (d) => (h.texto += d));
    h.stderr.on("data", (d) => (h.texto += d));
    h.termino = new Promise((r) => h.on("exit", (codigo) => r(codigo)));
    return h;
  };
  servidor = correr();
  servidor.stdout.on("data", (d) => (salidaServidor += d));
  servidor.stderr.on("data", (d) => (salidaServidor += d));
  const url = (p) => `http://127.0.0.1:${puerto}${p}`;
  await esperarQueResponda(url("/estado"), 30_000);
  const pdfs = () => readdirSync(salida).filter((f) => f.endsWith(".pdf")).sort();

  // /estado: la forma exacta del contrato, y CORS solo para el ERP.
  let r = await fetch(url("/estado"), { headers: { Origin: ERP } });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("access-control-allow-origin"), ERP);
  assert.equal(r.headers.get("access-control-allow-private-network"), "true");
  assert.deepEqual(await r.json(), { ok: true, version: 1, sistema: "windows", chrome: true, impresora: true, ticketera: false });
  ok("/estado responde la forma del contrato y avisa con CORS a la pantalla de CAYLA");

  r = await fetch(url("/estado"), { headers: { Origin: "https://otro.example" } });
  assert.equal(r.headers.get("access-control-allow-origin"), null);
  r = await fetch(url("/estado"), { headers: { Origin: "https://retail.cayla.pe" } });
  assert.equal(r.headers.get("access-control-allow-origin"), "https://retail.cayla.pe");
  ok("otro sitio no recibe permiso CORS; el dominio propio del ERP (retail.cayla.pe) sí");

  r = await fetch(url("/calentar"), { headers: { Origin: ERP } });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true, calentado: false });
  ok("/calentar responde al tiro sin despertar nada");

  // El preflight del navegador.
  const preflight = (origen) =>
    fetch(url("/imprimir"), {
      method: "OPTIONS",
      headers: { Origin: origen, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type", "Access-Control-Request-Private-Network": "true" },
    });
  r = await preflight(ERP);
  assert.equal(r.status, 204);
  assert.equal(r.headers.get("access-control-allow-origin"), ERP);
  assert.equal(r.headers.get("access-control-allow-private-network"), "true");
  assert.match(r.headers.get("access-control-allow-methods") ?? "", /POST/);
  assert.match(r.headers.get("access-control-allow-headers") ?? "", /content-type/);
  r = await preflight("https://otro.example");
  assert.equal(r.status, 403);
  assert.deepEqual(await r.json(), { ok: false, error: "origen no permitido" });
  ok("preflight: 204 con Allow-Private-Network para CAYLA, 403 para otro sitio");

  r = await preflight("http://otra.local:4000");
  assert.equal(r.status, 204);
  ok("origenes.txt guardado por el Bloc de notas (BOM y CRLF) suma un origen");

  // Un POST de otro sitio o sin Origin no imprime nada.
  for (const headers of [{ Origin: "https://otro.example", "Content-Type": "text/html" }, { "Content-Type": "text/html" }]) {
    r = await fetch(url("/imprimir"), { method: "POST", headers, body: html(1) });
    assert.equal(r.status, 403);
    assert.deepEqual(await r.json(), { ok: false, error: "origen no permitido" });
  }
  assert.deepEqual(pdfs(), []);
  ok("POST de otro sitio o sin Origin: 403 y no se imprimió nada");

  // Host: solo localhost o 127.0.0.1 con ESTE puerto (rebinding de DNS). `fetch` no deja cambiar el Host: se habla a mano.
  for (const [hostPedido, esperado] of [["malo.example", 403], [`localhost:${puerto + 1}`, 403], [`localhost:${puerto}`, 200], [`127.0.0.1:${puerto}`, 200]]) {
    const texto = await crudo(puerto, `GET /estado HTTP/1.1\r\nHost: ${hostPedido}\r\nOrigin: ${ERP}\r\n\r\n`);
    assert.match(texto, new RegExp(`^HTTP/1\\.1 ${esperado}`), hostPedido);
    if (esperado === 403) assert.match(texto, /"error":"host no permitido"/);
  }
  ok("Host que no es localhost o 127.0.0.1 con este puerto: 403");

  // La impresión: 3 etiquetas → un PDF de 3 páginas de 62 × 40,1 mm. Si el <script> corriera, saldría UNA página.
  r = await fetch(url("/imprimir"), { method: "POST", headers: { Origin: ERP, "Content-Type": "text/html" }, body: html(3) });
  const cuerpo = await r.json();
  assert.equal(r.status, 200, JSON.stringify(cuerpo));
  assert.deepEqual(cuerpo, { ok: true });
  assert.equal(r.headers.get("access-control-allow-origin"), ERP);
  assert.equal(pdfs().length, 1);
  const hoja = medirPdf(join(salida, pdfs()[0]));
  assert.equal(hoja.paginas, 3, `páginas: ${hoja.paginas}`);
  assert.ok(Math.abs(hoja.ancho - 62) < 0.3 && Math.abs(hoja.alto - 40.1) < 0.3, `hoja de ${hoja.ancho.toFixed(2)} × ${hoja.alto.toFixed(2)} mm`);
  ok(`3 etiquetas → {"ok":true} y un PDF de 3 páginas de ${hoja.ancho.toFixed(1)} × ${hoja.alto.toFixed(1)} mm`);
  ok("el <script> del documento no corrió (si corría, salía 1 página)");

  // Rechazos con el mismo texto que el de Mac.
  const rechazo = async (camino, body, status, error) => {
    const res = await fetch(url(camino), { method: "POST", headers: { Origin: ERP, "Content-Type": "text/html" }, body });
    assert.equal(res.status, status, `${camino} → ${res.status}`);
    assert.deepEqual(await res.json(), { ok: false, error });
    assert.equal(res.headers.get("access-control-allow-origin"), ERP);
  };
  await rechazo("/imprimir", `<html>${html(1)}`, 400, "las etiquetas no llegaron en el formato esperado");
  await rechazo("/imprimir", html(1).replace("<!doctype", "<!DOCTYPE"), 400, "las etiquetas no llegaron en el formato esperado");
  ok("documento con otro comienzo (aunque sea solo en mayúsculas): 400");

  await rechazo("/imprimir?tipo=ticket", html(1), 400, "la pantalla pidio algo que el ayudante no conoce");
  await rechazo("/imprimir?tipo=ticket&largo=150", html(1), 400, "la pantalla pidio algo que el ayudante no conoce");
  await rechazo("/imprimir?medida=62x100mm", html(1), 400, "la pantalla pidio algo que el ayudante no conoce");
  ok("una boleta (?tipo=ticket) u otra consulta: 400, este ayudante no imprime boletas");

  // Una hoja que no mide lo de la etiqueta no se imprime (2026-12-21, Tienda TRU: la hoja de la estación llegó escondida y Chrome
  // sacó una página carta en blanco, que la Brother rechazó). Sin `@page`, Chrome usa carta: 500 y nada en la impresora.
  const antes = pdfs().length;
  const sinPagina = html(1).replace(/@page[^{]*\{[^}]*\}/, "");
  assert.notEqual(sinPagina, html(1), "la hoja de prueba ya no trae @page: arregla esta comprobación");
  r = await fetch(url("/imprimir"), { method: "POST", headers: { Origin: ERP, "Content-Type": "text/html" }, body: sinPagina });
  const rechazada = await r.json();
  assert.equal(r.status, 500, JSON.stringify(rechazada));
  assert.equal(rechazada.ok, false);
  assert.match(rechazada.error, /no de 62 x 40,1: no se imprimio nada/);
  assert.equal(pdfs().length, antes, "una hoja de otro tamaño llegó a la impresora");
  ok(`una hoja de otro tamaño (carta) no se imprime: 500, «${rechazada.error}»`);

  await rechazo("/imprimir", "", 413, "las etiquetas no llegaron completas");
  const gigante = PREFIJO + "<style></style></head><body>" + "x".repeat(2 * 1024 * 1024) + "</body></html>";
  await rechazo("/imprimir", gigante, 413, "las etiquetas no llegaron completas");
  assert.equal(pdfs().length, 1);
  ok("cuerpo vacío o de más de 2 MB: 413, sin preparar nada");

  r = await fetch(url("/otra"), { headers: { Origin: ERP } });
  assert.equal(r.status, 404);
  r = await fetch(url("/imprimir"), { headers: { Origin: ERP } });
  assert.equal(r.status, 404);
  ok("una ruta o un método que no existen: 404");

  // Una segunda instancia en el mismo puerto sale sola, sin ruido, y la primera sigue atendiendo.
  const segunda = correr();
  const codigo = await Promise.race([segunda.termino, dormir(20_000).then(() => "sigue corriendo")]);
  assert.equal(codigo, 0, `la segunda instancia: ${codigo}\n${segunda.texto}`);
  assert.equal(segunda.texto.trim(), "");
  r = await fetch(url("/estado"));
  assert.equal(r.status, 200);
  ok("una segunda instancia con el puerto tomado sale con 0 y sin escribir nada; la primera sigue");

  // El log: rotado a ~1 MB, dice lo que pasó y nunca el contenido del documento.
  const log = readFileSync(join(datos, "ayudante.log"), "utf8");
  assert.ok(statSync(join(datos, "ayudante.log")).size < 1_048_576);
  assert.ok(existsSync(join(datos, "ayudante.anterior.log")));
  assert.match(log, /arranca la version 1 en 127\.0\.0\.1:\d+/);
  assert.match(log, /POST \/imprimir 200 en \d+ ms desde https:\/\/cayla-retail\.vercel\.app: PDF de \d+ bytes/);
  assert.match(log, /POST \/imprimir 403/);
  assert.match(log, /ya esta tomado/);
  assert.doesNotMatch(log, /CONTENIDO-PRIVADO|Etiqueta 2/);
  ok("ayudante.log: rota pasado 1 MB, anota cada pedido y nunca el contenido del documento");

  // -Prueba: una etiqueta de muestra por el mismo camino (lo primero que se corre en la PC del almacén).
  const prueba = correr(["-Prueba"]);
  const codigoPrueba = await Promise.race([prueba.termino, dormir(60_000).then(() => "no terminó")]);
  assert.equal(codigoPrueba, 0, prueba.texto);
  assert.match(prueba.texto, /Listo: la etiqueta de prueba quedo en la carpeta de salida/);
  assert.equal(pdfs().length, 2);
  const muestra = medirPdf(join(salida, pdfs()[1]));
  assert.equal(muestra.paginas, 1);
  assert.ok(Math.abs(muestra.ancho - 62) < 0.3 && Math.abs(muestra.alto - 40.1) < 0.3, `muestra de ${muestra.ancho.toFixed(2)} × ${muestra.alto.toFixed(2)} mm`);
  ok(`servidor.ps1 -Prueba: una etiqueta de muestra de ${muestra.ancho.toFixed(1)} × ${muestra.alto.toFixed(1)} mm, sale con 0`);

  console.log(`\nTodo en orden (${n} comprobaciones).`);
} catch (e) {
  fallo = true;
  console.error("\nFALLÓ:", e.message);
  if (salidaServidor) console.error(`\nLo que escribió el ayudante:\n${salidaServidor.slice(-4000)}`);
  console.error(`Archivos de la prueba: ${tmp}`);
  process.exitCode = 1;
} finally {
  if (servidor) servidor.kill("SIGKILL");
  spawnSync("pkill", ["-9", "-f", tmp]);
  if (!fallo) rmSync(tmp, { recursive: true, force: true });
}

// ---- ayudas ---------------------------------------------------------------------------------------------------------------

// El mismo @page que `globals.css` (#etiquetas-precio-print): una página de 62 × 40,1 mm por etiqueta.
function html(cuantas) {
  const hojas = Array.from({ length: cuantas }, (_, i) => `<div class="etq-hoja"><b>Etiqueta ${i + 1}</b> CONTENIDO-PRIVADO</div>`).join("");
  return `${PREFIJO}<meta charset="utf-8"><style>
@page etiqueta-precio { size: 62mm 40.1mm; margin: 0 }
@media print { .etq-hoja { width: 62mm; height: 40.1mm; overflow: hidden; page: etiqueta-precio; break-after: page }
.etq-hoja:last-child { break-after: auto } body { margin: 0 } }
</style></head><body><div id="etiquetas-precio-print">${hojas}</div>
<script>document.body.innerHTML = "<p>si esto corre, sale UNA sola pagina</p>";</script></body></html>`;
}

function medirPdf(ruta) {
  const pdf = readFileSync(ruta, "latin1");
  const paginas = [...pdf.matchAll(/\/Type\s*\/Page\b(?!s)/g)].length;
  const caja = pdf.match(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/);
  assert.ok(caja, "el PDF no declara MediaBox");
  return { paginas, ancho: (Number(caja[1]) / 72) * 25.4, alto: (Number(caja[2]) / 72) * 25.4 };
}

function dormir(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function puertoLibre(desde) {
  for (let p = desde; p < desde + 50; p++) {
    const libre = await new Promise((r) => {
      const s = createServer();
      s.once("error", () => r(false));
      s.listen(p, "127.0.0.1", () => s.close(() => r(true)));
    });
    if (libre) return p;
  }
  throw new Error(`no hay puerto libre desde ${desde}`);
}

async function esperarQueResponda(direccion, tope) {
  const hasta = Date.now() + tope;
  while (Date.now() < hasta) {
    try {
      const res = await fetch(direccion);
      if (res.ok) return;
    } catch {
      // relleno-a-proposito: el ayudante todavía está arrancando; se vuelve a preguntar.
    }
    await dormir(200);
  }
  throw new Error(`el ayudante no respondió en ${tope / 1000} s`);
}

function crudo(puerto, pedido) {
  return new Promise((resolver, rechazar) => {
    const s = connect(puerto, "127.0.0.1", () => s.write(pedido));
    let texto = "";
    s.on("data", (d) => (texto += d));
    s.on("end", () => resolver(texto));
    s.on("error", rechazar);
  });
}
