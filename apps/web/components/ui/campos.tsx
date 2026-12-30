"use client";

import { Children, Fragment, useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type InputHTMLAttributes, type ReactNode, type Ref } from "react";
import { Check, ChevronDown, CircleAlert, Plus, Search, SearchX } from "lucide-react";
import Link from "next/link";
import { createPortal } from "react-dom";
import { useDestinoFlotante, usePosicionLista } from "@/components/ui/useAnclaje";
import { useComboLista } from "@/components/ui/useCombo";
import { comboNecesitaBuscador, enfocaBuscadorAlAbrir, filtrarCombo, primeraElegible, siguienteElegible, tramosPorGrupo } from "@/lib/combo-reglas";
import { Vacio } from "@/components/ui/Vacio";
import { montoParaMostrar } from "@/lib/monto-plata-reglas";

/* ====================================================================
   Campos del sistema CAYLA · v3.1 (2026-09-08)

   Por qué existe este archivo: hasta ahora cada modal armaba sus campos
   pegando strings de clases (`campoTexto` en ui/Modal.tsx; el `campoSelect` de
   entonces ya no existe).
   Eso alcanza para un input suelto, pero no puede expresar comportamiento
   — un desplegable que se abre, una línea que se dibuja, una cifra que se
   re-asienta. Un string de clases no tiene estado.

   El brandbook prohíbe sombra, gradiente y esquina redondeada. Entonces
   la jerarquía visual de un formulario tiene que salir de otra parte:
   sale de UNA LÍNEA DE 1px. En reposo es `tinta/20`; cuando estás parado
   ahí, se dibuja encima una de `rojo` desde el centro hacia afuera. Ese
   es el "hilo vivo", y es lo único con color que se mueve en toda la app.
   Un solo dispositivo, usado en todos lados, en vez de cinco efectos.

   Todo lo de acá es PRESENTACIÓN. Ningún componente valida, transforma
   ni decide: recibe `valor`, avisa `onValor`, y ya. La lógica vive donde
   ya vivía.
   ==================================================================== */

/** El hilo vivo. Se dibuja desde el centro cuando el campo está activo.
    Exportado el 2026-09-09: el buscador global del AppShell usa el mismo
    dispositivo, y tenerlo definido dos veces era garantía de que un día
    se movieran por separado.
    `reposo` (2026-09-25, ADR-0211): la línea gris de "acá hay un campo" tiene sentido en un campo suelto
    sobre el fondo de la página — dentro del panel de píldoras (`divide-x`, fondo propio) varias píldoras
    seguidas la pintaban borde a borde y se leía como una sola barra negra de punta a punta del panel, no
    como el borde de cada una. `reposo={false}` la apaga y deja solo el trazo rojo/verde de la interacción. */
export function Hilo({
  activo,
  trabajando = false,
  valido = false,
  reposo = true,
}: {
  activo: boolean;
  trabajando?: boolean;
  /** El dato ya está bien: el hilo se queda en verde (ProveedorModal, 2026-09-19). */
  valido?: boolean;
  reposo?: boolean;
}) {
  return (
    <>
      {/* `--hilo` deja que una pantalla tiña la línea de reposo (el cobro guiado la pone terracota en
          el paso del comprobante); sin definirla es el mismo gris de siempre. */}
      {reposo && (
        <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-px rounded-full bg-[var(--hilo,color-mix(in_srgb,var(--color-tinta)_25%,transparent))] transition-colors duration-(--t-resp)" />
      )}
      <span
        aria-hidden
        className={`pointer-events-none absolute inset-x-0 bottom-0 h-[2px] origin-center rounded-full bg-rojo transition-transform duration-(--t-cambio) ease-cayla ${
          activo && !valido ? "scale-x-100" : "scale-x-0"
        }`}
      />
      <span
        aria-hidden
        className={`pointer-events-none absolute inset-x-0 bottom-0 h-[2px] origin-left rounded-full bg-verde transition-transform duration-(--t-cambio) ease-cayla ${
          valido ? "scale-x-100" : "scale-x-0"
        }`}
      />
      {trabajando && (
        <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden rounded-full">
          <span className="block h-full w-1/3 rounded-full bg-tinta [animation:cayla-hilo-barrido_1.1s_linear_infinite]" />
        </span>
      )}
    </>
  );
}

/* ------------------------------------------------------------------
   Campo: la caja común de etiqueta + control + pie.
   El pie ocupa alto fijo aunque esté vacío — si apareciera y
   desapareciera, el formulario entero saltaría al tipear un dígito malo.
   ------------------------------------------------------------------ */
type CampoProps = {
  etiqueta: ReactNode;
  /** Slot para el botón <Ayuda>, que va pegado a la etiqueta. */
  ayuda?: ReactNode;
  /** Texto bajo el campo. `tono` decide el color; el alto está reservado siempre. */
  pie?: ReactNode;
  tono?: "neutro" | "error" | "aviso" | "ok";
  htmlFor?: string;
  /** Id de la etiqueta, para controles compuestos (desplegable, segmentado)
      que no son un <input> y por lo tanto no se asocian con htmlFor. */
  idEtiqueta?: string;
  /** La etiqueta existe (para lectores de pantalla) pero no se ve: la caja ya dice qué es con su marcador. */
  etiquetaOculta?: boolean;
  /** Sin el renglón del pie reservado (cuando no hay `pie`). Para una caja que vive en una FILA de tabla junto a combos: con el
   *  renglón vacío medía 18 px más que ellos y la fila quedaba desalineada (Nueva orden de compra, Felipe 2026-10-10). Ahí los
   *  mensajes no van bajo cada caja: los dice la guía de la fila. */
  sinPie?: boolean;
  children: ReactNode;
};

const TONO_PIE = {
  neutro: "text-tinta/65",
  error: "text-rojo",
  aviso: "text-ambar",
  ok: "text-verde-profundo",
} as const;

/** El id del pie de un campo: el control se une a él para que el lector de pantalla lea el error o la ayuda al llegar (ADR-0611, mejora 1). */
const idPieDe = (idControl: string) => `${idControl}-pie`;
/** Lo que el control de un campo necesita para quedar unido a su pie. Quien pasa su propio `aria-describedby` o `aria-invalid` manda. */
const unidoAlPie = (id: string, pie: ReactNode, tono: CampoProps["tono"]) => ({
  "aria-describedby": pie ? idPieDe(id) : undefined,
  "aria-invalid": tono === "error" ? true : undefined,
});

export function Campo({ etiqueta, ayuda, pie, tono = "neutro", htmlFor, idEtiqueta, etiquetaOculta = false, sinPie = false, children }: CampoProps) {
  return (
    // `campo`: la etiqueta se oscurece mientras su caja está encendida (ADR-0358, ronda 6; app/estilos/campos-y-casillas.css).
    <div className="campo">
      <label id={idEtiqueta} htmlFor={htmlFor} className={etiquetaOculta ? "sr-only" : "campo-etiqueta"}>
        {etiqueta}
        {ayuda}
      </label>
      <div className={etiquetaOculta ? "" : "mt-1.5"}>{children}</div>
      {sinPie && !pie ? null : <div id={htmlFor ? idPieDe(htmlFor) : undefined} className={`mt-1 min-h-[0.9rem] text-xs leading-tight ${TONO_PIE[tono]}`}>
        {/* El error de UN dato va aquí, bajo su campo, con su «!» que se dibuja (ADR-0358, ronda 5: lo de la hoja va en <Aviso>). */}
        {pie ? (
          tono === "error" ? (
            <span role="alert" className="pie-error trazo-dibuja anim-revelar">
              <CircleAlert aria-hidden />
              <span>{pie}</span>
            </span>
          ) : (
            <span className="anim-revelar block">{pie}</span>
          )
        ) : null}
      </div>}
    </div>
  );
}

