import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  QUE_MIRAR,
  TITULO_AVISO,
  TITULO_SIN_LLAVE,
  UMBRALES,
  decidir,
  estadoDe,
  leerPrometheus,
  lineaDe,
  medir,
  pedirConReintentos,
  pedirMetricas,
  textoAviso,
  textoSinLlave,
  topePorMemoria,
  vigilar,
} from "./vigia-capacidad.mjs";

const REF = 'supabase_project_ref="abc",supabase_identifier="abc"';

/**
 * Una lista de métricas como la de producción del 2026-11-30: los nombres, las etiquetas y las cifras son las que devolvió ese día (memoria,
 * conexiones y discos), con lo que se pida cambiar. Ese día NO traía `pg_settings_max_connections`.
 */
function lista({
  libre = 2.729603072e9,
  total = 4.051607552e9,
  prometida = 2.918711296e9,
  topePrometida = 3.099541504e9,
  carga15 = 0.4,
  nucleos = 2,
  conexiones = 58,
  discoLibre = 1.512087552e9,
  disco = 2.077073408e9,
  montaje = "/data",
} = {}) {
  const lineas = [
    "# HELP node_memory_MemTotal_bytes Memory information field MemTotal_bytes.",
    "# TYPE node_memory_MemTotal_bytes gauge",
    `node_memory_MemTotal_bytes{${REF},service_type="db"} ${total}`,
    `node_memory_MemAvailable_bytes{${REF},service_type="db"} ${libre}`,
    `node_memory_Committed_AS_bytes{${REF},service_type="db"} ${prometida}`,
    `node_memory_CommitLimit_bytes{${REF},service_type="db"} ${topePrometida}`,
    `node_load15{${REF},service_type="db"} ${carga15}`,
    `process_resident_memory_bytes{${REF},service_type="gotrue"} 4.7046656e+07`,
    `process_resident_memory_bytes{${REF},service_type="postgresql"} 1.6252928e+07`,
    `pg_stat_database_num_backends{${REF},service_type="postgresql",server="localhost:5432"} ${conexiones}`,
    `node_filesystem_size_bytes{${REF},service_type="db",device="/dev/nvme0n1p2",device_error="",fstype="ext4",mountpoint="/"} 1.0461904896e+10`,
    `node_filesystem_avail_bytes{${REF},service_type="db",device="/dev/nvme0n1p2",device_error="",fstype="ext4",mountpoint="/"} 2.0178944e+09`,
    `node_filesystem_size_bytes{${REF},service_type="db",device="/dev/nvme1n1",device_error="",fstype="ext4",mountpoint="${montaje}"} ${disco}`,
    `node_filesystem_avail_bytes{${REF},service_type="db",device="/dev/nvme1n1",device_error="",fstype="ext4",mountpoint="${montaje}"} ${discoLibre}`,
  ];
  for (let c = 0; c < nucleos; c++) {
    lineas.push(`node_cpu_seconds_total{${REF},service_type="db",cpu="${c}",mode="idle"} 123456.7`);
    lineas.push(`node_cpu_seconds_total{${REF},service_type="db",cpu="${c}",mode="user"} 2345.6`);
  }
  return lineas.join("\n");
}

const porClave = (lecturas) => Object.fromEntries(lecturas.map((l) => [l.clave, l]));

describe("leerPrometheus: la lista de métricas", () => {
  it("lee nombre, etiquetas y valor (también en notación 1e+09) e ignora comentarios", () => {
    const s = leerPrometheus(lista());
    const total = s.find((x) => x.nombre === "node_memory_MemTotal_bytes");
    assert.equal(total.valor, 4.051607552e9);
    assert.equal(total.etiquetas.service_type, "db");
    assert.ok(!s.some((x) => x.nombre.startsWith("#")));
  });

  it("una serie sin etiquetas, una etiqueta con comillas escapadas y una línea rota", () => {
    const s = leerPrometheus('up 1\nalgo{a="x\\"y"} 2\nesto no es una serie\nnan_aqui{a="b"} NaN');
    assert.deepEqual(s.map((x) => x.nombre), ["up", "algo"]);
    assert.equal(s[1].etiquetas.a, 'x\\"y');
  });
});

