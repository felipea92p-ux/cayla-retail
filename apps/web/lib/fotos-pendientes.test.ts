import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Las fotos de un alta hecha sin conexión no se sueltan del equipo hasta saber que subieron (ADR-0780). Auditoría del 2026-12-29: un corte
// de red o un 503 del almacén se tomaban por un «no» definitivo —el error llegaba ya traducido— y la foto se borraba sin haber subido.

// El recorte del probador se pide «por detrás»: aquí no interesa.
vi.mock("./recorte-probador", () => ({ recortarAlSubir: async () => {} }));

/** IndexedDB mínimo en memoria: un almacén con su `keyPath`, y `put` / `get` / `getAll` / `delete`. */
function idbFalso() {
  const datos = new Map<string, unknown>();
  let creado = false;
  let clave = "token";
  const db = {
    createObjectStore: (_n: string, o: { keyPath: string }) => void (clave = o.keyPath),
    transaction: () => {
      const tx: Record<string, unknown> = {};
      const pedir = (hacer: () => unknown) => {
        const req: { result?: unknown } = {};
        setTimeout(() => {
          req.result = hacer();
          (tx.oncomplete as (() => void) | undefined)?.();
        }, 0);
        return req;
      };
      tx.objectStore = () => ({
        put: (v: Record<string, unknown>) => pedir(() => (datos.set(v[clave] as string, v), v[clave])),
        get: (k: string) => pedir(() => datos.get(k)),
        getAll: () => pedir(() => [...datos.values()]),
        delete: (k: string) => pedir(() => void datos.delete(k)),
      });
      return tx;
    },
  };
  return {
    datos,
    api: {
      open: () => {
        const req: Record<string, unknown> = { result: db };
        setTimeout(() => {
          if (!creado) (req.onupgradeneeded as (() => void) | undefined)?.();
          creado = true;
          (req.onsuccess as (() => void) | undefined)?.();
        }, 0);
        return req;
      },
    },
  };
}

type Fallo = { message: string; status?: number; code?: string } | null;
type Fila = { color_codigo: string | null; url: string };

/** Supabase de mentira. `subida`: qué pasa con cada archivo; `insertar`: qué pasa al anotar en la ficha (`guardo`: la base guardó igual). */
function supabaseFalso(subida: (n: number) => Fallo, insertar: (n: number) => (NonNullable<Fallo> & { guardo?: boolean }) | null = () => null) {
  let archivos = 0;
  let intentos = 0;
  const filas: Fila[] = [];
  return {
    filas,
    archivos: () => archivos,
    cliente: {
      storage: { from: () => ({ upload: async () => ({ error: subida(++archivos) }), getPublicUrl: (r: string) => ({ data: { publicUrl: `https://x.test/${r}` } }) }) },
      from: () => ({
        select: () => ({ in: async (_c: string, urls: string[]) => ({ data: filas.filter((f) => urls.includes(f.url)).map((f) => ({ url: f.url })), error: null }) }),
        insert: async (nuevas: Fila[]) => {
          const fallo = insertar(++intentos);
          if (!fallo || fallo.guardo) filas.push(...nuevas);
          return { error: fallo ? { message: fallo.message, code: fallo.code } : null, status: fallo ? (fallo.status ?? 0) : 201 };
        },
      }),
    } as never,
  };
}

const foto = (n: string) => new File([new Uint8Array([1, 2, 3])], n, { type: "image/jpeg" });

let idb: ReturnType<typeof idbFalso>;
beforeEach(() => {
  idb = idbFalso();
  vi.stubGlobal("indexedDB", idb.api);
});
afterEach(() => vi.unstubAllGlobals());

async function altaConFotos(...nombres: string[]) {
  const m = await import("./fotos-pendientes");
  await m.guardarFotos("t", "Polo", nombres.map((n) => ({ archivo: foto(n), colorCodigo: "NEG" })));
  await m.marcarCreado("t", "p1");
  return m;
}

describe("las fotos de un alta sin conexión", () => {
  it("con red, sube una vez, con su color, y se suelta del equipo", async () => {
    const m = await altaConFotos("a.jpg");
    const s = supabaseFalso(() => null);
    expect(await m.subirFotosListas(s.cliente)).toEqual([{ nombre: "Polo", productoId: "p1", subidas: 1, fallidas: [] }]);
    expect(s.filas.map((f) => f.color_codigo)).toEqual(["NEG"]);
    expect(idb.datos.size).toBe(0);
  });

  it.each([
    ["un corte de red", { message: "Failed to fetch" }],
    ["el almacén caído (503)", { message: "Service Unavailable", status: 503 }],
    ["la sesión por renovarse (401)", { message: "jwt expired", status: 401 }],
  ])("%s no la borra: sigue en el equipo, no se avisa como perdida y sube en la pasada siguiente", async (_caso, fallo) => {
    const m = await altaConFotos("a.jpg", "b.jpg");
    // La segunda foto es la que se corta: tampoco queda anotada la primera a medias.
    const s = supabaseFalso((n) => (n === 2 ? fallo : null));
    expect(await m.subirFotosListas(s.cliente)).toEqual([]);
    expect(idb.datos.size).toBe(1);
    expect(s.filas).toHaveLength(0);
    expect((await m.subirFotosListas(s.cliente))[0]).toMatchObject({ subidas: 2, fallidas: [] });
    expect(idb.datos.size).toBe(0);
  });

  it("un «no» de verdad (sin permiso) sí se avisa y se suelta: repetirlo no lo arregla", async () => {
    const m = await altaConFotos("a.jpg");
    const [r] = await m.subirFotosListas(supabaseFalso(() => ({ message: "new row violates row-level security policy", status: 403 })).cliente);
    expect(r!.subidas).toBe(0);
    expect(r!.fallidas[0]).toContain("No tienes permiso");
    expect(idb.datos.size).toBe(0);
  });

  it("la ficha la anotó pero la respuesta se perdió: la pasada siguiente no la repite ni la da por fallida", async () => {
    const m = await altaConFotos("a.jpg");
    const s = supabaseFalso(() => null, (n) => (n === 1 ? { message: "Failed to fetch", guardo: true } : { message: "duplicate key", code: "23505", status: 409 }));
    expect(await m.subirFotosListas(s.cliente)).toEqual([]);
    expect(await m.subirFotosListas(s.cliente)).toEqual([{ nombre: "Polo", productoId: "p1", subidas: 1, fallidas: [] }]);
    expect(s.filas).toHaveLength(1);
    expect(s.archivos()).toBe(1);
  });

  it("…y si no la anotó, la anota sin volver a subir el archivo", async () => {
    const m = await altaConFotos("a.jpg");
    const s = supabaseFalso(() => null, (n) => (n === 1 ? { message: "Failed to fetch" } : null));
    expect(await m.subirFotosListas(s.cliente)).toEqual([]);
    expect((await m.subirFotosListas(s.cliente))[0]).toMatchObject({ subidas: 1, fallidas: [] });
    expect(s.filas).toHaveLength(1);
    expect(s.archivos()).toBe(1);
  });
});