/* ------------------------------------------------------------------
   CampoTexto — input de una línea en la CAJA QUE SE ENCIENDE (ADR-0358,
   ronda 6: Felipe la eligió tocándola el 2026-10-13): hueso de 40 px que,
   con el cursor adentro, sube a papel y dibuja el hilo rojo en su borde de
   abajo. Antes era una línea suelta (el hilo vivo) y, en las barras de
   filtros, la caja sin hilo. Acepta todas las props nativas de <input>:
   quien lo use sigue controlando type, required, maxLength, inputMode, etc.
   ------------------------------------------------------------------ */
type CampoTextoProps = InputHTMLAttributes<HTMLInputElement> & {
  etiqueta: ReactNode;
  ayuda?: ReactNode;
  pie?: ReactNode;
  tono?: CampoProps["tono"];
  /** Cifras y códigos: ancho de dígito fijo, para que no bailen al tipear. */
  mono?: boolean;
  /** Algo está en vuelo por culpa de este campo (una consulta al padrón, por
      ejemplo): el hilo barre para que se vea que el sistema no se colgó. */
  trabajando?: boolean;
  /** El valor ya está bien: el hilo de abajo se queda en verde. */
  valido?: boolean;
  /** La etiqueta solo para lectores de pantalla: la caja ya dice qué es (una barra de filtros, un bloque con su título). Desde la
   *  ronda 6 toda caja se ve igual; esto ya solo esconde la etiqueta. */
  caja?: boolean;
  /** Sin el renglón del pie reservado: para una caja en una FILA de tabla junto a combos (ver `Campo`). */
  sinPie?: boolean;
  /** Lo que va fijo a la izquierda, dentro de la caja y sin poder borrarse: el tipo de prenda en el nombre de Nuevo producto («Blusa ▢»). */
  antes?: ReactNode;
};

/* Safari (macOS/iOS) dibuja el `type="date"` con su propio editor interno
   (::-webkit-datetime-edit), con relleno y tamaño de letra propios. Se le
   quita todo eso para que mida igual que un input de texto. Chrome ignora
   estas reglas sin efecto. */
const FECHA_COMO_TEXTO =
  "[&::-webkit-datetime-edit]:p-0 [&::-webkit-datetime-edit]:text-sm [&::-webkit-datetime-edit]:leading-none " +
  "[&::-webkit-datetime-edit-fields-wrapper]:p-0 [&::-webkit-date-and-time-value]:min-h-0 [&::-webkit-date-and-time-value]:text-left " +
  "[&::-webkit-calendar-picker-indicator]:opacity-50 [&::-webkit-calendar-picker-indicator]:hover:opacity-100";

export function CampoTexto({ etiqueta, ayuda, pie, tono, mono, trabajando, valido, caja = false, sinPie = false, antes, className = "", ...props }: CampoTextoProps) {
  // Un `id` propio permite enfocarlo desde un aviso (`avisar.error(…, { enfocar: id })`).
  const idPropio = useId();
  const id = props.id ?? idPropio;
  return (
    <Campo etiqueta={etiqueta} ayuda={ayuda} pie={pie} tono={tono} htmlFor={id} etiquetaOculta={caja} sinPie={sinPie}>
      {/* El hilo y el encendido son CSS (`caja-campo`, app/estilos/campos-y-casillas.css): verde si el dato ya está bien, barre mientras
          consulta, borde rojo suave si el dato falta o está mal. */}
      <div
        className="caja-cayla caja-campo"
        data-valido={valido || undefined}
        data-trabajando={trabajando || undefined}
        data-tono={tono === "error" ? "error" : undefined}
      >
        {antes != null && (
          <span aria-hidden className="shrink-0 select-none pr-1.5 text-tinta/60">
            {antes}
          </span>
        )}
        <input
          id={id}
          // Sin esto, Safari lee la etiqueta («Nombre», «Dirección», «Teléfono») y ofrece llenar el campo con la ficha
          // de contactos de quien está en la caja: el ícono azul de persona. En el ERP nunca se escribe el contacto
          // propio en un campo de catálogo o de clienta. Un campo que sí quiera autocompletar pasa su `autoComplete`.
          autoComplete="off"
          {...unidoAlPie(id, pie, tono)}
          {...props}
          className={`self-stretch py-0 ${mono ? "font-mono tabular-nums tracking-wider" : ""} ${
            props.type === "date" || props.type === "time" ? FECHA_COMO_TEXTO : ""
          } ${className}`}
        />
      </div>
    </Campo>
  );
}

/* ------------------------------------------------------------------
   CampoMonto — la cifra es lo más importante de la pantalla, así que
   se lee como la pantalla de un instrumento, no como un input más:
   serif grande, dígitos de ancho fijo, y el "S/" fijo a la izquierda
   en gris para que no compita con el número.
   ------------------------------------------------------------------ */
type CampoMontoProps = InputHTMLAttributes<HTMLInputElement> & {
  etiqueta: ReactNode;
  ayuda?: ReactNode;
  pie?: ReactNode;
  tono?: CampoProps["tono"];
  moneda?: string;
  /** La etiqueta solo para el lector de pantalla: el bloque de arriba ya la dice a la vista (un `CampoGuiado` con su título). */
  etiquetaOculta?: boolean;
  /** Sin el renglón reservado para un error bajo la caja: la hoja dice lo que falta en otro lado (su «Falta: …»). */
  sinPie?: boolean;
  /** Cómo lee esta hoja lo escrito, si entiende más que cifras (`leerMontoPlata`): así también ordena «1299,50» al salir. */
  leer?: (texto: string) => number | null;
};

export function CampoMonto({ etiqueta, ayuda, pie, tono, moneda = "S/", etiquetaOculta = false, sinPie = false, className = "", leer, ...props }: CampoMontoProps) {
  const id = useId();
  // Con el foco se edita lo escrito; sin él, se ve con miles y dos decimales (ADR-0611, mejora 3). Es solo lo que se ve: `value` sigue siendo del padre.
  const [enFoco, setEnFoco] = useState(false);
  const formatea = !enFoco && props.type !== "number" && (typeof props.value === "string" || typeof props.value === "number");
  return (
    <Campo etiqueta={etiqueta} ayuda={ayuda} pie={pie} tono={tono} htmlFor={id} etiquetaOculta={etiquetaOculta} sinPie={sinPie}>
      {/* La caja que se enciende, de 48 px (ADR-0358, ronda 6): la cifra sigue siendo lo más grande de la hoja. */}
      <div className="caja-cayla caja-campo caja-campo-alta" data-tono={tono === "error" ? "error" : undefined}>
        <span aria-hidden className="font-display select-none text-base leading-none text-tinta/55">
          {moneda}
        </span>
        <input
          id={id}
          {...unidoAlPie(id, pie, tono)}
          {...props}
          value={formatea ? montoParaMostrar(String(props.value), leer) : props.value}
          onFocus={(e) => {
            const caja = e.currentTarget;
            props.onFocus?.(e);
            // Si quien lo usa selecciona todo al entrar, se vuelve a seleccionar tras repintar sin los miles.
            const todo = caja.value !== "" && caja.selectionStart === 0 && caja.selectionEnd === caja.value.length;
            setEnFoco(true);
            if (todo) requestAnimationFrame(() => caja.select());
          }}
          onBlur={(e) => {
            setEnFoco(false);
            props.onBlur?.(e);
          }}
          // Las flechitas del type=number rompen la lectura de instrumento.
          className={`font-display self-stretch py-0 text-2xl leading-none tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none ${className}`}
        />
      </div>
    </Campo>
  );
}

