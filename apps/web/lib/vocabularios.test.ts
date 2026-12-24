import { beforeEach, describe, expect, it, vi } from "vitest";

// Los lectores de vocabularios con su copia guardada (ADR-0765), con la base, la caché de Vercel y React de mentira. Lo que se
// vigila es lo que la copia NO puede hacer: salir vieja, darle la lista a quien no pasó la puerta, guardar la lista vacía de una
// sesión sin acceso, o costar consultas de más. La copia de verdad (`lib/copia-por-version.ts`) corre tal cual: solo se cambian
// sus dependencias de afuera.

type Fila = Record<string, unknown>;
type Consulta = { tabla: string; columnas: string; orden: string[]; desde: number; hasta: number; token: string };

const estado = vi.hoisted(() => ({
  // La base: sus tablas, la versión del catálogo y lo que se le preguntó.
  version: 7 as number | null,
  tablas: {} as Record<string, Record<string, unknown>[]>,
  consultas: [] as { tabla: string; columnas: string; orden: string[]; desde: number; hasta: number; token: string }[],
  rpcs: [] as string[],
  errorDeLectura: null as string | null,
  // La caché de datos de Vercel (`unstable_cache`): sobrevive entre peticiones.
  guardado: new Map<string, unknown>(),
  // La petición en curso: quién es, si se está dibujando una pantalla y lo que `cache()` de React recuerda en ella.
  sesion: { token: "lider", acceso: true },
  enRender: true,
  recuerdos: new Map<unknown, unknown>(),
  puertas: 0,
}));

/** El cliente de Supabase de mentira. La regla de fila de estas tablas es todo o nada: sin acceso a Retail no llega ninguna fila. */
function cliente(token: string) {
  return {
    auth: { getSession: async () => ({ data: { session: { access_token: token } } }) },
    rpc: async (nombre: string) => {
      estado.rpcs.push(nombre);
      return estado.version === null ? { data: null, error: { message: "la versión no respondió" } } : { data: estado.version, error: null };
    },
    from: (tabla: string) => ({
      select: (columnas: string) => {
        const orden: string[] = [];
        const consulta = {
          order(columna: string) {
            orden.push(columna);
            return consulta;
          },
          range(desde: number, hasta: number) {
            estado.consultas.push({ tabla, columnas, orden: [...orden], desde, hasta, token });
            if (estado.errorDeLectura) return Promise.resolve({ data: null, error: { message: estado.errorDeLectura } });
            const filas = token === "sin-acceso" ? [] : (estado.tablas[tabla] ?? []);
            return Promise.resolve({ data: filas.slice(desde, hasta + 1), error: null });
          },
        };
        return consulta;
      },
    }),
  };
}

vi.mock("react", () => ({
  // `cache()` de React: mientras se dibuja una pantalla recuerda por petición; en una ruta `/api` o una acción, no recuerda nada.
  cache:
    <T,>(fn: () => T) =>
    () => {
      if (!estado.enRender) return fn();
      if (!estado.recuerdos.has(fn)) estado.recuerdos.set(fn, fn());
      return estado.recuerdos.get(fn) as T;
    },
}));
vi.mock("next/cache", () => ({
  // Guarda por llave; lo que lanza no se guarda. Lo guardado viaja como JSON, igual que en Vercel.
  unstable_cache:
    <T,>(leer: () => Promise<T>, llave: string[]) =>
    async () => {
      const k = JSON.stringify(llave);
      if (estado.guardado.has(k)) return JSON.parse(estado.guardado.get(k) as string) as T;
      const valor = await leer();
      estado.guardado.set(k, JSON.stringify(valor));
      return valor;
    },
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: (_url: string, _llave: string, opciones: { global: { headers: { Authorization: string } } }) => cliente(opciones.global.headers.Authorization.replace("Bearer ", "")),
}));
vi.mock("./supabase/server", () => ({ createClient: async () => cliente(estado.sesion.token) }));
// `fetchDeLaPeticion` (ADR-0767) es el contador de consultas que la copia por versión le pasa a su cliente: aquí no hay petición que contar.
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => cliente(estado.sesion.token), fetchDeLaPeticion: async () => undefined }));
vi.mock("./persona-actual", () => ({
  // La puerta: quien no tiene acceso a Retail es redirigido (Next lanza para cortar el dibujo).
  requirePersonaActualV2: async () => {
    estado.puertas++;
    if (!estado.sesion.acceso) throw new Error("REDIRECT /login?error=sin_persona");
    return {};
  },
}));

import {
  leerCategorias,
  leerColores,
  leerFamilias,
  leerMarcas,
  leerPatrones,
  leerProveedores,
  leerSedes,
  leerSububicaciones,
  leerTallas,
  leerTallasDeCategorias,
  leerTejidos,
} from "./vocabularios";
import { sedesSinPuerta } from "./vocabularios-copia";
import { formaDe, UBICACIONES, VOCABULARIOS } from "./vocabularios-reglas";

const LIDER = { token: "lider", acceso: true };
const INTEGRANTE = { token: "integrante", acceso: true };
const SIN_ACCESO = { token: "sin-acceso", acceso: false };