describe("medir: las cuatro cifras", () => {
  it("con las cifras del 2026-11-30, las cuatro que avisan están bien y la comprometida solo informa", () => {
    const l = porClave(medir(leerPrometheus(lista())));
    assert.deepEqual(Object.keys(l), ["memoria", "comprometida", "cpu", "conexiones", "disco"]);
    assert.equal(Math.round(l.memoria.proporcion * 100), 67);
    assert.equal(Math.round(l.comprometida.proporcion * 100), 94);
    assert.equal(l.cpu.proporcion, 0.2);
    assert.equal(l.conexiones.proporcion, 58 / 120);
    assert.equal(l.conexiones.detalle, "58 de 120 (el tope de una máquina de 3,8 GB)");
    assert.equal(Math.round(l.disco.proporcion * 100), 73);
    assert.equal(l.comprometida.estado, "informa");
    assert.ok(Object.values(l).every((x) => x.estado === "bien" || x.clave === "comprometida"));
  });

  it("solo cuenta la base: la memoria de Auth (gotrue) no se mezcla", () => {
    const s = leerPrometheus(lista() + `\nnode_memory_MemTotal_bytes{${REF},service_type="gotrue"} 1`);
    assert.equal(porClave(medir(s)).memoria.detalle, "2,5 GB libres de 3,8 GB");
  });

  it("los núcleos salen de la CPU de Linux: con 4 núcleos, la misma carga pesa la mitad", () => {
    assert.equal(porClave(medir(leerPrometheus(lista({ carga15: 2, nucleos: 4 })))).cpu.proporcion, 0.5);
  });

  it("el disco es /data aunque la raíz también venga; sin /data, la raíz", () => {
    assert.equal(porClave(medir(leerPrometheus(lista()))).disco.detalle, "1,4 GB libres de 1,9 GB");
    assert.equal(porClave(medir(leerPrometheus(lista({ montaje: "/otro" })))).disco.detalle, "1,9 GB libres de 9,7 GB");
  });

  it("conexiones: si la lista trae el tope lo usa; si trae el nombre estándar por base, las suma", () => {
    const conTope = lista() + `\npg_settings_max_connections{${REF},service_type="postgresql"} 200`;
    assert.equal(porClave(medir(leerPrometheus(conTope))).conexiones.detalle, "58 de 200");
    const estandar = lista()
      .split("\n")
      .filter((x) => !x.startsWith("pg_stat_database_num_backends"))
      .concat([`pg_stat_database_numbackends{${REF},service_type="postgresql",datname="postgres"} 50`, `pg_stat_database_numbackends{${REF},service_type="postgresql",datname="otra"} 4`])
      .join("\n");
    assert.equal(porClave(medir(leerPrometheus(estandar))).conexiones.proporcion, 54 / 120);
  });

  it("el tope de conexiones por RAM sigue la tabla de Supabase (medidos: Micro 60, Small 90, Medium 120)", () => {
    const gib = 1024 ** 3;
    assert.equal(topePorMemoria(1 * gib), 60);
    assert.equal(topePorMemoria(1.9 * gib), 90);
    assert.equal(topePorMemoria(4.051607552e9), 120);
    assert.equal(topePorMemoria(7.7 * gib), 160);
    assert.equal(topePorMemoria(512 * gib), 500);
    assert.equal(topePorMemoria(null), null);
  });

  it("si la lista no trae algo, esa cifra queda «sin dato» y dice qué faltó; las demás siguen", () => {
    const l = porClave(medir(leerPrometheus("node_memory_MemTotal_bytes 4e9\nnode_memory_MemAvailable_bytes 1e9")));
    assert.equal(l.memoria.estado, "bien");
    for (const c of ["comprometida", "cpu", "conexiones", "disco"]) {
      assert.equal(l[c].estado, "sin_dato");
      assert.match(l[c].detalle, /^faltan /);
    }
  });
});