/* ------------------------------------------------------------------
   Segmentado — dos o tres opciones que se ven todas a la vez.
   Se usa cuando la opción CAMBIA el resto del formulario (boleta pide
   DNI, factura exige RUC): con un desplegable esa consecuencia queda
   escondida detrás de un clic. El indicador es el mismo hilo rojo,
   que se desliza en vez de aparecer — el deslizamiento es lo que
   dice "es el mismo control, cambió la selección".
   ------------------------------------------------------------------ */
/* ------------------------------------------------------------------
   Interruptor (switch). Para UNA opción que se prende o se apaga y cuyo
   texto ya dice qué pasa al prenderla ("El precio incluye IGV"). Distinto
   del Segmentado, que es para elegir entre dos o más opciones con nombre
   propio. `role="switch"` + `aria-checked`: lector de pantalla y teclado
   (Espacio/Enter) lo tratan como interruptor, no como botón.
   ------------------------------------------------------------------ */
export function Interruptor({ activo, onActivo, etiqueta, pie, disabled = false }: { activo: boolean; onActivo: (v: boolean) => void; etiqueta: ReactNode; pie?: ReactNode; disabled?: boolean }) {
  const id = useId();
  return (
    <div className="space-y-1">
      <label htmlFor={id} className={`flex items-center gap-3 text-sm text-tinta/80 ${disabled ? "opacity-50" : "cursor-pointer"}`}>
        <button
          id={id}
          type="button"
          role="switch"
          aria-checked={activo}
          disabled={disabled}
          onClick={() => onActivo(!activo)}
          // Se prende en TINTA y la perilla se estira al presionar (ADR-0358, ronda 6): `app/estilos/campos-y-casillas.css`.
          className="interruptor"
        >
          <span aria-hidden className="interruptor-perilla" />
        </button>
        <span>{etiqueta}</span>
      </label>
      {pie && <p className="text-xs text-tinta/55">{pie}</p>}
    </div>
  );
}

export type Opcion<T extends string> = {
  valor: T;
  texto: string;
  /** Título del grupo (el <optgroup> del navegador): las opciones seguidas del mismo grupo se listan bajo ese título —las
   *  cuentas en bancos, cajas fuertes y cajones—. Solo lo dibuja `Desplegable`/`CampoSelect`. */
  grupo?: string;
  /** Se ve pero no se elige (un cajón con la caja cerrada): ni con el mouse ni con el teclado. Solo `Desplegable`/`CampoSelect`. */
  deshabilitada?: boolean;
  /** Cómo se lee con el combo CERRADO, cuando la caja es angosta (una columna de una tabla): la lista sigue mostrando `texto`.
   *  Nueva compra: «Sin desglose» en la fila, «Sin desglose (se reparte al recibir)» en la lista. Solo `Desplegable`/`CampoSelect`. */
  corto?: string;
};

/* ------------------------------------------------------------------
   SelectorMultiple — chips que se prenden y apagan, cero o varios a la
   vez ("qué sedes puede vender esta etiqueta", "qué tallas ofrece esta
   categoría"). Distinto de Segmentado (una sola opción, siempre exactamente
   una elegida) y de CampoSelect (un desplegable, para listas largas donde
   mostrar todo junto no entra). Este control asume la lista completa cabe
   en pantalla sin desplegar — bien para vocabularios de un puñado a unas
   pocas decenas de valores, no para cientos.
   ------------------------------------------------------------------ */
export function SelectorMultiple<T extends string>({
  opciones,
  seleccionadas,
  onCambio,
  disabled = false,
}: {
  opciones: readonly Opcion<T>[];
  seleccionadas: T[];
  onCambio: (valores: T[]) => void;
  /** Ej. mientras el formulario que lo contiene está guardando — evita que
   *  un cambio hecho a mitad de un guardado en vuelo se pierda en silencio. */
  disabled?: boolean;
}) {
  function alternar(valor: T) {
    onCambio(seleccionadas.includes(valor) ? seleccionadas.filter((v) => v !== valor) : [...seleccionadas, valor]);
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {opciones.map((o) => {
        const elegida = seleccionadas.includes(o.valor);
        return (
          <button
            key={o.valor}
            type="button"
            aria-pressed={elegida}
            disabled={disabled}
            onClick={() => alternar(o.valor)}
            className={`rounded-md border px-2 py-1 text-xs transition-colors disabled:opacity-50 ${
              elegida ? "border-rojo/60 bg-rojo/5 text-rojo" : "border-tinta/15 text-tinta/65 hover:border-tinta/35"
            }`}
          >
            {o.texto}
          </button>
        );
      })}
    </div>
  );
}

export function Segmentado<T extends string>({
  etiqueta,
  ayuda,
  pie,
  tono,
  valor,
  onValor,
  opciones,
}: {
  etiqueta: ReactNode;
  ayuda?: ReactNode;
  pie?: ReactNode;
  tono?: CampoProps["tono"];
  valor: T;
  onValor: (v: T) => void;
  opciones: readonly Opcion<T>[];
}) {
  const idEtiqueta = useId();
  const indice = Math.max(0, opciones.findIndex((o) => o.valor === valor));
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  // Flechas dentro del grupo, como manda el patrón de radiogroup: un
  // radiogroup es UNA parada de tabulador, no una por opción.
  function alTeclado(e: React.KeyboardEvent, i: number) {
    const delta = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!delta) return;
    e.preventDefault();
    const siguiente = (i + delta + opciones.length) % opciones.length;
    onValor(opciones[siguiente].valor);
    refs.current[siguiente]?.focus();
  }

  return (
    <Campo etiqueta={etiqueta} ayuda={ayuda} pie={pie} tono={tono} idEtiqueta={idEtiqueta}>
      <div role="radiogroup" aria-labelledby={idEtiqueta} className="relative">
        <div className="segmentado-cayla grid min-h-9" style={{ gridTemplateColumns: `repeat(${opciones.length}, minmax(0, 1fr))` }}>
          {opciones.map((o, i) => (
            <button
              key={o.valor}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={o.valor === valor}
              tabIndex={o.valor === valor ? 0 : -1}
              onClick={() => onValor(o.valor)}
              onKeyDown={(e) => alTeclado(e, i)}
              className={`label-cayla flex items-center justify-center rounded-t-md px-3 text-xs outline-none transition-[color,background-color] duration-(--t-resp) focus-visible:bg-rojo/8 ${
                o.valor === valor ? "text-rojo" : "text-tinta/65 hover:text-tinta/80"
              }`}
            >
              {o.texto}
            </button>
          ))}
        </div>
        <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-px rounded-full bg-tinta/25" />
        <span
          aria-hidden
          className="pointer-events-none absolute bottom-0 left-0 h-[2px] rounded-full bg-rojo transition-transform duration-(--t-cambio) ease-cayla"
          style={{ width: `${100 / opciones.length}%`, transform: `translateX(${indice * 100}%)` }}
        />
      </div>
    </Campo>
  );
}

