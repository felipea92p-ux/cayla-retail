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
- [x] **/chaos** sobre la vuelta con cobro y la hoja de segundas (semilla 2093, banco propio): 0 estados imposibles; los de dinero resistieron. Los 3 hallazgos, arreglados el 2026-12-04 con su prueba y re-atacados con la misma semilla (abajo).
- [x] **/focus** en la vuelta y la hoja de segundas (banco propio, teclado real, claro y oscuro a 1440 y claro a 375): la luz espera mientras se
  escribe, Tab sigue el orden de pantalla, el rojo sale solo en el campo que falta, nada salta ni desplaza la hoja y ninguna prueba escribió. Sin cambios.
  Visto de paso: cada opción de `SegmentoDeslizante` es una parada de Tab (pieza compartida). Safari sin probar.
- [x] **/sugerir** en la nota de la hoja de segundas: un ejemplo, ya derivado del destino (`sugerenciaDeNota`). En el navegador sigue al destino, ida y
  vuelta, cambia el ejemplo sin tocar lo escrito y cabe a 375 px (el más largo, 244 de 299 px). Sin cambios ni textos nuevos que vetar.
- [x] **tema:auditar** de la orden, la vuelta, la vuelta con cobro y la hoja de segundas, a 1440 y a 375: 0 fallas solo en oscuro. Dos escenarios
  nuevos en `tema/escenarios/registro.mjs` (`produccion.orden-vuelta-cobro`, `produccion.orden-segundas`). Lo heredado del claro es el botón principal
  (el auditor no lee su degradado) y tres etiquetas en 4,5 justo.
- [x] **/formidable** sobre la vuelta, la hoja de segundas y la tarjeta de costo (`docs/formidable/produccion-orden-vuelta-segundas-costo.md`): tres ciegos
  con Opus (Sonnet 5.5 los frenó el filtro de la API) y un escéptico. Leyes: vuelta 7,0, segundas 7,6, costo 5,7; oficio 9 en las tres.
- [ ] **(formidable, grave, de este PR) La fila del servicio dice «al volver» de un servicio que sí volvió** cuando lo cobrado iguala o pasa lo que se le
  debe: `hayVuelta` exige `devengado > 0` (`lib/orden-pagina-reglas.ts:1296`) y la base lo deja en 0. Va en el cambio 1 de /formidable; espera a Felipe.
- [ ] **(formidable) Los 3 cambios propuestos, esperan el OK de Felipe:** 1) la fila del servicio dice la verdad del cobro («7 × S/ 6.50, menos S/ 1.25 que
  se le cobró») y lo cobrado de más se ve; 2) la Historia cuenta el destino de las segundas y dice bien «1 segunda, 1 faltante»; 3) «Faltaron» pasa a
  «No volvieron», ahora que se cobra. Más la lista aparte del informe («Quedan 1 de 1», «Falta la planilla» sin «?», «la tela y los avíos» sin tela).
- [x] **(chaos g2, de este cambio) «De más» sin salida:** si se anula la vuelta después de anotar el destino de su segunda, la página no lee las segundas
  (`app/(app)/produccion/ordenes/[numero]/page.tsx`, `haySegundas` mira solo las fases) y el aviso «Hay 1 anotada de más: deshaz una» no se puede alcanzar.
  Arreglado: la página pide las segundas si la orden ya empezó (`hayQueLeerSegundas`). Re-atacado: el botón sale y la hoja dice «Hay 1 anotada de más».
- [ ] **(de Felipe) ¿`anular_vuelta` avisa o frena si sus segundas ya tienen destino?** Hoy el destino queda «de más» y la hoja pide deshacerlo; frenarlo es de la base.
- [x] **(chaos g2, heredado) Enter en «Nota» guarda la vuelta y su cobro:** `AnotarVueltaModal` está en la deuda de `lib/enter-no-guarda.test.ts`;
  con este PR esa hoja mueve dinero. Arreglado: `enterNoGuarda` en su `<form>` y `PENDIENTES_HOY` de 120 a 119. Re-atacado: ninguna llamada a la base.
- [x] **(chaos g4) Respuesta perdida en la vuelta:** el aviso pide volver a apretar, pero la hoja ya se refrescó y frena el reintento («no hay nada
  afuera»); nunca llega «Ya estaba anotado». La base queda bien. Arreglado: mientras lo escrito no cambie, la hoja mira la orden como estaba al mandar
  (`vistaDelEnvio`, `lib/intento-reglas.ts`). Re-atacado: 2 llamadas, 1 vuelta, 1 cobro y la base contesta «repetido».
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
