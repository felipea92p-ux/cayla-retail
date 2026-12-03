## 🧵 El Taller sin huecos (2026-12-03) — rama `claude/taller-huecos-del-recorrido`, ADR-0732

- [x] **Avíos al habilitar (`20261203212000`):** «Terminé» de Habilitado saca del estante el kit de las prendas habilitadas (por color si el avío
      es de un color); «Deshacer» lo devuelve al lote de donde salió; el cierre completa hasta buenas × consumo.
- [x] **Cobro de lo que pierde la maquila (`20261203213000`):** la vuelta con faltantes, o con segundas sin arreglo, no se guarda sin la decisión
      (dos preguntas aparte). El monto lo congela la base (`fn_valor_material_por_prenda` × prendas) en `produccion_vuelta_cobros` y baja lo
      devengado. Una vuelta anulada suelta su cobro.
- [x] **Vuelven a arreglo:** un segmento más en la vuelta; esas prendas no se anotan, siguen afuera y se pagan una sola vez cuando vuelven buenas.
- [x] **Destino de las segundas (`20261203214000`):** remate, por kilo, donación o destrucción, con su responsable; se deshace. Siguen fuera del stock.
- [x] **Ganancia sin IGV en «Nueva orden»** (misma base que el semáforo y «Cuenta del precio»).
- [x] **«Con el Taller» al lado del costo** (orden y ficha de «Nueva orden»), solo para quien ve Eficiencia. Sin planilla dice qué falta.
- [ ] **Pegar las tres migraciones en producción**, en orden, con el OK de Felipe; antes, leer en producción la definición viva de cada función que
      parchan. Después, `pnpm datos:generar:produccion` y `pnpm datos:comparar` para las dos tablas nuevas.
- [x] **/chaos** sobre la vuelta con cobro y la hoja de segundas (semilla 2093, banco propio): 0 estados imposibles; los de dinero resistieron. Quedan 3 abiertos, abajo.
- [ ] **/focus, /sugerir y /formidable** sobre la vuelta, la hoja de segundas y la tarjeta de costo.
- [ ] **(chaos g2, de este cambio) «De más» sin salida:** si se anula la vuelta después de anotar el destino de su segunda, la página no lee las segundas
  (`app/(app)/produccion/ordenes/[numero]/page.tsx`, `haySegundas` mira solo las fases) y el aviso «Hay 1 anotada de más: deshaz una» no se puede alcanzar.
  Arreglo de una línea en la página; que `anular_vuelta` avise o frene es de la base y lo decide Felipe.
- [ ] **(chaos g2, heredado) Enter en «Nota» guarda la vuelta y su cobro:** `AnotarVueltaModal` está en la deuda de `lib/enter-no-guarda.test.ts`;
  con este PR esa hoja mueve dinero. Arreglo: `enterNoGuarda` en su `<form>` y bajar `PENDIENTES_HOY`.
- [ ] **(chaos g4) Respuesta perdida en la vuelta:** el aviso pide volver a apretar, pero la hoja ya se refrescó y frena el reintento («no hay nada
  afuera»); nunca llega «Ya estaba anotado». La base queda bien.
- [ ] **El dinero de un remate o de la venta por kilo no llega a Finanzas:** hoy solo se anota el destino. Si se cobra, ¿entra como otro ingreso de la sede?
- [ ] **La maquila factura el total sin descontar el cobro:** la fase sale de Por pagar (lo sin papel queda negativo) y la factura queda con su
      saldo entero. Falta decidir cómo llega el cobro al pago del comprobante (Finanzas).
- [ ] **Un cobro mayor que lo que se le debe** deja lo devengado en 0, no en negativo: lo que sobra no queda como saldo a favor de CAYLA.
- [ ] **El valor del material es un promedio por orden, no por color:** en una orden con telas de precios muy distintos, el cobro de un color caro sale corto.
- [ ] **Avíos cobrados antes de coserse:** si Habilitado lo hace un servicio, los avíos siguen saliendo al cerrar; y un kit que se pierde entre
      Habilitado y Costura no tiene dónde anotarse.
- [ ] **Corte parcial:** habilitar menos de lo cortado y volver a habilitar no está probado con avíos de color.
- [ ] **Cuántas fueron a arreglo** solo queda en la nota de la vuelta; si hace falta medirlo por maquila, va a una columna.
- [ ] **Umbrales del semáforo de margen:** ahora que la ganancia es sin IGV, revisar si los cortes (bueno, justo, malo) siguen teniendo sentido.
- [ ] **Meses sin prendas** pesan 0 en la tasa del Taller: un período largo sin producción baja la tasa sin avisar.
- [ ] **Motivos de falla por fase** (hoy son los mismos para Corte y Costura).
- [ ] **«Pasar al stock»** usa un solo costo para todas las tallas y colores; y «Llevar a tiendas» no dice cuánto llegó a cada sede.
- [ ] **«Todo listo para abrir la orden»** aparece aunque falten la tela y la fecha que el Taller usa para planificar.
- [ ] **Ploteo y catálogo:** un modelo con ploteo hecho no queda marcado en el catálogo como «ya tiene molde».
- [ ] **Permisos de anular y revertir:** hoy los tiene cualquiera con el módulo; ¿deberían ser solo del líder, como el cierre?
- [ ] **Plural en la historia de la orden** («1 segundas · 1 faltantes») y el «·» en el nombre de los insumos con color: vienen de antes, no de este PR.
