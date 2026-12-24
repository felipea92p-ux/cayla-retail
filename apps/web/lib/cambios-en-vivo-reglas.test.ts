import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  CIERRE_DIFERIDO_MS,
  crearCanalesDeSede,
  crearJuntador,
  esperaParaReabrir,
  PREFIJO_DE_TEMA,
  queHacerConUnCambio,
  REINTENTO_SIN_PERMISO_MS,
  REINTENTO_TRAS_CIERRE_MS,
  sePuedeEscuchar,
  TABLAS_EN_VIVO,
  temaDeSede,
  VUELTAS_DE_RESPALDO_CONECTADO,
  vueltasPorLectura,
  type Escucha,
  type TablaEnVivo,
  type Temporizador,
  type TiempoReal,
} from "./cambios-en-vivo-reglas";

const UUID = "3f2b8c1e-9d4a-4e7b-8a10-5c6d7e8f9a0b";
const OTRA = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

/** Un reloj de mentira: las acciones corren cuando la prueba lo manda (todas, o solo las de una espera). */
function relojFalso() {
  const pendientes = new Map<number, { accion: () => void; ms: number }>();
  let siguiente = 1;
  const reloj: Temporizador = {
    poner: (accion, ms) => {
      pendientes.set(siguiente, { accion, ms });
      return siguiente++;
    },
    quitar: (id) => void pendientes.delete(id as number),
  };
  const disparar = (ms?: number) => {
    const elegidos = [...pendientes].filter(([, p]) => ms === undefined || p.ms === ms);
    for (const [id] of elegidos) pendientes.delete(id);
    elegidos.forEach(([, p]) => p.accion());
  };
  return { reloj, hay: (ms?: number) => [...pendientes.values()].filter((p) => ms === undefined || p.ms === ms).length, disparar };
}

describe("crearJuntador (una ráfaga de avisos = un aviso)", () => {
  it("cinco avisos seguidos llaman la acción una sola vez", () => {
    const f = relojFalso();
    let veces = 0;
    const j = crearJuntador(800, () => veces++, f.reloj);
    for (let i = 0; i < 5; i++) j.avisar();
    expect(f.hay()).toBe(1);
    f.disparar();
    expect(veces).toBe(1);
  });

  it("después de avisar abre una ventana nueva: el siguiente cambio vuelve a llamar", () => {
    const f = relojFalso();
    let veces = 0;
    const j = crearJuntador(800, () => veces++, f.reloj);
    j.avisar();
    f.disparar();
    j.avisar();
    f.disparar();
    expect(veces).toBe(2);
  });

  it("cancelar al salir de la pantalla evita que avise después", () => {
    const f = relojFalso();
    let veces = 0;
    const j = crearJuntador(800, () => veces++, f.reloj);
    j.avisar();
    j.cancelar();
    f.disparar();
    expect(f.hay()).toBe(0);
    expect(veces).toBe(0);
  });
});

describe("temaDeSede (el canal privado de una sede)", () => {
  it("arma el canal de la sede, en minúsculas como lo escribe la base", () => {
    expect(temaDeSede(UUID)).toBe(`retail:sede:${UUID}`);
    expect(temaDeSede(UUID.toUpperCase())).toBe(`retail:sede:${UUID}`);
  });
  it("sin sede no hay canal: los canales son por sede y queda el sondeo", () => {
    expect(temaDeSede(null)).toBeNull();
    expect(temaDeSede(undefined)).toBeNull();
    expect(temaDeSede("")).toBeNull();
    expect(sePuedeEscuchar(null)).toBe(false);
  });
  it("un id que no es uuid nunca llega al nombre del canal", () => {
    expect(temaDeSede("x,ubicacion_id=neq.1")).toBeNull();
    expect(temaDeSede(`${UUID}:otra`)).toBeNull();
    expect(sePuedeEscuchar("x,ubicacion_id=neq.1")).toBe(false);
  });
  it("con uuid sí se puede escuchar", () => {
    expect(sePuedeEscuchar(UUID)).toBe(true);
  });
});

