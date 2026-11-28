# Auditoría al milímetro — Los billetes de Entregar en Apartados · 2026-11-28 · `claude/billetes-espacio-271841`

Medido en local (`:3110`) con una página de prueba que dibuja `<EntregarVista>` con un apartado inventado (saldo S/ 129.90, caja abierta),
sin guardar nada y sin commitearla, y con los medidores de `/milimetro` cargados por `fetch` desde `apps/web/public/auth/mm` (borrados
después). Ruta auditada: `/vender/apartados` ▸ Entregar ▸ «Con cuánto paga en efectivo», con Efectivo elegido, a 1440 × 900 en claro y en
oscuro, quieto y vivo, y a 375 × 812 con el dedo (`pointer: coarse`). `milimetro/medir.js` y `color` con `raiz = [data-mm="billetes"]` (la
fila de billetes); los demás miden toda la hoja y aquí va solo lo de los billetes.

Resumen: **2 graves arreglados · 1 media arreglada · 0 leves** · lo heredado de la hoja, anotado abajo.

## Lo que cambió

- **La fila** (`EntregarVista.tsx`): de `flex flex-wrap` (cada billete del ancho de su número, media fila vacía) a `grid grid-cols-5`; cada
  `BilleteRapido` llena su columna (`w-full`). «Borrar (S/ …)» baja a su propia línea.
- **El billete** (`BilleteRapido.tsx`): el «S/» pasa de abajo a la derecha a arriba a la derecha, a color pleno; el billete es contenedor
  (`@container`) y, si mide menos de 76 px (los cinco en un celular), la cifra baja (`@max-[76px]:pt-3.5`) para dejarle la esquina al «S/».
  Con el dedo mide 44 px de alto (`pointer-coarse:h-11`).

## Mediciones

| Medidor | Resultado |
|---|---|
| Estados (`milimetro`, raíz de la fila) | hover suelto 0 de la fila (2 globales de antes: `.barra-t`, `.parecidas-punto`); apagados 0; cargando 0; errores 0; etiquetas 0; bucles 0 |
| Foco (`{ foco: true }`, tras un Tab real) | 5 medidos, 0 sin anillo, 0 flojos, 0 tapados |
| Color, claro | **Grave, arreglado:** el «S/» con `opacity-70` daba 3,15:1 a 13 px (pide 4,5:1). Sin la opacidad: 0 fallas en la fila |
| Color, oscuro | 0 fallas en la fila: el billete es dibujo de moneda y no se oscurece (`lib/tema-colores-archivos.ts`) |
| Espacio, 375 px con el dedo | **Media, arreglada:** los billetes medían 56 × 40 (con el dedo se piden 44, ADR-0611). Ahora 56 × 44: 0 bajo 44 en la fila |
| Geometría, 375 px | **Grave, arreglado:** el «S/» se montaba sobre «100» y «200» (cajas cruzadas 9 px). Ahora 1 px de aire vertical, 7 px con el óvalo; ninguna caja se cruza |
| Geometría, 1440 px | 5 billetes de 175 × 40 en una fila de 901 px; cifra centrada (−0,5 px), a 50 px del «S/» |
| Tipografía | lectura bajo 14 px: 0; el «S/» va a 13 px (`text-xs`, el piso de la escala) |
| Movimiento | vivo: 7 animaciones de la hoja, todo quieto a los 1360 ms, 0 bucles; quieto: 0. El billete conserva su `hover` (sube y gira) y su `active:scale-95` |

Capturas: `capturas/2026-11-28-billetes-espacio-271841/entregar-375.png` y `entregar-1440.png`.

## Estados de `BilleteRapido`

| Estado | Qué se ve | Qué se anuncia |
|---|---|---|
| default | salvia con trama, óvalo, cifra en la serif, «S/» arriba | «Sumar S/10» (`aria-label`); óvalo y «S/» `aria-hidden` |
| hover | sube 2 px y gira 1° (`hover:` de Tailwind, ya va en `(hover: hover)`) | — |
| focus-visible | el anillo del sistema: medido, 5 de 5 con anillo | — |
| active | `scale-95` | — |
| selected | no aplica: suma, no queda elegido (lo recibido se ve en el campo de Efectivo) | — |
| disabled | `opacity-50` sin movimiento; Entregar no lo apaga hoy (`disabled` no se pasa) | `disabled` |
| loading | no aplica: sumar es local, no guarda | — |
| error | no aplica: el error de lo recibido lo dice la hoja («Lo recibido no alcanza») | — |
| read-only | no aplica | — |
| vacío | no aplica | — |
| quieto | responde igual, sin desplazamiento | — |

## Heredado de la hoja (no es de este cambio)

- `textos`: «S/189.90», «S/129.90» y «S/60.00» sin espacio en el resumen del cobro (la regla pide «S/ 189.90»).
- `espacio`: «Quitar efectivo» mide 22 × 22 (separado, pasa AA por separación); el campo «Monto en efectivo» mide 32 de alto.
- `color`: el borde del campo «Monto en efectivo» no llega a 3:1 en claro.