/** Empieza otra petición: otra sesión (o la misma) y nada recordado de la anterior. La caché de Vercel y la base siguen. */
function peticion(sesion = LIDER, { enRender = true } = {}) {
  estado.sesion = sesion;
  estado.enRender = enRender;
  estado.recuerdos = new Map();
}
/** Alguien escribe en una tabla. `subeLaVersion` es el disparador `catalogo_version_cambio`: corre en la misma transacción. */
function escribir(tabla: string, fila: Fila, { subeLaVersion = true } = {}) {
  estado.tablas[tabla] = [...(estado.tablas[tabla] ?? []), fila];
  if (subeLaVersion && estado.version !== null) estado.version++;
}
const consultasA = (tabla: string): Consulta[] => estado.consultas.filter((c) => c.tabla === tabla);
const nombres = (filas: { nombre: string }[]) => filas.map((f) => f.nombre);
const sede = (nombre: string, x: Fila = {}): Fila => ({ id: `id-${nombre}`, nombre, tipo: "tienda", activo: true, meta_venta_diaria: null, hora_cierre: null, whatsapp_numero: null, created_at: "2026-01-01T00:00:00Z", ...x });

beforeEach(() => {
  estado.version = 7;
  estado.tablas = { ubicaciones: [sede("Tienda Lima"), sede("Tienda Trujillo")], colores: [{ codigo: "NEG", nombre: "Negro" }] };
  estado.consultas = [];
  estado.rpcs = [];
  estado.errorDeLectura = null;
  estado.guardado = new Map();
  estado.puertas = 0;
  peticion();
  vi.spyOn(console, "info").mockImplementation(() => {});
});

describe("menos consultas: la lista se lee una vez y después sale de la copia", () => {
  it("la primera petición lee la tabla; la siguiente, de otra cuenta, no le pregunta a la base más que la versión", async () => {
    const primera = await leerSedes();
    expect(nombres(primera)).toEqual(["Tienda Lima", "Tienda Trujillo"]);
    expect(consultasA("ubicaciones")).toHaveLength(1);

    peticion(INTEGRANTE);
    expect(await leerSedes()).toEqual(primera);
    expect(consultasA("ubicaciones")).toHaveLength(1);
    expect(estado.rpcs).toEqual(["fn_catalogo_version", "fn_catalogo_version"]);
  });

  it("dos partes de la misma pantalla que piden el mismo vocabulario comparten una sola lectura", async () => {
    const [a, b] = await Promise.all([leerSedes(), leerSedes()]);
    expect(a).toBe(b);
    expect(consultasA("ubicaciones")).toHaveLength(1);
    expect(estado.puertas).toBe(1);
  });

  it("once vocabularios en una pantalla: una pregunta por la versión, y con la copia al día ninguna consulta", async () => {
    const todos = () => Promise.all([leerCategorias(), leerSedes(), leerColores(), leerFamilias(), leerMarcas(), leerProveedores(), leerTallas(), leerTejidos(), leerPatrones(), leerSububicaciones(), leerTallasDeCategorias()]);
    for (const v of VOCABULARIOS) estado.tablas[v.tabla] ??= [{ id: `una-de-${v.tabla}` }];
    await todos();
    expect(new Set(estado.consultas.map((c) => c.tabla))).toEqual(new Set(VOCABULARIOS.map((v) => v.tabla)));
    expect(estado.consultas).toHaveLength(VOCABULARIOS.length);
    expect(estado.rpcs).toEqual(["fn_catalogo_version"]);

    peticion(INTEGRANTE);
    await todos();
    expect(estado.consultas).toHaveLength(VOCABULARIOS.length);
    expect(estado.rpcs).toEqual(["fn_catalogo_version", "fn_catalogo_version"]);
  });

  it("pide las columnas y el orden de su definición, y la primera página sola", async () => {
    await leerSedes();
    expect(consultasA("ubicaciones")).toEqual([{ tabla: "ubicaciones", columnas: UBICACIONES.columnas.join(", "), orden: [...UBICACIONES.orden], desde: 0, hasta: 999, token: "lider" }]);
  });

  it("una lista de más de 1.000 filas llega entera (PostgREST corta en 1.000 sin avisar)", async () => {
    estado.tablas.proveedores = Array.from({ length: 1500 }, (_, i) => ({ id: `p${i}` }));
    expect(await leerProveedores()).toHaveLength(1500);
    expect(consultasA("proveedores").map((c) => c.desde)).toEqual([0, 1000, 2000, 3000]);
    peticion();
    expect(await leerProveedores()).toHaveLength(1500);
    expect(consultasA("proveedores")).toHaveLength(4);
  });
});