describe("estadoDe: alarma, atento y calma", () => {
  it("memoria libre: alarma bajo 15 %, atento entre 15 y 20 %, bien desde 20 %", () => {
    assert.equal(estadoDe({ clave: "memoria", proporcion: 0.149 }), "alarma");
    assert.equal(estadoDe({ clave: "memoria", proporcion: 0.15 }), "atento");
    assert.equal(estadoDe({ clave: "memoria", proporcion: 0.199 }), "atento");
    assert.equal(estadoDe({ clave: "memoria", proporcion: 0.2 }), "bien");
  });

  it("disco: alarma bajo 10 % (Supabase lo agranda solo al 90 % usado), atento hasta 15 %, bien desde 15 %", () => {
    assert.equal(estadoDe({ clave: "disco", proporcion: 0.099 }), "alarma");
    assert.equal(estadoDe({ clave: "disco", proporcion: 0.1 }), "atento");
    assert.equal(estadoDe({ clave: "disco", proporcion: 0.15 }), "bien");
  });

  it("memoria comprometida: solo informa, también sobre su tope (el 2026-11-30 estuvo en 105 % con 60 % de memoria libre y sin errores)", () => {
    for (const proporcion of [0.94, 1.05, 1.5]) assert.equal(estadoDe({ clave: "comprometida", proporcion }), "informa");
    assert.equal(estadoDe({ clave: "comprometida", proporcion: null }), "sin_dato");
  });

  it("lo que se llena (CPU, conexiones): alarma desde su tope, atento sobre la calma, bien hasta la calma", () => {
    assert.equal(estadoDe({ clave: "cpu", proporcion: 1 }), "alarma");
    assert.equal(estadoDe({ clave: "cpu", proporcion: 0.81 }), "atento");
    assert.equal(estadoDe({ clave: "cpu", proporcion: 0.8 }), "bien");
    assert.equal(estadoDe({ clave: "conexiones", proporcion: 0.8 }), "alarma");
    assert.equal(estadoDe({ clave: "conexiones", proporcion: 0.75 }), "atento");
    assert.equal(estadoDe({ clave: "conexiones", proporcion: 0.7 }), "bien");
  });

  it("cada umbral de alarma es más estricto que su calma (si no, el aviso abriría y cerraría cada 15 minutos)", () => {
    for (const [clave, u] of Object.entries(UMBRALES)) {
      if (u.soloInforma) continue;
      if (u.sentido === "bajo") assert.ok(u.alarma < u.calma, clave);
      else assert.ok(u.alarma > u.calma, clave);
    }
  });
});

describe("decidir: un aviso por episodio, y se cierra solo en calma", () => {
  const bien = (clave) => ({ clave, proporcion: 0.5, estado: "bien" });
  const conEstado = (estado, clave = "memoria") => [{ clave, proporcion: 0.1, estado }, bien("cpu"), bien("conexiones"), bien("disco")];

  it("sin aviso: abre solo si alguna cruzó su alarma; «atento» o «sin dato» no abren", () => {
    assert.equal(decidir({ lecturas: conEstado("alarma"), avisoAbierto: null }).accion, "abrir");
    assert.equal(decidir({ lecturas: conEstado("atento"), avisoAbierto: null }).accion, "nada");
    assert.equal(decidir({ lecturas: conEstado("sin_dato"), avisoAbierto: null }).accion, "nada");
  });

  it("con aviso: sigue mientras alguna esté en alarma o atento; cierra cuando todas están bien (un «sin dato» no lo impide)", () => {
    assert.equal(decidir({ lecturas: conEstado("alarma"), avisoAbierto: 7 }).accion, "seguir");
    assert.equal(decidir({ lecturas: conEstado("atento"), avisoAbierto: 7 }).accion, "seguir");
    assert.equal(decidir({ lecturas: conEstado("bien"), avisoAbierto: 7 }).accion, "cerrar");
    assert.equal(decidir({ lecturas: conEstado("sin_dato"), avisoAbierto: 7 }).accion, "cerrar");
  });
});

