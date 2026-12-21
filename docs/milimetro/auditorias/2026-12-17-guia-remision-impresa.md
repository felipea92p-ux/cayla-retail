# Auditoría al milímetro — La guía de remisión impresa por el ERP (A4, con el QR de SUNAT) · 2026-12-17 · rama `claude/guia-remision-auto-o-moto`

Medido: el PDF que sale de «Imprimir la guía» (`/inventario/traslados/guias/[id]/imprimir`), generado con el motor de impresión de Chrome
(Playwright, `emulateMedia print` + `pdf` con la página `a4` de `globals.css`), leído con PDFKit y con el detector de QR de macOS. Y la
pantalla, observada a 1280 px. Base local y Lucode falso, cuya constancia de una guía aceptada trae el QR con la forma de la de SUNAT.
Resumen: 0 graves · 0 medias · 1 leve abierta; 2 leves corregidas en el camino.

![La guía impresa, A4](capturas/2026-12-17-guia-impresa-a4.png)

## Piezas (el árbol de `/milimetro`)
- Es **papel**, como `BoletaA4` y la guía de la caja (`HojaGuia`): `.papel-fijo`, tinta sobre blanco, letra en puntos y medidas en milímetros
  (`app/estilos/guia-remision-impresa.css`). Nada de vidrio. Los colores son tokens (`--color-tinta-fija`, `--color-vidrio`): ningún archivo
  entra a la lista de colores fijos.
- El botón es `<BotonImprimir>` («Imprimir la guía», `title` con lo del PDF: la familia `accion.imprimir`).
- El QR es `QRCodeSVG` de `qrcode.react`, como la boleta, a 30 mm.
- Se imprime por la raíz pegada a `<body>` (`#guia-remision-print`) y la página nombrada `a4`, como la boleta. El PDF se llama como la guía
  (`useTituloDeImpresion`).

## Medido
- **Una sola hoja A4**, sin nada del ERP alrededor (`display:none` a todo lo demás).
- **El QR codifica la dirección de SUNAT** que trae la constancia (`…/gre/comprobantes/descargaqr?hashqr=…`), leída por el detector de QR del
  sistema operativo. Sin ella, el enlace de Lucode y un aviso en la pantalla.
- **El nombre del archivo**: «Guia-de-remision-T001-7013».

## Graves
Ninguna.

## Medias
Ninguna.

## Leves
1. La razón social del transportista (larga, en mayúsculas como la registra SUNAT) ocupa dos líneas en su celda. Se lee entera. `[Práctica]`

Corregidas:
1. «Remitente y destinatario» se partía en dos líneas: la columna de rótulos pasó a 42 mm.
2. Los márgenes propios de cada párrafo no se aplicaban (el reset `.gri p` les ganaba) y el aviso de prueba quedaba pegado a la caja del RUC:
   el reset va con `:where`, sin peso.

## No medido
Los medidores de las siete skills no se corrieron sobre el papel (no es interfaz: es impresión). La impresión real en una impresora de la
tienda queda para Felipe.
