# Auditoría al milímetro — Caja: «Movimientos del turno» y su combo «Ver» · 2026-12-21 · rama `claude/caja-movimientos-filtro-13cc2a` (sobre `67784b160`)

Medido: 1440×900 claro vivo · 375×812 claro · 1440 oscuro · 1440 quieto · el combo «Ver» abierto en claro y en oscuro. Servidor: `next dev` local
(`localhost:3012`), base local, cuenta admin (Tienda Lima, caja abierta desde el 19/10 con 20 movimientos). Alcance: la tarjeta
`[data-guia="caja.movimientos"]` y la lista del combo «Ver», lo que cambió en el PR #2160; el resto de `/caja` no cambió.
Resumen: 0 graves · 0 medias abiertas (3 corregidas: 2 de este cambio y 1 heredada, con el OK de Felipe) · 4 decididos a propósito.

Los siete medidores se corrieron enteros, sin cambios, con un script de Playwright que los pega en la página (`page.evaluate`), con
`window.__milimetro = { raiz }` en el de estados.

## Graves
Ninguno. Estados (`milimetro/medir.js`): 0 apagados, 0 ocupados, 0 errores, 0 sin etiqueta y 0 bucles sin señal en los seis cortes; foco medido en
12 controles: 0 sin anillo, 0 flojos y 0 tapados. Color (`color/medir.js`): 0 textos bajo 4.5:1 en claro y en oscuro, también con la lista abierta.

## Medias (corregidas en este PR)
1. **«Mueve el cajón» quedaba bajo el pliegue de la lista.** Con ocho opciones y su apartado, la lista llega a su tope de 288 px
   (`components/ui/FiltrosPildora.tsx:195`) y la opción para cuadrar, al final, solo se veía bajando dentro de la lista (medido: visibles
   Todo → Cambios; «Mueve el cajón» fuera). Ahora va después de «Todo», bajo «Para cuadrar», y las clases bajo «Por tipo»
   (`lib/caja-tablero-reglas.ts:149`). Medido después: visibles Todo, Mueve el cajón, Ventas, Gastos y Entradas en 286 px. Va a `/espacio`.
2. **El lector oía «7 prendas» en un conteo de movimientos.** `DesplegablePildora` decía siempre «prenda(s)» en el `aria-label` de `cantidad`
   (hecho para Productos, ADR-0308). Ahora la píldora recibe `queCuenta` (de fábrica, prendas) y Caja pasa «movimiento(s)» en «Ver» y «venta(s)» en
   «Pago» (`components/ui/FiltrosPildora.tsx:467`). Medido después: «20 movimientos», «1 movimiento». [Norma] WCAG 1.3.1 (A). Va a `/textos`.

## Medias (heredada, corregida con el OK de Felipe)
1. **Los montos de la lista sin el espacio tras «S/».** «S/5.00», «S/244.70»: `money` de `components/FilaMovimientoCaja.tsx` (desde
   2026-09-19) escribía `"S/" + n.toFixed(2)`; el resto del ERP escribe «S/ 5.00» con espacio que no se parte, como la tarjeta del efectivo de
   al lado. Ahora la fila usa `solesCentimos` (`lib/flujo-caja-reglas.ts`): «−S/ 5.00», «+S/ 1,713.20». Medido después con `textos/medir.js`:
   `montoMal` vacío, y con `tipografia/medir.js`: 0 montos partibles. Va a `/textos`.

## Leves
Ninguna en la tarjeta.

## Decidido a propósito
- La píldora de filtro cambia de color en 160 ms con `ease`, fuera de `--ease-cayla`: es la pieza decidida `filtro` (ADR-0358), no se toca aquí.
- La lista flotante anima su `top` por JavaScript al abrirse (`usePosicionLista`): es la regla de combos (ADR-0209, ADR-0211).
- La lista con el foco no dibuja anillo: la opción activa lleva el hilo de canto de la familia `combo` (ADR-0358, ronda de campos y combos).
- Rellenos de 7 y 11 px en la píldora: medidas de la pieza decidida.

## Sin medir
- `/graficos`: la tarjeta no tiene gráficos.
- Cargando y error: la tarjeta no guarda nada (los estados no aplican).
- 375 px solo para estados, espacio y tipografía: Caja es de escritorio (PL-105).