/* ------------------------------------------------------------------
   Desplegable — el cuerpo del desplegable propio, sin la caja `Campo`.

   Es un <select> escrito a mano porque el nativo no se puede animar ni
   estilar por dentro (la lista la dibuja el sistema operativo), y en
   Windows eso rompía la identidad justo en el momento de más atención
   de la pantalla. No se usó Radix porque el repo solo tiene
   @radix-ui/react-dialog instalado y sumar una dependencia por un
   desplegable de tres sedes no se paga; a cambio, el teclado está
   completo (flechas, Inicio/Fin, Enter, Escape, tipeo para saltar) y
   los roles ARIA son los del patrón combobox.

   Vive separado de `CampoSelect` desde el 2026-09-09. El motivo: la
   cabecera necesita este control SIN etiqueta ni pie — `Campo` reserva
   alto fijo para el pie y dibuja un <label>, y meter eso arriba le sumaba
   ~30px de alto a la barra superior de TODAS las pantallas. La
   alternativa era un prop `compacto` adentro de `CampoSelect`, que obliga
   a pensar cada cambio futuro dos veces ("¿con etiqueta o sin?").
   Partirlo deja a cada pieza haciendo una cosa:
     Desplegable  = el control
     CampoSelect  = Campo + Desplegable
   Ningún consumidor de `CampoSelect` cambió: su API es idéntica.

   Regla global de combos (2026-09-25, ADR-0209): con más de
   `UMBRAL_BUSCAR_COMBO` (8) opciones aparece un campo para buscar (mismo
   filtro sin tildes/mayúsculas que `ComboBuscable`); si lo filtrado pasa
   de `TAMANO_PAGINA_COMBO` (50), la lista se completa sola al bajar el
   scroll. Con 8 opciones o menos no cambia nada: `mostradas` es
   literalmente `opciones`, el mismo control de siempre. La regla vive en
   lib/combo-reglas.ts (puro, con pruebas); acá solo se usa.

   Desde el 2026-09-26 es el ÚNICO combo del ERP: el <select> del
   navegador ya no existe en la web y `lib/sin-select-nativo.test.ts` lo
   vigila. Para eso aprendió lo que el nativo resolvía solo: grupos
   (`Opcion.grupo`, el <optgroup>), opciones que se ven pero no se eligen
   (`Opcion.deshabilitada`), un `id` y un `ref` para que la pantalla lo
   enfoque al avisar un error, y las dos formas de Finanzas.
   ------------------------------------------------------------------ */

// Formas, no modos: es dónde vive el control, no cómo se porta.
type FormaDesplegable = {
  /** Las clases del disparador. */
  boton: string;
  /** La flecha propia, que gira al abrir. Las de Finanzas usan la de su spike, dibujada por CSS. */
  flecha: boolean;
  /** Se para sobre el hilo vivo. */
  hilo: boolean;
  /** Sin nada elegido, el marcador se lee como el resto del control (no atenuado): «Más años · 12» es una acción, no un hueco. */
  marcadorComoTexto?: boolean;
  /** Como el <select> del navegador, que es lo que dibuja el spike de Finanzas: mide lo que su opción MÁS LARGA (no
   *  baila al elegir otra) y su lista puede ser más ancha que el control. */
  comoNativo: boolean;
};

const FORMA_DESPLEGABLE = {
  /** Dentro de un formulario, sobre el hilo vivo. */
  /** Dentro de un formulario: la caja que se enciende (ADR-0358, ronda 6). Hasta el 2026-10-13 iba sobre el hilo vivo. */
  campo: { boton: "caja-cayla caja-campo", flecha: true, hilo: false, comoNativo: false },
  /** La `pildora-cayla` de una fila de píldoras que eligen un período (Historial: «Más años», 2026-10-12): la última píldora de la
   *  fila abre la lista de lo que no cupo. */
  pildora: { boton: "pildora-cayla", flecha: true, hilo: false, comoNativo: false, marcadorComoTexto: true },
  /** Sola con su borde, en la cabecera (la sede). Con el vidrio (ADR-0596) es una gota en letra normal: `.combo-pastilla`, app/estilos/vidrio/. */
  pastilla: { boton: "combo-pastilla gap-2 rounded-md border bg-transparent px-2.5 py-1.5 label-cayla text-tinta hover:border-rojo", flecha: true, hilo: false, comoNativo: false },
  /** Guía oficial (2026-09-22, ADR-0169): la caja hundida en hueso de las barras de filtros, la misma de `CampoTexto caja`.
   *  Hasta el 2026-09-26 salía transparente: un `bg-transparent` de todas las formas le ganaba a `.caja-cayla`. */
  caja: { boton: "caja-cayla caja-campo", flecha: true, hilo: false, comoNativo: false },
  /** La misma caja hundida, de 36 px y con la letra un punto más grande: los filtros de Existencias del diseño aprobado (2026-09-28). */
  cajaBaja: { boton: "caja-cayla caja-campo caja-campo-baja", flecha: true, hilo: false, comoNativo: false },
  /** Finanzas (ADR-0195): cerrado, el control en caja de su spike (`fin-control`, app/estilos/finanzas.css). */
  fin: { boton: "fin-control fin-desplegable", flecha: false, hilo: false, comoNativo: true },
  /** Finanzas, dentro de un sobretítulo («Lo que ya pasó · SETIEMBRE DE 2026»): sin caja, hereda la letra. El contorno de
   *  foco va acá y no en el CSS: el `outline-none` de todas las formas le ganaría. */
  finEnLinea: {
    boton: "fin-etq-select focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rojo",
    flecha: false,
    hilo: false,
    comoNativo: true,
  },
} satisfies Record<string, FormaDesplegable>;

