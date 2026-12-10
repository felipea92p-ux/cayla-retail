# Auditoría al milímetro — lo que cambiaron las actividades 8 y 9 (Balance por sede, tarjeta del mes, «¿Y si…?», hoja «Precio sugerido», Producción ▸ Ventas) · 2026-12-10 · `claude/business-units-empresa-40d327` (00692a514)

Medido: 1440×900 claro (quieto y vivo), 375×812 claro con dedo y 1440 oscuro. Servidor: http://localhost:3010 contra la base privada 55977 con datos
inventados (Taller con 3 órdenes y una entrega a Trujillo de S/ 336). Medidores de `/milimetro`, `/espacio`, `/tipografia`, `/color`, `/movimiento`,
`/textos` y `/graficos`, cada uno sobre la pieza auditada (`window.__milimetro.raiz`).
Resumen: 0 graves · 1 media · 1 leve · 5 heredadas (no son de esta rama) · 6 decididos a propósito

| Pantalla | Graves | Medias | Leves | Heredadas |
|---|---|---|---|---|
| Estados financieros ▸ Balance, «Lo que es de cada sede» y la vista del Taller | 0 | 0 | 1 | 1 |
| Finanzas ▸ Resumen, tarjeta «Diciembre va así» del Taller | 0 | 0 | 0 | 1 |
| Flujo ▸ «¿Y si…?» y Plata | 0 | 0 | 0 | 1 |
| Producción ▸ Órdenes, hoja «Precio sugerido» | 0 | 1 | 0 | 2 |
| Producción ▸ Ventas | 0 | 0 | 0 | 0 |

## Graves

Ninguna. En las cinco pantallas, ningún texto falla el contraste en claro ni en oscuro. No hay blancos de menos de 24 px, ni de menos de 44 con dedo
en Ventas y en la hoja. Tampoco hay foco sin anillo ni tapado, ni un botón que confirma apagado por lo que falta.

## Medias

1. **La hoja «Precio sugerido»: con el margen mal escrito, el campo dice su error y la guía lo sigue marcando con «Sigue».** Además, el pie repite
   la misma frase. Con margen 100 y Tab, el campo dice su error en rojo con su ícono, con `aria-invalid` y el error unido al campo: eso está bien.
   Pero el bloque conserva el hilo y la palabra «Sigue», y el `<PieGuia conFrase>` repite «El margen va de 0 a menos de 100.» bajo «Sigue: Margen».
   La guía de foco pide que, cuando un campo dice su error, la guía se quite.
   - Dónde: `apps/web/components/orden-pagina/PrecioSugeridoTaller.tsx:160-177`. El error va por `tono`/`pie` del `<CampoTexto>` con
     `useValidarAlSalir`, fuera del canal de la guía (`guia.marcarError` / `errorDe`).
   - El mismo patrón ya está en Gastos (`components/finanzas/gastos/HojaRegistrarGasto.tsx:385`): es de la pieza, no de esta hoja.
   - Regla: ADR-0284 punto 1, sin prueba que lo vea. Va a `/focus`.

## Leves

1. **Balance ▸ «Lo que es de cada sede»: la nota al pie tiene unos 155 caracteres por línea a 1440 px, cuando la medida pide 80 o menos.**
   La 8a le sumó una frase sobre el Taller.
   - Dónde: `apps/web/components/finanzas/BalancePanel.tsx:477`. La nota es `fin-pie` del kit de Finanzas y ya iba a lo ancho de la tabla.
   - Regla: medida de lectura `[Evidencia]`, en `/tipografia`. Con un `max-w-prose` en la nota bastaría, si Finanzas lo quiere.

## Heredado (no es de esta rama; existe igual en `main`)

- **Balance a 375 px:** la tabla de sedes pasa a tarjetas, pero sus celdas de la derecha se salen 78 px. Se ve «CAJÓN Y CAJ…» y hay que deslizar de
  lado dentro de la tarjeta. Es el corte de celular de `fin-tabla` del kit de Finanzas (`BalancePanel.tsx:414`); las columnas son las de `main`.
  Una tabla de datos queda fuera de WCAG 1.4.10, así que es media heredada. Va a `/multi-view-responsive`.
