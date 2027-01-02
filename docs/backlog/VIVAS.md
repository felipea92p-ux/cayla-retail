# Lo que está vivo (30 como mucho)

Revisado el 2026-12-30. **Si una tarea no está aquí, es historia:** se busca, no se hace. Había 4 475 tareas abiertas en 989 archivos y ya no servían
para decidir: 481 eran «pegar» o «fusionar» algo que ya pasó, 473 «probar» algo ya hecho y 1 220 esperaban una decisión.
Nada se borró: siguen en su archivo.

**Cómo se usa.** Entra una, sale otra. Se saca al terminarla (se marca en su archivo de origen) o cuando deja de importar. Una nueva entra solo si le
gana a alguna de estas, en este orden: plata, stock o SUNAT; seguridad; lo que frena a quien vende, recibe o cierra; lentitud medida.
«S/M/L» es el tamaño. El candado es `scripts/docs/entradas-por-archivo.test.mjs`.

## Decide o hace Felipe

- [ ] **Cuadrar el piso de las tiendas.** 707 prendas vendidas siguen sin decir cuál era (336 en TRU, 358 en AQP, 13 en LIM) y solo hay un cuadre, del 13 de noviembre. Mientras tanto, Existencias, Frescura y el plan de compra leen un stock que no es. ([origen](2026-10-12-color-suggestions-inventory-838587.md))
- [ ] **Lima registra unas 15 ventas por semana.** ¿Es lo que vende, o se vende sin anotar? Cambia lo que recomiendan los motores.
- [ ] **Encender el cupo de las lecturas pesadas** (ADR-0786): la migración ya está en producción, apagada; se enciende después de publicar la web. Hasta entonces, Finanzas en una sola pestaña y fuera del horario de tienda. ([origen](2026-12-30-consultas-eficientes.md))
- [ ] **Primera copia de las fotos y primer ensayo con un respaldo real.** ([origen](2026-12-29-recuperacion-y-copia-de-fotos.md))
- [ ] **El aviso de que el sistema se cayó:** el monitor externo y la llave `SUPABASE_LLAVE_METRICAS`. ([origen](2026-12-29-system-stack-architecture-2ebd65.md))
- [ ] **Cinco ventas vigentes con su boleta anulada:** confirmar con cada tienda si la venta existió. ([origen](2026-11-04-ventas-finanzas-discrepancies-d46ce2.md))
- [ ] **Con el contador, un solo día:** cerrar el primer mes (ninguno se cerró todavía), el anticipo B005-273 que nunca salió, la bolsa de obsequio, y cómo se corrige un comprobante rechazado. ([origen](2026-10-22-decisiones-contables-cierre-octubre.md))
- [ ] **El costo con IGV de octubre** sigue sin corregir (cero correcciones anotadas): la ganancia de ese mes sale menor. ([origen](2026-11-06-excluir-igv-compras-66846a.md))
- [ ] **¿Una devolución necesita que la apruebe un líder?** Hoy sí, y Felipe pidió que no. ([origen](2026-10-26-ai-user-task-guidance-4864e6.md))
- [ ] **¿Un 3×2 admite además un descuento a mano?** Hoy sí, y puede quedar bajo el costo. **¿Un apartado vencido se puede entregar?** (auditoría del 2026-12-29)
- [ ] **Prendas en consignación (BHKM):** ya se etiquetan; falta venderlas y liquidarle a su dueña. L, con el contador. ([origen](2026-12-21-cayla-consignment-labeling-36db4c.md))
- [ ] **Recuperar los hallazgos de seguridad** que quedaron solo en los chats del 13 y el 27 de octubre. ([origen](2026-10-13-chaos-skill-all-screens-5c56e1.md))

## Plata, stock y SUNAT

- [ ] Apartados: tocar «Mínimo» o «Todo» sin elegir medio anota el adelanto como Yape; si fue efectivo, la caja no cuadra. S. ([origen](2026-11-28-apartados-minima-apartar.md))
- [ ] Traslado nuevo conserva las prendas al cambiar de tienda: puede salir stock de la equivocada. S. ([origen](2026-10-11-devoluciones-de-su-sede.md))
- [ ] «Por depositar» espera de más en un cambio con tarjeta o QR donde una prenda resta. S. ([origen](2026-12-22-wonderful-goodall-o5nzvc.md))
- [ ] El reporte por proveedor resta dos veces el cupón del Club. S. ([origen](2026-11-14-insignias-mockup-config-5e09e9.md))
- [ ] Las cajas de monto borran el signo: «-5» se guarda como 5 sin avisar. S. ([origen](2026-11-03-competent-neumann-f1afef.md))
- [ ] Vender deja cobrar una boleta de más de S/ 700 sin documento; Cambios y Apartados ya lo frenan. Hoy no hay ningún caso. S. ([origen](2026-09-30-flujo-de-negocio-skill.md))
- [ ] Corregir el costo de una compra que ya salió no llega al envío, y el stock entra con el costo viejo. M. ([origen](2026-11-15-ccr-8ecfebc4-a2iqsd.md))
- [ ] Mercadería ya ingresada de un envío compartido se puede recibir otra vez. M. ([origen](2026-12-14-confident-ellis-926881.md))
- [ ] Dos personas contando el mismo traslado a la vez se pisan: gana la última. M. ([origen](2026-11-11-quizzical-sanderson-0e3403.md))
- [ ] Una prenda sobrante de un traslado puede entrar dos veces si antes la cuenta un conteo. M. ([origen](2026-10-14-traslado-sobrante-5c56e1.md))
- [ ] Un comprobante rechazado por SUNAT no tiene salida, y traba la devolución de esa venta. Hoy no hay ninguno. M. ([origen](2026-10-12-lote-c-devoluciones-sunat.md))
- [ ] En producción nadie comprueba solo que los asientos cuadren. M. ([origen](2026-12-30-controles-que-prueban.md))
- [ ] El gasto rápido de caja desde S/ 100 sale sin revisión del líder, que ya se había decidido. M. ([origen](2026-10-16-finanzas-auditoria-arreglos.md))

## Lo que frena o confunde a diario

- [ ] Finanzas rearma el libro diario entre 2 y 5 veces por pantalla: que lea la foto también del mes en curso (etapa 2). L. ([origen](2026-12-30-consultas-eficientes.md))
- [ ] Con el ERP en dos pestañas de la caja, la de atrás puede tomar la boleta y dejarla sin imprimir. S. ([origen](2026-12-21-estacion-etiquetas-pestana-visible.md))
- [ ] Catálogo no muestra una campaña de una sola tienda: dice otro precio que la caja. S. ([origen](2026-10-23-campaigns-by-location-feab19.md))
- [ ] Afinar dos permisos de lectura, en Apartados y en el Club. S. ([origen](2026-11-03-modest-spence-e16da9.md))
