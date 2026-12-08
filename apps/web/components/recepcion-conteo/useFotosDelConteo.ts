"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { avisar } from "@/components/ui/Avisos";
import { useInterruptorIA } from "@/components/ficha-producto/useCatalogoIA";
import { abrirFotoElegida } from "@/lib/foto-elegida-cliente";
import { recogerFoto } from "@/lib/foto-por-qr-acciones";
import { leerPermisoDeFotos, pedirFotoDeCatalogo } from "@/lib/foto-catalogo-cliente";
import { avisoIANoRespondio } from "@/lib/foto-catalogo-reglas";
import { cambiosDelAparato, fotoQueVuelve, paraGuardar, pideSinFondo, vistaDeLaFoto, type FotoDelModelo, type FotoInicial, type FotoParaGuardar } from "@/lib/recepcion-foto-reglas";
import { guardarFotoDelConteo, leerFotosDelConteo, soltarFotoDelConteo, soltarFotosViejas } from "@/lib/fotos-del-conteo-aparato";

// La foto que se toma al contar un modelo nuevo, antes de que tenga prenda (ADR-0699): sirve para reconocerlo en la lista y entra sola a
// «Fotos y colores» al crearla. Queda guardada en el aparato hasta que se crea su prenda (Felipe 2026-12-07, `lib/fotos-del-conteo-aparato.ts`):
// recargar o cerrar la pestaña ya no la pierde. Sin IndexedDB, vive mientras la pantalla del envío esté abierta, como antes.
// Con «Quitar fondo» (Felipe 2026-11-24) también guarda su versión sin fondo, la misma foto de catálogo con IA de Nuevo producto.
//
// Vive en la pantalla del envío (`RecibirContando`), no en el contador (Felipe 2026-12-07: «la imagen que tomé al inicio… se perdió»): el
// contador se desmonta al pasar a «Revisar y cerrar», y al volver para crear la prenda la foto ya no estaba. Por la misma razón, cambiarle el
// nombre al modelo la lleva a su llave nueva (`moverFoto`): la llave de la parada sale del nombre.

export type FotosDelConteo = ReturnType<typeof useFotosDelConteo>;

