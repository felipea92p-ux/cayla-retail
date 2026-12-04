# Costeo del Taller: minuto estándar, costo minuto, referencias de mercado en Perú y «hacer o comprar»

> **Corrección del 2026-12-03 (Felipe):** la premisa de esta investigación decía que el Taller no fija el precio, no elige qué fabricar, no compra la tela ni define su plantilla. Es al revés: **el Taller fija el precio de sus prendas (que pasa a ser el costo de la tienda al registrarse en Recibir mercadería), elige qué fabricar según tendencias y demanda, compra su tela, avíos e insumos y define su plantilla.** Lo que aquí se concluya sobre la base contraria no vale; el informe en `reports/` ya está corregido.


Notas de investigación (3-dic-2026). Fuentes marcadas: **[practicante]** = blog o sitio de la industria, no académico ni oficial; **[anécdota]** = una sola fuente informal (TikTok, aviso, comentario); **[solo resumen]** = se leyó el fragmento del buscador o del repositorio, no el documento completo. Toda cifra de precio lleva fecha y fuente; si no la tiene, va a «Vacíos».

---

## 1. Minuto estándar (SAM / SMV): cómo se obtiene y rangos típicos

### Takeaway
El SAM (Standard Allowed Minutes, «minuto estándar» o SMV) es el tiempo que una operaria calificada tarda en hacer la prenda a ritmo normal, **más 12–20 % de holguras** (necesidades personales, fatiga, demoras de máquina). Se obtiene por cronometraje con valoración del ritmo, por tablas de tiempos predeterminados (GSD es la más usada en confección) o por registro digital de producción. Rangos indicativos de práctica: blusa de mujer 15–22 min, vestido básico 18–30, pantalón básico 14–20; una blusa de tejido plano con cuello, puños y botones cae en la parte alta o por encima.