describe("pedir la lista: la llave nunca viaja en la dirección", () => {
  it("pide a la dirección del proyecto con Basic service_role:<llave> en la cabecera", async () => {
    let visto;
    const fetchImpl = async (url, init) => ((visto = { url, init }), { status: 200, text: async () => "up 1" });
    assert.deepEqual(await pedirMetricas({ ref: "abc", llave: "sb_secret_x", fetchImpl }), { ok: true, texto: "up 1" });
    assert.equal(visto.url, "https://abc.supabase.co/customer/v1/privileged/metrics");
    assert.doesNotMatch(visto.url, /sb_secret/);
    assert.equal(Buffer.from(visto.init.headers.authorization.replace("Basic ", ""), "base64").toString(), "service_role:sb_secret_x");
  });

  it("401/403 es «llave rechazada» y no se reintenta; la red o un 5xx se reintentan 3 veces", async () => {
    let n = 0;
    const r401 = await pedirConReintentos({ ref: "a", llave: "b", fetchImpl: async () => (n++, { status: 401 }) }, { dormir: async () => {} });
    assert.deepEqual([r401, n], [{ ok: false, motivo: "llave_rechazada" }, 1]);
    n = 0;
    const sinRed = await pedirConReintentos({ ref: "a", llave: "b", fetchImpl: async () => (n++, Promise.reject(new Error("x"))) }, { dormir: async () => {} });
    assert.deepEqual([sinRed, n], [{ ok: false, motivo: "sin_respuesta" }, 3]);
  });
});

describe("los textos son públicos: proporciones, tamaños y frases fijas", () => {
  const ahora = Date.UTC(2026, 10, 30, 19, 35);
  const lecturas = medir(leerPrometheus(lista({ libre: 4e8 })));
  const alarmas = lecturas.filter((l) => l.estado === "alarma");

  it("el aviso dice la hora de Lima, todas las cifras y qué mirar solo de lo que cruzó", () => {
    assert.deepEqual(alarmas.map((l) => l.clave), ["memoria"]);
    const t = textoAviso({ tipo: "abrir", lecturas, alarmas, ahora });
    assert.match(t, /30\/11\/2026,? 14:35/);
    assert.match(t, /Memoria libre: 10 % — 0,4 GB libres de 3,8 GB \(ALARMA; alarma bajo 15 %\)/);
    assert.match(t, /Carga de la CPU \(15 min\): 20 %/);
    assert.ok(t.includes(QUE_MIRAR.memoria));
    assert.ok(!t.includes(QUE_MIRAR.cpu));
    assert.match(t, /ADR-0727/);
  });

  it("ningún texto lleva una dirección, la referencia del proyecto ni una llave", () => {
    const textos = [
      textoAviso({ tipo: "abrir", lecturas, alarmas, ahora }),
      textoAviso({ tipo: "cerrar", lecturas, ahora }),
      textoSinLlave({ tipo: "abrir", ahora }),
      textoSinLlave({ tipo: "cerrar", ahora }),
      ...lecturas.map(lineaDe),
    ];
    for (const t of textos) assert.doesNotMatch(t, /https?:|supabase\.co|sb_secret_|abc/);
  });
});