export function Desplegable<T extends string>({
  valor,
  onValor,
  opciones,
  marcador = "Elegir",
  forma = "campo",
  // Dónde se ancla la lista. `campo` la clava al ancho del control, que es
  // lo que hace hoy dentro de un formulario. `derecha` la deja crecer con
  // su contenido y la pega al borde derecho: en la cabecera el disparador
  // dice "TRU" y mide 60px, y una lista de 60px no se puede leer.
  alineacion = "campo",
  conBuscador = false,
  trabajando = false,
  idEtiqueta,
  etiquetaAccesible,
  deshabilitado = false,
  id: idPropio,
  ref,
  className = "",
}: {
  valor: T;
  onValor: (v: T) => void;
  opciones: readonly Opcion<T>[];
  marcador?: string;
  forma?: keyof typeof FORMA_DESPLEGABLE;
  alineacion?: "campo" | "derecha";
  /** El buscador aparece aunque haya 8 opciones o menos (la regla de ADR-0209 lo pone solo desde 9). Para una lista que crece con el
   *  tiempo y que se busca por algo que no es su orden, como las campañas del plan («2027», «madre»). */
  conBuscador?: boolean;
  trabajando?: boolean;
  /** Id de un <label> existente (lo pasa `CampoSelect`). */
  idEtiqueta?: string;
  /** Nombre accesible cuando NO hay label visible (cabecera). */
  etiquetaAccesible?: string;
  /** No se puede abrir todavía (p. ej. el motivo de caja antes de elegir entrada o salida): el marcador dice por qué. */
  deshabilitado?: boolean;
  /** El id del disparador: para un `<label htmlFor>` y para `avisar.error(…, { enfocar: id })`. */
  id?: string;
  /** El disparador, para que la pantalla lo enfoque ella misma (el foco-en-error de Cambios). */
  ref?: Ref<HTMLButtonElement>;
  /** Clases de la caja de afuera: su lugar en la fila (ancho, `inline-block`), nunca su aspecto — eso lo decide `forma`. */
  className?: string;
}) {
  const idGenerado = useId();
  const id = idPropio ?? idGenerado;
  const f: FormaDesplegable = FORMA_DESPLEGABLE[forma];
  const [abierto, setAbierto] = useState(false);
  const [activo, setActivo] = useState(0);
  const [busqueda, setBusqueda] = useState("");
  const contenedor = useRef<HTMLDivElement>(null);
  const disparador = useRef<HTMLButtonElement>(null);
  const buscador = useRef<HTMLInputElement>(null);
  const lista = useRef<HTMLUListElement>(null);
  // La caja flotante entera (buscador + lista): vive en un portal, fuera de `contenedor`.
  const capa = useRef<HTMLDivElement>(null);
  const tipeo = useRef({ texto: "", reloj: 0 });
  // React 19: `ref` llega como una prop más; la pantalla recibe el disparador (lo que se enfoca y se clickea).
  useImperativeHandle(ref, () => disparador.current as HTMLButtonElement, []);

  // Regla global de combos (ADR-0209): con 8 opciones o menos, `mostradas` es literalmente `opciones` — cero
  // cambio para los cientos de Desplegable de 2 a 6 opciones que ya funcionaban. El grupo también se busca: «banco»
  // trae todas las cuentas de «Bancos y billeteras».
  const mostrarBuscador = conBuscador || comboNecesitaBuscador(opciones.length);
  const filtradas = useMemo(() => {
    if (!mostrarBuscador || !busqueda) return opciones;
    return filtrarCombo(opciones, busqueda, (o) => ({ texto: o.texto, detalle: o.grupo }));
  }, [opciones, busqueda, mostrarBuscador]);
  const { visibles, mostrarDesde, reiniciar, alHacerScroll } = useComboLista();
  const mostradas = mostrarBuscador ? filtradas.slice(0, visibles) : opciones;

  // En `campo` la lista va en `fixed` (usePosicionLista): dentro de un <Modal> una lista `absolute` queda recortada por
  // el scroll de la hoja. `derecha` (cabecera) sigue en `absolute`: allí nada la recorta y crece con su contenido.
  const flotante = alineacion === "campo";
  const posLista = usePosicionLista(contenedor, abierto && flotante, 224);
  const destino = useDestinoFlotante(contenedor, abierto && flotante);
  // La lista en `fixed` se pinta recién cuando tiene posición (un render después de abrir).
  const listaVisible = abierto && (!flotante || !!posLista);
  // `derecha` pega la lista al borde derecho del control y la deja crecer hacia la izquierda. Si el control quedó a la izquierda (la
  // cabecera baja sus acciones bajo la frase cuando la derecha está ocupada), la lista se salía de la pantalla y se leía «OR VENIR · 2026»
  // (Felipe 2026-10-12, Plan de campaña). Medida al abrir: si se sale por la izquierda, se pega al borde izquierdo del control.
  // Se corrige en el DOM antes de pintar (sin estado: no hay un cuadro con la lista cortada).
  useLayoutEffect(() => {
    const el = capa.current;
    if (!listaVisible || flotante || !el) return;
    el.style.left = "";
    el.style.right = "";
    if (el.getBoundingClientRect().left < 8) {
      el.style.left = "0";
      el.style.right = "auto";
    }
  }, [listaVisible, flotante]);

  const indiceActual = opciones.findIndex((o) => o.valor === valor);
  const elegida = indiceActual >= 0 ? opciones[indiceActual] : null;

  function abrir() {
    setBusqueda("");
    // Se abre parado en la elegida; sin elegida, en la primera que se puede elegir (no en un cajón cerrado).
    const i = indiceActual >= 0 ? indiceActual : Math.max(0, primeraElegible(opciones));
    setActivo(i);
    mostrarDesde(i);
    setAbierto(true);
  }

  // Al cerrar, el foco vuelve al disparador: si se quedara en la lista
  // que se acaba de desmontar, el teclado quedaría flotando en el body.
  function cerrar(devolverFoco = true) {
    setAbierto(false);
    if (devolverFoco) disparador.current?.focus();
  }

  // Cuántas veces se eligió algo distinto: el valor nuevo entra subiendo (ADR-0358, ronda 6). Al cargar no anima.
  const [cambio, setCambio] = useState(0);

  function elegir(o: Opcion<T> | undefined) {
    // Una opción bloqueada se ve, pero ni el clic ni Enter la eligen (el <option disabled> del navegador).
    if (!o || o.deshabilitada) return;
    if (o.valor !== valor) setCambio((c) => c + 1);
    onValor(o.valor);
    cerrar();
  }

  // Con buscador, el foco va al campo de texto (para que tipear filtre ya mismo) salvo en una pantalla táctil, donde enfocarlo sube el
  // teclado, que se come la hoja y deja la lista sin lugar: ahí el foco va a la lista y el teclado sale solo si se toca el campo.
  const enfocaBuscador = mostrarBuscador && enfocaBuscadorAlAbrir();
  useEffect(() => {
    if (!listaVisible) return;
    // Sin buscador (o en táctil), el foco va a la lista (patrón de siempre: las flechas mueven `activo` con la lista enfocada).
    if (enfocaBuscador) buscador.current?.focus();
    else lista.current?.focus();
    const afuera = (e: MouseEvent) => {
      // La lista cuelga de un portal (ADR-0211), FUERA de `contenedor` en el DOM: el «¿tocó afuera?» tiene que
      // mirar las dos cajas. Mirando solo `contenedor`, tocar una opción contaba como «afuera», la lista se cerraba
      // en el mousedown y el click de la opción ya no llegaba: no se podía elegir con mouse ni con el dedo.
      const t = e.target as Node;
      if (contenedor.current?.contains(t) || capa.current?.contains(t)) return;
      setAbierto(false);
    };
    document.addEventListener("mousedown", afuera);
    return () => document.removeEventListener("mousedown", afuera);
  }, [listaVisible, enfocaBuscador]);

  // Al reabrir con una opción elegida más abajo (`mostrarDesde` ya la incluyó en `mostradas`), la lista arranca
  // scrolleada arriba del todo: sin esto quedaba resaltada pero fuera de la vista.
  useEffect(() => {
    if (!listaVisible) return;
    lista.current?.querySelector<HTMLElement>(`[data-i="${activo}"]`)?.scrollIntoView({ block: "nearest" });
  }, [activo, listaVisible]);

  function alTeclado(e: React.KeyboardEvent) {
    if (!abierto) {
      if (["Enter", " ", "ArrowDown", "ArrowUp"].includes(e.key)) {
        e.preventDefault();
        abrir();
      }
      return;
    }
    switch (e.key) {
      case "Escape":
        e.preventDefault();
        // Sin esto, el Escape sigue subiendo y el Dialog de Radix cierra el
        // modal entero: cerrar un desplegable no debe tirar abajo el
        // formulario que la persona venía llenando.
        e.stopPropagation();
        cerrar();
        break;
      case "Tab":
        setAbierto(false);
        break;
      // Las flechas, Inicio y Fin saltan las opciones bloqueadas (lib/combo-reglas.ts): nunca aterrizan en una que no se elige.
      case "ArrowDown":
        e.preventDefault();
        setActivo((i) => siguienteElegible(mostradas, i, 1));
        break;
      case "ArrowUp":
        e.preventDefault();
        setActivo((i) => siguienteElegible(mostradas, i, -1));
        break;
      case "Home":
        e.preventDefault();
        setActivo(Math.max(0, primeraElegible(mostradas)));
        break;
      case "End":
        e.preventDefault();
        setActivo(Math.max(0, primeraElegible(mostradas, true)));
        break;
      case " ":
        // Con buscador, el espacio es texto de búsqueda ("San Isidro"), no una elección.
        if (mostrarBuscador) break;
        e.preventDefault();
        elegir(mostradas[activo]);
        break;
      case "Enter":
        e.preventDefault();
        elegir(mostradas[activo]);
        break;
      default:
        // Tipear salta a la opción que empieza así (medio segundo de memoria). Con buscador propio, tipear ya
        // filtra por su cuenta — este atajo es solo para el desplegable corto, sin buscador.
        if (mostrarBuscador || e.key.length !== 1) return;
        // La hora de la propia tecla (`timeStamp`), no la del reloj: es la que mide el medio segundo entre dos teclas, y
        // el compilador de React no la confunde con algo que cambie entre dos dibujos.
        if (e.timeStamp - tipeo.current.reloj > 500) tipeo.current.texto = "";
        tipeo.current.reloj = e.timeStamp;
        tipeo.current.texto += e.key.toLowerCase();
        const i = opciones.findIndex((o) => !o.deshabilitada && o.texto.toLowerCase().startsWith(tipeo.current.texto));
        if (i >= 0) setActivo(i);
    }
  }

  const esPastilla = forma === "pastilla";

  /** Una fila de la lista. Bloqueada: se lee apagada, no se resalta ni se elige. */
  const opcion = (o: Opcion<T>, i: number) => (
    <li
      key={o.valor}
      id={`${id}-op-${i}`}
      data-i={i}
      role="option"
      aria-selected={o.valor === valor}
      aria-disabled={o.deshabilitada || undefined}
      onMouseEnter={() => !o.deshabilitada && setActivo(i)}
      onClick={() => elegir(o)}
      // El escalonado corto (30ms por fila) hace que la lista se lea como que se despliega, no
      // como que aparece entera de golpe — pero con buscador la lista puede tener decenas de filas,
      // y esperar 30ms×i dejaría la fila 96 invisible casi 3 segundos: ahí no hay escalonado.
      style={mostrarBuscador ? undefined : { animationDelay: `${i * 30}ms` }}
      className={`relative mx-1.5 flex items-center rounded-md px-2.5 py-2 text-sm transition-colors ${mostrarBuscador ? "" : "anim-revelar"} ${
        o.deshabilitada ? "cursor-not-allowed text-tinta/40" : i === activo ? "cursor-pointer bg-rojo/10 text-tinta" : "cursor-pointer text-tinta/80"
      }`}
    >
      {/* La marca de "esta es la elegida" es el mismo hilo rojo, de canto, y su ✓ que se dibuja (ADR-0358, ronda 6). */}
      <span
        aria-hidden
        className={`absolute left-0 top-1/2 h-4 w-[2px] -translate-y-1/2 rounded-full bg-rojo transition-transform duration-(--t-cambio) ease-cayla ${
          o.valor === valor ? "scale-y-100" : "scale-y-0"
        }`}
      />
      <span className="min-w-0 flex-1">{o.texto}</span>
      {o.valor === valor && <Check aria-hidden className="combo-tilde" />}
    </li>
  );

  return (
    <div className={`relative ${className}`} ref={contenedor}>
      <button
        ref={disparador}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={abierto}
        aria-labelledby={idEtiqueta}
        aria-label={idEtiqueta ? undefined : etiquetaAccesible}
        aria-controls={`${id}-lista`}
        disabled={deshabilitado}
        data-trabajando={trabajando && !esPastilla ? "" : undefined}
        onClick={() => (abierto ? cerrar(false) : abrir())}
        onKeyDown={alTeclado}
        className={`flex items-center text-left transition-colors disabled:cursor-not-allowed ${f.boton} ${
          esPastilla ? (abierto ? "border-rojo" : "border-sand") : ""
        }`}
      >
        {f.comoNativo ? (
          // Como el <select> del navegador: todas las opciones, invisibles y apiladas en la misma celda, le dan al
          // control el ancho de la más larga —cerrado mide igual que el del spike y no baila al elegir otra—; en una
          // columna angosta, lo elegido se corta con «…» y lo invisible no desborda (`overflow-hidden`).
          <span className="grid min-w-0 overflow-hidden">
            <span className={`col-start-1 row-start-1 truncate ${elegida ? "" : "text-tinta/65"}`}>{elegida?.corto ?? elegida?.texto ?? marcador}</span>
            {[marcador, ...opciones.map((o) => o.corto ?? o.texto)].map((t, k) => (
              <span key={k} aria-hidden className="invisible col-start-1 row-start-1 h-0 whitespace-nowrap">
                {t}
              </span>
            ))}
          </span>
        ) : (
          <span key={cambio} className={`combo-valor ${cambio ? "combo-valor-entra" : ""} ${elegida || f.marcadorComoTexto ? "" : "text-tinta/65"}`}>
            {elegida?.corto ?? elegida?.texto ?? marcador}
          </span>
        )}
        {f.flecha &&
          (esPastilla ? (
            <svg
              aria-hidden
              viewBox="0 0 10 6"
              className={`h-1.5 w-2.5 shrink-0 transition-transform duration-(--t-cambio) ease-cayla ${abierto ? "-rotate-180 text-rojo" : "text-tinta/65"}`}
            >
              <path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="square" />
            </svg>
          ) : (
            // La caja que se enciende: el chevron gira media vuelta y se pone rojo al abrir (CSS, por `aria-expanded`).
            <ChevronDown aria-hidden className="combo-flecha" />
          ))}
        {/* La pastilla no se para sobre el hilo, así que el "estoy trabajando"
            se dibuja adentro, igual que en `Boton cargando`. Es lo que le dice
            a quien está en el mostrador que el sistema no se colgó. */}
        {esPastilla && trabajando && (
          <span aria-hidden className="absolute inset-x-0 bottom-0 h-[2px] overflow-hidden rounded-full">
            <span className="block h-full w-1/3 rounded-full bg-tinta [animation:cayla-hilo-barrido_1.1s_linear_infinite]" />
          </span>
        )}
      </button>
      {f.hilo && <Hilo activo={abierto} trabajando={trabajando} />}

      {listaVisible && (
        // `flotante` va en `fixed` medido contra el control (`usePosicionLista`) — y por eso, igual que
        // `MenuAcciones` y `ResumenControles`, en un portal a `document.body`: sin portal, cualquier ancestro con
        // stacking context propio (una tarjeta `@container`, un modal, un futuro `transform`) atrapa el `fixed` y
        // lo pinta DEBAJO de contenido posterior en el DOM aunque su `z-50` diga lo contrario — el bug de
        // «el desplegable se esconde detrás de la fila de abajo» (ADR-0211). `derecha` (cabecera) sigue `absolute`
        // e inline: crece con su contenido y nada lo recorta ahí.
        maybePortal(
          flotante,
          destino,
          <div
            ref={capa}
            style={
              flotante && posLista
                ? {
                    position: "fixed",
                    ...posLista,
                    // Como la del navegador: al menos el ancho del control, y más si una opción lo pide (el mes «setiembre
                    // de 2026 · a la fecha» en un control de 184 px), sin salirse de la ventana.
                    ...(f.comoNativo ? { width: "max-content", minWidth: posLista.width, maxWidth: window.innerWidth - posLista.left - 8 } : {}),
                  }
                : undefined
            }
            className={`anim-revelar lista-flotante z-50 flex flex-col overflow-hidden rounded-lg ${
              flotante ? "" : "absolute right-0 top-full mt-1.5 max-h-56 w-max min-w-full max-w-[calc(100vw-16px)]"
            }`}
          >
          {mostrarBuscador && (
            // El buscador de la lista (más de 8 opciones, ADR-0209), con su lupa (ADR-0358, ronda 6).
            <div className="combo-buscar">
              <Search aria-hidden />
              <input
                ref={buscador}
                value={busqueda}
                onChange={(e) => {
                  setBusqueda(e.target.value);
                  setActivo(0);
                  reiniciar();
                }}
                onKeyDown={alTeclado}
                placeholder="Buscar…"
                aria-label={etiquetaAccesible ?? "Buscar"}
                aria-controls={`${id}-lista`}
                aria-activedescendant={mostradas[activo] ? `${id}-op-${activo}` : undefined}
                autoComplete="off"
              />
            </div>
          )}
          <ul
            id={`${id}-lista`}
            ref={lista}
            role="listbox"
            aria-labelledby={idEtiqueta}
            aria-label={idEtiqueta ? undefined : etiquetaAccesible}
            tabIndex={enfocaBuscador ? undefined : -1}
            aria-activedescendant={enfocaBuscador ? undefined : `${id}-op-${activo}`}
            onKeyDown={enfocaBuscador ? undefined : alTeclado}
            onScroll={alHacerScroll}
            className="scroll-cayla min-h-0 flex-1 overflow-y-auto py-1.5 outline-none"
          >
            {mostradas.length === 0 ? (
              <li>
                <Vacio tamano="chico" alinear="izquierda" icono={<SearchX />}>
                  Nada coincide con <b>«{busqueda.trim()}»</b>.
                </Vacio>
              </li>
            ) : (
              // Los grupos (lib/combo-reglas.ts): un título y sus opciones en un `role="group"`; sin grupo, las filas sueltas
              // de siempre. El índice de cada fila es el de la lista plana, así las flechas no saben que hay grupos.
              tramosPorGrupo(mostradas).map((t, k) =>
                t.grupo === undefined ? (
                  <Fragment key={`t${k}`}>{t.items.map(({ o, i }) => opcion(o, i))}</Fragment>
                ) : (
                  <li key={`t${k}`} role="presentation">
                    <p id={`${id}-g${k}`} aria-hidden className="label-cayla px-4 pb-1 pt-2.5 text-xs text-tinta/55">
                      {t.grupo}
                    </p>
                    <ul role="group" aria-labelledby={`${id}-g${k}`}>
                      {t.items.map(({ o, i }) => opcion(o, i))}
                    </ul>
                  </li>
                )
              )
            )}
          </ul>
          </div>
        )
      )}
    </div>
  );
}