describe("vueltasPorLectura (el sondeo de respaldo)", () => {
  it("sin socket sondea en cada vuelta, como antes", () => {
    expect(vueltasPorLectura(false)).toBe(1);
  });
  it("con socket solo una de cada seis", () => {
    expect(vueltasPorLectura(true)).toBe(VUELTAS_DE_RESPALDO_CONECTADO);
  });
});

describe("queHacerConUnCambio (Existencias)", () => {
  it("pestaña oculta: guarda el aviso para cuando vuelva", () => {
    expect(queHacerConUnCambio({ oculta: true, hojaAbierta: false })).toBe("guardar-para-despues");
    expect(queHacerConUnCambio({ oculta: true, hojaAbierta: true })).toBe("guardar-para-despues");
  });
  it("con una hoja abierta no le cambia las cifras a quien cuenta: reintenta", () => {
    expect(queHacerConUnCambio({ oculta: false, hojaAbierta: true })).toBe("reintentar");
  });
  it("a la vista y sin hojas: refresca", () => {
    expect(queHacerConUnCambio({ oculta: false, hojaAbierta: false })).toBe("refrescar");
  });
});

describe("esperaParaReabrir (qué hacer cuando el canal deja de escuchar)", () => {
  it("un corte de red o una unión que tardó: nada, la librería lo reintenta sola", () => {
    expect(esperaParaReabrir("CHANNEL_ERROR", "socket closed: 1006")).toBeNull();
    expect(esperaParaReabrir("CHANNEL_ERROR", "channel error: connection lost")).toBeNull();
    expect(esperaParaReabrir("CHANNEL_ERROR")).toBeNull();
    expect(esperaParaReabrir("TIMED_OUT")).toBeNull();
  });
  it("sin permiso: no se insiste cada 10 s, se vuelve a preguntar a los 5 minutos", () => {
    expect(esperaParaReabrir("CHANNEL_ERROR", `Unauthorized: You do not have permissions to read from this Channel topic: retail:sede:${UUID}`)).toBe(REINTENTO_SIN_PERMISO_MS);
    expect(esperaParaReabrir("CHANNEL_ERROR", "You do not have permissions to read from this Channel topic")).toBe(REINTENTO_SIN_PERMISO_MS);
    expect(REINTENTO_SIN_PERMISO_MS).toBeGreaterThanOrEqual(60_000);
  });
  it("si el servidor cerró el canal, la librería ya no lo reintenta: se abre otro", () => {
    expect(esperaParaReabrir("CLOSED")).toBe(REINTENTO_TRAS_CIERRE_MS);
  });
});

// ───────────────────────────── Los canales de una pestaña ─────────────────────────────

type CanalFalso = {
  tema: string;
  eventos: readonly string[];
  alAviso: (evento: string) => void;
  alEstado: (estado: string, mensaje?: string) => void;
  cerrado: boolean;
};

/** Un tiempo real de mentira: anota cada canal que se abre y deja que la prueba mande avisos y estados. */
function tiempoRealFalso({ falla = false } = {}) {
  const canales: CanalFalso[] = [];
  const pasos: string[] = [];
  const tiempoReal: TiempoReal = {
    autenticar: () => {
      pasos.push("autenticar");
      return falla ? Promise.reject(new Error("sin sesión")) : Promise.resolve();
    },
    abrir(tema, eventos, alAviso, alEstado) {
      pasos.push(`abrir ${tema}`);
      const canal: CanalFalso = { tema, eventos, alAviso, alEstado, cerrado: false };
      canales.push(canal);
      return () => {
        canal.cerrado = true;
        // Como el cliente de verdad: al quitar un canal, su `subscribe` avisa CLOSED en el acto.
        alEstado("CLOSED");
      };
    },
  };
  return { tiempoReal, canales, pasos, abiertos: () => canales.filter((c) => !c.cerrado) };
}