describe("nunca viejo: la llave es la versión que la base sube al escribir", () => {
  it("alguien crea una sede: la petición siguiente la ve", async () => {
    await leerSedes();
    escribir("ubicaciones", sede("Tienda Arequipa"));
    peticion(INTEGRANTE);
    expect(nombres(await leerSedes())).toEqual(["Tienda Lima", "Tienda Trujillo", "Tienda Arequipa"]);
    // Y esa lista nueva queda guardada con la versión nueva.
    peticion();
    await leerSedes();
    expect(consultasA("ubicaciones")).toHaveLength(2);
  });

  it("la versión se pregunta antes de leer: una escritura que llega entre las dos queda guardada con la llave vieja, nunca al revés", async () => {
    await leerSedes();
    expect([...estado.guardado.keys()]).toEqual([JSON.stringify(["vocabulario-ubicaciones", "7", formaDe(UBICACIONES), "filas"])]);
  });

  it("CONTROL: si la tabla NO subiera la versión (sin su disparador), la sede nueva no se vería", async () => {
    await leerSedes();
    escribir("ubicaciones", sede("Tienda Arequipa"), { subeLaVersion: false });
    peticion(INTEGRANTE);
    expect(nombres(await leerSedes())).not.toContain("Tienda Arequipa");
  });

  it("sin versión (la función no responde) se lee en vivo cada vez: más lento, nunca viejo, y nada se guarda", async () => {
    estado.version = null;
    await leerSedes();
    escribir("ubicaciones", sede("Tienda Arequipa"));
    peticion();
    expect(nombres(await leerSedes())).toContain("Tienda Arequipa");
    expect(consultasA("ubicaciones")).toHaveLength(2);
    expect(estado.guardado.size).toBe(0);
  });

  it("un fallo de la base llega a quien lee, con el nombre de lo que no se pudo leer, y no se guarda", async () => {
    estado.errorDeLectura = "canceling statement due to statement timeout";
    await expect(leerSedes()).rejects.toThrow("No se pudo leer las ubicaciones: canceling statement due to statement timeout");
    expect(estado.guardado.size).toBe(0);
    estado.errorDeLectura = null;
    peticion();
    expect(await leerSedes()).toHaveLength(2);
  });
});

describe("a nadie de más: la puerta va antes que la copia", () => {
  it("una sesión sin acceso a Retail no recibe la copia que llenó otra cuenta, y ni la lee ni le pregunta a la base", async () => {
    await leerSedes();
    const antes = { consultas: estado.consultas.length, rpcs: estado.rpcs.length };
    peticion(SIN_ACCESO);
    await expect(leerSedes()).rejects.toThrow("REDIRECT /login");
    expect(estado.consultas).toHaveLength(antes.consultas);
    expect(estado.rpcs).toHaveLength(antes.rpcs);
  });

  it("con la copia vacía tampoco la llena: quien llega después con acceso lee la lista entera", async () => {
    peticion(SIN_ACCESO);
    await expect(leerSedes()).rejects.toThrow("REDIRECT /login");
    expect(estado.guardado.size).toBe(0);
    peticion(INTEGRANTE);
    expect(await leerSedes()).toHaveLength(2);
  });

  it("una lista vacía no se guarda: si una sesión sin filas llegara a leer, la siguiente con acceso no hereda su lista vacía", async () => {
    // `sedesSinPuerta` es la lectura de la propia puerta (`requirePersonaActualV2`): la única que toca la copia sin pasar por ella.
    peticion(SIN_ACCESO);
    expect(await sedesSinPuerta()).toEqual([]);
    expect(estado.guardado.size).toBe(0);

    peticion(INTEGRANTE);
    expect(await leerSedes()).toHaveLength(2);
    expect(consultasA("ubicaciones").map((c) => c.token)).toEqual(["sin-acceso", "integrante"]);
  });

  it("CONTROL: una lista con filas sí se guarda (la regla de arriba no apaga la copia)", async () => {
    peticion(INTEGRANTE);
    await sedesSinPuerta();
    expect(estado.guardado.size).toBe(1);
  });

  it("un vocabulario de verdad vacío se lee en vivo cada vez y devuelve la lista vacía, sin error", async () => {
    estado.tablas.tejidos = [];
    expect(await leerTejidos()).toEqual([]);
    peticion();
    expect(await leerTejidos()).toEqual([]);
    expect(consultasA("tejidos")).toHaveLength(2);
  });
});

describe("fuera de una pantalla (una ruta /api, una acción) se lee como antes", () => {
  it("en vivo, con la sesión de quien pide, sin puerta, sin versión y sin guardar", async () => {
    peticion(INTEGRANTE, { enRender: false });
    expect(await leerSedes()).toHaveLength(2);
    expect(await leerSedes()).toHaveLength(2);
    expect(consultasA("ubicaciones").map((c) => c.token)).toEqual(["integrante", "integrante"]);
    expect(estado.puertas).toBe(0);
    expect(estado.rpcs).toEqual([]);
    expect(estado.guardado.size).toBe(0);
  });

  it("una sesión sin acceso recibe lo que le da su regla de fila: nada", async () => {
    peticion(SIN_ACCESO, { enRender: false });
    expect(await leerSedes()).toEqual([]);
  });

  it("la lectura de la puerta también va en vivo ahí", async () => {
    peticion(LIDER, { enRender: false });
    expect(await sedesSinPuerta()).toHaveLength(2);
    expect(estado.rpcs).toEqual([]);
  });
});