/** Con destino: portal ahí (`document.body`, o la hoja del modal: `useDestinoFlotante`), para `position: fixed`
 *  medido contra un control. `false`: el nodo se queda donde está en el árbol (para `position: absolute`, que sí
 *  debe crecer con su padre). */
function maybePortal(fijo: boolean, destino: HTMLElement | null, nodo: ReactNode) {
  if (!fijo) return nodo;
  return destino ? createPortal(nodo, destino) : null;
}

/* ------------------------------------------------------------------
   CampoSelect — el `Desplegable` dentro de la caja `Campo`, que es como
   lo usa todo formulario. Su API no cambió al partirse en dos.
   ------------------------------------------------------------------ */
export function CampoSelect<T extends string>({
  etiqueta,
  ayuda,
  pie,
  tono,
  valor,
  onValor,
  opciones,
  marcador = "Elegir",
  caja = false,
  id,
  deshabilitado,
  sinPie = false,
}: {
  etiqueta: ReactNode;
  ayuda?: ReactNode;
  pie?: ReactNode;
  tono?: CampoProps["tono"];
  valor: T;
  onValor: (v: T) => void;
  opciones: readonly Opcion<T>[];
  marcador?: string;
  /** Guía oficial: caja hundida en hueso y la etiqueta solo para lectores de pantalla (barras de filtros). */
  caja?: boolean;
  /** El id del combo, para `avisar.error(…, { enfocar: id })`. */
  id?: string;
  /** No se puede abrir (p. ej. «Sale de» sin cuentas para ese medio): el marcador dice por qué. */
  deshabilitado?: boolean;
  /** Sin el renglón del pie reservado (ver `Campo`): para filas apiladas donde un error igual aparece, pero el espacio vacío sobra. */
  sinPie?: boolean;
}) {
  const idEtiqueta = useId();
  return (
    <Campo etiqueta={etiqueta} ayuda={ayuda} pie={pie} tono={tono} idEtiqueta={idEtiqueta} etiquetaOculta={caja} sinPie={sinPie}>
      <Desplegable
        valor={valor}
        onValor={onValor}
        opciones={opciones}
        marcador={marcador}
        idEtiqueta={idEtiqueta}
        forma={caja ? "caja" : "campo"}
        id={id}
        deshabilitado={deshabilitado}
      />
    </Campo>
  );
}

