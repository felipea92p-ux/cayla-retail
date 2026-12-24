# Auditoría al milímetro — Cuentas y dinero ▸ «Depósito de la máquina» (`/finanzas/dinero`, la hoja al esperar y al fallar) — 2026-12-23, rama `claude/deposito-sin-medias`

Medido en el panel del navegador contra una base local de prueba (dos máquinas con 2,900 cobros), con los medidores de `/milimetro` (estados),
`/espacio`, `/tipografia`, `/color`, `/movimiento` y `/textos` cargados desde una carpeta temporal. Vistas: escritorio claro (1024 px de ancho)
con movimiento, 375 × 812 claro (estados, espacio y letra) y 375 oscuro (color). La hoja estaba en el estado que cambia: los cobros no se
leyeron (aviso con «Volver a intentar» y «Registrar» apagado).
Resumen: 0 graves · 0 medias · 0 leves de este cambio; 1 apagado decidido a propósito.

## Piezas (el árbol de `/milimetro`)
- El aviso es `<Aviso chico tono="error">` con su `accion`, y la espera es `<Boton cargando textoCargando="Leyendo cobros…">`: piezas que ya
  existen, ninguna nueva. Nada en `vidrio/` ni en `components/ui/`: no cambia el diseño de Dynamic.

## Medido
- **Estados:** 0 ocupados que se puedan pulsar, 0 esperas escritas a mano, 0 errores sin su campo.
- **Espacio:** 0 valores fuera de escala, 0 blancos bajo 24 px (escritorio) ni bajo 44 px con el dedo, 0 radios invertidos.
- **Letra:** 0 lecturas bajo 14 px, 0 etiquetas bajo 11, 0 montos partibles; cuatro tamaños.
- **Contraste claro:** 0 textos que fallan de 31 medidos en la hoja.
- **Movimiento:** 0 bucles, todo quieto.

## Decidido a propósito
- «Registrar» apagado mientras los cobros no están (leyéndose o sin leer). El medidor lo marca para revisar («¿apagado por lo que falta?»):
  no falta un dato de la persona, falta la lectura del sistema, y el aviso de arriba lo dice y la repite.

- «A» arranca en «Elegir» cuando la máquina no tiene banco guardado (antes proponía el primero): mejor que se elija a que se guarde en otro.

## Fuera de este cambio (se ve, no se tocó)
- En oscuro el medidor da 1,46 en «Cancelar» de la hoja; en la captura se lee y este cambio no toca ese botón.
- `/textos` marca tres cosas de la pantalla de atrás (la pestaña «Claure», un monto sin espacio tras «S/», botones de dos líneas).

## No medido
- El anillo de foco (segunda pasada) y las resoluciones de 1440 px y más: el cambio no agrega controles ni rejillas.
