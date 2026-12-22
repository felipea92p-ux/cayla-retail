"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ImagePlus, Sparkles } from "lucide-react";
import { avisar } from "@/components/ui/Avisos";
import { HiloEnEspera, Interruptor } from "@/components/ui/campos";
import { FotoDePrenda } from "@/components/ui/FotoDePrenda";
import { BotonFoto } from "@/components/alta-producto/FotosAlta";
import { FotoQueSeAgranda } from "@/components/alta-producto/FotoQueSeAgranda";
import type { CatalogoIAAlta } from "@/components/alta-producto/useCatalogoIAAlta";
import { abrirFotoElegida } from "@/lib/foto-elegida-cliente";
import type { CategoriaDePrenda } from "@/lib/categoria-de-prenda";
import {
  ACEPTA_FOTO_TOMADA,
  TEXTO_DEL_ESTADO,
  fotoParaCrear,
  pideSinFondo,
  sinFondoAlLlegar,
  vistaDeLaFoto,
  type EstadoDeLaFoto,
  type FotoDelModelo,
  type FotoInicial,
} from "@/lib/recepcion-foto-reglas";

// La foto que se tomó al contar, en grande arriba del primer paso de «Crear la prenda» (Felipe 2026-12-07: «debería poder visualizarse si esa
// imagen es la que se desea para la prenda, cambiar la imagen y ahí mismo, si ya se desea, aplicar la IA»). Ficha: `docs/milimetro/foto-de-la-prenda-al-crear.md`.
//
// CONTRATO
//   PROMETE: la foto vive aquí hasta que entra a «Fotos y colores» (el paso 2): se cambia y se le quita el fondo aquí mismo, y lo elegido es lo que
//            entra allá. La versión sin fondo se pide UNA vez por foto: si viene en camino (se pidió al contar o aquí), «Fotos y colores» espera
//            ese mismo pedido. Lo que cambia aquí vuelve a Contar (`onCambio`): cancelar la hoja no pierde la foto nueva ni la IA ya pagada.
//   ASUME:   que «Quitar fondo» es la preferencia del aparato de siempre (la de Contar y la de «Catálogo con IA»): arranca como lo último que
//            elegiste, y cambiarlo aquí la cambia para las demás fotos.
//   NO HACE: no sube nada ni lee colores: eso es de «Fotos y colores» y de «Crear y contar». Si la persona salta el paso 2, la hoja sube esta foto
//            como la de todos los colores (`paraSubir`).

type Contada = FotoDelModelo & { iaEnCamino?: Promise<Blob | null> };

