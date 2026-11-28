## 🧺 Compras por bolsa (2026-11-28, ADR-0721) — paso 1 construido, migraciones en producción, web sin publicar; rama `claude/simplificar-compras-6b111f`

### Hecho

- [x] Diagnóstico en producción (solo lectura): registro tardío, recepciones sin aviso, uniones a mano y «Mandar a la tienda» pendiente.
- [x] Maqueta aprobada: `docs/maquetas/compras-por-bolsa-2026-11/` (celular de Compras y Recibir sobre capturas reales).
- [x] Dos rondas de prueba ciega con compradora y colaboradora simuladas; lo que trabó quedó corregido.

### Sin hacer (dicho sin adornos)

- [x] **Paso 1, apunte y fardos** (4 commits): «Apuntar una bolsa» con su guía, reparto entre tiendas, «Mandar a la tienda» con las bolsas,
  y la fila del fardo en Recibir con sus bolsas. Pruebas de base `pruebas:compras-por-bolsa-apuntar` (10) y `-mandar` (5).
- [x] Cómo se guarda la bolsa: tabla propia `compra_bolsas` colgada del papel (las órdenes esperan una línea por prenda).
- [x] **Pegar en producción** `20261128171000`, `20261128172000` y `20261128173000` (2026-11-28, Felipe: «Tú pégalas»), en orden y con
  sus huellas comprobadas.
- [ ] **Refrescar la foto del diccionario** (`pnpm datos:refrescar`, `docs/datos/generado/COMO-REFRESCAR.md`): la foto es del 2026-11-24 y
  tampoco tiene lo de otros PR (`datos:comparar` avisa de 3 funciones que sí están en producción). Su consulta pesa ~105 KB: va por el SQL Editor.
- [x] **`/milimetro auditar /compras/mi-plata/bolsa`** (`docs/milimetro/auditorias/2026-11-28-compras-por-bolsa.md`: 0 graves) y **`/chaos`**
  de «Apuntar una bolsa» y «Mandar a la tienda» (semilla 721, `docs/chaos/README.md`: 0 estados imposibles).
- [x] **Caos g4:** dos guardados en el mismo instante (mismo sticker o mismo id) recibían el error crudo de Postgres; `apuntar_bolsas` atrapa
  `unique_violation` y responde como el camino en orden. Prueba: `BASE_DESECHABLE=1 pnpm pruebas:compras-por-bolsa-concurrencia` (fuera del CI).
- [x] **Caos g2 (dinero):** una bolsa con prendas podía costar S/ 0 en el reparto. Felipe: «S/ 0 no»; se rechaza en la pantalla, la función y la tabla.
- [ ] **Paso 2, Recibir:** la franja de bolsas en el contador y lo contado ligado a su bolsa y su proveedor (hoy el fardo se cuenta como «sin aviso»).
- [ ] **Paso 3, costo y cierre:** «Costo de una, según el ticket» con «Ver el ticket», y el cierre por bolsa con lo que falta a «Nos debe».
- [ ] **Probar con personas reales:** una compradora en Gamarra y una colaboradora de TRU (ADR-0350, `/formidable`).
- [ ] **Arranque:** solo en TRU; stickers numerados comprados y pegándose antes de activar la franja; «Sin aviso» intacto.
- [ ] «Apunte de compras» (`/compras/mi-plata/compra`, `RegistrarCompra.tsx`) sigue en el código sin entrada en la mesa: borrarlo cuando el paso 1
  esté en producción y no queden compras a medio anotar.
- [ ] Visto de paso, en la pantalla de hoy: en el contador de un envío, «Contando» se monta encima de «Salió» en la barra de pasos.