describe("vigilar: de punta a punta, con GitHub de mentira", () => {
  function githubFalso(abiertos = {}) {
    const hecho = [];
    return {
      hecho,
      avisoAbierto: async (titulo) => abiertos[titulo] ?? null,
      crearAviso: async (titulo) => hecho.push(["crear", titulo]),
      comentar: async (n) => hecho.push(["comentar", n]),
      cerrar: async (n) => hecho.push(["cerrar", n]),
    };
  }
  const listo = (texto) => async () => ({ ok: true, texto });

  it("todo bien y sin aviso: nada, y la corrida en verde", async () => {
    const gh = githubFalso();
    const r = await vigilar({ pedir: listo(lista()), github: gh });
    assert.deepEqual([r.codigo, r.decision.accion, gh.hecho], [0, "nada", []]);
  });

  it("memoria en alarma: abre UN aviso y deja la corrida en rojo; con el aviso ya abierto, sigue en verde sin repetir", async () => {
    const gh = githubFalso();
    const r = await vigilar({ pedir: listo(lista({ libre: 4e8 })), github: gh });
    assert.deepEqual([r.codigo, gh.hecho], [1, [["crear", TITULO_AVISO]]]);
    const gh2 = githubFalso({ [TITULO_AVISO]: 9 });
    const r2 = await vigilar({ pedir: listo(lista({ libre: 4e8 })), github: gh2 });
    assert.deepEqual([r2.codigo, r2.decision.accion, gh2.hecho], [0, "seguir", []]);
  });

  it("la comprometida sobre su tope (como la tarde del 2026-11-30) no abre aviso ni impide cerrar uno", async () => {
    const tarde = lista({ libre: 2.4e9, prometida: 3.22e9 });
    const gh = githubFalso();
    const r = await vigilar({ pedir: listo(tarde), github: gh });
    assert.deepEqual([r.codigo, r.decision.accion, gh.hecho], [0, "nada", []]);
    assert.match(lineaDe(porClave(r.lecturas).comprometida), /^Memoria comprometida: 104 % — .*solo informa/);
    const gh2 = githubFalso({ [TITULO_AVISO]: 9 });
    await vigilar({ pedir: listo(tarde), github: gh2 });
    assert.deepEqual(gh2.hecho, [["comentar", 9], ["cerrar", 9]]);
  });

  it("vuelve la calma: comenta y cierra el aviso", async () => {
    const gh = githubFalso({ [TITULO_AVISO]: 9 });
    await vigilar({ pedir: listo(lista()), github: gh });
    assert.deepEqual(gh.hecho, [["comentar", 9], ["cerrar", 9]]);
  });

  it("en ensayo mide y decide, pero no escribe nada", async () => {
    const gh = githubFalso();
    const r = await vigilar({ pedir: listo(lista({ libre: 4e8 })), github: gh, ensayo: true });
    assert.deepEqual([r.decision.accion, gh.hecho], ["abrir", []]);
  });

  it("llave rechazada: abre el aviso de la llave una vez (rojo); y lo cierra cuando la lista vuelve a contestar", async () => {
    const gh = githubFalso();
    const r = await vigilar({ pedir: async () => ({ ok: false, motivo: "llave_rechazada" }), github: gh });
    assert.deepEqual([r.codigo, gh.hecho], [1, [["crear", TITULO_SIN_LLAVE]]]);
    const gh2 = githubFalso({ [TITULO_SIN_LLAVE]: 4 });
    const r2 = await vigilar({ pedir: async () => ({ ok: false, motivo: "llave_rechazada" }), github: gh2 });
    assert.deepEqual([r2.codigo, gh2.hecho], [0, []]);
    const gh3 = githubFalso({ [TITULO_SIN_LLAVE]: 4 });
    await vigilar({ pedir: listo(lista()), github: gh3 });
    assert.deepEqual(gh3.hecho, [["comentar", 4], ["cerrar", 4]]);
  });

  // Auditoría del 2026-12-29: sin la llave el vigía terminaba en verde diciendo «No hace nada», y así nadie supo que estaba apagado.
  it("sin la variable o el secreto: mismo aviso que una llave rechazada, dice qué falta y deja la corrida en rojo una sola vez", async () => {
    const cuerpos = [];
    const gh = { ...githubFalso(), crearAviso: async (titulo, cuerpo) => cuerpos.push([titulo, cuerpo]) };
    const r = await vigilar({ pedir: async () => ({ ok: false, motivo: "sin_configurar" }), github: gh });
    assert.equal(r.codigo, 1);
    assert.equal(cuerpos[0][0], TITULO_SIN_LLAVE);
    assert.match(cuerpos[0][1], /SUPABASE_REF/);
    assert.match(cuerpos[0][1], /SUPABASE_LLAVE_METRICAS/);
    assert.doesNotMatch(cuerpos[0][1], /rechazó/);
    const gh2 = githubFalso({ [TITULO_SIN_LLAVE]: 4 });
    const r2 = await vigilar({ pedir: async () => ({ ok: false, motivo: "sin_configurar" }), github: gh2 });
    assert.deepEqual([r2.codigo, gh2.hecho], [0, []]);
  });

  it("la lista no contesta: no mide, no avisa (eso es del vigía de salud) y queda en verde", async () => {
    const gh = githubFalso();
    const r = await vigilar({ pedir: async () => ({ ok: false, motivo: "sin_respuesta" }), github: gh });
    assert.deepEqual([r.codigo, r.decision.accion, gh.hecho], [0, "sin_medir", []]);
  });
});