export function useFotosDelConteo(despachoId: string) {
  const [tomadas, setTomadas] = useState<ReadonlyMap<string, FotoDelModelo>>(() => new Map());
  const tomadasVivas = useRef(tomadas);
  useEffect(() => {
    tomadasVivas.current = tomadas;
  }, [tomadas]);
  // Lo que hay guardado en el aparato, por modelo, y los modelos que ya son prenda (su foto ya se subió con ella: no se guarda más).
  const enElAparato = useRef(new Map<string, FotoParaGuardar>());
  const deLaPrenda = useRef(new Set<string>());
  // Al abrir el envío: las fotos que quedaron guardadas. La que se tomó mientras se leían manda.
  useEffect(() => {
    let vivo = true;
    void soltarFotosViejas(Date.now());
    void leerFotosDelConteo(despachoId).then((guardadas) => {
      if (!vivo || guardadas.length === 0) return;
      const n = new Map(tomadasVivas.current);
      for (const g of guardadas) {
        enElAparato.current.set(g.clave, { archivo: g.archivo, ia: g.ia, sinFondo: g.sinFondo });
        if (n.has(g.clave)) continue;
        n.set(g.clave, { archivo: g.archivo, vista: URL.createObjectURL(g.archivo), sinFondo: g.sinFondo, ia: g.ia ? { png: g.ia, vista: URL.createObjectURL(g.ia) } : undefined });
      }
      tomadasVivas.current = n;
      setTomadas(n);
    });
    return () => {
      vivo = false;
    };
  }, [despachoId]);
  // Lo que cambia se guarda en el aparato; lo que se quita, o ya es de su prenda, se suelta.
  useEffect(() => {
    const { guardar, soltar } = cambiosDelAparato(enElAparato.current, tomadas, deLaPrenda.current);
    for (const clave of soltar) {
      enElAparato.current.delete(clave);
      void soltarFotoDelConteo(despachoId, clave);
    }
    for (const clave of guardar) {
      const f = tomadas.get(clave);
      if (!f) continue;
      const g = paraGuardar(f);
      enElAparato.current.set(clave, g);
      void guardarFotoDelConteo({ despachoId, clave, ...g, en: Date.now() });
    }
  }, [tomadas, despachoId]);
  const soltarVistas = (f: FotoDelModelo | undefined) => {
    if (!f) return;
    URL.revokeObjectURL(f.vista);
    if (f.ia) URL.revokeObjectURL(f.ia.vista);
  };
  useEffect(() => () => tomadasVivas.current.forEach(soltarVistas), []);
  // La foto que está en camino (se abre, o se trae del celular): su miniatura dice «Cargando foto…» hasta que se ve.
  const [cargandoFoto, setCargandoFoto] = useState<ReadonlySet<string>>(() => new Set());
  const marcarCargando = (clave: string, si: boolean) =>
    setCargandoFoto((s) => {
      const n = new Set(s);
      if (si) n.add(clave);
      else n.delete(clave);
      return n;
    });
  // «Quitar fondo» solo se ofrece a quien puede pedir la foto de catálogo con IA (la misma regla que «Crear la prenda»). Sin respuesta: no se ofrece.
  const [puedeIA, setPuedeIA] = useState(false);
  useEffect(() => {
    let vivo = true;
    void leerPermisoDeFotos().then((r) => {
      if (vivo) setPuedeIA(r.ia);
    });
    return () => {
      vivo = false;
    };
  }, []);
  // Lo que se eligió la última vez, en este aparato: la misma preferencia que «Catálogo con IA» de Nuevo producto y de «Crear la prenda».
  const [prefiereSinFondo, guardarSinFondo] = useInterruptorIA();
  const vistasTomadas = useMemo(
    () =>
      new Map(
        [...tomadas].flatMap(([clave, t]) => {
          const v = vistaDeLaFoto(t);
          return v ? [[clave, v] as const] : [];
        }),
      ),
    [tomadas],
  );
  const cambiarFoto = (clave: string, cambio: (f: FotoDelModelo) => FotoDelModelo | null) =>
    setTomadas((m) => {
      const antes = m.get(clave);
      if (!antes) return m;
      const n = new Map(m);
      const despues = cambio(antes);
      if (despues) n.set(clave, despues);
      else n.delete(clave);
      return n;
    });
  /** La foto de ESTE archivo, donde sea que esté ahora (un cambio de nombre la pudo mover de llave mientras la IA trabajaba). */
  const claveDelArchivo = (archivo: File): string | null => [...tomadasVivas.current].find(([, f]) => f.archivo === archivo)?.[0] ?? null;
  // El pedido a la IA de cada foto mientras viene en camino: si se abre «Crear la prenda» antes de que llegue, la hoja espera ESTE pedido en
  // vez de pagar otro (`fotoParaCrear`).
  const enCamino = useRef(new WeakMap<File, Promise<Blob | null>>());
  /** Pide la versión sin fondo de la foto de AHORA. Si mientras tanto se cambió o se quitó la foto, lo que llega no se pone. */
  async function quitarFondo(clave: string, archivo: File, prefijo: string | null) {
    cambiarFoto(clave, (f) => (f.archivo === archivo ? { ...f, quitandoFondo: true } : f));
    // `pedirFotoDeCatalogo` no lanza: responde la foto o el error en palabras.
    const pedido = pedirFotoDeCatalogo({ frente: archivo, espalda: null, detalle: null, molde: null }, { prefijo });
    enCamino.current.set(
      archivo,
      pedido.then((x) => ("png" in x ? x.png : null)),
    );
    const r = await pedido;
    enCamino.current.delete(archivo);
    const donde = claveDelArchivo(archivo);
    if (!donde) return;
    if ("png" in r) {
      const vistaIA = URL.createObjectURL(r.png);
      cambiarFoto(donde, (f) => (f.archivo === archivo ? { ...f, quitandoFondo: false, ia: { png: r.png, vista: vistaIA } } : f));
    } else {
      // Sin la IA queda la foto tal cual, y el interruptor vuelve a apagarse: lo que se ve es lo que se guardará.
      cambiarFoto(donde, (f) => (f.archivo === archivo ? { ...f, quitandoFondo: false, sinFondo: false } : f));
      avisar.aviso(avisoIANoRespondio("tal cual"), { detalle: r.error });
    }
  }
  async function tomarFoto(clave: string, archivo: File, prefijo: string | null) {
    marcarCargando(clave, true);
    const r = await abrirFotoElegida(archivo);
    marcarCargando(clave, false);
    if ("falla" in r) {
      avisar.error("No se pudo abrir la foto", { detalle: r.texto });
      return;
    }
    const nueva: FotoDelModelo = { archivo: r.archivo, vista: URL.createObjectURL(r.archivo), sinFondo: puedeIA && prefiereSinFondo };
    setTomadas((m) => {
      const n = new Map(m);
      soltarVistas(n.get(clave));
      n.set(clave, nueva);
      return n;
    });
    tomadasVivas.current = new Map(tomadasVivas.current).set(clave, nueva);
    if (pideSinFondo(nueva, puedeIA)) void quitarFondo(clave, nueva.archivo, prefijo);
  }
  /** La foto llegó del celular: se trae mientras la miniatura dice «Cargando foto…». */
  async function recibirDelCelular(clave: string, archivoId: string, prefijo: string | null) {
    marcarCargando(clave, true);
    const archivo = await recogerFoto(archivoId);
    if (!archivo) {
      marcarCargando(clave, false);
      avisar.error("No se pudo traer la foto del celular", { detalle: "Vuelve a tocar «Con el celular» y tómala otra vez." });
      return;
    }
    await tomarFoto(clave, archivo, prefijo);
    avisar.exito("Llegó la foto del celular");
  }
  /** «Quitar fondo»: encender pide la versión sin fondo (una vez por foto); apagar muestra la original sin borrar la otra. */
  function cambiarSinFondo(clave: string, si: boolean, prefijo: string | null) {
    guardarSinFondo(si);
    const f = tomadasVivas.current.get(clave);
    if (!f) return;
    const nueva = { ...f, sinFondo: si };
    cambiarFoto(clave, (x) => ({ ...x, sinFondo: si }));
    if (pideSinFondo(nueva, puedeIA)) void quitarFondo(clave, f.archivo, prefijo);
  }
  function quitarFotoTomada(clave: string) {
    setTomadas((m) => {
      const n = new Map(m);
      soltarVistas(n.get(clave));
      n.delete(clave);
      return n;
    });
  }
  /**
   * «Crear la prenda» cambió la foto o le quitó el fondo en su primer paso (Felipe 2026-12-07): vuelve aquí, así cancelar la hoja no la pierde ni
   * vuelve a pagar la IA. Solo si aquí sigue la que la hoja reemplazó (`en`): una respuesta que llega tarde no pisa una foto que se tomó después.
   */
  function ponerFoto(clave: string, foto: FotoInicial, en: File) {
    const antes = tomadasVivas.current.get(clave);
    const vuelve = fotoQueVuelve(antes, foto, en);
    if (!antes || !vuelve) return;
    const nueva: FotoDelModelo = {
      archivo: foto.archivo,
      vista: vuelve.mismaFoto ? antes.vista : URL.createObjectURL(foto.archivo),
      sinFondo: vuelve.sinFondo,
      ia: foto.ia ? (vuelve.mismaIA && antes.ia ? antes.ia : { png: foto.ia.png, vista: URL.createObjectURL(foto.ia.png) }) : undefined,
    };
    if (!vuelve.mismaFoto) URL.revokeObjectURL(antes.vista);
    if (antes.ia && antes.ia !== nueva.ia) URL.revokeObjectURL(antes.ia.vista);
    const n = new Map(tomadasVivas.current).set(clave, nueva);
    tomadasVivas.current = n;
    setTomadas(n);
  }
  /** La prenda de este modelo ya se creó (con su foto): la foto deja de guardarse en el aparato. Sigue a la vista hasta recargar. */
  function yaEsDeLaPrenda(clave: string) {
    deLaPrenda.current.add(clave);
    if (!enElAparato.current.delete(clave)) return;
    void soltarFotoDelConteo(despachoId, clave);
  }
  /** El pedido a la IA de esta foto, si todavía viene en camino. */
  const iaEnCamino = (archivo: File): Promise<Blob | null> | null => enCamino.current.get(archivo) ?? null;
  /** El modelo cambió de nombre, y con él su llave: la foto se va con él. Si la llave nueva ya tenía una foto, gana la del modelo que se renombró. */
  function moverFoto(de: string, a: string) {
    if (de === a) return;
    const f = tomadasVivas.current.get(de);
    if (!f) return;
    const n = new Map(tomadasVivas.current);
    n.delete(de);
    if (n.get(a) && n.get(a) !== f) soltarVistas(n.get(a));
    n.set(a, f);
    tomadasVivas.current = n;
    setTomadas(n);
  }

  return {
    tomadas,
    vistasTomadas,
    cargandoFoto,
    puedeIA,
    tomarFoto,
    recibirDelCelular,
    cambiarSinFondo,
    quitarFotoTomada,
    moverFoto,
    ponerFoto,
    iaEnCamino,
    yaEsDeLaPrenda,
  };
}