/** Lo que una pieza anota de su canal: los avisos y cada cambio de «conectado». */
function pieza(tabla: TablaEnVivo) {
  const visto = { avisos: 0, conexion: [] as boolean[] };
  const escucha: Escucha = { tabla, alAviso: () => void visto.avisos++, alCambiarConexion: (c) => void visto.conexion.push(c) };
  return { visto, escucha };
}

/** Deja correr lo que quedó en cola (la sesión se pone en el socket antes de unirse). */
const respirar = () => new Promise<void>((listo) => setTimeout(listo, 0));

describe("crearCanalesDeSede (un canal privado por sede, compartido)", () => {
  it("dos piezas de la misma sede comparten UN canal, y la sesión va al socket antes de unirse", async () => {
    const t = tiempoRealFalso();
    const canales = crearCanalesDeSede(t.tiempoReal, relojFalso().reloj);
    canales.escuchar(UUID, pieza("stock").escucha); // Vender
    canales.escuchar(UUID, pieza("ventas").escucha); // la estación de impresión de la misma caja
    await respirar();
    expect(t.pasos).toEqual(["autenticar", `abrir retail:sede:${UUID}`]);
    expect(t.canales[0].eventos).toEqual(["stock", "ventas"]);
  });

  it("otra sede es otro canal", async () => {
    const t = tiempoRealFalso();
    const canales = crearCanalesDeSede(t.tiempoReal, relojFalso().reloj);
    canales.escuchar(UUID, pieza("stock").escucha);
    canales.escuchar(OTRA, pieza("stock").escucha);
    await respirar();
    expect(t.canales.map((c) => c.tema)).toEqual([`retail:sede:${UUID}`, `retail:sede:${OTRA}`]);
  });

  it("sin sede o con un id raro no abre nada", async () => {
    const t = tiempoRealFalso();
    const canales = crearCanalesDeSede(t.tiempoReal, relojFalso().reloj);
    canales.escuchar("", pieza("stock").escucha)();
    canales.escuchar("no-es-uuid", pieza("stock").escucha)();
    await respirar();
    expect(t.pasos).toEqual([]);
  });

  it("al quedar escuchando dice «conectado» y avisa una vez a todos: lo que pasó antes se recupera", async () => {
    const t = tiempoRealFalso();
    const canales = crearCanalesDeSede(t.tiempoReal, relojFalso().reloj);
    const stock = pieza("stock");
    const ventas = pieza("ventas");
    canales.escuchar(UUID, stock.escucha);
    canales.escuchar(UUID, ventas.escucha);
    await respirar();
    expect(stock.visto).toEqual({ avisos: 0, conexion: [] });
    t.canales[0].alEstado("SUBSCRIBED");
    expect(stock.visto).toEqual({ avisos: 1, conexion: [true] });
    expect(ventas.visto).toEqual({ avisos: 1, conexion: [true] });
  });

  it("cada pieza recibe solo los avisos de su tabla", async () => {
    const t = tiempoRealFalso();
    const canales = crearCanalesDeSede(t.tiempoReal, relojFalso().reloj);
    const stock = pieza("stock");
    const ventas = pieza("ventas");
    canales.escuchar(UUID, stock.escucha);
    canales.escuchar(UUID, ventas.escucha);
    await respirar();
    t.canales[0].alEstado("SUBSCRIBED");
    t.canales[0].alAviso("stock");
    t.canales[0].alAviso("stock");
    t.canales[0].alAviso("ventas");
    t.canales[0].alAviso("otra_tabla");
    expect(stock.visto.avisos).toBe(1 + 2);
    expect(ventas.visto.avisos).toBe(1 + 1);
  });

  it("una pieza que llega a un canal ya unido queda conectada y recibe su aviso de puesta al día, sin otra unión", async () => {
    const t = tiempoRealFalso();
    const canales = crearCanalesDeSede(t.tiempoReal, relojFalso().reloj);
    canales.escuchar(UUID, pieza("ventas").escucha);
    await respirar();
    t.canales[0].alEstado("SUBSCRIBED");
    const tarde = pieza("stock");
    canales.escuchar(UUID, tarde.escucha);
    await respirar();
    expect(tarde.visto).toEqual({ avisos: 1, conexion: [true] });
    expect(t.canales).toHaveLength(1);
  });

  it("un corte lo reintenta la librería: «conectado» pasa a falso y al volver avisa de nuevo", async () => {
    const t = tiempoRealFalso();
    const f = relojFalso();
    const canales = crearCanalesDeSede(t.tiempoReal, f.reloj);
    const stock = pieza("stock");
    canales.escuchar(UUID, stock.escucha);
    await respirar();
    t.canales[0].alEstado("SUBSCRIBED");
    t.canales[0].alEstado("CHANNEL_ERROR", "socket closed: 1006");
    expect(stock.visto.conexion).toEqual([true, false]);
    expect(t.canales[0].cerrado).toBe(false);
    expect(f.hay()).toBe(0);
    t.canales[0].alEstado("SUBSCRIBED");
    expect(stock.visto).toEqual({ avisos: 2, conexion: [true, false, true] });
    expect(t.canales).toHaveLength(1);
  });

  it("sin permiso: suelta el canal (la librería insistiría cada 10 s) y vuelve a preguntar a los 5 minutos", async () => {
    const t = tiempoRealFalso();
    const f = relojFalso();
    const canales = crearCanalesDeSede(t.tiempoReal, f.reloj);
    const stock = pieza("stock");
    canales.escuchar(UUID, stock.escucha);
    await respirar();
    t.canales[0].alEstado("CHANNEL_ERROR", "Unauthorized: You do not have permissions to read from this Channel topic: x");
    expect(t.canales[0].cerrado).toBe(true);
    expect(stock.visto).toEqual({ avisos: 0, conexion: [] }); // nunca estuvo conectada: sigue con su sondeo
    expect(f.hay(REINTENTO_SIN_PERMISO_MS)).toBe(1);
    // Otra pieza que llega mientras tanto no adelanta el reintento.
    canales.escuchar(UUID, pieza("ventas").escucha);
    await respirar();
    expect(t.canales).toHaveLength(1);
    f.disparar(REINTENTO_SIN_PERMISO_MS);
    await respirar();
    expect(t.pasos).toEqual(["autenticar", `abrir retail:sede:${UUID}`, "autenticar", `abrir retail:sede:${UUID}`]);
    t.canales[1].alEstado("SUBSCRIBED");
    expect(stock.visto).toEqual({ avisos: 1, conexion: [true] });
  });

  it("si el servidor cierra el canal, abre otro a los 10 s", async () => {
    const t = tiempoRealFalso();
    const f = relojFalso();
    const canales = crearCanalesDeSede(t.tiempoReal, f.reloj);
    const stock = pieza("stock");
    canales.escuchar(UUID, stock.escucha);
    await respirar();
    t.canales[0].alEstado("SUBSCRIBED");
    t.canales[0].alEstado("CLOSED");
    expect(stock.visto.conexion).toEqual([true, false]);
    expect(f.hay(REINTENTO_TRAS_CIERRE_MS)).toBe(1);
    f.disparar(REINTENTO_TRAS_CIERRE_MS);
    await respirar();
    expect(t.abiertos()).toHaveLength(1);
    t.canales[1].alEstado("SUBSCRIBED");
    expect(stock.visto).toEqual({ avisos: 2, conexion: [true, false, true] });
  });

  it("un canal ya soltado no cuenta: lo que llegue tarde de él se ignora", async () => {
    const t = tiempoRealFalso();
    const f = relojFalso();
    const canales = crearCanalesDeSede(t.tiempoReal, f.reloj);
    const stock = pieza("stock");
    canales.escuchar(UUID, stock.escucha);
    await respirar();
    t.canales[0].alEstado("CLOSED");
    t.canales[0].alEstado("SUBSCRIBED");
    t.canales[0].alAviso("stock");
    expect(stock.visto).toEqual({ avisos: 0, conexion: [] });
    expect(f.hay(REINTENTO_TRAS_CIERRE_MS)).toBe(1);
  });

  it("cuando nadie escucha, el canal se cierra a los 30 s; si alguien vuelve antes, sigue abierto", async () => {
    const t = tiempoRealFalso();
    const f = relojFalso();
    const canales = crearCanalesDeSede(t.tiempoReal, f.reloj);
    const dejarVender = canales.escuchar(UUID, pieza("stock").escucha);
    await respirar();
    t.canales[0].alEstado("SUBSCRIBED");
    dejarVender();
    dejarVender(); // dejar dos veces no hace nada más
    expect(f.hay(CIERRE_DIFERIDO_MS)).toBe(1);
    const dejarCaja = canales.escuchar(UUID, pieza("ventas").escucha); // de Vender a Caja: el mismo canal
    expect(f.hay(CIERRE_DIFERIDO_MS)).toBe(0);
    expect(t.abiertos()).toHaveLength(1);
    dejarCaja();
    f.disparar(CIERRE_DIFERIDO_MS);
    expect(t.abiertos()).toHaveLength(0);
    // Volver después abre un canal nuevo.
    canales.escuchar(UUID, pieza("stock").escucha);
    await respirar();
    expect(t.canales).toHaveLength(2);
    expect(t.abiertos()).toHaveLength(1);
  });

  it("si todos se van mientras esperaba el reintento, no vuelve a abrir", async () => {
    const t = tiempoRealFalso();
    const f = relojFalso();
    const canales = crearCanalesDeSede(t.tiempoReal, f.reloj);
    const dejar = canales.escuchar(UUID, pieza("stock").escucha);
    await respirar();
    t.canales[0].alEstado("CHANNEL_ERROR", "Unauthorized");
    dejar();
    f.disparar(CIERRE_DIFERIDO_MS);
    expect(f.hay()).toBe(0); // el reintento se canceló con el cierre
    await respirar();
    expect(t.canales).toHaveLength(1);
  });

  it("si la pieza se va antes de que termine la sesión del socket, no se une a nada", async () => {
    const t = tiempoRealFalso();
    const f = relojFalso();
    const canales = crearCanalesDeSede(t.tiempoReal, f.reloj);
    canales.escuchar(UUID, pieza("stock").escucha)();
    f.disparar(CIERRE_DIFERIDO_MS);
    await respirar();
    expect(t.canales).toHaveLength(0);
  });

  it("si poner la sesión falla, igual intenta unirse (el servidor dirá si puede)", async () => {
    const t = tiempoRealFalso({ falla: true });
    const canales = crearCanalesDeSede(t.tiempoReal, relojFalso().reloj);
    canales.escuchar(UUID, pieza("stock").escucha);
    await respirar();
    expect(t.pasos).toEqual(["autenticar", `abrir retail:sede:${UUID}`]);
  });

  it("si poner la sesión lanza en el acto, escuchar no se cae (la pantalla que escucha no puede romperse por el socket)", async () => {
    const t = tiempoRealFalso();
    const lanza: TiempoReal = {
      ...t.tiempoReal,
      autenticar: () => {
        throw new Error("sin cliente");
      },
    };
    const canales = crearCanalesDeSede(lanza, relojFalso().reloj);
    expect(() => canales.escuchar(UUID, pieza("stock").escucha)).not.toThrow();
    await respirar();
    expect(t.pasos).toEqual([`abrir retail:sede:${UUID}`]);
  });

  it("si abrir el canal lanza, el error queda a la vista, la pieza sigue sin conexión y la siguiente que escucha lo vuelve a intentar", async () => {
    const t = tiempoRealFalso();
    let veces = 0;
    const lanzaUnaVez: TiempoReal = {
      ...t.tiempoReal,
      abrir: (...args) => {
        if (veces++ === 0) throw new Error("WebSocket not available");
        return t.tiempoReal.abrir(...args);
      },
    };
    const alError = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const canales = crearCanalesDeSede(lanzaUnaVez, relojFalso().reloj);
      const stock = pieza("stock");
      canales.escuchar(UUID, stock.escucha);
      await respirar();
      expect(alError).toHaveBeenCalledTimes(1);
      expect(stock.visto).toEqual({ avisos: 0, conexion: [] });
      canales.escuchar(UUID, pieza("ventas").escucha);
      await respirar();
      expect(t.abiertos()).toHaveLength(1);
      t.canales[0].alEstado("SUBSCRIBED");
      expect(stock.visto).toEqual({ avisos: 1, conexion: [true] });
    } finally {
      alError.mockRestore();
    }
  });
});