- **Resumen ▸ tarjeta del mes:** «Ver lo que vendió cada tienda» (`.mes-a-abre`, `app/estilos/finanzas-bolsillos.css:648`) mide 68×32 con dedo.
  Lo que se toca con el dedo pide 44 px (ADR-0611, mejora 5).
- **«¿Y si…?»:**
  - «Volver a como está» queda apagado sin motivo a la vista hasta que algo se mueve.
  - `/textos` lo marca cortado a 1440 px.
- **Hoja «Precio sugerido», piezas compartidas:**
  - El `<ComboResponsable>` dice «Admin · queda a tu nombre», con «·» (`components/ComboResponsable.tsx:127`), contra ADR-0716 «Separar sin punto».
  - El aro del botón que confirma de la guía (`hilo-aro`) dura 1000 ms, más que los 500 ms de ADR-0136; habría que mirar si está en
    `movimiento-excepciones.md`.
- **Mientras guarda,** «Cancelar» sigue activo y la hoja no se bloquea. Lo encontró y lo reporta el `/chaos` del mismo día
  (`.chaos/informes/precio-del-taller-2026-12-10.md`, hallazgo 3). Aquí no se duplica.

## Estados de la hoja «Precio sugerido»

| Estado | Qué se ve | Nota |
|---|---|---|
| default | dos `<CampoTexto>` en su caja con su pie a 13 px, `<ComboResponsable compacto>`, «Todo listo para guardar.», Cancelar y Guardar en `pie-acciones` + `pie-hoja-fijo` | 448 px en escritorio; hoja del celular a 375 px, nada se sale, botones de 44 px |
| focus-visible | anillo en botones; halo en los campos (a ojo) | 2 controles medidos, 0 sin anillo ni tapados |
| error | al salir del campo, en rojo con su ícono, `aria-invalid`, unido al control, lo escrito se conserva | ver la media 1: la guía no se retira |
| loading | «Guardando…» con su señal (`data-senal`), `aria-busy`, sin cambiar de ancho (121 px), campos apagados | medido con la llamada retenida en el navegador: no llegó a la base (55977 sin cambios) |
| disabled | nada se apaga por lo que falta: `<Boton confirma={guia}>` | ADR-0611, mejora 4 |
| quieto / vivo | quieto: nada se mueve; vivo: la cascada de `<Modal>`, 22 animaciones, 0 bucles, todo quieto a los 1400 ms | — |
| selected, read-only, vacío | no aplica: no hay nada que elegir ni que solo se lea; si la lectura falla, la hoja lo dice sin cifras | el caso de falla lo cubrió `/chaos` |

## Decidido a propósito

- «1,8 % al mes» con coma decimal: es la regla de Reportes (`apps/web/lib/balance-reglas.ts:364`).
- Los espaciados fuera de escala de `fin-tabla` y `fin-superficie` (9 y 11 px) son del kit de Finanzas (ADR-0195).
- En Ventas, la flecha del mes siguiente queda apagada en el mes de hoy: así es `<SelectorMes>`.
- El pie de `<Campo>` a 13 px es la pieza decidida.
- «GuardarGuardando…» no es una espera escrita a mano: `<Boton cargando textoCargando>` guarda las dos palabras para no cambiar de ancho.
- La tarjeta «Rinde» del Taller con `valor={null}` dice «—» y «debe más de lo que tiene»; el «Sin dato» es solo para el lector (`TarjetaCifra`).

## Sin medir

- «¿Y si…?» con datos: la base local no tiene resultados de noviembre (todo da S/ 0). No se vio que, si una tienda vende más, le pase su parte al
  Taller. Plata no cambió de cara en la 8c, solo su cálculo.
- Ventas con devoluciones y con varias tiendas: la base solo tiene una entrega a Trujillo.
- Ventas a 375 px: medida por el DOM, sin captura (la emulación del panel se borró antes de capturar).
- El halo de los campos de la hoja con teclado (2 «a ojo») y Escape con la lista del combo abierta (hay una sola persona en la base).