export function useFotoContada({
  inicial,
  catalogo,
  bloqueado,
  onCambio,
}: {
  /** La foto que llegó de Contar (la primera de `fotosIniciales`); sin ella no hay nada que mostrar. Se lee al abrir la hoja. */
  inicial: FotoInicial | undefined;
  catalogo: CatalogoIAAlta;
  /** Se está creando la prenda: no se pide ninguna IA. */
  bloqueado: boolean;
  /** La foto quedó distinta (`foto`) de la que había (`en`): vuelve a Contar. */
  onCambio?: (foto: FotoInicial, en: File) => void;
}) {
  const [foto, setFoto] = useState<Contada | null>(null);
  const fotoRef = useRef<Contada | null>(null);
  // Ya entró a «Fotos y colores»: desde ahí la foto vive allá, con su color.
  const [entro, setEntro] = useState(false);
  const entroRef = useRef(false);
  const [abriendo, setAbriendo] = useState(false);
  const abriendoRef = useRef<Promise<void> | null>(null);
  // Las fotos a las que ya se les pidió la versión sin fondo (o se les está pidiendo): no se piden dos veces.
  const pedidas = useRef(new WeakSet<File>());
  const vivo = useRef(true);
  const onCambioRef = useRef(onCambio);
  useEffect(() => {
    onCambioRef.current = onCambio;
  });

  const poner = (f: Contada | null) => {
    fotoRef.current = f;
    setFoto(f);
  };
  const soltar = (f: Contada | null) => {
    if (!f) return;
    URL.revokeObjectURL(f.vista);
    if (f.ia) URL.revokeObjectURL(f.ia.vista);
  };

  /** Llegó (o no) la versión sin fondo de `archivo`. `avisarAContar`: la pidió esta hoja (la de Contar, Contar la recibe sola). */
  function llegoIA(archivo: File, png: Blob | null, avisarAContar: boolean) {
    const f = fotoRef.current;
    const esta = f?.archivo === archivo;
    // A Contar aunque la hoja ya se haya cerrado: la IA ya se pagó.
    if (png && avisarAContar) onCambioRef.current?.({ archivo, ia: { png, usar: esta && f ? f.sinFondo : true } }, archivo);
    if (!f || !esta || !vivo.current || entroRef.current) return;
    if (png) poner({ ...f, quitandoFondo: false, iaEnCamino: undefined, ia: { png, vista: URL.createObjectURL(png) } });
    // Sin la IA queda la foto tal cual, y el interruptor se apaga: lo que se ve es lo que se guardará (como en Contar).
    else poner({ ...f, quitandoFondo: false, iaEnCamino: undefined, sinFondo: false });
  }

  function pedirIA(f: Contada) {
    pedidas.current.add(f.archivo);
    // `prepararFoto` lo anota en lo que «Crear y contar» espera, y avisa si la IA no responde.
    const pedido = catalogo.prepararFoto(f.archivo);
    poner({ ...f, sinFondo: true, quitandoFondo: true, iaEnCamino: pedido });
    void pedido.then((png) => llegoIA(f.archivo, png, true));
  }

  // Al abrir: la foto de Contar, con sus vistas propias (las de Contar son de Contar). Si su versión sin fondo viene en camino, se espera ese pedido.
  useEffect(() => {
    vivo.current = true;
    if (!inicial) return;
    let vigente = true;
    const ia = inicial.ia ? { png: inicial.ia.png, vista: URL.createObjectURL(inicial.ia.png) } : undefined;
    const enCamino = ia ? undefined : inicial.iaEnCamino;
    const f: Contada = { archivo: inicial.archivo, vista: URL.createObjectURL(inicial.archivo), sinFondo: sinFondoAlLlegar(inicial), ia, quitandoFondo: Boolean(enCamino), iaEnCamino: enCamino };
    // Las vistas (`blob:`) se crean aquí y no en el valor inicial del estado: este efecto las libera al cerrarse, y el doble efecto de
    // desarrollo no deja ninguna sin liberar. Se pone una vez, al abrir la hoja.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- la foto de Contar se arma una vez al abrir, con vistas que este efecto libera
    poner(f);
    if (enCamino) {
      pedidas.current.add(f.archivo);
      void enCamino.then((png) => vigente && llegoIA(f.archivo, png, false));
    }
    return () => {
      vigente = false;
      vivo.current = false;
      soltar(fotoRef.current);
    };
    // Solo al abrir la hoja: lo que llega después en `inicial` es la misma foto de Contar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // «Quitar fondo» arranca como lo último que elegiste: si esa preferencia está encendida y la foto todavía no tiene su versión sin fondo, se pide.
  useEffect(() => {
    const f = fotoRef.current;
    if (!f || entro || bloqueado || abriendo || pedidas.current.has(f.archivo)) return;
    if (pideSinFondo({ ...f, sinFondo: catalogo.encendido }, catalogo.disponible)) pedirIA(f);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `pedirIA` cambia en cada render; manda la foto y la preferencia
  }, [foto, entro, bloqueado, abriendo, catalogo.encendido, catalogo.disponible]);

  /** «Cambiar foto»: se abre como cualquier foto; la que no abre se avisa y queda la anterior. */
  function cambiarArchivo(elegido: File) {
    const antes = fotoRef.current;
    if (!antes || entroRef.current || bloqueado) return;
    setAbriendo(true);
    const trabajo = (async () => {
      const r = await abrirFotoElegida(elegido);
      if (!vivo.current) return;
      if ("falla" in r) {
        avisar.error("No se pudo abrir la foto", { detalle: r.texto });
        return;
      }
      const actual = fotoRef.current;
      if (!actual) return;
      soltar(actual);
      poner({ archivo: r.archivo, vista: URL.createObjectURL(r.archivo), sinFondo: false });
      onCambioRef.current?.({ archivo: r.archivo }, actual.archivo);
    })().finally(() => {
      abriendoRef.current = null;
      if (vivo.current) setAbriendo(false);
    });
    abriendoRef.current = trabajo;
  }

  /** «Quitar fondo» de esta foto: también queda como lo último que elegiste (la preferencia del aparato). */
  function cambiarSinFondo(v: boolean) {
    const f = fotoRef.current;
    if (!f || entroRef.current || bloqueado) return;
    catalogo.cambiarEncendido(v);
    const nueva = { ...f, sinFondo: v };
    if (v && !f.ia && !f.quitandoFondo) return pedirIA(nueva);
    poner(nueva);
    if (f.ia) onCambioRef.current?.({ archivo: f.archivo, ia: { png: f.ia.png, usar: v } }, f.archivo);
  }

  // Lo que entra a «Fotos y colores»: la foto con lo elegido. Mientras se abre una nueva, nada (entra la nueva al terminar de abrirse).
  const porEntrar = useMemo<readonly FotoInicial[]>(() => (foto && !entro && !abriendo ? fotoParaCrear(foto, foto.iaEnCamino) : []), [foto, entro, abriendo]);

  return {
    /** La foto, mientras no entra a «Fotos y colores». */
    foto: entro ? null : foto,
    entro,
    porEntrar,
    vista: entro ? null : vistaDeLaFoto(foto),
    estado: (abriendo ? "cargando" : foto && !entro && foto.sinFondo && foto.quitandoFondo ? "quitando-fondo" : null) as EstadoDeLaFoto,
    cambiarArchivo,
    cambiarSinFondo,
    /** «Fotos y colores» la tomó. */
    alEntrar: () => {
      entroRef.current = true;
      setEntro(true);
    },
    /** ¿Hay una foto contada que no llegó a «Fotos y colores»? (se saltó ese paso con los puntos de arriba). */
    sinEntrar: () => Boolean(fotoRef.current && !entroRef.current),
    /**
     * La foto contada que no llegó a «Fotos y colores», para subirla al crear como la de todos los colores (si no, se perdería): espera a que
     * termine de abrirse una nueva y a su versión sin fondo si viene en camino. `png` solo si se eligió quitar el fondo y llegó.
     */
    paraSubir: async (): Promise<{ archivo: File; png: Blob | null } | null> => {
      await abriendoRef.current;
      const f = fotoRef.current;
      if (!f || entroRef.current) return null;
      const png = f.ia?.png ?? (f.iaEnCamino ? await f.iaEnCamino : null);
      return { archivo: f.archivo, png: fotoRef.current?.sinFondo && png ? png : null };
    },
  };
}

/**
 * La foto grande arriba de «Cómo es». Mientras la foto no entró a «Fotos y colores», «Cambiar foto» y «Quitar fondo»; después, la foto principal de
 * la prenda y «Cambiarla en Fotos y colores». Las piezas son las de Contar (la franja, el botón, el interruptor) con la foto a tamaño de tarjeta.
 */
export function FotoContada({
  vista,
  estado,
  categoria,
  disabled,
  onCambiar,
  sinFondo,
  onIrAFotos,
}: {
  vista: string | null;
  estado: EstadoDeLaFoto;
  categoria: CategoriaDePrenda;
  disabled: boolean;
  onCambiar?: (archivo: File) => void;
  /** Solo si la cuenta puede usar la IA. */
  sinFondo?: { activo: boolean; onCambiar: (v: boolean) => void } | null;
  /** Ya en «Fotos y colores»: lleva al paso 2, donde vive cada foto con su color. */
  onIrAFotos?: () => void;
}) {
  return (
    <div className="flex items-start gap-4" data-foto-contada>
      <div className="relative w-32 shrink-0 sm:w-52" aria-busy={estado ? true : undefined}>
        {/* Se toca para verla entera (Felipe 2026-12-21: «verificar que está correcta»). */}
        {vista ? (
          <FotoQueSeAgranda src={vista} nombre="Foto de la prenda" className="block w-full rounded-campo">
            <FotoDePrenda fotoUrl={vista} {...categoria} />
          </FotoQueSeAgranda>
        ) : (
          <FotoDePrenda fotoUrl={vista} {...categoria} />
        )}
        {estado && (
          <span className="rc-placa-foto-estado" role="status">
            {TEXTO_DEL_ESTADO[estado]}
            <HiloEnEspera />
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-col items-start gap-3">
        {onCambiar && (
          <BotonFoto
            onArchivos={(archivos) => archivos[0] && onCambiar(archivos[0])}
            disabled={disabled || estado === "cargando"}
            etiqueta="Cambiar foto"
            accept={ACEPTA_FOTO_TOMADA}
            multiple={false}
            // Con el dedo pregunta «Tomar foto» o «Elegir de la galería» (Felipe 2026-12-21), como «Añadir foto» de Contar.
            camaraOGaleria
            className="btn-cayla btn-secundario btn-chico mov-boton"
          >
            <ImagePlus aria-hidden className="h-4 w-4" />
            Cambiar foto
          </BotonFoto>
        )}
        {sinFondo && (
          // La misma foto de catálogo con IA de Contar y de Nuevo producto: maniquí invisible, sin fondo. Apagar vuelve a la tuya sin pagar otra vez.
          <div className="rc-placa-sin-fondo" title="Con IA: maniquí invisible, sin fondo. Apagado, queda tu foto tal cual.">
            <Interruptor
              activo={sinFondo.activo}
              onActivo={sinFondo.onCambiar}
              disabled={disabled || estado === "cargando"}
              etiqueta={
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap font-medium text-tinta">
                  <Sparkles aria-hidden className="h-3.5 w-3.5" />
                  Quitar fondo
                </span>
              }
            />
          </div>
        )}
        {onIrAFotos && (
          <button type="button" className="btn-cayla btn-enlace" onClick={onIrAFotos} disabled={disabled}>
            Cambiarla en Fotos y colores
          </button>
        )}
      </div>
    </div>
  );
}
