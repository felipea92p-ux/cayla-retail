# Imprimir sin diálogo — boletas, tickets, etiquetas y rótulos

Para qué sirve: que lo que el ERP manda a imprimir salga **directo a su impresora, sin el cuadro de impresión
del navegador**. Es un ajuste **de cada computadora**, no del sistema: se hace una vez por equipo.
Contexto: ADR-0114 (comprobante térmico), ADR-0180 y ADR-0366 (Brother), ADR-0304 (ayudante de la Mac), ADR-0750 (ayudante de Windows).
La guía visual paso a paso para la tienda es el artefacto «Imprimir sin diálogo» (se le pasó a Felipe el 2026-11-16).

## La regla que manda (verificada el 2026-11-16)

Chrome tiene un modo sin diálogo (`--kiosk-printing`). En ese modo imprime en **la última impresora que se usó en ese
perfil de Chrome**, con el papel, los márgenes y la escala que se usaron esa vez, **no** en la impresora predeterminada
del sistema. Lo dice el código de Chrome: `selectInitialDestination_` (`print_preview/data/destination_store.ts`) elige
la impresora reciente antes que la del sistema, y el modo sin diálogo imprime con esa misma elección (`app.ts`,
`isInKioskAutoPrintMode_`); los ajustes que recuerda están en `STICKY_SETTING_NAMES` (`data/model.ts`). Solo la política
`PrintPreviewUseSystemDefaultPrinter` lo cambia a la del sistema. Se probó en la Mac de desarrollo con un perfil aparte
cuya última «impresora» era Guardar como PDF: el ticket salió solo, sin diálogo, a 80 × 120 mm exactos.

Por eso: **una ventana de Chrome sin diálogo = una impresora.** Cada impresora tiene su propio perfil
(`--user-data-dir`), que se «calibra» una vez imprimiendo con el diálogo. Y el perfil propio evita la otra trampa: si
ya hay un Chrome abierto con ese perfil, abrirlo de nuevo con `--kiosk-printing` no aplica la opción.

| Qué se imprime | Impresora | Sin diálogo con |
|---|---|---|
| Boleta o ticket al vender, reimprimir el ticket, ticket de cambio, de apartado | Térmica de 80 mm (Epson TM-T20III) | Mac: el **ayudante** (v3), desde el Chrome de siempre · Windows: Chrome con `--kiosk-printing` |
| Etiquetas de precio, rótulos de anaquel, etiquetas al recibir mercadería | Brother QL-1110NWB | Mac: el **ayudante** (ADR-0304), desde el Chrome de siempre · Windows: el **ayudante** (ADR-0750), desde el Chrome de siempre; sin él, Chrome con `--kiosk-printing` |
| Hojas A4: boleta o factura A4, proforma, guía de traslado, cartel del club, ingresos, plan de compra | La de oficina o PDF | **Chrome normal, con diálogo** (a propósito) |

Una hoja A4 mandada desde un Chrome sin cuadro saldría en su impresora: en esa computadora las hojas A4 van por Microsoft Edge.

**Cada computadora tiene UNA impresora (Felipe, 2026-11-16: «las computadoras estarán fijas»).** Por eso, desde el 2026-11-16, nadie
abre un ícono aparte: en Windows el Chrome de siempre lleva `--kiosk-printing` (su última impresora es la única que tiene), y en la Mac
el ayudante imprime etiquetas y boletas sin cuadro, desde el Chrome de siempre. La guía visual de Trujillo es el artefacto «Impresión en
Trujillo». Los íconos «CAYLA Caja» / «CAYLA Etiquetas» de abajo quedan solo para una computadora Windows con dos impresoras.

## Windows con una sola impresora (lo de Trujillo)

**Etiquetas y rótulos: el ayudante (ADR-0750). Es lo recomendado en la computadora del almacén.** Una vez por computadora:

1. La Brother con su papel en el driver: 62 mm, Longitud **40.1**, corte cada 1 (guía de impresión del ERP, pestaña Windows, pasos 1 y 2).
2. Inicio → escribir «PowerShell» → abrir (no hace falta como administrador). Pegar y presionar Enter:
   ```
   irm https://cayla-retail.vercel.app/windows-etiquetas/instalar.ps1 | iex
   ```
   Queda en `%LOCALAPPDATA%\CAYLA\ayudante\`, con el acceso «CAYLA ayudante de etiquetas» en la carpeta Inicio: arranca solo al iniciar
   sesión. Pegar la línea otra vez lo actualiza.
3. Etiqueta de prueba, sin el ERP, en la misma ventana de PowerShell:
   ```
   powershell -NoProfile -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\CAYLA\ayudante\servidor.ps1" -Prueba
   ```
   Si sale larga o no sale, lo dice `ayudante.log`, en esa carpeta.
4. En el ERP de esa computadora, abrir (o recargar) **Etiquetas de precio** una vez: es la pantalla que descubre al ayudante, y desde
   ahí todo el ERP de ese Chrome le pregunta. Chrome pide el **acceso a la red local**: elegir **Permitir**.

Con el ayudante ya no hace falta `?ventana=etiquetas` ni `--kiosk-printing` para las etiquetas: imprime sin cuadro desde cualquier
pestaña del ERP, aunque no se vea o esté minimizada. Las boletas siguen como abajo. Para quitarlo, en PowerShell:
`& ([scriptblock]::Create((irm https://cayla-retail.vercel.app/windows-etiquetas/instalar.ps1))) quitar`.

**Boletas (y etiquetas en una computadora sin el ayudante): Chrome con `--kiosk-printing`.**

1. Calibrar con el cuadro, una vez: en el Chrome de siempre, abrir la pantalla de esa impresora con su marca
   (`/etiquetas-de-precio?ventana=etiquetas` o `/vender?ventana=caja`), imprimir una vez eligiendo la impresora, su papel,
   márgenes **Ninguno** y escala **100**.
2. Chrome ▸ Configuración ▸ Sistema: apagar «Seguir ejecutando aplicaciones en segundo plano al cerrar Google Chrome» (si
   queda abierto atrás, la opción del ícono no se aplica). ⋮ → Salir.
3. Barra de tareas: clic derecho en Chrome → clic derecho en «Google Chrome» → Propiedades → al final de **Destino**,
   ` --kiosk-printing`. Lo mismo en el ícono del escritorio, si hay.
4. Las hojas A4 de esa computadora, por Microsoft Edge (el ERP frena la hoja en Chrome y lo dice).
5. Recalibrar: ⋮ → Salir, ⊞+R → `chrome` (abre sin la opción), imprimir con el cuadro, ⋮ → Salir.

## Windows con dos impresoras (un ícono por impresora)

1. Drivers instalados: la térmica con papel **80 mm (rollo)**, márgenes 0, escala 100 %; la Brother con papel **62 mm**,
   longitud **40.1** y corte cada 1 (la guía de impresión del ERP, en Etiquetas de precio).
2. Accesos directos (clic derecho en el escritorio → Nuevo → Acceso directo), cada uno con su carpeta de perfil:
   ```
   "C:\Program Files\Google\Chrome\Application\chrome.exe" --user-data-dir="C:\CAYLA\chrome-caja" --no-first-run https://cayla-retail.vercel.app/vender?ventana=caja
   "C:\Program Files\Google\Chrome\Application\chrome.exe" --user-data-dir="C:\CAYLA\chrome-caja" --no-first-run --kiosk-printing https://cayla-retail.vercel.app/vender?ventana=caja
   "C:\Program Files\Google\Chrome\Application\chrome.exe" --user-data-dir="C:\CAYLA\chrome-etiquetas" --no-first-run https://cayla-retail.vercel.app/etiquetas-de-precio?ventana=etiquetas
   "C:\Program Files\Google\Chrome\Application\chrome.exe" --user-data-dir="C:\CAYLA\chrome-etiquetas" --no-first-run --kiosk-printing https://cayla-retail.vercel.app/etiquetas-de-precio?ventana=etiquetas
   ```
   Nombres: «Calibrar caja», «CAYLA Caja», «Calibrar etiquetas», «CAYLA Etiquetas».
3. **Calibrar:** abre «Calibrar caja», entra al ERP, reimprime un ticket (Historial → una venta → Imprimir ticket) y en
   el diálogo elige la térmica, papel 80 mm, márgenes **Ninguno**, escala **100**. Cierra esa ventana (⋮ → Salir). Lo
   mismo con «Calibrar etiquetas»: una etiqueta a la Brother, 62 mm, márgenes Ninguno, escala personalizada 100.
4. Desde ese día se abre **«CAYLA Caja»** para vender y **«CAYLA Etiquetas»** para etiquetas y rótulos.
5. Prueba: en cada una, imprimir no abre ningún cuadro y sale en su impresora.

## Mac (una vez por computadora)

1. La impresora agregada en Ajustes del Sistema → Impresoras y escáneres (la Brother, la ticketera o las dos).
2. El ayudante: `curl -fsSL https://cayla-retail.vercel.app/mac-etiquetas/instalar.sh | sh` en Terminal (si ya estaba,
   se pega igual: se actualiza). Al terminar dice qué impresora encontró. Funciona desde el Chrome de siempre:
   - **Etiquetas y rótulos** a la Brother, a 62 × 40,1 mm (ADR-0304).
   - **Boletas y tickets** a la ticketera (desde la versión 3, ADR-0670 act. 2026-11-16): la web mide la boleta, la manda
     con `?tipo=ticket&largo=<mm>` y el ayudante la imprime con `media=Custom.80x<largo>mm`, corte al final. No hay que
     calibrar nada. Si el ayudante no contesta, la boleta sale por el cuadro de siempre y un aviso dice por qué.
3. Ya no hace falta lo que sigue (queda por si una Mac no puede tener el ayudante). **Boletas:** dos apps con el Editor de Scripts (Archivo → Exportar… → Formato: Aplicación):
   ```
   do shell script "open -na \"Google Chrome\" --args --user-data-dir=\"$HOME/CAYLA/chrome-caja\" --no-first-run \"https://cayla-retail.vercel.app/vender?ventana=caja\""
   do shell script "open -na \"Google Chrome\" --args --user-data-dir=\"$HOME/CAYLA/chrome-caja\" --no-first-run --kiosk-printing \"https://cayla-retail.vercel.app/vender?ventana=caja\""
   ```
   «Calibrar caja» y «CAYLA Caja». Comprobado: la línea compila y arma la orden correcta.
4. **Calibrar** como en Windows con «Calibrar caja» (térmica, papel de 80 mm, márgenes Ninguno, escala 100) y salir con
   Cmd+Q. Desde ese día se abre «CAYLA Caja».

## Imprimir solo al cobrar (sin el segundo toque)

Desde el 2026-11-25 viene **encendido en todo computador** (apagado en celulares y tablets): confirmar el cobro imprime la boleta y
Vender vuelve solo a una venta nueva, sin la hoja «Venta registrada». Un aviso dice el número, el vuelto y **«Reimprimir»**. La hoja
solo aparece si la boleta no salió, si la venta quedó sin conexión o sin comprobante, si se manda a la caja o si hay un WhatsApp que
enviarle al cliente; en ella sigue el interruptor **«Imprimir solo al cobrar»** para apagarlo en ese equipo (ADR-0670, act. 2026-11-25).
Donde la boleta todavía abre el cuadro (Windows sin `--kiosk-printing`, Mac sin el ayudante), el cuadro se abre solo en cada venta:
configura la impresión directa de arriba. Para llegar a los interruptores de la hoja en una computadora (este y los de la caja, abajo):
cobra una venta en la que el cliente dejó su celular, y la hoja se abre para ofrecer el WhatsApp.

## La ventana sabe qué es (ADR-0670)

El `?ventana=caja` o `?ventana=etiquetas` del ícono marca esa ventana. Desde ahí, lo que no va a su impresora no se imprime y un aviso
dice dónde abrirlo: en «CAYLA Caja», una hoja A4 (y en Windows, una etiqueta); en «CAYLA Etiquetas», un ticket o una hoja A4. Para quitar
la marca de una ventana: abrir cualquier pantalla con `?ventana=normal`.

## Vender en el piso: la boleta sale en la caja (ADR-0670)

Desde el 2026-11-24 no hay que encender nada: los dos interruptores vienen **encendidos de fábrica** donde les toca (Felipe: «debe estar
marcado por defecto e imprimir de manera automática»). Lo que alguien apagó a mano en un equipo sigue apagado.

- **En el celular o la tablet del piso:** «Imprimir en la caja» ya viene marcado en «Venta registrada». Al cobrar, la boleta se manda
  sola a la cola de la caja y la hoja dice «En la cola de la caja» → «Impresa en la caja». Cuando el piso tenga su impresora, se apaga
  en ese equipo. En una computadora (con mouse) viene apagado: imprime donde cobra.
- **En la caja** (la Mac con el ayudante y la ticketera, o la ventana «CAYLA Caja» en Windows): «Imprimir lo que se vende en el piso» y
  «Avisar con voz» ya vienen encendidos. Abajo al centro aparece «Caja imprime el piso» y cuántas faltan. Si la caja estaba apagada, al
  volver imprime lo pedido en las últimas 12 horas, en orden. Si no aparece esa insignia: o alguien la apagó en «Venta registrada» (se
  vuelve a encender ahí), o la Mac no tiene el ayudante con la ticketera (la estación solo trabaja donde se imprime sin cuadro).
- Necesita la migración `20261116204000_cola_de_impresion.sql` en producción.

## Etiquetas y rótulos desde el celular: salen en el almacén (ADR-0670, act. 2026-12-21)

El celular no imprime en la Brother (su Bluetooth es solo de las apps de Brother). En el celular, Etiquetas de precio, la hoja «Ya están
en el stock» de Recibir y Rótulos dicen **«Imprimir N en el almacén»**: la tanda va a la cola de la sede y la computadora del almacén la
imprime sola. El celular dice «N en la cola del almacén» → «N impresas en el almacén».

- **En la computadora del almacén (Windows): el ayudante** (arriba, ADR-0750). Después de instalarlo, se abre Etiquetas de precio una
  vez (paso 4 de arriba) y no hay que marcar nada más: con el ERP abierto en cualquier pestaña, aunque no se vea o esté minimizada, la
  estación se enciende sola y abajo al centro aparece «Imprime las etiquetas del piso» (o cuántas tandas faltan). En una pestaña de
  atrás, Chrome revisa más lento: la tanda puede tardar hasta 1 min. Esa computadora no se suspende.
- **En una Mac con la Brother:** el ayudante (ADR-0304); no hay que marcar nada.
- Si el almacén estuvo apagado, al volver imprime lo pedido en las últimas 24 horas, en orden.
- **Windows sin el ayudante:** el Chrome de siempre con `--kiosk-printing` y calibrado con la Brother (arriba), y el ERP abierto **una
  vez** con `/etiquetas-de-precio?ventana=etiquetas`. Así imprime solo la pestaña del ERP que se ve: con la ventana minimizada o el ERP
  atrás de otra pestaña, lo pedido espera en la cola y sale apenas se vuelve a ver.
- Necesita la migración `20261221215000_cola_de_etiquetas.sql` en producción.

## Cosas a saber

- Sale el cuadro de impresión: esa ventana no se abrió con el acceso «CAYLA …» (había otra ventana de ese perfil
  abierta antes). Cierra todas las de ese perfil y ábrelo desde el acceso.
- Sale en la otra impresora: la pantalla está en la ventana que no le toca, o hay que calibrar de nuevo.
- Para cambiar de impresora o de papel: abre «Calibrar …», imprime una vez con el diálogo y vuelve a «CAYLA …».
- Cada perfil pide entrar al ERP una vez (es como otro navegador).
- Si la térmica se atasca o se acaba el rollo: **«Imprimir otra vez»** o reimprime desde «Ventas de hoy».
- Sin nada de esto, todo funciona igual, con el cuadro de impresión de siempre.
- Los datos fiscales que salen impresos viven en `apps/web/lib/emisor.ts`.