// ───────────────────────────── El repo real ─────────────────────────────

const WEB = join(__dirname, "..");
const MIGRACION = join(WEB, "..", "..", "supabase", "migrations", "20261223015000_tiempo_real_por_broadcast.sql");

describe("la web escucha lo que la base avisa (migración 20261223015000)", () => {
  const sql = readFileSync(MIGRACION, "utf8");

  it("el canal de la sede es el que arma el disparador y el que acepta la regla de quién escucha", () => {
    expect(sql).toContain(`'${PREFIJO_DE_TEMA}' || v_sede`);
    expect(sql).toContain(`'^${PREFIJO_DE_TEMA}[0-9a-f]{8}-`);
    // La regla saca el uuid cortando el prefijo: si el prefijo cambia de largo, ese corte cambia con él.
    expect(sql).toContain(`substr(p_topic, ${PREFIJO_DE_TEMA.length + 1})::uuid`);
  });

  it("el evento es el nombre de la tabla, y cada tabla que la web escucha tiene sus tres disparadores", () => {
    expect(sql).toContain("tg_table_name::text");
    for (const tabla of TABLAS_EN_VIVO) {
      for (const evento of ["insert", "update", "delete"]) {
        expect(sql, `falta el disparador de ${evento} en retail.${tabla}`).toMatch(new RegExp(`after ${evento} on retail\\.${tabla}\\s[^;]*execute function retail\\.fn_tiempo_real_avisar\\(\\)`));
      }
    }
  });
});

