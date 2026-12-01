# Revisión legal del Libro de Reclamaciones de la tienda online — 2026-12-01

Rama `claude/libro-reclamaciones-legal-f98b90`. Sigue a `docs/legal/2026-11-18-revision-legal-tienda.md` (que no pudo leer los Anexos
literales) y al ADR-0679. **Esta revisión no es asesoría legal ni reemplaza la firma de un abogado colegiado:** compara el libro construido
contra el texto oficial, punto por punto, para que el abogado llegue con el trabajo hecho.

## Fuentes leídas en texto oficial (2026-12-01)

| Norma | Dónde se leyó |
|---|---|
| Anexo I (formato de la hoja), aprobado por el DS 101-2022-PCM | PDF firmado por el Indecopi: <https://cdn.www.gob.pe/uploads/document/file/3510113/Anexo%20I%20DS%20N%20101-2022-PCM_.pdf.pdf> |
| DS 101-2022-PCM (arts. 3.4, 6, 6-A.2.b, 6-B) | El Peruano: <https://busquedas.elperuano.pe/api/visor_html/2095978-1> |
| DS 006-2014-PCM (arts. 3.6, 4, 4-A, 4-B, 5, 9, 12; Anexos II y III) | PDF de El Peruano: <https://busquedas.elperuano.pe/api/archivo/file/76XwPeM7aGkBrTBq1Ua9Yr/*/1041477-1.pdf> |
| DS 058-2017-PCM (arts. 6-A, 13) | Facsímil de El Peruano en FAOLEX: <https://faolex.fao.org/docs/pdf/per173073.pdf> (no en el sitio de El Peruano) |
| Ley 32495 (arts. 150 y 151 del Código) | El Peruano: <https://busquedas.elperuano.pe/api/visor_html/2457203-1> |
| Proyecto de cambio del reglamento (RM 244-2026-PCM) | El Peruano: <https://busquedas.elperuano.pe/api/visor_html/2536260-1>; proyecto en gob.pe. **Sigue sin aprobarse al 2026-12-01.** |

No se leyó un texto único ordenado (SPIJ no se consultó): el vigente se armó juntando los cuatro decretos.

## Veredicto

**El libro de la tienda online cumple lo que exige el reglamento vigente**, con los cambios de esta rama. Quedan tres cosas fuera del
código (abajo, «Lo que queda»).

## Punto por punto

