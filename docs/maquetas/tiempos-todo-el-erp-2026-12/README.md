# Todo el ERP al mismo ritmo: antes y ahora (2026-12-29)

Se abre `index.html`. Compara las piezas que comparten todas las pantallas, con el CSS de antes y con los cuatro tiempos con nombre (ADR-0784, construido). Datos inventados.

**Cómo se midió:** las rutas estáticas del ERP en `next dev` con la base local, con el código de `main` (`8de7d1284`) y con el nuevo, a 1440 × 900 y las animaciones
encendidas. De cada pantalla, cuánto tarda en quedar quieta su pieza más lenta desde que aparece (espera más duración, `getAnimations()`). No cuentan los
bucles, los destellos de «mira aquí», el loader ni el fondo de la página. 80 pantallas comparables: la mediana baja de 1.350 a 710 ms, y las duraciones
distintas a la vista, de 28 a 18.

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