/* ------------------------------------------------------------------
   Boton — un solo componente con tres pesos, para que el "qué pasa si
   lo aprieto" se lea por la forma y no haya que confiar en el texto.
   `cargando` no es solo texto: el hilo barre mientras algo está en
   vuelo, que es lo que le dice a quien está en el mostrador que el
   sistema NO se colgó.
   ------------------------------------------------------------------ */
// Cada peso es una variante de `btn-cayla` (globals.css): el mismo botón que el resto del ERP, con su movimiento y su onda. La VOZ
// no la decide el peso sino el lugar (ADR-0358, ronda 4, Felipe 2026-10-07: «dos voces»): dentro de una cabecera de pantalla
// (`data-voz="cabecera"`) habla en versalitas de 11 px; en una hoja o una tarjeta, en letra normal.
const PESO_BOTON = {
  // Guía oficial (2026-09-22): el hover del primario es rojo PROFUNDO — el rojo de marca no se gasta en un hover.
  primario: "btn-primario",
  fantasma: "btn-secundario",
  discreto: "btn-sutil",
  // Lo que borra, anula o desactiva y NO es la acción principal de la hoja: la gota con letra roja (Felipe 2026-11-05). La principal es `primario`.
  peligro: "btn-peligro",
} as const;

/* El botón del ERP (ADR-0358). Su movimiento es el ÚNICO de los botones (`.btn-cayla` / `.mov-boton` en globals.css): sube con su
   sombra y cruza una luz al pasar el mouse, el «+» da un cuarto de vuelta y la flecha se adelanta, se encoge al presionar y una onda
   nace donde tocaste; mientras guarda corre un hilo abajo. El foco del teclado es el anillo único (ADR-0351). Con `href` es
   `<BotonEnlace>`; con un archivo o un enlace afuera, `<BotonAncla>`. */