function fuentesBajo(dir: string): string[] {
  return readdirSync(join(WEB, dir), { withFileTypes: true }).flatMap((e) => {
    const ruta = `${dir}/${e.name}`;
    if (e.isDirectory()) return e.name === "node_modules" ? [] : fuentesBajo(ruta);
    return /\.[jt]sx?$/.test(e.name) && !/\.test\.[jt]sx?$/.test(e.name) ? [ruta] : [];
  });
}

describe("la web no se suscribe a los cambios de las tablas (ADR-0759)", () => {
  it("ningún archivo de app/, components/ o lib/ nombra el modo de Realtime que sondea el registro entero", () => {
    // Una sola pestaña suscrita en ese modo mantiene vivo el sondeo de `realtime.list_changes`: era el 13 % del trabajo de la base.
    const MODO = ["postgres", "changes"].join("_");
    const hallados = ["app", "components", "lib"].flatMap(fuentesBajo).filter((ruta) => readFileSync(join(WEB, ruta), "utf8").includes(MODO));
    expect(
      hallados,
      `Hay una suscripción a los cambios de una tabla (${MODO}). El aviso en vivo va por Broadcast: un disparador que llama a ` +
        "`retail.fn_tiempo_real_avisar` y `useCambiosEnVivo` en la pantalla (ADR-0759).",
    ).toEqual([]);
  }, 30_000); // lee toda la web: con la máquina cargada pasa de los 5 s de fábrica
});
