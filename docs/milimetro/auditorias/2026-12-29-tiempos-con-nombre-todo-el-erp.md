# Auditoría al milímetro — todo el ERP: los cuatro tiempos con nombre · 2026-12-29 · rama `claude/tiempos-con-nombre-todo-el-erp`

Medido: 80 pantallas en `next dev` con la base local, en Chromium a 1440 × 900 claro, antes y después. Medidor de movimiento (`getAnimations()`).
Resumen: 0 graves · 0 medias · 2 decididos a propósito.

**Qué cambió:** solo duraciones y esperas (ADR-0784). Ni medidas, ni letra, ni color, ni textos, ni qué hace un botón.

| Módulo | Pantallas | Antes | Ahora |
|---|---|---|---|
| Compras | 17 | 1.350 ms | 660 ms |
| Finanzas | 15 | 1.420 ms | 740 ms |
| Inventario | 9 | 1.350 ms | 710 ms |
| Producción | 9 | 1.420 ms | 740 ms |
| Clientes | 4 | 1.350 ms | 615 ms |
| Gestión | 4 | 1.350 ms | 710 ms |
| Tienda web | 4 | 1.420 ms | 740 ms |
| Caja | 2 | 1.350 ms | 710 ms |
| Comercial | 2 | 1.385 ms | 670 ms |
| Configuración | 1 | 1.350 ms | 1.070 ms |
| Recibir | 1 | 1.350 ms | 690 ms |
| Otras | 12 | 1.350 ms | 600 ms |

| Qué | Medida |
|---|---|
| Mediana de todas | 1.350 → 710 ms |
| Duraciones distintas a la vista | 28 → 18 |
| Tiempos sueltos fuera de las excepciones | 0 (`pnpm --filter web tema:tiempos`) |
| Pantallas más lentas que antes | ninguna |
| Errores o desbordes nuevos | ninguno |

## Decidido a propósito
- Siguen por encima de 1,2 s, porque son coreografías aprobadas: el Inicio del Admin (Observatorio, ADR-0322), Campañas (Insignias, ADR-0481), Finanzas ▸ Dinero (El telar, ADR-0493), Traslados (ADR-0355), Tienda web ▸ Vitrina (ADR-0430).
- El despliegue de un grupo del menú lateral conserva sus 460 ms: Felipe lo pidió más pausado.

## Sin medir
- Lo que pasa al tocar (abrir, guardar, quitar) se revisó en el código y en las piezas compartidas, no pantalla por pantalla.
- Modo oscuro y Safari: las duraciones son las mismas, y ningún color ni medida cambió.
- Vender, sus reportes y comprobantes, y otras rutas de las 123 no respondieron a tiempo en las dos versiones (la máquina quedó sin memoria). Tampoco las que
  llevan un id en la dirección. A todas las cubre la prueba del CSS, no esta medida.
- **Vender, Cambios y Devoluciones a 375 px (PL-105): pendiente.** Se necesita la base local, que se apagó antes de esa prueba.