const claseBoton = (peso: keyof typeof PESO_BOTON, className: string) => `btn-cayla ${PESO_BOTON[peso]} ${className}`;

/**
 * El «+» del texto («+ Registrar gasto») se dibuja como ícono, para que dé su cuarto de vuelta al pasar el mouse (Felipe 2026-10-07:
 * «le falta animación en el +»). El lector de pantalla oye «Registrar gasto», sin el signo. Lo demás del texto va en un solo bloque,
 * así un `Agregar {año}` no se separa con el espacio de la fila. La caja es `flex` (de bloque), no `inline-flex`: dentro del
 * <span> de <Boton> una `inline-flex` armaba su propia línea de texto y el botón con «+» medía 43 px junto a sus vecinos de 40
 * (ronda 10 de /unificar, 2026-10-13).
 */
function conMas(children: ReactNode): ReactNode {
  const partes = Children.toArray(children);
  const primero = partes[0];
  if (typeof primero !== "string" || !/^\s*\+\s/.test(primero)) return children;
  return (
    <span className="flex items-center gap-1.5">
      <Plus aria-hidden className="h-3.5 w-3.5 shrink-0" />
      <span>
        {primero.replace(/^\s*\+\s*/, "")}
        {partes.slice(1)}
      </span>
    </span>
  );
}

/**
 * Mientras guarda (ADR-0358, ronda 12, Felipe eligió P1 el 2026-10-14): con `cargando`, la palabra pasa a «Guardando…» (u otro verbo,
 * `textoCargando`: «Abriendo…», «Cerrando…»), corre el hilo de abajo y el botón se apaga para que un doble clic no guarde dos veces.
 * Las dos palabras ocupan la MISMA celda (una invisible): el botón no cambia de ancho y nada se corre. Solo si se pasa `cargando`
 * (un botón que no guarda no reserva el lugar de «Guardando…»). Lo usan `Boton`, `BotonCompacto` y los botones del flujo del mostrador.
 */
export function PalabraEnEspera({ cargando, texto = "Guardando…", children }: { cargando: boolean; texto?: string; children: ReactNode }) {
  return (
    <span className="relative grid">
      <span className={`[grid-area:1/1] ${cargando ? "invisible" : ""}`}>{children}</span>
      <span className={`[grid-area:1/1] text-center ${cargando ? "" : "invisible"}`}>{texto}</span>
    </span>
  );
}

/** El hilo que barre abajo mientras la base responde (el mismo en todo botón que guarda): crema sobre un botón oscuro, rojo sobre uno claro. */
export function HiloEnEspera({ claro = false }: { claro?: boolean }) {
  return (
    <span aria-hidden className="absolute inset-x-0 bottom-0 h-[2px] overflow-hidden rounded-full">
      {/* `data-senal`: sigue barriendo con las animaciones apagadas (ADR-0625); sin él, un guardado lento parece colgado. */}
      <span data-senal className={`block h-full w-1/3 rounded-full [animation:cayla-hilo-barrido_1.1s_linear_infinite] ${claro ? "bg-crema" : "bg-rojo"}`} />
    </span>
  );
}

/** Lo que `Boton` necesita de la guía de foco (`useGuiaCampos` ya lo da). */
export type BotonConfirma = { puedeConfirmar: boolean; revisar: () => boolean };

export function Boton({
  peso = "fantasma",
  cargando,
  textoCargando = "Guardando…",
  className = "",
  confirma,
  children,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  peso?: keyof typeof PESO_BOTON;
  /** Está guardando: «Guardando…», el hilo y el botón apagado. Un botón que guarda SIEMPRE lo pasa (también en `false`). */
  cargando?: boolean;
  /** Otro verbo mientras espera, si lo que hace no es guardar («Abriendo…», «Cerrando…», «Anulando…»). */
  textoCargando?: string;
  /**
   * La guía de foco de la hoja. El botón no se apaga por lo que falta: apagado no dice qué falta ni deja preguntar. Al tocarlo, cada campo
   * pendiente dice su error y el cursor va al primero (ADR-0611, mejora 4). Lo vigila `lib/boton-confirma.test.ts`.
   */
  confirma?: BotonConfirma;
}) {
  const guarda = cargando !== undefined;
  const falta = confirma && !confirma.puedeConfirmar;
  return (
    <button
      {...props}
      onClickCapture={
        falta
          ? (e) => {
              // En la captura: frena también el envío del formulario y el `onClick` de quien lo usa. Enter en un campo pasa por aquí.
              e.preventDefault();
              e.stopPropagation();
              confirma.revisar();
            }
          : props.onClickCapture
      }
      disabled={props.disabled || cargando}
      aria-busy={cargando || undefined}
      className={claseBoton(peso, className)}
    >
      {guarda ? (
        <PalabraEnEspera cargando={Boolean(cargando)} texto={textoCargando}>
          {conMas(children)}
        </PalabraEnEspera>
      ) : (
        <span className="relative">{conMas(children)}</span>
      )}
      {cargando && <HiloEnEspera claro={peso === "primario"} />}
    </button>
  );
}

/** `<Boton>` como un `<a>` de verdad: una descarga (`Link` pediría el archivo por adelantado) o un enlace que sale del ERP (WhatsApp). */
export function BotonAncla({
  peso = "fantasma",
  className = "",
  children,
  ...props
}: React.AnchorHTMLAttributes<HTMLAnchorElement> & { peso?: keyof typeof PESO_BOTON }) {
  return (
    <a {...props} className={claseBoton(peso, `inline-flex items-center justify-center ${className}`)}>
      <span className="relative inline-flex items-center gap-2">{conMas(children)}</span>
    </a>
  );
}

/** `<Boton>` para lo que navega: la acción principal de una cabecera («+ Registrar factura», «+ Nueva orden»). Mismo movimiento. */
export function BotonEnlace({
  peso = "fantasma",
  className = "",
  children,
  ...props
}: React.ComponentProps<typeof Link> & { peso?: keyof typeof PESO_BOTON }) {
  return (
    <Link {...props} className={claseBoton(peso, `inline-flex items-center justify-center ${className}`)}>
      <span className="relative inline-flex items-center gap-1.5">{conMas(children)}</span>
    </Link>
  );
}