### Cited Findings
- Cronometraje: se mide a una operaria estable, de experiencia media, ~10 ciclos (mínimo 5; 15–20 si la operación es compleja), se descarta el primer ciclo, se promedia y se aplica valoración del ritmo y holguras — [Scan ERP, S. Rijal, 29-mar-2026, **practicante**](https://scanerp.pro/blog/sam-smv-calculation-garment-industry.html)
- Holguras: personal 5 % + fatiga 5 % + demora de máquina 5 % = 15 % estándar; las fábricas usan 12–20 % según condiciones (más fatiga en piso caluroso) — [Scan ERP, 2026, **practicante**](https://scanerp.pro/blog/sam-smv-calculation-garment-industry.html)
- Registro digital: marcas de tiempo por escaneo de QR en producción dan cientos de datos; el sistema promedia y descarta atípicos — [Scan ERP, 2026, **practicante**](https://scanerp.pro/blog/sam-smv-calculation-garment-industry.html)
- Tiempos predeterminados (GSD): hay tesis que fijan costos estándar de confección «a través del sistema GSD» con estudio de tiempos y movimientos — [TecNM, tesis Corona Maqueda, **solo resumen**](https://rinacional.tecnm.mx/bitstream/TecNM/4572/1/TESIS%20G13120286%20CORONA%20MAQUEDA%20EMANUEL.pdf)
- Guía de cálculo del SAM de una prenda (suma de SAM de operaciones) — [Online Clothing Study, **practicante**, no leído completo](https://www.onlineclothingstudy.com/2011/02/how-to-calculate-sam-of-garment.html)
- Rangos típicos de SAM (minutos), «solo indicativos»: blusa de mujer 15–22; pantalón básico 14–20; vestido básico 18–30; camisa formal de hombre 20–28; jean 5 bolsillos 18–28; casaca/blazer 35–60; falda 8–14; polo básico 6–10 — [Scan ERP, 2026, **practicante**](https://scanerp.pro/blog/sam-smv-calculation-garment-industry.html)
- «Una blusa básica puede requerir 15–25 minutos de mano de obra por pieza» — [Alibaba Seller Blog, 2026, **practicante/comercial, solo resumen**](https://seller.alibaba.com/blogs/2026/southeast-asia/womens-blouses/moq-6000-lead-time-35-50-days-guide-alibaba-b2b)
- Caso peruano (Arequipa, abrigos): el estándar bajó de 334 a 294 min por abrigo al mejorar métodos; la eficiencia subió de 58,53 % a 70,97 % y el costo bajó S/ 8,22 por abrigo — [UCSM, tesis, **solo resumen**](https://repositorio.ucsm.edu.pe/bitstreams/35580e3c-e3d6-4f14-bae5-6aad44102f0f/download)

### Inferences
- El SAM no es una propiedad de la «categoría» sino del **modelo**: dos blusas de CAYLA (una de chalís sin cierre y otra de popelina con cuello camisero, pinzas y 8 ojales) pueden diferir 2×. Por eso el SAM debe vivir por modelo (o por ficha técnica de operaciones), no por categoría.
- Para un taller pequeño sin ingeniero de métodos, la ruta práctica es: (a) partir del rango de referencia, (b) cronometrar las 3–5 operaciones más largas de cada modelo nuevo durante la primera orden, (c) corregir con lo que el ERP registre (prendas entregadas ÷ horas trabajadas). El registro real del ERP converge al SAM verdadero con 2–3 órdenes del mismo modelo.
- Coherencia obligatoria: si en el denominador del costo minuto entran la cortadora y la planchadora, el SAM de la prenda debe incluir corte, habilitado, acabado y planchado, no solo costura.

### Gaps
- No encontré fuentes que documenten que Audaces o Gerber estimen minutos de costura; según lo que pude ver, esas herramientas CAD se usan para patronaje y tendido (consumo de tela), y el estimador de minutos predeterminados de la industria es GSD. No verificado con fuente primaria.
- No hallé una tabla publicada de SAM para prendas de mujer **medida en Perú**; los rangos citados vienen de práctica asiática.

---

## 2. Costo minuto: fórmula, eficiencia, tiempo ocioso y ausentismo

### Takeaway
Costo minuto = (planilla del taller con cargas sociales + gastos del taller del periodo) ÷ (minutos disponibles de las operarias directas × eficiencia). Costo de mano de obra + gastos por prenda = SAM × costo minuto. La eficiencia (minutos estándar producidos ÷ minutos trabajados) es la variable que más mueve el resultado: referencias de práctica sitúan una línea «típica» en 50–65 %; tesis peruanas reportan líneas de 55–60 % antes de mejoras.

### Cited Findings
- Costo de fabricación (CMT) = costo por minuto × SAM de la prenda; ejemplo: NPR 3,50 × 8,5 min = NPR 29,75 por pieza — [Scan ERP, 2026, **practicante**](https://scanerp.pro/blog/sam-smv-calculation-garment-industry.html)
- Eficiencia de operaria = minutos ganados ÷ minutos trabajados × 100, con minutos ganados = piezas terminadas × SAM de la operación; eficiencia de línea = SAM total producido ÷ minutos disponibles × 100 — [Scan ERP, 2026, **practicante**](https://scanerp.pro/blog/sam-smv-calculation-garment-industry.html)
- Eficiencia de línea «típica» 50–65 %; su ejemplo de capacidad usa 55 % — [Scan ERP, 2026, **practicante**](https://scanerp.pro/blog/sam-smv-calculation-garment-industry.html)
- Tesis peruanas: una línea de confección subió de 55,53 % a 86,26 % de eficiencia tras mejoras — [UPC, tesis de Ingeniería Industrial, **solo resumen; atribución al PDF enlazado no confirmada**](https://repositorioacademico.upc.edu.pe/bitstream/handle/10757/625747/rojas_vc.pdf); una planta reporta eficiencia promedio de 60 % en maquinaria — [UPAO, tesis, **solo resumen**](https://repositorio.upao.edu.pe/backend/api/core/bitstreams/6ec4bb1a-ebba-4b8e-8776-f6b86a5a7ad4/content); abrigos en Arequipa: 58,53 % → 70,97 % — [UCSM, **solo resumen**](https://repositorio.ucsm.edu.pe/bitstreams/35580e3c-e3d6-4f14-bae5-6aad44102f0f/download)
- Valor peruano publicado de costo minuto: una tesis de la Universidad de Lima (trabajo de suficiencia, 2021) usa un costo por minuto de confección de **USD 0,1254** en un modelo para reducir prendas reprocesadas por defectos de costura — [Ulima, **solo resumen**; el PDF devolvió 404 al abrirlo](https://repositorio.ulima.edu.pe/bitstream/handle/20.500.12724/24240/T018_71962815_T.pdf)
- La tesis colombiana de Uniminuto calcula el «valor minuto» a partir de la liquidación de nómina — [Uniminuto, 2010, **solo resumen**](https://repository.uniminuto.edu/jspui/bitstream/10656/2528/1/TCP_BeltranLunaMariaSonia_2010.pdf); ESPOL controla la eficiencia comparando minutos promedio estándar vs reales — [ESPOL, **solo resumen**](https://dspace.espol.edu.ec/bitstream/123456789/36421/1/T-91684.pdf)
- Tesis peruanas de costeo en confección: sistema de costos por órdenes específicas para MYPE de confección — [UPeU, 2021, **solo resumen**](https://repositorio.upeu.edu.pe/bitstreams/9c22fed5-ce41-461c-8f37-8f3783838db0/download); relación entre sistema de costos y productividad con indicadores de eficiencia de máquinas y costo hora-hombre — [UPN, 2017, **solo resumen**](https://repositorio.upn.edu.pe/backend/api/core/bitstreams/241920e9-f22b-4822-8fc5-9125e5affd73/content)
- **Tiempo ocioso (norma contable peruana, NIC 2 párr. 13):** los costos indirectos fijos se distribuyen sobre la **capacidad normal** de producción (promedio esperado de varios periodos); el importe por unidad **no sube** por baja producción ni por capacidad ociosa, y lo no distribuido se reconoce como gasto del periodo — [IFRS, NIC 2 en español, 2025](https://www.ifrs.org/content/dam/ifrs/publications/html-standards/spanish/2025/issued/ias2.html); [MEF Perú, NIC 2 BV2024](https://mef.gob.pe/contenidos/conta_publ/con_nor_co/niif/NIC_2_BV2024_IRACH.pdf)

### Inferences
- Fórmula operativa (derivada de las definiciones anteriores):
  - Minutos disponibles = integrantes directos × minutos pagados × factor de presencia (descuenta vacaciones, faltas, permisos).
  - Minutos estándar producibles = minutos disponibles × eficiencia **normal**.
  - Costo minuto estándar = costo total del periodo ÷ minutos estándar producibles.
  - Costo de transformación por prenda = SAM × costo minuto estándar.
- **Cómo tratar el ocio y el ausentismo** (la decisión que más afecta a CAYLA):
  - El ausentismo **previsible** (vacaciones, promedio de faltas) va dentro del factor de presencia: encarece el minuto, y es correcto porque es costo normal de tener el taller.
  - El ocio por **falta de órdenes** NO debe cargarse a la prenda: se calcula el costo minuto con la eficiencia/capacidad normal y la diferencia entre el costo del mes y lo absorbido por las prendas entregadas se muestra aparte como «costo de capacidad ociosa». Es exactamente lo que pide la NIC 2 párr. 13 y evita el círculo vicioso de «pocas órdenes → prenda más cara → se manda afuera → menos órdenes».
  - El ocio por **mala eficiencia** (reprocesos, esperas de material, cuellos de botella) sí es del taller: se ve como eficiencia real < eficiencia normal y es el indicador a gestionar.
- Con 16–160 prendas por orden y cambios frecuentes de modelo, la eficiencia real de CAYLA probablemente estará en la parte baja (curva de aprendizaje en cada modelo nuevo); conviene fijar una eficiencia normal conservadora (40–50 %) y revisarla trimestralmente con datos del ERP.

### Gaps
- No encontré un estudio de la OIT/ILO con eficiencias medidas de talleres pequeños en Perú o Latinoamérica; las cifras de eficiencia son de práctica (Scan ERP) y de tesis peruanas leídas solo en resumen.
- No pude abrir la tesis de Ulima para ver qué incluye su USD 0,1254/min (si es solo mano de obra o incluye gastos, y a qué eficiencia).

---

## 3. Cómo cotiza un fabricante a una marca (FOB / paquete completo vs CMT / maquila) y peso de la mano de obra

### Takeaway
Hay dos modos: **paquete completo (FOB/full package)**, donde el fabricante compra tela y avíos y vende la prenda terminada (materiales + CM + gastos + margen), y **CMT/CM o maquila**, donde la marca entrega la tela (y a veces los avíos) y paga solo corte-confección-acabado por prenda. En una estructura de referencia, el CM (mano de obra + gastos de fábrica) es ~24 % del precio FOB; la tela pesa más (~43 %).

### Cited Findings
- Ejemplo de costeo de un polo con precio FOB ≈ USD 6,50: tela ≈ 2,82; avíos ≈ 1,00; CM ≈ 1,56; empaque ≈ 0,03; utilidad ≈ 1,08 (20 %) → tela ~43 %, avíos ~15 %, CM ~24 %, utilidad ~17 % — [CBI (Ministerio de Asuntos Exteriores de Países Bajos), apéndice de costeo](https://cbi.eu/sites/default/files/inline-files/APPENDIX%20-how%20to%20calculate%20the%20cost-price%20for%20an%20apparel%20item.pdf); [CBI, guía](https://www.cbi.eu/market-information/apparel/how-calculate-cost-price-apparel-item)
- El precio FOB es en promedio 12,5–25 % del precio de venta al público — [CBI](https://www.cbi.eu/market-information/apparel/how-calculate-cost-price-apparel-item)
- En la cadena de Camboya, la mano de obra directa de costura es el mayor costo, ~39 % del costo CMTT (corte, confección, avíos, comercio y transporte) — [USAID, Cambodia Garment Value Chain, 2008](https://webarchive.library.unt.edu/web/20081108221658/http:/www.usaid.gov/kh/documents/Cambodia_ValueChain_Garment_Industry_2008.pdf)
- Estructura de costo de maquila: tela + avíos + merma + tarifa de corte + tarifa de confección por prenda — [SACS Cloud, calculadora de maquila, **practicante**](https://www.sacscloud.com/herramientas/costo-de-maquila)
- Taller de Gamarra (corte y confección a pedido): mínimo 150 unidades por modelo, máximo 3 tallas y colores; el servicio **no incluye telas ni avíos** — [ficha de Talleres Textiles Reyes en fabricantes.gamarra.com.pe, **solo resumen**; hoy redirige a otra página](https://fabricantes.gamarra.com.pe/fabricante/corte-y-confeccion-a-pedido-talleres-textiles-reyes/)
- Otro taller (uniformes) trabaja desde 12 unidades, con precio por prenda que baja con la cantidad — [Basaltex, **solo resumen**](https://www.basaltexpublicidad.com/)

### Inferences
- Para CAYLA, el comparable correcto del Taller es la **maquila (CMT con tela de CAYLA)**, no el precio de una prenda terminada de Gamarra: el Taller no compra tela; la compara CAYLA y ya está en el costo de la prenda.
- Los mínimos de maquila (150 por modelo, 3 tallas/colores en un caso) chocan con órdenes de 16–160 prendas: parte de las órdenes de CAYLA no son «comprables» afuera al precio de lista, o lo son con recargo por lote corto.

### Gaps
- Sin cifra publicada del peso de la mano de obra en prendas de mujer hechas en Perú; el 24 % es un ejemplo de CBI para un polo, no un promedio sectorial.

---

## 4. Referencias peruanas: maquila, precios por mayor en Gamarra, RMV, sueldo de costurera y cargas sociales

### Takeaway
No existe una tarifa pública y fechada de «servicio de confección» por blusa, vestido o pantalón en Gamarra para 2024–2026: los talleres cotizan caso a caso. Sí hay precios por mayor de prendas terminadas (blusas desde ~S/ 16–25), sueldos de costurera en avisos (S/ 1,130–1,800/mes con RMV de S/ 1,130) y una RMV nueva de **S/ 1,230 desde el 1-oct-2026**. El costo de planilla formal sobre el sueldo bruto es +37–44 % en régimen general y ~+22 % en pequeña empresa REMYPE. Gamarra está hoy en remate con precios cerca del costo, lo que hace engañosa la comparación con precios de diciembre 2026.

### Cited Findings
**Remuneración mínima y cargas**
- DS N.° 015-2026-TR (publicado 28-sep-2026): la RMV pasa de S/ 1,130 a **S/ 1,230 desde el 1-oct-2026**; un segundo tramo hasta S/ 1,300 requiere otro decreto en el primer semestre de 2027 — [El Peruano, 1-oct-2026](https://elperuano.pe/noticia/305879-desde-hoy-rige-la-nueva-rmv-sueldo-minimo-sube-a-s-1230-y-cambia-otros-conceptos-laborales); [El Peruano, dos tramos](https://elperuano.pe/noticia/305663-gobierno-oficializa-incremento-de-la-remuneracion-minima-vital-a-s-1300-en-dos-tramos); [texto del DS (LP Derecho)](https://img.lpderecho.pe/wp-content/uploads/2026/09/DS-015-2026-TR-LPDerecho.pdf)
- Gratificaciones de julio y diciembre: un sueldo íntegro más 9 % (bonificación extraordinaria equivalente al aporte a EsSalud) — [Andina](https://andina.pe/agencia/noticia-gratificacion-empleados-recibiran-sueldo-integro-mas-9-si-estan-afiliados-a-essalud-1052539.aspx)
- EsSalud: aporte del empleador de 9 % del sueldo; CTS ≈ 8,33 % mensual; sobrecosto total en régimen general ≈ 37–44 % sobre el básico; REMYPE pequeña empresa ≈ 22 %, microempresa ≈ 9 % — [Hace Cuentas, calculadora, **terceros**](https://hacecuentas.com/pe/calculadora-costo-laboral-total-empleador-peru); [Trámites Perú, calculadora, **terceros**](https://tramitesperu.com/calculadoras/costo-laboral/)
- La OCDE estima que bonos obligatorios, CTS y participación en utilidades elevan el costo de contratar formalmente a un trabajador de sueldo mínimo en régimen general a ~150 % del sueldo base (incluye más conceptos que el 37–44 %) — [OCDE, Tax Policy Reviews: Peru 2026](https://www.oecd.org/en/publications/oecd-tax-policy-reviews-peru-2026_47e6c63e-en/full-report/payroll-taxes-and-mandatory-benefits_807a2e05.html)

**Sueldo de costurera en Lima (avisos de empleo, foto de 2025–2026)**
- Avisos en Lima: empresa textil S/ 1,130–1,800/mes; taller S/ 1,200–1,400/mes; esquemas mixtos de sueldo S/ 1,200 + destajo; un aviso en Ate ofrece S/ 600 semanales con destajo; un aviso en Los Olivos paga por prenda con equivalente S/ 1,200–2,000/mes — [Computrabajo](https://pe.computrabajo.com/trabajo-de-costurera-en-lima); [Indeed Lima](https://pe.indeed.com/q-costurero-l-lima,-lima-empleos.html); [Indeed Los Olivos](https://pe.indeed.com/q-costurera-l-los-olivos,-lima-empleos.html); [Mitula, destajo](https://empleo.mitula.pe/empleo/costureros-destajo-lima) — **avisos puntuales, cambian a diario**
- Informalidad: en Gamarra el destajo es la modalidad principal y se reporta un ingreso de hasta S/ 20 al día; la fuente son testimonios de extrabajadores y un reportaje de La República — [El Popular, 5-may-2023, **denuncia no auditada**](https://elpopular.pe/actualidad/noticias-peru/2023/05/05/prendas-tenidas-esclavitud-extrabajadores-gamarra-denuncian-varias-empresas-explotan-sus-empleados-205080)
- Escala: ~7,000 talleres y más de 80,000 trabajadores en Gamarra, mayoría a destajo (cita el libro «Gamarra Invisible», 2014) — [Crapsforyou, 2020, **blog secundario**](https://www.crapsforyou.com/2020/04/28/trabajadores-textiles-en-gamarra/)

**Precios de prenda terminada en Gamarra**
- 3-ene-2025: blusas y tops «desde S/ 25» en promedio; vestidos de temporada S/ 45–120; shorts y polos básicos desde S/ 10; no dice si es por mayor o por menor y no atribuye las cifras — [Infobae](https://www.infobae.com/peru/2025/01/03/gamarra-oferta-prendas-de-verano-2025-desde-los-s-10-y-para-ninos-a-partir-de-s-6/)
- Blusas por mayor desde S/ 16–17 por pieza (Galería Santa Lucía, desde 2 unidades), blusa suplex por mayor S/ 16 — [TikTok, publicaciones de vendedores, **anécdota, sin fecha clara**](https://www.tiktok.com/discover/blusas-de-damas-gamarra)
- Por mayor (sin fecha visible en la página): vestidos de gala desde S/ 52 (Santa Lucía); prendas en rib S/ 38–40; casacas de cuerina desde S/ 36; jeans desde S/ 30 — [América TV, nota de C. Asian Medina](https://www.americatv.com.pe/noticias/util-e-interesante/galerias-gamarra-ropa-mujer-bonita-y-barata-precios-mayor-n459072)
- 3-dic-2026: Gamarra adelanta remates; algunas prendas desde S/ 5 y otras «cercanas al costo de producción»; precio por mayor desde 2–3 prendas y de distribuidor desde media docena; se vendió menos del 20 % de lo producido para invierno; ventas 2025 ≈ S/ 5,000 millones (60 % de prepandemia, +5 % vs 2024); pérdidas acumuladas ≈ S/ 1,000 millones a agosto 2026 (Susana Saldaña, Asociación Empresarial Gamarra Perú) — [Gestión, 3-dic-2026](https://gestion.pe/economia/empresas/gamarra-adelanta-remates-y-recurre-a-algodon-de-estados-unidos-e-india-para-su-produccion-de-verano-noticia/)

**Otras tarifas de servicio**
- Estampado en Gamarra: S/ 5–15 por polo en una fuente, S/ 10–15 (una tinta) y S/ 20–30 (multicolor/sublimación) en otra; ambas parecen de hace más de 3 años — [Estampado Polos Lima, **practicante, antiguo**](https://estampadopoloslima.com/cuanto-cuesta-mandar-a-confeccionar-ropa-en-gamarra/)
- Referencia NO peruana de tarifario por prenda: Argentina 2026 lista una blusa simple a ARS 28,700, advirtiendo que depende de complejidad, terminación y zona — [Córdoba Textil, **practicante, otro país**](https://cordoba-textil.com.ar/tarifario-textil-argentina/)

### Inferences
- **Piso legal de mano de obra formal por minuto estándar** (cálculo propio): RMV S/ 1,230 × 1,40 (cargas régimen general) = S/ 1,722/mes ÷ 12,480 min pagados (48 h × 52 ÷ 12 × 60) = S/ 0,138 por minuto pagado; a 50 % de eficiencia = **S/ 0,276 por minuto estándar**. Una maquila formal que cotice una blusa de 25 min por debajo de ~S/ 7 solo en mano de obra, antes de gastos y margen, o tiene eficiencia muy alta o no paga planilla completa.
- El ingreso informal reportado (hasta S/ 20/día) equivale a ~S/ 0,04 por minuto de jornada: un orden de magnitud por debajo del costo formal. La comparación «Gamarra es más barato» mezcla eficiencia con informalidad laboral; para CAYLA, que tiene planilla formal, la parte de informalidad no es una ventaja que pueda copiar.
- Los precios de diciembre 2026 están deprimidos por remate (Gestión): no sirven como precio de referencia normal para decidir si se fabrica o se compra.
- CM implícito dentro de una blusa por mayor de S/ 16–25 con la estructura de CBI (~24 % de CM) ≈ **S/ 3,8–6,0**; es la escala de una blusa básica de alto volumen, no de un modelo de colección en lote corto.

### Gaps
- **No hallé ninguna tarifa publicada y fechada (2024–2026) de servicio de confección/maquila por blusa, vestido o pantalón en Gamarra o Lima.** Los resultados fueron avisos sin precio, cotizaciones de estampado antiguas o comentarios de 2014. La única forma confiable es pedir 3–5 cotizaciones con ficha técnica fija (tela, operaciones, tallas, cantidad, plazo, quién pone avíos).
- No encontré publicaciones de PRODUCE, ITP/CITEtextil o SNI con costos minuto o tarifas de maquila; si existen, no son indexadas por el buscador.
- Fecha exacta de la nota de América TV y de las publicaciones de TikTok: no visible.

---

## 5. Hacer o comprar con un taller propio: costos relevantes y razones que no son de costo

### Takeaway
La regla contable es comparar el **costo relevante de hacer** (materiales, mano de obra y gastos que desaparecerían si se compra afuera, más el costo de oportunidad de la capacidad) contra el precio de compra. Con sueldos fijos en el corto plazo, la planilla del Taller es **inevitable** mientras no se reduzca personal: mandar afuera una orden cuando el Taller tiene capacidad libre aumenta el costo total de CAYLA aunque la maquila cotice menos que el costo «completo» del Taller.

### Cited Findings
- Costo relevante de hacer = materiales directos + mano de obra directa + gastos variables + gastos fijos evitables + costo de oportunidad; los fijos inevitables (p. ej., depreciación de equipo existente, gastos generales asignados) no son relevantes — [OpenStax, Principles of Managerial Accounting, 10.3](https://openstax.org/books/principles-managerial-accounting/pages/10-3-evaluate-and-determine-whether-to-make-or-buy-a-component)
- La decisión debe considerar, junto con los costos, los factores cualitativos que la afectan — [OpenStax, 10.3](https://openstax.org/books/principles-managerial-accounting/pages/10-3-evaluate-and-determine-whether-to-make-or-buy-a-component)
- El costo fijo por unidad no debe inflarse por capacidad ociosa (NIC 2 párr. 13) — [IFRS, NIC 2](https://www.ifrs.org/content/dam/ifrs/publications/html-standards/spanish/2025/issued/ias2.html)
- Mínimos de maquila de 150 por modelo / 3 tallas en un taller de Gamarra; desde 12 en otro — ver sección 3

### Inferences
- **Dos preguntas distintas, dos costos distintos** (es el error más común al comparar):
  1. *Decisión de corto plazo (¿esta orden va al Taller o a una maquila?)*: si hay capacidad libre, el costo relevante de hacer es solo lo variable (hilo, agujas, energía extra, horas extra si las hay). Se compra afuera solo si el Taller está lleno y la orden no puede esperar, o si la operación no existe adentro (bordado, lavado, ojales en máquina especial: ya es la práctica de CAYLA).
  2. *Decisión estructural (¿el Taller debe existir, crecer o achicarse?)*: aquí sí cuenta el costo completo a capacidad normal (SAM × costo minuto), porque la planilla se vuelve evitable al plazo de una renuncia o un contrato que no se renueva.
- **Comparación justa del Taller contra una cotización externa** (recomendación derivada de las fuentes):
  - Misma especificación: mismo modelo, mismas operaciones incluidas (¿corte? ¿planchado? ¿ojales? ¿embolsado?), misma tela entregada por CAYLA.
  - Mismo lote: cotización para el tamaño real de orden (16–160), no para 500.
  - Costos ocultos de comprar: traslado y control de calidad de la prenda maquilada, merma de tela que la maquila no devuelve, segundas, plazos incumplidos, tiempo de la encargada coordinando.
  - Costo del Taller a capacidad **normal**, con el ocio aparte (sección 2).
- Razones que no son de costo y favorecen el taller propio (inferidas del contexto, sin fuente académica específica en esta búsqueda): lotes cortos y reposiciones rápidas de lo que se vende, exclusividad de diseño (no circula el molde por Gamarra), control de calidad en origen, y aprendizaje del patronaje propio. Las que favorecen comprar: picos de temporada, operaciones que requieren máquina especial, y modelos de alto volumen y baja complejidad donde la escala de Gamarra es imbatible.

### Gaps
- No encontré un estudio específico de «make or buy» en marcas de moda pequeñas latinoamericanas con taller propio; las recomendaciones de comparación justa son inferencia desde contabilidad de gestión general.

---

## 6. Indicadores normales de un taller de confección

### Takeaway
Los indicadores estándar son: eficiencia (minutos estándar producidos ÷ minutos trabajados), prendas por operaria por día, % de defectos o reprocesos (DHU o % de segundas), cumplimiento de fecha de entrega y días de trabajo en proceso. Los dos primeros se derivan del SAM; sin SAM por modelo, ninguno es comparable entre modelos.

### Cited Findings
- Eficiencia de operaria y de línea: fórmulas en sección 2 — [Scan ERP, **practicante**](https://scanerp.pro/blog/sam-smv-calculation-garment-industry.html)
- Reprocesos por defectos de costura como objetivo de mejora con impacto en costo minuto — [Ulima, 2021, **solo resumen**](https://repositorio.ulima.edu.pe/bitstream/handle/20.500.12724/24240/T018_71962815_T.pdf)
- Indicadores de calidad, rendimiento y disponibilidad en líneas de confección de ropa interior en Lima — [PUCP, 2013, **solo resumen**](https://tesis.pucp.edu.pe/repositorio/handle/20.500.12404/23702)
- Eficiencia de máquinas y costo hora-hombre como indicadores en una confeccionista limeña — [UPN, 2017, **solo resumen**](https://repositorio.upn.edu.pe/backend/api/core/bitstreams/241920e9-f22b-4822-8fc5-9125e5affd73/content)

### Inferences
- Prendas por operaria por día = 480 min × eficiencia ÷ SAM. Con blusa de 25 min y 50 % de eficiencia: 9,6 blusas/operaria/día.
- Para CAYLA, el set mínimo con datos que el ERP ya podría registrar: (1) minutos estándar entregados en el mes ÷ minutos disponibles (eficiencia aparente, incluye ocio), (2) la misma razón sobre los días con órdenes (eficiencia real), (3) % de prendas devueltas por tienda o reprocesadas, (4) % de órdenes entregadas en la fecha prometida, (5) días promedio entre corte y entrega.

### Gaps
- No encontré referencias publicadas de valores objetivo de DHU, puntualidad o días de trabajo en proceso para talleres pequeños peruanos.
- Ninguna fuente OIT/ILO localizada en esta búsqueda con métricas de productividad de confección para Perú.

---

## 7. Ejemplo resuelto: una blusa de mujer en el Taller de CAYLA

### Takeaway
Con supuestos razonables (5 integrantes directos y 1 encargada, planilla bruta S/ 10,100, cargas 40 %, gastos S/ 3,300, eficiencia normal 50 %), el costo minuto estándar sale **≈ S/ 0,61** y una blusa de 25 min cuesta **≈ S/ 15,2 de transformación** (sin tela ni avíos). Eso es caro contra una maquila supuesta de S/ 10 y similar al precio por mayor de una blusa básica terminada en Gamarra (S/ 16–25). Pero si el Taller tiene capacidad libre, mandar afuera no ahorra la planilla: la decisión correcta depende de la ocupación, no del costo unitario completo.

### Cited Findings (insumos con fuente)
- SAM de blusa de mujer 15–22 min (indicativo) — [Scan ERP, **practicante**](https://scanerp.pro/blog/sam-smv-calculation-garment-industry.html)
- Eficiencia típica 50–65 % — [Scan ERP, **practicante**](https://scanerp.pro/blog/sam-smv-calculation-garment-industry.html)
- RMV S/ 1,230 desde 1-oct-2026 — [El Peruano](https://elperuano.pe/noticia/305879-desde-hoy-rige-la-nueva-rmv-sueldo-minimo-sube-a-s-1230-y-cambia-otros-conceptos-laborales)
- Sueldos de costurera en avisos S/ 1,130–1,800 — [Computrabajo](https://pe.computrabajo.com/trabajo-de-costurera-en-lima)
- Cargas régimen general 37–44 % — [Hace Cuentas, **terceros**](https://hacecuentas.com/pe/calculadora-costo-laboral-total-empleador-peru)
- Blusa por mayor S/ 16–17 — [TikTok, **anécdota**](https://www.tiktok.com/discover/blusas-de-damas-gamarra); blusas «desde S/ 25» (3-ene-2025) — [Infobae](https://www.infobae.com/peru/2025/01/03/gamarra-oferta-prendas-de-verano-2025-desde-los-s-10-y-para-ninos-a-partir-de-s-6/)
- Capacidad normal y ocio fuera del costo unitario — [NIC 2 párr. 13](https://www.ifrs.org/content/dam/ifrs/publications/html-standards/spanish/2025/issued/ias2.html)

### Inferences (cálculo; TODOS los números marcados SUPUESTO son inventados para ilustrar, no datos de CAYLA)

**Supuestos**
| # | Supuesto | Valor |
|---|---|---|
| S1 | Integrantes directos: 4 costureras + 1 cortadora/habilitadora | 5 |
| S2 | Encargada de taller (indirecta, no entra al denominador) | 1 |
| S3 | Sueldo bruto: costurera S/ 1,500; cortadora S/ 1,600; encargada S/ 2,500 | S/ 10,100/mes |
| S4 | Cargas sociales régimen general (punto medio de 37–44 %) | 40 % |
| S5 | Gastos del taller: espacio S/ 2,000, energía S/ 400, consumibles y mantenimiento S/ 500, depreciación de máquinas S/ 400 | S/ 3,300/mes |
| S6 | Jornada de 48 h/semana → 208 h = 12,480 min pagados por persona al mes | 12,480 |
| S7 | Factor de presencia (vacaciones + faltas promedio) | 92 % |
| S8 | Eficiencia normal | 50 % (sensibilidad 40 % y 65 %) |
| S9 | SAM de la blusa: costura 19 + corte/habilitado 2 + acabado/planchado 4 | 25 min |
| S10 | Cotización de maquila (CM, tela de CAYLA): piso formal S/ 6,90 + 20 % gastos + 15 % margen | S/ 10/blusa |

**Paso 1, costo del periodo:** planilla S/ 10,100 × 1,40 = S/ 14,140; + gastos S/ 3,300 = **S/ 17,440/mes**.

**Paso 2, minutos estándar producibles:** 5 × 12,480 × 0,92 = 57,408 min disponibles; × 0,50 = **28,704 minutos estándar/mes**.

**Paso 3, costo minuto estándar:** 17,440 ÷ 28,704 = **S/ 0,6076** (mano de obra S/ 0,4926 + gastos S/ 0,1150).

**Paso 4, costo de transformación de la blusa:** 25 × 0,6076 = **S/ 15,19** (mano de obra S/ 12,32 + gastos S/ 2,87). Sin tela ni avíos.

**Sensibilidad a la eficiencia:**
| Eficiencia | Costo minuto | Blusa 25 min | Capacidad (blusas/mes) |
|---|---|---|---|
| 40 % | S/ 0,760 | S/ 18,99 | 919 |
| 50 % | S/ 0,608 | S/ 15,19 | 1,148 |
| 65 % | S/ 0,467 | S/ 11,68 | 1,493 |

Variante REMYPE pequeña empresa (cargas ≈ 22 %): costo del periodo S/ 15,622 → S/ 0,544/min → blusa S/ 13,61 a 50 %.

**Paso 5, el ocio (lo que cambia la conversación):** si el Taller entrega en el mes el equivalente a 600 blusas (SUPUESTO; CAYLA hace ~7 órdenes de 16–160 en cinco semanas), las prendas absorben 600 × 15,19 = S/ 9,114; quedan **S/ 8,326 de capacidad ociosa** que se muestran aparte, no dentro de la blusa. Si en cambio se divide todo el mes entre las 600 blusas, la blusa «cuesta» S/ 29,07 (con 400: S/ 43,60; con 800: S/ 21,80) y la eficiencia aparente es 26 %: ese número mezcla el desempeño del Taller con la falta de órdenes y empujaría a mandar afuera justo lo que el Taller podría hacer gratis.

**Paso 6, comparación:**
| Referencia | S/ por blusa | Qué incluye | Calidad del dato |
|---|---|---|---|
| Taller, costo estándar a 50 % | 15,19 | Mano de obra + gastos del taller | Supuestos S1–S9 |
| Taller, costo relevante de corto plazo con capacidad libre | ~0,5–1 (SUPUESTO: hilo, agujas, energía extra) | Solo lo que desaparece si no se hace | Supuesto |
| Maquila formal | 10 | CM con tela de CAYLA | SUPUESTO S10, sin tarifa publicada |
| Piso legal solo mano de obra (RMV, 50 %) | 6,90 | Mano de obra mínima formal | Cálculo con RMV oficial |
| CM implícito en blusa por mayor (24 % de S/ 16–25) | 3,8–6,0 | Proporción CBI | Inferencia |
| Blusa terminada por mayor en Gamarra | 16–25 | Tela + avíos + confección + margen | Anécdota (TikTok) y nota sin atribución (Infobae, ene-2025) |

**Lectura:**
- Con capacidad libre: hacer adentro (costo relevante ~S/ 1) gana a comprar (S/ 10) aunque el costo estándar sea S/ 15,19, porque los S/ 14 de diferencia son planilla que se paga igual.
- Con el Taller lleno: la orden marginal compite contra S/ 10 de maquila más los costos ocultos (traslado, control, segundas, mínimos de lote).
- Decisión estructural: una costurera cuesta S/ 1,500 × 1,40 = S/ 2,100/mes y produce 12,480 × 0,92 × 0,50 ÷ 25 ≈ 230 blusas/mes → S/ 9,15 por blusa evitable si se prescindiera de ella. Contra S/ 10 de maquila supuesta, casi empatan: el Taller se justifica por velocidad, lote corto y exclusividad, o subiendo la eficiencia de 50 % a 60–65 %, no por ser barato a la eficiencia supuesta.
- Precio interno («ingreso del Taller por prenda entregada»): el número defendible con estas fuentes es **SAM del modelo × costo minuto estándar a capacidad normal**; el ocio queda como pérdida visible del Taller y la ineficiencia como su indicador a mejorar. Fijarlo al precio de Gamarra de remate (dic-2026) o al costo real del mes dividido entre lo entregado distorsiona en sentidos opuestos.

### Gaps
- La cotización de maquila S/ 10 es un supuesto construido, no un dato de mercado: no se encontró tarifa publicada (ver sección 4). Hay que reemplazarla por 3–5 cotizaciones reales con la ficha técnica de una blusa real de CAYLA.
- El SAM de 25 min y la eficiencia de 50 % deben reemplazarse por cronometraje del Taller y por el registro de producción del ERP.
- No se verificó el régimen laboral real (general o REMYPE) del Taller de CAYLA; cambia el costo minuto en ~10 %.