| # | Lo que exige la norma | Cómo está | |
|---|---|---|---|
| 1 | Libro virtual de la plataforma de comercio electrónico (Código, art. 150, Ley 32495) | `/libro-de-reclamaciones`, sin cuenta ni compra | ✅ |
| 2 | Enlace permanente, visible y accesible (art. 151); el libro «alojado en la página de inicio» (art. 4-B) y un aviso con el rótulo «Libro de Reclamaciones» y el dibujo del libro, legible en la portada (art. 9, Anexo III) | En el pie de toda página, portada incluida, con el ícono del libro y su nombre | ✅ |
| 3 | Denominación, razón social, RUC y dirección del establecimiento por defecto (art. 5) | Copiados en cada hoja el día que se guarda | ✅ |
| 4 | Numeración correlativa y código del libro (art. 5) | `000001-2026`, sin saltos; código `LR-WEB-01` | ✅ |
| 5 | Fecha; en el virtual, fecha y hora (arts. 5 y 4-B) | Fecha y hora de Lima | ✅ |
| 6 | Datos del consumidor: nombre, domicilio, documento, teléfono, correo (art. 5) | Se piden todos; **teléfono y domicilio, opcionales** desde esta rama (ver 13) | ✅ |
| 7 | Si es menor: nombre, domicilio, teléfono y correo de un padre o representante (art. 5) | Se piden todos, más su documento | ✅ |
| 8 | Producto o servicio, monto reclamado, descripción (Anexo I, sección 2) | Igual; el monto es opcional (no todo reclamo es por un monto) | ✅ |
| 9 | Reclamo o queja, detalle y pedido (Anexo I, sección 3) | Igual, con lo que significa cada uno al lado | ✅ |
| 10 | Firma del consumidor solo en el libro físico (art. 5) | La casilla «Declaro que lo que escribí en esta hoja es correcto» | ✅ |
| 11 | Leyendas del formato, literales (Anexo I) | **Corregidas en esta rama:** las definiciones de reclamo y queja, «INDECOPI» y «el cual es improrrogable» van palabra por palabra en la hoja y en el correo | ✅ |
| 12 | Rótulos de las secciones (Anexo I) | **Corregidos:** «1. Identificación del consumidor reclamante», «3. Detalle de la reclamación y pedido del consumidor», «Fecha de comunicación de la respuesta» | ✅ |
| 13 | La hoja se tiene por no presentada solo si faltan nombre, DNI, domicilio **o** correo, fecha o detalle (art. 5) | Antes la tienda frenaba sin teléfono y sin domicilio. **Felipe eligió volverlos opcionales** (migración `20261201163000`); el correo sigue obligatorio | ✅ |
| 14 | Imprimir la hoja y enviarla sola al correo, con fecha y hora (art. 4-B) | Constancia para imprimir o guardar en PDF; copia al correo al instante y, si falla, cada 5 minutos | ✅ |
| 15 | Responder por escrito en 15 días hábiles improrrogables, reclamo o queja (arts. 6 y 6-B) | El ERP muestra cuándo vence; la respuesta se escribe una vez y sale por correo | ✅ |
| 16 | La respuesta dice las acciones adoptadas y, si no se acepta lo pedido, por qué (art. 6; Indecopi) | **Corregido:** la ayuda del campo dice «Di qué hace CAYLA y, si no le das lo que pide, por qué» | ✅ |
| 17 | Una queja que es un reclamo se tramita como reclamo (art. 6) | Es criterio de quien responde: el plazo es el mismo | ✅ |
| 18 | No condicionar la atención a un pago (art. 6) | No se pide nada | ✅ |
| 19 | Conservar hojas y constancia de respuesta como mínimo 2 años (art. 12) | Ninguna hoja se borra ni se corrige | ✅ |
| 20 | Libro físico de respaldo en los locales, para cuando el virtual no esté disponible (art. 4-A) | Los mensajes de error ahora mandan al libro de cualquiera de las tiendas (antes, al WhatsApp) | ✅ con una nota (ver «Lo que queda») |
| 21 | Ayudar al consumidor a ingresar bien su reclamo (art. 4) | Cada campo dice qué falta y qué sigue | ✅ |
| 22 | SIREC: solo desde 3 000 UIT de ingresos al año | CAYLA casi seguro está por debajo | ✅ (Felipe lo confirma con las ventas de 2025) |
| 23 | Datos personales: informar el uso (Ley 29733) | **Corregido:** «los guardamos como mínimo 2 años» (antes «2 años», y la base no borra) | ✅ |

## Decisiones de Felipe (2026-12-01)

- **Teléfono y domicilio, opcionales.** Ganas: nadie se queda sin reclamar por no querer dar su dirección. Pagas: algunas hojas
  llegarán sin cómo llamar al cliente (queda el correo, que es por donde va la respuesta).
- **La terminal de ventas sigue con el módulo.** Quien tiene el módulo ve todas las hojas (con DNI y domicilio) y puede responder; el
  combo «Responsable» deja quién fue. Si más adelante pasa a otro rol, se cambia en Roles y accesos, sin código.

## Lo que queda

1. **La firma del abogado** sobre esta revisión y la del 2026-11-18.
2. **Pegar `20261201163000` en producción** (con el OK de Felipe) y refrescar el diccionario (`pnpm datos:generar:produccion`).
3. **El libro de respaldo de la web.** Si una hoja de la tienda online se escribe en el libro de papel de una tienda porque la web no
   funcionaba, el art. 4-A pide pasarla al libro virtual en un día, con su número. Hoy el ERP no tiene cómo registrar esa hoja a mano.
   Mientras sea raro, basta con que la tienda la trate como una hoja de su propio libro de papel; si pasa seguido, es una obra aparte.
4. **Los avisos A4 del Anexo II en cada tienda** (fuera del sistema): el texto literal está en la revisión del agente que leyó el
   DS 006-2014; la frase dice «físico o virtual» según el libro de cada local.
5. **Si se aprueba el proyecto de la RM 244-2026-PCM**: pediría adjuntar archivos (fotos, PDF) a la hoja, el enlace en cada canal
   digital (Instagram, WhatsApp) y avisar antes de enviar si faltan nombre, DNI, correo o detalle (la hoja ya lo hace).

## Cómo se probó

- `pnpm pruebas:libro-reclamaciones`: 52/52 en una base local propia con todas las migraciones (la nueva T6b: sin teléfono ni domicilio
  se guarda, con los dos en null; P1: las seis partes se pegan dos veces).
- Tienda: 1304 pruebas; la del correo exige las leyendas literales y los rótulos del formato.
- En el navegador, contra esa base: una hoja completa (constancia, copia al correo, respuesta escrita en la base, vuelta del cron
  `/api/libro-copias` que mandó la respuesta, respuesta en la constancia) y una hoja sin teléfono ni domicilio.
