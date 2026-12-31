#!/usr/bin/env node
/**
 * Las pruebas de RPC contra Postgres, repartidas en tandas que corren a la vez (ADR-0381).
 *
 * EL PROBLEMA. El job «Pruebas de RPC contra Postgres» corría ~180 `pnpm pruebas:*` EN SERIE sobre una sola base:
 * 8–11 min por corrida (81 s levantando Postgres y ~460 s de pruebas, medido el 2026-10-12), y crecía ~3 s por prueba.
 * El ruleset `main-protegida` exige la rama al día con `main`; con `main` moviéndose cada pocos minutos, un PR que
 * tardaba 10 min en ponerse verde ya estaba atrasado otra vez, y cada «Update branch» cancelaba la corrida en curso.
 *
 * QUÉ PROMETE. `PRUEBAS` es la lista de lo que corre el job, en el orden de siempre, y cada una cae en EXACTAMENTE una
 * tanda (`repartir`). Cada tanda es un job aparte con su PROPIA base (`supabase start` + todas las migraciones), así que
 * una tanda no ve lo que otra escribió. El reparto es determinista: misma lista y mismas duraciones → mismas tandas.
 * Equilibra por la duración medida (`pruebas-postgres-duraciones.json`); una prueba sin medición vale la mediana. Dentro
 * de una tanda, todas corren aunque una falle (el diagnóstico completo en una vuelta) y la tanda sale con 1 si alguna falló.
 *
 * QUÉ NO PROMETE. Que una prueba pueda depender de lo que dejó otra: no puede, porque ahora pueden caer en tandas
 * distintas. Hoy ninguna depende (todas hacen ROLLBACK o deshacen lo suyo). Una prueba nueva tampoco puede.
 *
 * LAS QUE HACEN COMMIT DE VERDAD (`AL_FINAL`). Prueban dos personas a la vez, y para eso la primera tiene que guardar. Corren al final de su
 * tanda, cuando nadie más usa esa base, que se tira al terminar el job. Hasta el 2026-12-30 no corrían en ningún lado: una llevaba dos meses
 * rota (`cola-arranque-concurrencia`) y nadie lo sabía.
 *
 * AGREGAR UNA PRUEBA. Su `pnpm pruebas:*` va aquí, con su comentario de una o dos líneas (qué candado vigila), donde
 * corresponda por tema. `ci-paridad.test.ts` falla si está en package.json y no aquí. No hace falta medirla.
 *
 * USO
 *   node scripts/ci/pruebas-postgres.mjs --tanda 2/4   → corre la tanda 2 de 4
 *   node scripts/ci/pruebas-postgres.mjs --listar      → muestra el reparto y cuánto dura cada tanda
 *   node scripts/ci/pruebas-postgres.mjs --medir <id>  → reescribe las duraciones desde una corrida del CI (`gh run list`)
 */
import { execFileSync } from "node:child_process";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const DURACIONES = join(RAIZ, "scripts", "ci", "pruebas-postgres-duraciones.json");
export const TANDAS = 6;

export const PRUEBAS = [
  // Todos corren siempre que Postgres haya levantado, aunque uno falle — mismo
  // criterio que tipos/lint/pruebas arriba: un push malo trae el diagnóstico completo
  // en una vuelta, no uno por uno.
  "caja:verificar",

  // El candado de partes (ADR-0195, act. 2026-11-23) lee bien este Postgres: una política toma auth/storage (el canario; si
  // un día deja de hacerlo, el candado quedaría ciego), y el alter de una tabla en uso con una política en la misma parte
  // sale rojo, en los dos órdenes; partida, sola o sobre una tabla nueva, verde. Solo mide en begin … rollback.
  "pruebas:partes-sin-deadlock",

  // Tener sesión no es ser del equipo: una cuenta de Dynamic que no trabaja en retail no lee el catálogo, las sedes ni
  // los proveedores, ni da de alta vocabulario; el líder, una colaboradora y una terminal siguen igual. ROLLBACK.
  "pruebas:sesion-no-es-equipo",

  // Ventas ▸ Reportes ▸ Ventas del mes: las cinco cifras cuadran con la suma a mano (la anulada, la de prueba y la de las 00:00 del mes
  // siguiente no cuentan; el descuento sí), el mes en curso se compara por los mismos días, y quien tiene el módulo ve solo su tienda; y las
  // series de los gráficos (un día por día con ceros, lo cobrado por medio de pago, la ventana de 12 meses) y los cortes por tienda y categoría
  // (la prenda sin registrar cuenta en la categoría declarada en caja) suman lo mismo que las cifras. ROLLBACK.
  "pruebas:reporte-ventas-mes",

  // Ventas ▸ Reportes ▸ Ranking de prendas: el orden (unidades, soles; modelo, color y talla), lo del período anterior del mismo largo, lo que NO entra
  // (anulada, prueba, bolsa, prenda sin registrar, que se cuenta aparte), los filtros, «Quedan» (solo tiendas) y que el ranking suma lo que dicen las cifras. ROLLBACK.
  "pruebas:reporte-ventas-ranking",

  // Ventas ▸ Reportes: el filtro «Empresa» (CAYLA / CLAURE) donde conviven dos (ADR-0665): CAYLA + CLAURE suma el vendido, las prendas y el devuelto sin filtro (la
  // venta mixta cuenta en las dos y la devolución mixta se reparte por valor); cada lectura (cifras, gráficos, cortes, ranking y lo que queda) lo cumple; coincide
  // con fn_vendido_por_empresa de Caja e Historial; «cómo se pagó» se parte por lo cobrado de cada empresa, exacto salvo la venta mixta con dos medios, que se
  // reparte, se avisa y cuadra al céntimo (20261115013000); la empresa solo se elige dentro de una tienda donde operan dos (22023); una cuenta
  // de Lima que no es líder lee lo mismo; el control (sin el movimiento CLAURE saldría otra cifra); pegarla dos veces es inocuo. ROLLBACK.
  "pruebas:reportes-por-empresa",

  // Los cobros de una caja por medio de pago y el total del POS (ADR-0740): cada cobro una vez (ventas, adelantos de apartados, cambios que paga
  // el cliente), con su máquina; suman lo mismo que el tablero y el cierre; la anulada, marcada; el total del POS no repite ni se edita. ROLLBACK.
  "pruebas:caja-cobros-y-cuadre-pos",

  // Meta del día y fondo de caja unidos a las campañas (ADR-0195 F1): si dos campañas se cruzan gana la mayor, la
  // meta del mes es la suma de los días, solo el líder guarda y el cierre anota el fondo que regía. ROLLBACK.
  "pruebas:configuracion-caja",

  // Metas por mes y por fecha (ADR-0435): fn_parametros_caja envuelve a su base; fecha (final) > semana del mes > semana
  // tipo; la campaña sube la del mes; nada en el pasado, NaN ni más de 18 meses; solo Configuración. ROLLBACK.
  "pruebas:metas-mes-y-fecha",

  "pruebas:gastos",

  // «Pregúntale a CAYLA» (ADR-0536): cada pregunta se anota con su cuenta; el costo de una fila tiene techo (nadie infla el tope del
  // mes); «¿Te sirvió?» solo lo contesta quien preguntó, una vez; la tabla no se toca directo desde la API. ROLLBACK.
  "pruebas:asistente-preguntas",

  // Precio propuesto con IA (ADR-0641): ninguna propuesta deja menos de 30 % de margen (lo exige la tabla); el costo de una fila
  // tiene techo (nadie infla el tope de US$ 20); quien no ve Productos no lee el contexto ni anota. ROLLBACK.
  "pruebas:precio-propuesto",

  // Reglas del precio sugerido (ADR-0700): la vigente es la última fila (de fábrica, 37 % y +3); solo un Admin la cambia, con su firma,
  // su historial y su línea de Actividad; lo que rechaza la base (base 20–60, casillas enteras 0–10, tope 75 %) y los candados de la tabla;
  // las listas de tejidos y marcas entran y salen; nadie toca la tabla directo y anon no llama. ROLLBACK.
  "pruebas:reglas-de-precio",

  // «Compré ropa» con lo que la prenda tiene (ADR-0700, act. 3): cada línea guarda sus casillas (en orden, sin repetir) y el precio visto
  // afuera, también con dos tiendas y «a la espera de precio»; lo que no se entiende frena toda la compra; los candados; la regla trae las
  // listas de marcas y tejidos. ROLLBACK.
  "pruebas:compra-con-rasgos",

  // Recibir con lo que la prenda tiene (ADR-0700, act. 4): el envío trae las casillas y el precio visto de cada línea; la prenda nueva
  // se queda con las de su línea (la tela, por su tejido; la marca, por la lista); una línea sin casillas no deja fila; lo de Catálogo no
  // se pisa al recibir otra vez; la tabla no se toca directo. ROLLBACK.
  "pruebas:recibir-con-rasgos",
  "pruebas:editar-orden-conserva",
  "pruebas:rasgos-en-catalogo",

  // El interruptor de cada sede (ADR-0536, act. 8): nace apagado; lo cambia quien ve Configuración (Felipe 2026-10-27), no una
  // integrante sin el módulo; sin sesión nada sale encendido; apagar no borra la fila; un doble clic no ensucia la historia. ROLLBACK.
  "pruebas:asistente-sedes",

  // «Preguntas del equipo» (ADR-0536, act. 9): el módulo nace solo para el líder y es «solo personas»; sin el módulo no se ve nada;
  // con él, sin ser líder, solo la propia sede; todas juntas piden CAYLA Global; las cifras cuentan todo el período. ROLLBACK.
  "pruebas:asistente-preguntas-equipo",

  // El informe del lunes (ADR-0536, act. 10): lo arma el cron o el líder; una cita inventada o de otra semana se rechaza; una semana,
  // un informe (no se paga dos veces); su costo entra al tope del mes. ROLLBACK.
  "pruebas:asistente-informes",

  "pruebas:activos-y-fijos",

  // La ficha de pago de un gasto fijo (ADR-0452): a quién y cómo se paga, el código del recibo y el contrato; datos bancarios solo
  // del líder y admin; el historial de cambios de cuenta; ficha parcial, null que borra, errores en criollo. ROLLBACK.
  "pruebas:gasto-fijo-ficha",

  // Activos «ya lo teníamos» (ADR-0335): lo anterior al sistema entra sin pago, sin mover plata, con su fecha real y su
  // depreciación; solo el líder; los estados imposibles los impide la base. ROLLBACK.
  "pruebas:activos-carga-inicial",

  // Cuentas y dinero (ADR-0195 F3): cada movimiento, que se anula y no se borra, los saldos sumados, un egreso respalda
  // una sola cosa, con el módulo solo su tienda y la conciliación. ROLLBACK.
  "pruebas:cuentas-dinero",

  // Un retiro dice quién se lleva la plata y para qué (ADR-0713): sin quién o sin para qué no se guarda nada, ni su egreso de caja;
  // se guarda quién se la llevó, no quién la anotó. ROLLBACK.
  "pruebas:retiro-quien-y-para-que",

  // Editar y eliminar cuentas (ADR-0195 F3, 2026-09-25): sin uso se corrige todo y se borra de verdad; usada, el tipo
  // queda y se archiva; el saldo inicial no se toca conciliado ni con su mes cerrado; solo el líder. ROLLBACK.
  "pruebas:editar-cuentas",

  // La cuenta sellada (ADR-0195 F3b): cada cobro y pago guarda de qué cuenta salió o a cuál entró; del cajón, con su
  // salida de caja y restando del cierre; un egreso respalda una sola cosa; los saldos usan lo sellado. ROLLBACK.
  "pruebas:cuenta-sellada",

  // Las máquinas de cobro (ADR-0429, decisión 3 del ADR-0417): Interbank y las cuentas «por depositar»; la tarjeta y el QR se
  // sellan en la máquina de su tienda (Vendemás donde opera, Izipay donde no); la hoja puede elegir solo una máquina de esa
  // tienda; el QR asienta en 105; los candados de máquinas y de «A qué cuenta entra cada cobro». ROLLBACK.
  "pruebas:pos-maquinas",
  // «Depósito de la máquina» sin cortarse (20261223210000): la consulta rápida da las mismas filas que la de antes y la comisión igual
  // pago por pago (con su control `--mutante`). ROLLBACK.
  "pruebas:pagos-por-depositar",

  // Registrar ingreso con su origen (ADR-0375): caja fuerte, líder y préstamo de otra sede bajan su cuenta en la misma
  // operación; el flujo y el balance los leen entre cuentas o como aporte; los motivos de sistema no se tipean. ROLLBACK.
  "pruebas:caja-ingresos",

  "pruebas:por-pagar-consolidado",

  // Flujo de caja (ADR-0195 F6): saldo inicial + entró − salió ± ajustes = saldo final, cada cosa en su categoría, lo
  // «sin cuenta» aparte; la proyección con metas y campañas, vencimientos, fijos y planilla, el mínimo de caja, los días
  // de caja; solo el líder y nada se guarda. ROLLBACK.
  "pruebas:flujo-caja",

  // El fondo de compras sale al gastarse (ADR-0621): lo gastado por completar baja el disponible el día del papel, el fondo dice lo que
  // queda en la mano, el Flujo cuadra, la proyección parte sin lo por volver y completar el papel no lo cuenta dos veces. ROLLBACK.
  "pruebas:fondo-sale-al-gastarse",
  "pruebas:mercaderia-pagada-balance",
  "pruebas:cierre-papeles-con-monto",
  "pruebas:compras-pagadas-hacia",
  "pruebas:propietarios",
  "pruebas:unir-recepcion-con-compra",
  // Una compra de «Mis compras» con prendas sin marca pasa al libro (20261127152000): la línea sin prenda necesita su categoría, no su
  // marca; y un papel atascado con el candado viejo se destraba con fn_papel_pasa_solo sin sesión. ROLLBACK.
  "pruebas:compra-sin-marca-pasa-al-libro",
  // Compras por bolsa (ADR-0721): apuntar el papel con sus bolsas, una por tienda y con su sticker; sin duplicar, sin sticker repetido, las
  // bolsas suman el ticket y la tabla solo por sus funciones. ROLLBACK.
  "pruebas:compras-por-bolsa-apuntar",
  // Mandar los fardos (ADR-0721): un fardo de solo bolsas nace «sin aviso»; con líneas de antes, con aviso; Mis compras y Mis envíos cuentan las
  // bolsas. ROLLBACK.
  "pruebas:compras-por-bolsa-mandar",
  // Corregir una compra por bolsa (ADR-0782): el papel y sus bolsas quedan como fueron, con su rastro; lo que ya salió o se abrió no se toca; anular un
  // envío devuelve sus bolsas; la foto del papel entra; y Mis compras trae la ronda entera. ROLLBACK.
  "pruebas:compras-por-bolsa-corregir",

  // De Ventas a Finanzas y lo que el Flujo no cubre (ADR-0609): el cuadre suma exacto y da la cifra del Estado de resultados, sede por sede;
  // lo anterior al arranque de una cuenta no suma, pero se dice. ROLLBACK.
  "pruebas:cuadre-ventas-finanzas",

  // El IGV de las ventas (ADR-0624, regla pareja): ventas con IGV = netas + 4011 de venta, anulación, devolución y cambio, también con adelanto;
  // por unidad y mes, rango parcial, desde el inicio de Finanzas; leer no toca el diario ni el Estado de resultados; lo de ADR-0620 ya no existe;
  // una terminal ve solo su tienda; y una regla nueva que escriba la 4011 o la 7011 la pone en rojo. ROLLBACK.
  "pruebas:igv-ventas",

  // El arranque contra el crédito (ADR-0620): 4011 = 41,878 a favor y 50 = 201,758.78 como correcciones que cuadran; el Balance la muestra como
  // activo, la Comprobación conserva diferencia y estado, Impuestos no cambia una fila, repetirla no agrega nada y sus guardas no tocan lo ajeno. ROLLBACK.
  "pruebas:arranque-igv",

  // Impuestos (ADR-0195 F8): débito y crédito del mes, las boletas no dan crédito, anulados fuera, el saldo a favor que
  // se arrastra, el límite del régimen, parámetros con vigencia, solo el líder y los registros para el contador. ROLLBACK.
  "pruebas:impuestos",

  // Sustento del costo (ADR-0598): lo gastado por proveedor y papel (factura, boleta, nota de venta, sin comprobante), con la
  // nota de crédito restando, sin activos ni anulados, sin el lote de un envío (su plata vive en la compra de la orden); solo el líder. ROLLBACK.
  "pruebas:sustento-costos",

  // Estado de resultados (ADR-0195 F5): el diario cuadra, cada regla de posteo, unidades y consolidado, planilla de
  // Dynamic, permisos, campañas y un año de volumen; y las mermas en la 6951 (antes 659, migración 20261023012000): el Estado de
  // resultados, el Balance y la conciliación dan lo mismo antes y después, y 6599/6598 no se mueven. ROLLBACK.
  "pruebas:estado-resultados",

  // Presupuesto (ADR-0195, capa para decidir): guardar y leer con historial, una sola meta (la de las metas del día),
  // contra lo real del Estado de resultados, la proyección al cierre, proponer sin guardar y permisos. ROLLBACK.
  "pruebas:presupuesto",

  // Cierre de mes (ADR-0195 F9): el diario congelado con su huella, el candado por fecha en cada tabla (registrar,
  // cambiar y anular), hoy libre, consolidado, reabrir con motivo, chequeos y solo el líder. ROLLBACK.
  "pruebas:cierre-mes",

  // Cierre de mes, cuatro chequeos de pendientes por sede (envíos con diferencia, conteos abiertos, sobrantes de traslado, facturas
  // sin recibir): avisan hasta el corte de Finanzas (parámetro, no una línea de la función) y bloquean desde él; `cerrar_periodo`
  // solo cuenta los que bloquean, guarda los avisos y un mes cerrado conserva su huella. ROLLBACK.
  "pruebas:cierre-diferencias",

  // Balance (ADR-0195 F7): saldos de arranque que se corrigen y no se editan, el Balance cuadra con operaciones de cada
  // tipo, cada cuenta por dos caminos (si no, no se dibuja y dice por qué), lo que es de la tienda y permisos. ROLLBACK.
  "pruebas:balance",
  "pruebas:conteo-explicado",

  // La mercadería de CLAURE en Lima no es de CAYLA en el Balance (ADR-0558): entrar, vender, anular, devolver y perder mercadería de
  // CLAURE mueve la mercadería del Balance (fn_bal_stock) igual que la 201 del diario; lo debido va a la 4699; un corte pasado; la
  // autoprueba (deshecha una mitad, la propiedad se rompe); pegar dos veces y permisos. ROLLBACK.
  "pruebas:balance-claure",
  // El estado de cambios en el patrimonio (ADR-0585, actividad 2): lo tuyo al empezar y al cerrar es la sección «patrimonio» del Balance,
  // la ganancia es su «Resultado del mes», los aportes y retiros son los del dueño, nada queda sin explicar, un mes no se mezcla con el
  // siguiente y la serie empieza en el arranque. Lo ve quien ve los Estados financieros de CAYLA entera. ROLLBACK.
  "pruebas:patrimonio-cambios",
  // ADR-0585, actividad 8: los saldos por cuenta de un mes (la balanza de comprobación para el contador) cuadran en 0, coinciden con el
  // Balance y con la ganancia, y abril empieza donde cerró marzo. Lo ve quien ve los Estados financieros de CAYLA entera. ROLLBACK.
  "pruebas:saldos-por-cuenta",

  // La reversa de un cobro sale por su cuenta (ADR-0120 act. 2026-10-17): anulación, devolución, diferencia de un cambio y
  // adelanto devuelto van a la cuenta por la que entró el cobro (tarjeta: 105) y nunca a la 451, con cada medio; el parche de
  // F7 sobre fn_asientos no se pierde al recrearla (autoprueba con la versión original). ROLLBACK.
  "pruebas:reversa-de-cobro",

  // Pérdidas (ADR-0328 act. 14): UNA definición —cada tipo y motivo clasificado, todo motivo que escribe la base decidido—,
  // la pestaña (razón, categoría, talla, «más faltan», lo que apareció aparte, traslados y anulaciones), el 6951 del diario
  // (antes la 659) igual al total de la pestaña sede por sede, permisos y la guarda de meses cerrados; y la migración de las
  // mermas a la 6951: mismas líneas y mismos totales, su «deshacer», idempotente, y el candado de mes cerrado. ROLLBACK.
  "pruebas:perdidas",

  // Ingresos por modelo (pestaña «Ingresos» de Movimientos): suma por modelo el stock inicial y la mercadería recibida de una
  // sede entre dos fechas (hora de Lima); no cuenta traslados anulados, ajustes ni otra sede; cuadra con el libro; permisos. ROLLBACK.
  "pruebas:ingresos-por-modelo",

  // Ingresos por envío (ADR-0752): las mismas entradas repartidas por envío; sin envío, por día y proveedor; la carga inicial, por día. Cuadra con
  // la lectura por modelo, variante por variante; permisos; sin dinero. ROLLBACK.
  "pruebas:ingresos-por-envio",

  // Resumen de Finanzas (ADR-0195 F10): cada número es el de su fase (F2–F9 y Presupuesto) mirando CAYLA entera, una
  // tienda, el Taller y la empresa; cada aviso aparece cuando corresponde; el gasto fuera de lo normal; permisos. ROLLBACK.
  "pruebas:resumen-finanzas",

  // Resumen por bloques (ADR-0661): las tres lecturas de la web (lo rápido, el mes, el anterior y el presupuesto) juntas son
  // `fn_resumen_finanzas` al byte, en cada sede y para una integrante; cada parte sola es la misma; una parte que no existe es
  // error; permisos iguales; `fn_resumen_finanzas` es el envoltorio. ROLLBACK.
  "pruebas:resumen-por-partes",

  // Movimientos en una sola lectura (ADR-0661 act. 2026-11-14): cada día de `fn_flujo_caja_real_dias` es `fn_flujo_caja_real(d, d)` al byte (31
  // días, sueltos y repetidos), con control; lo que no se puede es error; mismos permisos; la «…_de» no la llama nadie de afuera. ROLLBACK.
  "pruebas:flujo-real-dias",

  // El libro del dinero se arma una vez por lectura (ADR-0769): saldos, Movimientos, Flujo, proyección, sin cuenta y Resumen responden lo mismo que
  // antes (md5, 649 casos, siete cuentas); el libro largo cortado en cada una de 81 fechas es el corto; con una regla rota, o una de las nueve fuentes
  // del libro sin su corte por fecha, sale distinto; si `fn_dinero_libro` cambia, pide revisarlo. ROLLBACK.
  "pruebas:libro-una-vez",

  // El diario del mes se arma una vez por lectura (ADR-0774): Balance, estado de resultados, Resumen y el diario responden lo mismo que antes (md5,
  // cuatro cuentas, cinco maneras de partir el rango); se arma una vez y no dos; doce piezas rotas a propósito se notan. ROLLBACK.
  "pruebas:diario-del-mes-una-vez",

  // La comprobación del Balance responde a tiempo (ADR-0777): pregunta por conjunto y dice lo mismo que antes (md5, 37 comparaciones, cinco situaciones,
  // cuatro cuentas, las causas de mercadería día por día); el libro del dinero se arma una vez y no tres; veinte piezas rotas a propósito se notan. ROLLBACK.
  "pruebas:comprobacion-de-balance-a-tiempo",

  // Finanzas cuenta desde una fecha (ADR-0332): sin corte nada cambia; con corte el diario y el Estado de resultados no
  // miran lo anterior, el Flujo deja de listar esa planilla y la PROYECCIÓN de caja la sigue contando; las reglas de
  // guardar_inicio_finanzas (día 1, no futuro, sin meses cerrados, permiso) y pegar la migración dos veces. ROLLBACK.
  "pruebas:finanzas-arranque",

  // Costo estimado de la venta sin prenda (ADR-0417, dec. 1): nace con el promedio de su categoría, se rellena lo existente,
  // al regularizar manda el real, el diario lo asienta solo, fn_costo_estimado_resumen cuenta lo estimado; permisos; pegar dos veces. ROLLBACK.
  "pruebas:costo-estimado-venta-sin-prenda",

  // El medidor de confianza de Finanzas (ADR-0417): los siete hechos salen y cada uno se mueve con su dato; por sede; permisos;
  // pegar dos veces. ROLLBACK.
  "pruebas:finanzas-confianza",
  "pruebas:cierre-orden-y-planilla",
  "pruebas:igv-congelado",
  "pruebas:factura-mes-cerrado",
  "pruebas:anular-pago-nota-papel",

  // Pago de la planilla y pago a SUNAT (ADR-0417, situaciones 15 y 16): salen de un banco, el Diario baja la 41 y la 4011,
  // candados (destino, caja fuerte, comisión, sin ser líder), anular, pegar dos veces. ROLLBACK.
  "pruebas:pago-planilla-y-sunat",
  "pruebas:planilla-conceptos",
  "pruebas:comision-estimada",
  // La foto del diario (ADR-0633): la foto de un mes es el diario del líder, línea por línea; solo la toma el trabajo programado. ROLLBACK.
  "pruebas:foto-diario",
  // La foto del diario escribe solo lo que cambió (ADR-0757): queda idéntica (md5) a la del algoritmo de antes tras una venta, una
  // anulación, un gasto, una devolución, un mes vacío y el cambio de mes; sin cambios no escribe nada. ROLLBACK.
  "pruebas:foto-diario-diferencia",
  // ADR-0761: el estado de resultados, el presupuesto, el balance y el Resumen dan lo mismo que las funciones de antes, y cada regla rota a propósito
  // se nota. ROLLBACK.
  "pruebas:finanzas-bajo-el-tope",
  // ADR-0761: `fn_diario_entero` es `fn_diario` en una lectura (filas, orden, permisos y errores), y la foto del diario sigue siendo el diario. ROLLBACK.
  "pruebas:diario-en-una-lectura",
  // ADR-0762: las siete lecturas de análisis (historial, frescura, Rendimiento, Análisis, plan de campaña y demanda) dan lo mismo que las de antes, con
  // cuatro sesiones y 22 reglas rotas a propósito que se tienen que notar. ROLLBACK.
  "pruebas:analisis-bajo-el-tope",
  // La comisión estimada de las máquinas en una sola pasada (20261109162000): cada asiento y cada reversa igual a fn_pos_comision_lote. ROLLBACK.
  "pruebas:comision-lotes",

  // La puente de la máquina por residuo (ADR-0629): un día depositado que siguió vendiendo vuelve a pendiente con lo que falta,
  // el diario revierte lo estimado una sola vez y el QR de Izipay no cobra los primeros días del mes. ROLLBACK.
  "pruebas:puente-residuo",
  // El depósito de la máquina pago por pago (ADR-0629, Fase B): de tres QR llegan dos, se depositan esos dos y queda el tercero; un pago
  // no entra a dos depósitos (con su control `--mutante`), ni de otra máquina, ni de un día con un depósito sin detalle. ROLLBACK.
  "pruebas:pos-pagos",
  // Guardar en «Depósito de la máquina»: por días no guarda si lo cobrado ya no es lo que la hoja mostraba, y el mismo envío con otro
  // contenido no se toma por el anterior (depósito, SUNAT, planilla y retiro). El doble clic sigue devolviendo lo mismo. ROLLBACK.
  "pruebas:deposito-guardado",
  // «Cuadrar depósitos» (ADR-0552): el mismo envío con otro contenido no se toma por el anterior (ni uno deshecho), al cuadrar y al
  // cambiar lo estimado por lo real; el doble clic devuelve lo mismo. ROLLBACK.
  "pruebas:cuadrar-mismo-envio",
  // El banco manda (ADR-0637, actividad 1): el extracto se guarda línea por línea sin duplicar (resubir, archivo viejo, dos pagos iguales),
  // la provisional se retira al confirmarse, nada se borra, se edita ni se vacía, el archivo de otra cuenta no entra, la tabla pegada cortada
  // tampoco, y «el banco dice / el ERP dice» al céntimo y en el orden del banco. Cada freno, por su motivo. Con su `--control`. ROLLBACK.
  "pruebas:banco-lineas",
  "pruebas:gasto-fecha-pago",

  // La salida del banco de la planilla que Dynamic marca pagada (ADR-0567): el banco del colaborador desde las grafías reales, el grupo
  // pagado partido por banco, lo que no corresponde fuera (sin pagar, antes del inicio, sin plata), quién lo ve, registrado con otro
  // monto o anulado, un tramo con una sola salida, pegar dos veces. ROLLBACK.
  "pruebas:planilla-salidas",

  // La planilla estimada por sede (ADR-0453): lo devengado hasta hoy y lo que costaría el período entero, con el sueldo fijo en
  // proporción; sin el grupo prueba ni sedes de menos de 3 personas; lo pagado y lo cerrado no se estima; permisos; pegar dos veces. ROLLBACK.
  "pruebas:planilla-provision",

  // El piso de fecha de un movimiento de dinero y lo de la empresa en la lista de una tienda (ADR-0417 act. 2026-10-17, los dos
  // hallazgos de /chaos del 2026-10-16): una fecha anterior al inicio de Finanzas se rechaza como un gasto; el líder ve la planilla,
  // SUNAT y lo entre bancos mirando cualquier tienda; la colaboradora, solo lo suyo; pegar dos veces y las anclas vecinas. ROLLBACK.
  "pruebas:movimientos-dinero-inicio-y-empresa",
  "pruebas:dinero-por-explicar",

  "pruebas:registrar-cambio",
  "pruebas:registrar-cambio-varias",

  // Cambiar varias prendas que trae el cliente en una tanda, con una sola cuenta (ADR-0747): un cambio de los de siempre por cada prenda que trae
  // (todo o nada), UN comprobante nuevo y UNA nota de crédito colgados del primero, el medio de pago y el cajón por el neto, el mismo token no
  // duplica, una sola boleta de 2 a 10 prendas, la marca de tanda no se pega, y INV-30 mira el conjunto. ROLLBACK.
  "pruebas:registrar-cambio-tanda",

  // La diferencia de un cambio pagada con varios medios (ADR-0753): 'mixto' con sus pagos en `cambio_pagos`, que suman exacto; 40 tandas al azar
  // cuadran por fila y por medio; el cajón, los cobros, el Diario y el POS ven cada medio; un cambio de un solo medio sale idéntico en la vista; y
  // ninguna función nueva suma plata de `cambios` por su medio sin pasar por `cambios_por_medio`. ROLLBACK.
  "pruebas:cambio-varios-medios",

  // No se cambia por una prenda sin precio (ADR-0385): un cambio por una prenda en S/ 0 (ni la bolsa de obsequio) se rechaza sin
  // escribir nada; con precio, o con precio de tienda sobre un base 0, sigue funcionando; la migración se puede pegar dos veces. ROLLBACK.
  "pruebas:cambio-sin-precio",

  // Actividad de cada módulo (ADR-0207): cada venta, anulación, caja y cambio deja su línea; la tabla es de solo
  // agregar; si anotar falla la venta se guarda igual; el alcance por sede (líder, líder de tienda, terminal). ROLLBACK.
  "pruebas:actividad",

  // «Tus ventas» del Inicio (fn_mis_ventas_del_dia): cada persona ve solo lo que atendió, ni el total de la tienda (tampoco
  // una líder), ni ventas de prueba, anuladas o de ayer; una terminal, 0 filas; `fn_ventas_del_dia` no cambia. ROLLBACK.
  "pruebas:mis-ventas",

  // Metas por persona (ADR-0325): el reparto de la meta de la sede suma exacto; un descanso, un turno y el «sin horarios» se comportan como
  // dicen; la líder de la sede y el Admin cambian la meta del mes con motivo y con historial que no se borra; cada estado imposible se rechaza;
  // `fn_mi_meta` da solo lo mío. Crea las tablas de horarios de Dynamic DENTRO de cada transacción. ROLLBACK.
  "pruebas:metas-persona",
  "pruebas:gestion-meta-y-adjunto",

  // Ventas por hora y prendas por venta de Rendimiento (fn_rendimiento_detalle): agrupa por día y hora de LIMA, no cuenta prueba, anuladas,
  // otra tienda ni otro día, cuadra con fn_rendimiento_serie, y quien no ve esa tienda recibe 42501. ROLLBACK.
  "pruebas:rendimiento-detalle",

  // Lo de cada persona, día por día (ADR-0610, fn_rendimiento_persona_dias): ventas, soles, prendas y su meta de ese día; cuadra con la serie, una venta
  // sin quien atendió no se pierde, solo lo de CAYLA, 42501 a otra tienda y 22023 a un rango roto. ROLLBACK.
  "pruebas:rendimiento-persona-dias",

  // Actividad de Existencias, Conteos y Traslados (ADR-0207, act. 2026-10-02): una línea por operación (no por
  // prenda), lo de un producto nuevo no sale en Existencias, y si anotar falla la operación se guarda igual. ROLLBACK.
  "pruebas:actividad-inventario",

  // Actividad de Productos (ADR-0207, act. 2026-10-02): alta con su stock, ediciones con antes → después en una línea
  // por guardado, cambios en bloque, el costo sin montos; si anotar falla, el guardado sigue. ROLLBACK.
  "pruebas:actividad-productos",

  // Revisar los productos pendientes (ADR-0371): la cola con quién, desde dónde, variantes, precio, stock y órdenes; aprobar y
  // rechazar (rechazar se niega con una orden en proceso o con stock); idempotencia; permisos; y la carrera de una orden en vuelo. ROLLBACK.
  "pruebas:revisar-productos",

  // El precio 0 solo vale en Empaque, también en la base (ADR-0384): Nuevo producto y Editar producto no dejan una variante activa
  // en S/ 0 fuera de una familia apagada; la regla, sus permisos y que la migración se pueda pegar dos veces. ROLLBACK.
  "pruebas:precio-cero",

  // Historial de la prenda (ADR-0354): etiquetas, variantes nuevas, fotos, tejido y patrón dejan su fila con quién y dónde;
  // guardar las mismas etiquetas no deja ninguna; lo que nace con la prenda no es un cambio; la lectura nunca da un uuid. ROLLBACK.
  "pruebas:historial-prenda",

  // Pestaña «Costo» del Historial (2026-10-24): cada compra a nivel prenda (mezcla variantes, descuenta lo vendido entre
  // compras, junta dos líneas de una misma variante), la cuenta de la pantalla cierra y sin permiso de dinero no ve nada. ROLLBACK.
  "pruebas:costo-de-la-prenda",

  // El «?» de cada talla gris en Catálogo ▸ Costos (ADR-0631): la última compra de cada talla, con lo que había antes, lo que llegó
  // y en cuánto quedó; dos líneas de una misma compra son una; un cierre revertido no cuenta; sin permiso de dinero, null. ROLLBACK.
  "pruebas:costo-de-las-tallas",

  // El historial del costo de cada compra se lee solo por funciones (ADR-0631 act. b): la tienda no lo lee directo, ni un líder; las
  // funciones de siempre sí lo muestran; service_role lo lee; RLS encendido y sin reglas de lectura. ROLLBACK.
  "pruebas:costo-de-compras-solo-por-funciones",

  // Corregir el costo de la ÚLTIMA compra (Felipe 2026-10-24, ADR-0515): solo un líder y con motivo, solo la última, un cierre del
  // Taller no, encadena dos líneas de una misma variante, costo_historial queda idéntico, la tabla solo agrega y la vista previa
  // dice lo mismo que quedó. ROLLBACK.
  "pruebas:costo-corregir-compra",

  // El costo de una talla en un instante (fn_costo_variante_al, 20261205143000) toma la última fila del libro que LLEGÓ (`orden`): dos
  // líneas de la misma talla en una transacción → la segunda, igual que variantes.costo; dos transacciones que se cruzan (ADR-0734,
  // decisión 8) → la que escribió última; un instante antes, lo de antes de la primera; la tienda no la llama; pegar dos veces. ROLLBACK.
  "pruebas:costo-variante-al-desempate",

  // El estado del costo de Resumen y Comparar períodos (fn_resumen_variantes, fn_resumen_comparacion, 20261205153000) lee el libro por
  // `orden`: dos líneas de la misma talla en una compra (con los uuid al revés) y dos compras que se cruzan salen «oficial»; una cadena
  // rota de verdad y un costo que no es el de la última fila siguen «alterado»; las dos funciones dicen lo mismo; pegar dos veces. ROLLBACK.
  "pruebas:resumen-desempate-por-orden",

  // Precio propio por sede (Felipe 2026-10-09): cambia solo en esa tienda, deja historial firmado, solo tu propia sede,
  // sin el módulo Productos nada, se archiva y nunca se borra ni se edita. ROLLBACK.
  "pruebas:precio-sede",

  // La capa de precio por combinación en la tienda (Felipe 2026-10-28, ADR-0370 act.): con la capa vacía el precio de toda combinación en toda
  // sede es el de ayer (se compara una a una, con su mutante); la excepción gana a la prenda solo en su tienda y su combinación; archivada no
  // vale, el obsequio sigue en 0; no se borra ni se edita; Apartar y las proformas cobran el de la combinación. ROLLBACK.
  "pruebas:precio-sede-variante",

  // El costo y el precio por combinación al cerrar un envío (Felipe 2026-10-28, ADR-0393/0519/0370 act.): el costo de UNA combinación gana
  // al de su prenda y al de su línea; el precio vale para todas las sedes o solo para la tienda (la prenda entera si se eligieron todas
  // las tallas al mismo precio, excepciones por combinación si no); todo o nada; solo combinaciones contadas de este envío abierto. Al llevar solo
  // una parte de lo contado, el precio nuevo también vale (ADR-0781, 20261230045000). ROLLBACK.
  "pruebas:recepcion-combinaciones",

  // El precio de venta desde la recepción (Felipe 2026-10-24): quien recibe cambia el precio de una prenda de SU envío (todas las
  // sedes o solo la suya) sin Productos; otra sede, quien hizo la orden, un envío sin abrir, una prenda ajena y un precio malo o
  // bajo el costo no; el guardián de Productos sigue cerrado. ROLLBACK.
  "pruebas:precio-desde-recepcion",

  // Un Admin recibe lo que él mismo compró (ADR-0517, Felipe 2026-10-26): el Admin abre y cierra su envío y recibe «sin guía» su orden;
  // el líder que no es Admin y quien compra sin ser líder siguen frenados; queda en Actividad y en el detalle; la excepción se pregunta a
  // la cuenta; el Taller conserva su bloqueo. ROLLBACK.
  "pruebas:recibir-lo-propio",

  // Quien solo tiene Recibir mira lo que llega a SU sede (ADR-0387, actualización 2026-11-03, Felipe): el detalle, los conteos, las
  // observaciones, las listas y la foto del papel; Órdenes de compra, el dinero de Compras y el líder siguen viendo todas. ROLLBACK.
  "pruebas:recibir-lee-su-sede",

  // El costo propio por prenda al cerrar un envío (ADR-0519, Felipe 2026-10-26): la prenda con tallas entra con su costo y las demás con el de
  // su línea; lo pendiente se detalla después con el costo de su prenda; se valida como el de la línea; un costo fuera de lo normal pide
  // confirmar; sin costos propios todo sigue igual. ROLLBACK.
  "pruebas:costo-por-prenda",
  "pruebas:costo-dudoso",
  "pruebas:pierde-confirma",
  "pruebas:costo-quien-fija-precio",

  // Una terminal no cambia el precio de la prenda (Felipe 2026-10-26): vale en todas las tiendas; pone el de SU tienda. El mismo
  // precio, otra columna y una talla nueva sí pasan; el líder, una integrante y sin sesión, igual que antes. ROLLBACK.
  "pruebas:precio-terminal",

  // Actividad de Colaboradores, Roles, Configuración y Regularizar (ADR-0207, act. 2026-10-03): cada operación en la
  // sede correcta, las formas de producción dan frases legibles, sin el dinero de la empresa. ROLLBACK.
  "pruebas:actividad-gestion",

  "pruebas:aprobar-devolucion-caja",

  "pruebas:registrar-venta",

  // Un día de tienda (abrir caja, venta en efectivo con boleta, venta mixta, anular, cambio, devolución, cerrar caja) mirando
  // las invariantes de /chaos después de CADA paso: falla si la base queda descuadrada (stock contra movimientos, venta contra
  // pagos, caja, comprobantes, libro) aunque la suite propia de la función siga verde. ROLLBACK.
  "pruebas:dia-de-tienda",

  // El vigía diario de producción (ADR-0632): lo roto antes de mirar es heredado, lo que se rompe después es nuevo y lo sigue
  // siendo hasta que se arregla o el Admin lo acepta; arreglado y vuelto a romper cuenta otra vez; lo que no se pudo mirar es
  // «error» u «omitida», nunca «limpia»; solo la llave de servicio o el SQL Editor lo corren. ROLLBACK.
  "pruebas:vigia-invariantes",
  // La ronda por pasos del vigía de invariantes (ADR-0757): por pasos da lo mismo que de una sola llamada; INV-29 por partes = entera;
  // una invariante lenta no tumba a las demás y queda marcada; el tope de 1.000 huellas; INV-23 en una pasada = la de antes. ROLLBACK.
  "pruebas:vigia-invariantes-ronda",
  // Lo que el sistema mueve solo queda escrito como del sistema (ADR-0776): el apartado que venció y el pedido web sin pagar se declaran, INV-10
  // no los marca y sí marca lo que nadie firmó; ningún trabajo programado mueve stock sin declararlo (lee las funciones de la base). ROLLBACK.
  "pruebas:movimientos-automaticos",

  // El vigía de rendimiento (ADR-0656): las restas contra la foto anterior de pg_stat_statements son exactas; tras un reinicio, o con
  // una consulta que se tiró y volvió, cuenta entero y nunca resta; `ms_max` es un récord; solo nombres y números (ni el texto de
  // una consulta); lo de postgres y lo de adentro de un `do` no cuenta; solo la llave de servicio o el SQL Editor la toman. ROLLBACK.
  "pruebas:vigia-rendimiento",
  // El vigía de rendimiento sin reescribirse (ADR-0757): la memoria en el lugar, el tiempo real, y la retención (por hora 30 días, por
  // día después) con las mismas sumas. ROLLBACK.
  "pruebas:vigia-rendimiento-retencion",

  // El presupuesto de rendimiento (ADR-0656): sobre un volumen fijo (3 tiendas, 12.000 variantes, ~3.000 ventas) cargado en una
  // transacción que se deshace, cuántos bloques lee cada función de entrada de módulo (las seis del marco, Productos, el plan del
  // piso, el ritmo de venta, el stock por sede, el resumen de Finanzas). Frena si una lee más del 25 % sobre `presupuesto.json`.
  "pruebas:presupuesto-rendimiento",

  // Descuento de campaña EXACTO, al céntimo (ADR-0302; reemplaza el .90 de ADR-0182): la base da lo mismo que la caja,
  // registrar_venta y separar_prendas aceptan el descuento exacto y rechazan el del .90, y la migración se puede pegar
  // dos veces. ROLLBACK.
  "pruebas:campana-redondeo",

  // La puerta de la tienda online (ADR-0408): el rol `tienda_web` no toca ninguna tabla y solo ejecuta `retail.tienda_*`
  // (nada más que anon), cada una security definer y cerrada a public, anon y authenticated; y la portada elige bien la
  // campaña vigente. ROLLBACK.
  "pruebas:tienda-puerta",

  // Configuración ▸ Tienda web (ADR-0408, act. 6): la web solo muestra tiendas encendidas, abiertas y completas (nombre web,
  // dirección y el WhatsApp del QR del club, un solo número); no se enciende una incompleta ni se repite un nombre; los plazos
  // no van en cero ni negativos y el umbral no pasa de 3; guarda el líder o quien tiene Configuración, y tienda_web solo lee
  // tienda_sedes. ROLLBACK.
  "pruebas:tienda-web-configuracion",

  // Tienda web ▸ Conf. Tienda (ADR-0518): el orden de las tiendas en la web (la primera de la lista es la primera, sin repetir, solo
  // tiendas abiertas, sin escribir si nada cambió), y lo que se agregue por actividad (mapa, foto, horario por días, cierres). ROLLBACK.
  "pruebas:tienda-web-conf",

  // Las cuentas de la tienda online (ADR-0408, actividad 2): correo y DNI únicos, los topes del cartel (club_intento) al
  // consultar y al registrar, la cuenta que se une a la ficha del Club sin pisar sus datos, el menor de 18 y el cumpleaños
  // imposible rechazados sin escribir nada, y `cuentas_web` cerrada a todos. ROLLBACK.
  "pruebas:tienda-cuentas",
  "pruebas:tienda-cuenta-simple",
  // Entrar con Google une la cuenta a la ficha que ya tenía ese correo (ADR-0469): el nombre debe parecerse, una sola ficha sin cuenta ni
  // archivar; el vínculo queda registrado y por avisar a la dueña; Avisar (módulo avisos_club) y Deshacer la unión (solo el líder) cierran
  // la cuenta sin tocar la ficha; y `tienda_mi_cuenta` no trae documento, celular ni dirección. ROLLBACK.
  "pruebas:tienda-vincular-google",

  // La Vitrina web y el catálogo de la tienda online (ADR-0408, actividad 3): el módulo nace sin rol y sin él no se lee ni guarda;
  // la versión frena a la segunda persona, mostrar varios es todo o nada y cada cambio deja su línea en la Actividad;
  // `tienda_catalogo` (solo de `tienda_web`) da solo lo publicado, al precio de la tienda elegida o, con «Todas», al mayor entre las
  // tiendas de la web (no hay precio web), con la campaña de la caja encima (ADR-0403), sus colores activos y las fotos del almacén
  // público. ROLLBACK.
  "pruebas:vitrina-web",

  // Tienda web ▸ Campañas (actividad 1): el módulo nace sin rol y sin él no se lee la lista; `fn_campanas_web` solo da campañas
  // aprobadas, activas y con descuento, mide su estado con la fecha de Lima y cuenta modelos; la tabla `campana_web_disenos` no la toca
  // nadie directo y sus CHECK dejan fuera todo lo que la tienda no conoce. ROLLBACK.
  "pruebas:campanas-web",

  // La llave de las campañas (ADR-0476): con «Campañas», «Campañas de la tienda web» o «Insignias» se crea, se guarda, se le ponen
  // prendas y se desactiva una campaña; sin ninguno, cada puerta la rechaza; una insignia que no es campaña sigue siendo de Insignias. ROLLBACK.
  "pruebas:campanas-llave-unica",

  // Campañas por sede (ADR-0486): una campaña rige en todas las tiendas (sin filas) o solo en las que se elijan; la caja DEBE dar el descuento
  // en su tienda y no lo acepta en otra (`registrar_venta`), el apartado nace con él solo ahí, la tienda web lo muestra desde su tienda y
  // sin sede nunca aparece una campaña limitada; el guardián falla si una de las cinco funciones deja de preguntar por la sede. ROLLBACK.
  "pruebas:campanas-por-sede",
  // ADR-0758: `campanas_firma` es una llave de contadores: cambia siempre que cambiaría la lista, y toda tabla del árbol sube uno. ROLLBACK.
  "pruebas:campanas-firma-barata",
  // ADR-0758: el pulso dice lo mismo que las siete preguntas que reemplaza, con sus permisos, y su migración aborta si falta un disparador.
  // ROLLBACK; toma la cola de etiquetas 3 s desde otra sesión, dos veces.
  "pruebas:pulso",
  "pruebas:campana-reglas",
  // Una insignia nunca baja el precio (ADR-0655, actividad 5): las que lo bajaban pasan a campañas con todo igual y el candado
  // `etiquetas_descuento_solo_campana` rechaza un descuento en una insignia por cualquier camino. ROLLBACK.
  "pruebas:insignias-sin-descuento",
  // «Llevar varias y pagar menos» (ADR-0655, actividad 6): la regla de los grupos (3x2, N por S/, la N.ª al X %), su reparto al céntimo
  // (con 300 tickets al azar) y guardar cada forma. ROLLBACK.
  "pruebas:ofertas-de-grupo",
  // La caja cobra «Llevar varias» (ADR-0655, actividad 6, parte 3): ventas de verdad por registrar_venta con un 3x2 —su parte por prenda,
  // omitida, de más, en una línea de varias, en borrador, con un descuento a mano sumado— y lo que lee la caja. ROLLBACK.
  "pruebas:caja-ofertas-de-grupo",
  // Los apartados con «Llevar varias» (ADR-0655, actividad 6, parte 4): apartar, quitar y sumar con un 3x2 (el trato guardado de ese día), la
  // vista previa y el total exigido, entregar, y que las migraciones viejas de los apartados se sigan pegando encima. ROLLBACK.
  "pruebas:apartados-ofertas-de-grupo",
  // La tienda web con «Llevar varias» (ADR-0655, actividad 7): la bolsa, «Separar» con lo que mostró, la parte que no cambia, la prenda que la
  // tienda quita al confirmar (las demás conservan su precio) y la venta al pagarse. ROLLBACK.
  "pruebas:tienda-ofertas-de-grupo",
  // «Gastar un monto y ahorrar» con escalones (ADR-0655, actividad 8, parte 1): el escalón alcanzado repartido al céntimo, toda la compra o
  // la campaña, lo que ya tiene otra oferta no cuenta, los choques, los dos arreglos de las cesiones y la tolerancia, la caja y un apartado. ROLLBACK.
  "pruebas:monto-con-escalones",
  // Ofertas por insignia (ADR-0655): una oferta que alcanza las prendas de unas insignias (a mano o por categoría), sumadas a sus categorías y
  // modelos; la caja, los grupos y el monto con ellas; los choques con la forma; guardarlas, su tope y su historia. ROLLBACK.
  "pruebas:ofertas-por-insignia",
  // Ofertas por variante (ADR-0682): una oferta que alcanza una talla y color en concreto, sumada a sus categorías y modelos; con variantes y
  // nada más no cae en las prendas de su campaña; la caja, la regla de una oferta guardada y la de todas de una vez dicen lo mismo; guardarlas,
  // su historia y lo que no se guarda (un modelo entero, un monto de toda la compra). ROLLBACK.
  "pruebas:ofertas-por-variante",
  // Cambiar la talla o el color de una prenda comprada con descuento no cobra el descuento otra vez (ADR-0655, Felipe 2026-11-14): el mismo
  // modelo, una talla más cara o más barata, otro modelo, una por varias y su mutante. ROLLBACK.
  "pruebas:cambio-mismo-modelo",
  "pruebas:cambio-con-comprobantes",
  // Los documentos de un cambio, vigilados (ADR-0671, parte 3): INV-30 calla con lo sano y grita con cada rama rota (sin comprobante nuevo,
  // nuevo − pagado ≠ diferencia, nota ≠ pagado, falta la nota, par roto, nota que se quedó por emitir), respeta el corte y lo corre el vigía;
  // y la fuente de metas reparte la diferencia (+ a quien atendió, − a quien vendió, sin lo de CLAURE). Con sus mutantes. ROLLBACK.
  "pruebas:cambio-con-comprobantes-vigia",
  "pruebas:aviso-dos-ofertas",
  // Tres candados de las ofertas (ADR-0655, casuística 2026-11-16): cesiones sin ciclo, la campaña que se achica bajo sus ofertas (fechas y
  // tiendas) y la revisión de choques de a una; con su control (sin el candado, el ciclo apaga las tres ofertas). ROLLBACK.
  "pruebas:ofertas-candados",
  // Las reglas de dinero que decidió Felipe el 2026-11-16 (ADR-0655): el tope de 70 % para toda forma, las bolsas fuera del monto y el
  // monto medido sobre lo que la prenda paga (también lo que exige registrar_venta); con su control. ROLLBACK.
  "pruebas:ofertas-tope-y-monto",
  // Una venta sin conexión cuya oferta cambió antes de subirla se acepta con lo que cobró la caja y queda marcada (ADR-0655, Felipe
  // 2026-11-16); en línea se sigue rechazando (el control), y los candados de la parte siguen sin conexión. ROLLBACK.
  "pruebas:venta-sin-conexion-oferta",
  // Una venta y una llegada hechas sin conexión quedan con la hora en que se hicieron (ADR-0725, Felipe 2026-11-30): la venta, solo el
  // mismo día y no antes de abrirse su caja; la llegada, hasta 7 días y sin entrar a un mes cerrado. En línea, ahora. ROLLBACK.
  "pruebas:hora-sin-conexion",
  // Una venta hecha sin conexión que llega con su turno ya cerrado queda en SU turno, sin cambiar el cierre (ADR-0780, Felipe 2026-12-29): a qué
  // caja entra y con qué hora, los bordes (reloj adelantado, después de cerrar, mes cerrado, otra tienda), que repetirla no la duplique y que el
  // diario no cuente dos veces el mismo efectivo; con su control. ROLLBACK.
  "pruebas:venta-tardia",
  // «Poner un %» (ADR-0669, Felipe 2026-11-16): cajones de % por tienda, una prenda en un solo lugar, quitar, los candados (tope 70 %,
  // tienda, «todas» solo un líder, el módulo) y lo que lee la hoja; con su control. ROLLBACK.
  "pruebas:rebaja-rapida",
  // Una campaña que solo tiene OFERTAS también sale en la Tienda web (ADR-0496, «Lo que NO cubre»): la lista, la portada y el diseño leen las
  // ofertas activas (la portada, solo las que rigen hoy, con el mayor %), un borrador no cuenta y, sin ofertas, todo queda idéntico. ROLLBACK.
  "pruebas:campana-con-ofertas",

  // La ficha de la tienda online y cuánto hay en cada tienda (ADR-0408, actividad 4): el nivel («hay», 3, 2, «Última», «—») cuenta
  // piso + almacén sin Cuarentena, sin lo apartado, sin el Taller ni las tiendas escondidas, baja al vender o apartar, respeta el
  // umbral de Configuración y NUNCA deja salir la cifra de 4 o más; la ficha de un oculto es null; precio por talla. Y UN SOLO
  // PRECIO (fn_tienda_precio_talla): la ficha, la bolsa, el catálogo y el look dicen el mismo precio de la misma prenda (con y sin
  // precio propio, campaña del modelo y de la categoría, «Todas»), ofrecen las mismas tallas (ninguna a S/ 0) y romper la pieza común
  // las cambia a todas juntas. ROLLBACK.
  "pruebas:tienda-ficha",
  // Qué hay por COLOR y TALLA en la tienda (ADR-0512, actividad 1): `tienda_filtros` dice qué variantes (prenda, color, talla) se pueden
  // separar en la tienda elegida o, con «Todas», en alguna de la web, con LA regla de «hay» (fn_tienda_disponible) y lo que la tienda
  // ofrece (fn_tienda_precios); coincide con el catálogo, baja al vender o apartar, no cuenta lo retirado, lo de S/ 0, lo no publicado,
  // el Taller ni lo escondido, NUNCA deja salir una cifra y es solo de tienda_web; con 10 mutantes. ROLLBACK.
  "pruebas:tienda-filtros",
  // La huella del catálogo web (cambiar-de-modulo#11): `tienda_catalogo_version` cambia con una venta, un precio, una campaña que empieza mañana
  // (sin escribir nada), una foto, la Vitrina, una insignia, una familia, «quedan pocas», una sede, un recorte, el Taller y una función que se
  // reemplaza; no con una caja ni un cliente; recorre las funciones de las tres lecturas y falla si leen una tabla que la huella no mira; con 2
  // mutantes. ROLLBACK.
  "pruebas:tienda-catalogo-version",
  // Las dos huellas de la tienda y los niveles aparte (ADR-0760): una venta que no cambia un nivel no mueve ninguna; con 6 mutantes. ROLLBACK.
  "pruebas:tienda-huellas",
  // Los vocabularios guardados por versión (ADR-0765, 20261223035000): escribir en cualquiera de las 11 tablas sube la versión del catálogo
  // (también una sentencia sin filas); una sede, una categoría o un color nuevo lo ve otra cuenta en la petición siguiente; abrir caja, bajar
  // al piso, vender y cerrar NO la suben; las 7 tablas que suma la migración solo las escriben funciones de configuración o de catálogo; un
  // líder, una integrante y una terminal leen las mismas filas y quien no tiene acceso, ninguna; ninguna política mira la fila; y lo que
  // Vender, Existencias y el marco sacan de la copia es lo que devolvían sus consultas de antes. Con 5 controles. ROLLBACK.
  "pruebas:vocabularios-version",
  // Las insignias en la ficha de la tienda (ADR-0489): la ficha trae las de Catálogo ▸ Insignias que alcanzan al modelo (a mano en una variante
  // que se ofrece o por su categoría), activas, aprobadas, vigentes hoy y de su tienda, por grupo y nombre; una insignia CON descuento no sale
  // aparte (su descuento es el chip de la campaña: con varias, la de mayor %); la función de adentro es interna y `tienda_web` solo llama a la
  // ficha; la migración se pega dos veces. ROLLBACK.
  "pruebas:tienda-insignias",
  // El dibujo elegido de una insignia (ADR-0490): la columna `etiquetas.icono` (vacía = según el nombre, solo exige su forma), `fijar_icono_etiqueta` con la
  // llave de cada etiqueta (Insignias para una insignia suelta; Campañas, Campañas web o Insignias para una campaña), crear una insignia con su dibujo, y que
  // `tienda_ficha` lo traiga en `{id, nombre, icono}`. ROLLBACK.
  "pruebas:insignia-icono",
  // La propuesta k de la ficha de la tienda online (ADR-0408): «otra persona ya separó la última» solo cuando los pedidos web por
  // confirmar de OTROS clientes que recogen en esa tienda (y no vencieron) cubren lo libre de esa talla ahí (la pieza de la ficha);
  // lo propio, otra tienda, lo vencido y lo confirmado no cuentan; nunca una cifra ni quién; solo tienda_web. ROLLBACK.
  "pruebas:tienda-separadas",
  // Tienda web ▸ Tráfico (ADR-0495): los pasos anónimos se anotan solo por tienda_anotar_pasos — camino y departamento solo al entrar,
  // prendas y tallas que existen, «separó» de un pedido recién creado y una sola vez, máximo 20 por envío, la basura se descarta sin
  // error; la tienda no lee ni escribe la tabla directo; no se edita, no se borra ni se vacía; la migración se pega dos veces. ROLLBACK.
  "pruebas:tienda-trafico",
  // Tienda web ▸ Tráfico, lo que lee el ERP (ADR-0495): solo con el módulo; personas por su paso más lejano (el recorrido nunca crece hacia
  // abajo, «recogieron» del pedido entregado); solo quien entró en esos días; camino y ciudad de la primera entrada (los caminos suman el
  // total); «antes» del mismo largo; más de 200 pasos al día no cuenta; la ciudad de cada departamento; la migración se pega dos veces. ROLLBACK.
  "pruebas:tienda-trafico-resumen",
  // Higiene de índices (ADR-0763, 20261223032000): con la tabla crecida, cada lectura de Tienda web ▸ Tráfico entra por el B-tree de fecha
  // y ningún recorrido completo; 7 llamadas seguidas en una conexión leen lo mismo (la función arma su plan en cada llamada); la pantalla
  // responde igual que antes (md5); `produccion_fases` sin su índice repetido y sin gemelos en `retail`. Con 5 controles. ROLLBACK.
  "pruebas:higiene-de-indices",

  // Una tienda solo tiene piso, almacén y Cuarentena (ADR-0408, integración; Felipe 2026-10-15): así la web («hay») y la confirmación
  // de un pedido web cuentan lo mismo. Un rack, un lugar sin tipo o un rack traído del Taller se niegan; el Taller sigue con sus racks;
  // control sin el disparador. ROLLBACK.
  "pruebas:tienda-lugares",

  // El Inicio de la tienda online (ADR-0408, actividad 5): «Lo nuevo» por el PRIMER ingreso a una tienda en 30 días (no el Taller, no
  // una devolución), fijado o quitado en la Vitrina; «Más vendidos» por unidades en 30 días, 20 puestos y sin las cifras; ninguno con
  // las familias fuera de los motores (bolsas). Y los plazos de la ayuda: los de Configuración ▸ Tienda web y el de cambio de la caja.
  // ROLLBACK.
  "pruebas:tienda-inicio",

  // La tienda online carga rápido sin cambiar lo que muestra (2026-10-17): el precio de cada talla se calcula una vez por tienda, la
  // revisión «¿se puede mostrar?» está en PL/pgSQL y el catálogo devuelve EXACTAMENTE el JSON de su versión de antes. ROLLBACK.
  "pruebas:tienda-rapida",

  // La regla del precio por lotes (2026-10-31): `fn_precios_en_sedes` da el precio de antes en toda talla y sede, `fn_precio_en_sede` le
  // pregunta a ella, el catálogo, los looks y el precio de la tienda son idénticos a los de antes, y una carga del catálogo no pregunta
  // fila por fila (si Postgres deja de meter la regla en la consulta, la prueba lo ve). ROLLBACK.
  "pruebas:tienda-precio-por-lotes",

  // La base se cae sin llevarse al ERP (ADR-0450): `fn_salud()` («¿responde la base?», solo true y solo para anon/authenticated/service_role)
  // y los topes de conexión/tiempo del usuario de la tienda (20 conexiones, 5 s, 10 s en transacción quieta) que no tocan a nadie más
  // —ni a `postgres`, que queda como miembro de `tienda_web` por haberlo creado—, son idempotentes y no fallan sin usuario. ROLLBACK.
  "pruebas:base-resiliencia",

  // Los looks de la tienda online (ADR-0408, actividad 11): es el módulo de la Vitrina web (sin él no se lee ni se guarda); 2 a 4
  // prendas que se venden, y para mostrarlo cada una se ve en la web; la versión frena a la segunda persona; el lugar va de 1 a N sin
  // huecos; un look con una prenda que dejó de verse (o eliminada) no sale en la tienda; cada prenda vale EXACTAMENTE lo de la ficha
  // para las tallas de SU color en esa tienda (y el ERP muestra el mismo total), sus tallas son las que ofrece la ficha (ninguna a
  // S/ 0) y dicen «hay», nunca la cifra (con mutantes que lo prueban). ROLLBACK.
  "pruebas:vitrina-looks",
  // Vitrina ▸ Probador (ADR-0434, actividades 1 a 3): los recortes (leer y revisar son de la Vitrina, anotar también de quien edita el
  // catálogo; el PNG tiene que estar en el almacén; el recorte al subir una foto va sin el combo) y los largos (el propio y el típico,
  // de 5 a 250 cm, sin típico para vestidos, conjuntos, enterizos y faldas; no sube la versión de la vitrina) y la lista viva. ROLLBACK.
  "pruebas:vitrina-probador",
  // «Arma el tuyo» en la tienda (ADR-0434, actividad 4): entra lo publicado con largo (el propio manda) y un recorte LISTO del almacén
  // público; cada COLOR con su precio (el del look de CAYLA, con una campaña solo en el negro la beige no baja) y su nivel por tienda
  // (sin Cuarentena, apartado ni Taller; nunca la cifra de 4 o más); con qué colores combina; solo tienda_web; un mutante. ROLLBACK.
  "pruebas:tienda-probador",
  // Los looks que el cliente guarda desde el probador (ADR-0434, actividad 8): de 2 a 4 prendas que se ven en la web, el mismo look una
  // sola vez (su huella), nombre del día, tope de 30, quitar sin borrar, renombrar, leer con «ya no está», y cerrar o eliminar la cuenta
  // los quita como a los favoritos; solo tienda_web. ROLLBACK.
  "pruebas:tienda-looks-guardados",

  // El motor del pedido web (ADR-0408, actividades 7-9): separar no toca el stock; confirmar reserva con el motor de Apartados
  // (almacén primero) y Vender ya no la vende; dos por la última (uno reserva, el otro sin stock, y quién separó antes, también
  // con dos sesiones a la vez); anular libera; el cierre de 24 h no toca lo confirmado; un pago nunca pasa el total; el n.º de
  // operación y el aviso de la pasarela no se duplican; el efectivo en la caja abierta; permisos y transiciones imposibles. ROLLBACK.
  "pruebas:pedidos-web-motor",

  // Pedidos web en el ERP (ADR-0408, act. 8): el módulo nace solo del líder y su candado es `fn_pedido_web_exigir`; los plazos
  // salen de Configuración ▸ Tienda web; el aviso de 48 h calla con adelanto y una prenda por conseguir o en camino; enviar desde
  // otra tienda arma un traslado que se reserva solo al llegar (y vuelve si se anula); Catálogo dice «tiene pedidos web». ROLLBACK.
  "pruebas:pedidos-web-erp",
  // «Dar más tiempo» y «Volver a abrir» (ADR-0724): el extra mueve el reloj de su etapa (cerrar, anular sin pago, avisar sin recoger)
  // en la base y en la lectura; no pasa de una etapa a otra; un vencido vuelve a «por confirmar» con su cierre anotado y se confirma;
  // un anulado, uno viejo o uno con su cupón devuelto no; escribiendo directo no se reabre ni se toca el extra. ROLLBACK.
  "pruebas:pedidos-web-mas-tiempo",
  // El aviso en el celular de la sede (ADR-0582): cada pedido nuevo deja su ficha (y nace aunque la cola falle); activar pide el
  // módulo y la sede; el envío lleva solo los teléfonos de esa sede y vuelve a preguntar el permiso; lo viejo o cerrado no sale. ROLLBACK.
  "pruebas:pedidos-web-push",
  // La bolsa y «Separar» de la tienda online (ADR-0408, actividad 7): la bolsa da el precio de la tienda elegida (o el mayor) con
  // la campaña y solo «alcanza / hay» por tienda, nunca la cifra; separar vuelve a calcular cada precio, crea el pedido por
  // confirmar SIN tocar el stock y la misma marca da el mismo pedido; cada cliente ve solo sus pedidos (el código de recojo, recién
  // listo); el cierre programado usa el plazo de Configuración ▸ Tienda web; solo tienda_web y service_role. ROLLBACK.
  "pruebas:tienda-bolsa",
  "pruebas:tienda-empresas",
  // El Club en la cuenta de la tienda online (ADR-0408, actividad 12): favoritos y «Avísame» idempotentes y solo de su cuenta (la
  // ajena no se toca), con sus topes; «hay» sin Cuarentena ni lo apartado no anota; «Mi cuenta» con el cumpleaños y el vale de la
  // caja, las novedades (primera llegada, sin carga inicial) desde la visita anterior; «Esperan una talla» del ERP con el módulo y
  // sin datos personales; un favorito que ya no se ve en la web no cuenta en el globo del corazón; una espera anotada en una tienda
  // que después se escondió se lee como «cualquier tienda» en todas partes (y llega); y los mutantes que la prueba nota. ROLLBACK.
  "pruebas:tienda-club",
  // El aviso al entrar de la tienda online (ADR-0408, Felipe 2026-10-14): solo lo que hoy está a favor de la persona —el cumpleaños
  // disponible, el vale disponible y la talla que esperaba y llegó—, lo MISMO que dice «Mi cuenta» ficha por ficha, sin escribir nada
  // (no mueve la visita de «Mi cuenta») y solo de `tienda_web`; una espera en una tienda que se escondió de la web es «cualquier
  // tienda»; tres mutantes que la prueba nota. ROLLBACK.
  "pruebas:tienda-avisos",
  // Recomendaciones (ADR-0408, Felipe 2026-10-15): la tienda escribe por su puerta (texto limpio de 10 a 1000 letras, una tienda de la
  // web o CAYLA en general, 3 por día, la misma marca no se guarda dos veces) y ve solo las suyas; el ERP lee con su nombre, marca,
  // responde una vez y archiva, solo con el módulo y firmado; los candados de la fila; al anonimizar se quedan sin su nombre ni sus
  // datos; y los mutantes (puerta, tope, marca, módulo, anonimización) que la prueba nota. ROLLBACK.
  "pruebas:recomendaciones-web",
  // Libro de Reclamaciones de la tienda (ADR-0679, Felipe 2026-11-18): la hoja se guarda sin cuenta, con número correlativo por año sin
  // saltos y los datos de CAYLA copiados; cada campo malo se rechaza sin gastar número; la misma marca es la misma hoja; 5 por hora por
  // huella de ip (sin huella se guarda igual); la constancia pide id y marca; nada de lo escrito cambia ni se borra. ROLLBACK.
  "pruebas:libro-reclamaciones",

  // Cobrar dentro del pedido web (ADR-0408, act. 9): la hoja sabe si hay caja abierta y quién anuló cada pago; lo anulado con
  // plata por devolver no sale de la lista; un adelanto y el resto lo dejan pagado; el n.º de operación no se repite (también con
  // dos sesiones a la vez); el efectivo en el cuadre, y el anulado sale de la caja abierta del día (si la tiene); el token sigue
  // al contenido y la hoja puede preguntar por un pago en duda. ROLLBACK.
  "pruebas:pedidos-web-cobrar",

  // Entregar un pedido web y su boleta (ADR-0408, act. 10): con el pago que completa el total nace la venta (una línea por prenda,
  // un «anticipo» por lo pagado, en la caja abierta) y su boleta PENDIENTE, sin tocar el stock; entregar con el código de 4 cifras
  // saca cada prenda con la salida de su línea de venta (mal escrito, nada); dos veces no duplica; lo que viaja no se entrega; la
  // venta por entregar no se anula, cambia ni devuelve; Finanzas cuenta su efectivo como el de Apartados. ROLLBACK.
  "pruebas:pedidos-web-entregar",

  // Anular un pedido web PAGADO que no se entregó (ADR-0408, Felipe 2026-10-15): todo o nada; las prendas vuelven a estar libres, cada
  // pago se devuelve por su medio (el efectivo, de la caja de hoy), la venta se anula entera y la boleta se libera sin transmitir o sale
  // su nota de crédito; si se está mandando o pudo llegar a SUNAT, nada; Finanzas sigue cuadrando. ROLLBACK.
  "pruebas:pedidos-web-anular",

  // Redondeo del EFECTIVO (ADR-0311): S/ 0.10 es la moneda más chica y la ley solo permite bajar (100.19 → cobra 100.10).
  // La base (fn_redondeo_efectivo) y la caja dan lo mismo en los 99 999 montos de 0.01 a 999.99. ROLLBACK.
  "pruebas:redondeo-efectivo",

  // «Quién vendió» (ADR-0163): la venta guarda a quien atendió (asesora_id) Y a la sesión, «Ventas de hoy»
  // la firma con quien atendió y queda una sola registrar_venta. Cada caso termina en ROLLBACK.
  "pruebas:vendedora-en-venta",

  // La lista de lo vendido hoy (Caja, Vender, Facturación): una fila por venta aunque tenga dos
  // comprobantes y sin las anuladas (20260921103000). Cada caso termina en ROLLBACK.
  "pruebas:ventas-del-dia",

  // Anular una venta libera su comprobante pendiente (20260921121500): no queda uno en la cola de
  // SUNAT con su botón «Transmitir» de una venta que ya se devolvió. Cada caso termina en ROLLBACK.
  "pruebas:anular-venta-comprobante",

  // Quién pide y quién confirma la baja de un comprobante (ADR-0673): pedirla es de la sede del comprobante, y «anulado» lo
  // escribe solo la llave de servicio (`fn_confirmar_baja_sunat`). Cada caso termina en ROLLBACK.
  "pruebas:anular-comprobante-permisos",

  // Un comprobante no nace sobre una venta anulada (20260921161500): ni por `emitir_comprobante`, ni por
  // un insert directo, ni convirtiendo una proforma. Cada caso termina en ROLLBACK.
  "pruebas:comprobante-venta-anulada",

  // Una tienda con DOS series de nota de crédito, BC.. (boletas) y FC.. (facturas), y cada nota con la letra de su
  // original; nombres que SUNAT rechaza (NC01) no se registran; la nota sin su serie no gasta números (20260929170000).
  "pruebas:notas-credito-serie-por-letra",

  // Apartar stock (ADR-0141): una venta, un traslado o un ajuste no se llevan lo apartado; quién puede apartar y
  // liberar; RLS y privilegios; y el contador de cada fila siempre cuadra con la suma de sus apartados abiertos.
  // Cada caso termina en ROLLBACK.
  "pruebas:apartar-stock",

  // Bajada al piso (ADR-0208, paso 1): bajar_al_piso es todo o nada, pide el módulo «Bajada al piso» (Existencias no lo
  // da), firma el responsable, un reintento con la misma marca no baja dos veces y con otra lista no repite nada, y sus
  // filas del libro son las mismas que las de «Reponer». Cada caso termina en ROLLBACK (la de concurrencia commitea y
  // no corre aquí: solo contra un Postgres desechable).
  "pruebas:bajada-al-piso",

  // «Subir a almacén» (ADR-0300): `retirar_del_piso` sube varias tallas del piso al almacén en UNA transacción (el movimiento
  // contrario a `bajar_al_piso`). Todo o nada (una talla que no alcanza no deja subir ni la que sí), una marca por lista que
  // hace seguro reenviar tras un corte, mismo módulo y mismo Responsable que «Retirar del piso», y la misma fila del libro
  // que escribe `mover_entre_piso_y_almacen`. Cada caso termina en ROLLBACK.
  "pruebas:retirar-del-piso",

  // Capacidad del piso por sede (ADR-0329, actividad 6 de ADR-0328): la siembra (TRU 600 contada, AQP 1800 y LIM 180
  // provisionales, con los nombres de producción y los locales); `fn_capacidad_piso` para líder, colaboradora y terminal, 42501
  // para la cuenta de afuera; `fijar_capacidad_piso` solo del líder, con firma, historial y Actividad, «sin cambios» al
  // reintentar y PT409 si otra persona la cambió; los candados de la tabla (capacidad calculada, rangos, solo tiendas); «por
  // cuadrar» (cuadrado_en) y la carrera de tres sesiones: el segundo guardado de una sede espera al primero, otra sede no. ROLLBACK.
  "pruebas:capacidad-piso",

  // La vara de CAYLA como respaldo de Frescura (ADR-0208, act. 2026-10-07; 20261008120000): solo la llave de servicio guarda
  // (`guardar_frescura_vara_cayla`), reemplaza la foto entera y una corrida vacía no toca nada; el esquema niega ventana, cifras
  // y nivel inválidos; el líder lee (`fn_frescura_vara_cayla`), afuera recibe `frescura_sin_permiso`, la tabla directo no; y el
  // parche anclado de `fn_frescura_sede` deja pasar a `service_role` (el cron) y sigue cerrada sin claims, con md5 verificado. ROLLBACK.
  "pruebas:frescura-vara-cayla",

  // Plan del piso, grupos del mix (ADR-0329, actividad 12 de ADR-0328): los 8 grupos con su rol y de qué lado del riel están; las 42
  // categorías entran con la propuesta por prefijo, todas «por revisar»; `fn_grupos_mix` y `fn_categorias_grupo_mix` para quien ve el
  // módulo «Plan del piso» (el líder siempre; una colaboradora o una terminal solo si su rol lo recibe; sin él, 42501 `plan_piso_sin_modulo`; la cuenta de afuera, 42501); `fijar_grupos_de_categorias` solo del líder y TODO O NADA (con firma,
  // historial, «sin cambios» al reintentar y PT409 si otra persona cambió una, sin guardar ninguna del lote); los candados de la tabla
  // (un vestido no va a «accesorios», un cinturón no va entre los jeans, una categoría en dos grupos, un rol inventado) y el módulo
  // sin rol. Cada caso termina en ROLLBACK.
  "pruebas:plan-piso-grupos",

  // Plan del piso, foto del espacio (ADR-0329, actividad 12 de ADR-0328): `fn_registrar_espacio_piso` toma, de hoy, UNA fila por (tienda con
  // piso × categoría activa) —sin el Taller, una tienda apagada ni una sin piso—, con lo colgado EXACTAMENTE como lo muestra la pantalla
  // (`fn_piso_plan_lectura`) y lo cuenta `fn_existencias_base`; una categoría sin nada queda en 0; correrla dos veces el mismo día deja la
  // primera foto aunque el stock se mueva; «piso cuadrado» solo para la sede que cuadró; ni `authenticated` ni `anon` la ejecutan;
  // `fn_espacio_piso` es de quien ve el módulo «Plan del piso» Y opera esa sede (42501 sin el módulo, para otra sede, una cuenta de afuera o una sede nula); y los candados de la tabla. ROLLBACK.
  "pruebas:plan-piso-foto",

  // «Cuadrar el piso» (ADR-0328, decisión técnica 4): `cuadrar_piso` pasa al piso, de una vez y todo o nada, lo que el almacén
  // tiene libre y nadie escaneó como guardado (y sube lo escaneado que el sistema creía colgado). Solo un líder confirma; lo
  // apartado, la cuarentena, lo archivado y lo de prueba no se mueven; las «no cargadas» se guardan y no se aplican; la
  // previsualización y el cuadre usan la MISMA cuenta; un almacén movido después del escaneo lo rechaza; la misma marca no
  // cuadra dos veces; Frescura no lo lee como bajadas (núcleo) y lo bajado llega con edad desconocida. Cada caso en ROLLBACK.
  "pruebas:cuadrar-piso",

  // «El barrido del piso» (ADR-0690, actividad 1): un barrido abierto por sede al que se suma quien llega; cada lectura es una
  // fila con quién y a qué hora, y dos personas en la misma prenda se SUMAN (no se pisan como en Conteo); el mismo lote
  // reenviado no cuenta dos veces; lo escaneado no se edita ni se borra; un barrido cerrado no recibe lecturas; abrir y
  // escanear no tocan stock; 1.200 lecturas entran dentro del statement_timeout. Cada caso en ROLLBACK.
  "pruebas:barrido-piso",

  // «El barrido del piso» (ADR-0690, actividad 5): confirmar corrige piso y almacén en los dos sentidos con traslados internos, todo o
  // nada y con la MISMA cuenta que revisar; no toca lo apartado, lo archivado, lo de prueba ni lo que se movió durante el barrido; lo no
  // cargado queda con dónde lo tiene el sistema; exige «todo escaneado», frena con un conteo abierto; la misma marca no confirma dos
  // veces; cancelar no mueve nada. Y los relojes (actividad 6): solo el primer cuadre de la sede reinicia demanda y arranque; un
  // segundo barrido no, un cuadre del almacén sí. Cada caso en ROLLBACK.
  "pruebas:barrido-piso-confirmar",

  // «Tickets compartidos» (ADR-0701, ADR-0511 paso 2): la asesora manda a la caja de su sede el ticket armado en el piso; la caja lo
  // abre y pasa a ese equipo. Quien ve Vender en esa sede; prendas y total como la web; el mismo id reenviado no crea otro; termina
  // UNA vez (tomado o descartado), nunca se borra; tope de 20 esperando. Cada caso en ROLLBACK, salvo la carrera de dos equipos que
  // abren el mismo ticket (con COMMIT, en su sede «ZZ Tickets carrera»): solo uno se lo lleva.
  "pruebas:tickets-compartidos",

  // La caja registra la bajada que se olvidó (ADR-0321): `bajar_al_piso_desde_vender` pide VENDER (no Existencias: la
  // Terminal de ventas baja), baja solo lo que falta para el ticket (0 si otra persona ya la registró), lo apartado no
  // cuenta, sin almacén libre no mueve nada, firma el responsable, la misma marca no baja dos veces, y su fila del libro es
  // la de «Reponer» con la nota «Bajada registrada desde Vender». Cada caso termina en ROLLBACK.
  "pruebas:bajada-desde-vender",

  // «La tengo en la mano» (ADR-0328, actividad 9): `bajar_en_mano` corrige el almacén (+1 «Encontré prendas», con la nota
  // automática) y cuelga la prenda con la MISMA bajada de `bajar_al_piso`, todo o nada; corrige solo si el almacén no tiene
  // ninguna libre, no toca lo apartado ni lo que nunca entró a la tienda, topa 5 correcciones por prenda y día, firma el
  // responsable, la misma marca no escribe dos veces (tampoco desde otra tienda), el tope cuenta el día de Lima, Frescura la
  // ve como bajada real y «Eliminar con historia» no se frena. Cada caso termina en ROLLBACK (las carreras con COMMIT
  // —`pruebas:bajar-en-mano-concurrencia`, el candado de la prenda y el de la marca— solo corren con BASE_DESECHABLE=1, no aquí).
  "pruebas:bajar-en-mano",

  // Nuevo producto con su stock de hoy (ADR-0212): el producto y la carga inicial son todo o nada (sin tienda, otra tienda,
  // un Taller «al piso» o un rol sin «Bajada al piso» no dejan ni el producto), las cantidades entran como «carga_inicial»
  // al almacén (o al piso con UNA bajada), firma el responsable, el mismo token no carga dos veces, la carga es solo para
  // prendas sin movimientos en esa tienda, y la firma de la RPC sigue a la de crear_producto_con_variantes. Cada caso
  // termina en ROLLBACK.
  "pruebas:alta-con-stock-inicial",

  // Nuevo producto con la carga inicial cerrada (ADR-0328 act. 2026-10-28): las unidades entran como llegada del proveedor
  // (recibir_lote) en la misma transacción que el alta; sin proveedor, sin unidades o con un nombre repetido no queda nada; el
  // mismo token no recibe dos veces; los permisos de la sede son los de recibir. Cada caso termina en ROLLBACK.
  "pruebas:alta-con-llegada",

  // Temporadas como atributo (ADR-0246): la lista cerrada de 9, el calendario de SENAMHI (lo que ya empezó no se mueve;
  // solo el líder corre una fecha futura), una temporada por prenda (color → producto → categoría), asignar todo o
  // nada con firma y rastro, el alta con p_temporada, el año por fecha de llegada y la guarda de la migración.
  // Cada caso termina en ROLLBACK.
  "pruebas:temporadas",

  // Bajadas tardías (ADR-0208, paso 1): fn_bajadas_del_piso reconstruye el piso antes de cada bajada y cuenta las
  // ventas de los minutos siguientes; anuladas, entregas de apartado y la «Prenda sin registrar» no cuentan, y si el
  // stock no cuadra con el libro la fila sale «dudosa». Desde el paso 2 de Frescura 3c: el cálculo vive en un núcleo
  // interno, los retiros del piso se descuentan («corregida»), la carga inicial se marca y las dos guardas md5
  // abortan ante un parche en vivo. Cada caso termina en ROLLBACK.
  "pruebas:frescura-bajadas",

  // La lectura de Frescura del piso (paso 3 de Frescura 3c, ADR-0208, ADR-0246, ADR-0248): fn_frescura_sede (qué
  // prendas entran, las marcas de venta, interno y edad desconocida de cada evento del piso, la temporada con el fin de
  // la estación de su última llegada, tardías y dudosas), fn_confianza_registro (por tienda y mes de Lima, sin la carga
  // inicial ni lo corregido, solo bajadas de hace 20 minutos o más) y fn_es_llegada, comparada con el predicado vivo de
  // fn_resumen_comparacion. Candado de líder, una llamada al libro y al núcleo, y la guarda md5. Cada caso en ROLLBACK.
  "pruebas:frescura-lectura",

  // La libreta de «Ya decidí» de Frescura del piso (paso 4b, ADR-0208): frescura_decisiones rechaza en la BASE cada estado
  // imposible (dos decisiones actuales, anular lo que no es una decisión, editar o borrar) y cada candado tiene su
  // mutante; anotar y anular firman, se protegen del reintento y de la carrera; la lectura por sede; y eliminar un
  // producto con historia conoce la libreta. Cada caso termina en ROLLBACK salvo las carreras, que limpian lo suyo.
  "pruebas:frescura-decisiones",

  // «Reposición» no toca el piso (ADR-0208, paso 1): un ajuste «Reposición» en el piso se rechaza, suba o baje, con
  // cualquier escritura del motivo; el almacén, «Conteo físico», el Taller y «Reponer» siguen igual; quien no puede
  // ajustar sigue viendo el mensaje de permiso; y la migración se pega dos veces sin borrar los parches en vivo de
  // registrar_movimiento. Cada caso termina en ROLLBACK.
  "pruebas:reposicion-piso-cerrada",

  // Marca de mover_interno (ADR-0208): «Reponer» y «Retirar del piso» mandan una marca por intento; el reintento con
  // los mismos datos devuelve el mismo movimiento sin mover nada, con otros datos se rechaza, la marca se mira antes
  // de pedir responsable, la tabla de marcas no se edita ni se borra, la migración aborta si el cuerpo vivo cambió y
  // bajar_al_piso (sin marca) sigue igual. Cada caso termina en ROLLBACK.
  "pruebas:mover-interno-marca",

  // Separaciones (ADR-0166): separar con adelanto en custodia, entregar cobrando el saldo con el precio
  // congelado, vencer con 2 días de gracia, devolver el 100% y que el arqueo de caja cuadre al céntimo.
  "pruebas:separaciones",

  // Apartar con descuento a mano (ADR-0584): se guarda con su motivo y la entrega lo lleva a la venta; cada regla (motivo,
  // «Otro» sin detalle, argumento pasado el 15 %, bajo el costo, Líder pasado el 35 %) rechaza igual al apartar que al vender,
  // porque la regla vive en dos lugares; la lista de apartados dice el motivo de cada prenda (20261030234000); y las dos
  // migraciones se pegan dos veces. Cada caso: ROLLBACK.
  "pruebas:apartar-con-descuento",

  // Conteo vacío (ADR-0174): cerrar_conteo rechaza un conteo sin prendas (hint conteo_vacio) y lo deja abierto para
  // contar o cancelar; con prendas cierra como siempre; la migración se puede pegar dos veces. Cada caso: ROLLBACK.
  "pruebas:conteo-vacio",

  // Rediseño de Conteo (20260930010000/010100): la foto al abrir (solo stock > 0, la sububicación y la categoría del
  // conteo), vacío ≠ 0, verificar / recontar / confirmar, cierre con pendientes solo si es parcial y nunca con
  // diferencias sin confirmar, y el «debe haber» leído al verificar (venta antes o después de contar: sin falso
  // faltante, el ajuste va sobre el stock actual). Incluye un control que demuestra que la prueba muerde. Cada caso: ROLLBACK.
  "pruebas:conteo-rediseno",

  // Conteo I (ADR-0328, 20261004230000/230100): desde una terminal, el cierre de un conteo y la recepción de un traslado
  // heredan la firma de la operación si es del mismo día (otro día, o sin nadie, piden el nombre una vez); el primer conteo
  // completo de cada lugar es «de arranque» (motivo conteo_arranque: no es merma) y uno parcial, de categoría o de prueba no
  // lo consume; «Aplicar todos completos» marca «aplicada sin contar» y el historial lo suma aparte. Con controles que muerden
  // por mutación. Cada caso: ROLLBACK.
  "pruebas:conteo-firma-arranque",

  // Conteo ▸ «Completar todo» de una tarjeta (ADR-0328; Felipe, 2026-10-05; 20261022145000): cuenta las tallas pendientes con
  // `conteo_contar` y las marca `completada_con_atajo` (SIGUE contando: vale para el arranque y para la exactitud; la marca solo
  // informa en Revisar). No pisa lo contado a mano, es idempotente, todo o nada, y contar a mano la línea apaga la marca. Con
  // controles que muerden por mutación. Cada caso: ROLLBACK.
  "pruebas:conteo-atajo-tarjeta",

  // Candado solo-RPC (ADR-0119): authenticated y anon no escriben directo en ventas, venta_items,
  // venta_anulacion_items, clientas, conteos ni lotes; las RPC siguen escribiendo. Cada caso: ROLLBACK.
  "pruebas:candado-ventas",

  // Anular solo el mismo día (PL-29): anular_venta rechaza una venta de un día anterior en hora de Lima
  // (incluida la de ayer 23:59, que ya es «hoy» en UTC) y acepta la de hoy. Cada caso: ROLLBACK.
  "pruebas:anular-venta-mismo-dia",

  // Anular desde la misma tienda: anular_venta deja anular a alguien de la tienda de la venta o a un líder, igual
  // que corregir_pagos_venta. Con control (sin el candado, sí anulaba). Cada caso: ROLLBACK.
  "pruebas:anular-venta-misma-sede",

  // Anular una venta con la prenda dañada (auditoría 2026-11-28, N.º 1): «Dañada para reparar», «para donar» y «devolver al
  // proveedor» entran a la cuarentena y a Dañadas como en aprobar_devolucion, la pérdida se cuenta al resolverla (no al anular),
  // y una dañada de CLAURE deja el Diario de CAYLA en 0. Con controles que deshacen la migración por partes. ROLLBACK.
  "pruebas:anular-venta-danada-a-cuarentena",

  // Permisos de Producción y de quien no inició sesión (ADR-0722; auditoría 2026-11-28, N.º 21, 22 y 33): sin sesión solo las 5
  // funciones públicas, las dos funciones viejas de abrir cerradas a la sesión y las siete de la orden piden el módulo. ROLLBACK.
  "pruebas:candado-produccion-y-anon",

  // El token sigue al contenido (/chaos 2026-10-13): en las diez funciones de Ventas y Caja con p_token, el mismo token
  // con otro contenido se rechaza (token_reusado), el resolver dice «hecho» o «no llegó» (definitivo) y espera al envío
  // que todavía guarda. Con controles. Cada caso: ROLLBACK (la concurrencia, dos sesiones que terminan en ROLLBACK).
  "pruebas:token-sigue-al-contenido",
  // ADR-0401 (/chaos de Inventario 2026-10-14): el token sigue al contenido en ocho funciones de Inventario, el resolver revisa
  // un traslado, y los topes de notas, llegada y motivo de ajuste.
  "pruebas:inventario-token-y-textos",
  // ADR-0494 (/chaos 2026-10-23, CON-06): «Conté y hay otro número» viaja con lo que había al contar; si otra venta o movimiento lo
  // cambió, la base rechaza todo el ajuste y dice qué cambió. Sin `esperado`, como antes. Con control y dos sesiones en ROLLBACK.
  "pruebas:ajuste-lo-que-habia",
  // ADR-0416 (/chaos de Clientes, Colaboradores y Configuración 2026-10-15): NaN en metas, fondo de caja, club y lo que quedaba fuera
  // de Compras; la ficha de un cliente con algún dato, un cumpleaños que existe y no futuro; anonimizar solo un líder. Con controles.
  "pruebas:clientas-y-metas-candados",
  // ADR-0404: lo contado de más al recibir un traslado queda como sobrante a revisar, fuera del stock.
  "pruebas:traslado-sobrantes",
  // ADR-0404 (act. 2026-12-05): «salió del origen» descuenta también de la fila sin lugar (el Taller no tiene lugares), primero del
  // lugar de envío del origen y nunca de la cuarentena. Prueba la función viva; con control y la migración re-ejecutable. ROLLBACK.
  "pruebas:traslado-sobrante-sin-lugar",
  // ADR-0405 (/chaos de Catálogo 2026-10-14): precio y costo NaN y nombres sin tope rebotan en la tabla. Con control.
  "pruebas:catalogo-montos-y-textos",
  // ADR-0409 (/chaos de Producción 2026-10-14): el token sigue al contenido en seis funciones del Taller, el IGV de una factura
  // de insumos va de 0 a 18 %, y un NaN en sus montos rebota en la tabla. Con controles.
  "pruebas:produccion-token-y-montos",
  // ADR-0415 (recomendaciones de /chaos aplicadas): precio y costo de prenda hasta S/ 5 000; la entrega de una orden no es anterior a
  // hoy; al cerrar, hasta el doble de lo pedido por talla. Con controles.
  "pruebas:recomendaciones-produccion-catalogo",

  // El efectivo de una caja abierta nunca queda bajo cero (/chaos 2026-10-13): egreso, reembolso, vuelto de un cambio, anular
  // y corregir el pago; el borde exacto en S/ 0; la cifra solo para quien cierra la caja; el segundo retiro espera al primero.
  // Con control. Disparadores diferidos: cada caso corre `set constraints all immediate` y termina en ROLLBACK.
  "pruebas:caja-efectivo-no-negativo",
  // ADR-0630: con la caja cerrada, un líder corrige lo que no es efectivo (Yape → QR, la máquina de una tarjeta); el efectivo, un
  // no líder, el efectivo con cuenta, una máquina que no cobra ahí y un mes cerrado DEBEN bloquear. Control: `-- --sin-migracion`.
  "pruebas:corregir-pagos-caja-cerrada",
  // ADR-0412 (/chaos de Finanzas 2026-10-14): NaN, tope de S/ 1 000 000 y textos con tope en Finanzas; la caja fuerte no queda bajo
  // cero (disparadores diferidos: cada caso corre `set constraints all immediate`); un gasto anterior al inicio de Finanzas. Con controles.
  "pruebas:finanzas-montos-y-caja-fuerte",

  // Montos válidos en Ventas y Caja (/chaos 2026-10-13): ni NaN ni infinito en apertura, cierre (tampoco en blanco), egresos y
  // reembolsos; el vuelto con tope de S/ 500; el reembolso de una devolución ≥ 0 y con uno de los cinco medios. Con controles.
  // Cada caso: ROLLBACK.
  "pruebas:ventas-montos-validos",
  // La cola de impresión (vender en el piso, la boleta sale en la caja): una pedida viva por venta, dos cajas no toman la misma.
  "pruebas:cola-de-impresion",
  // La cola de etiquetas (el celular pide, la Brother del almacén imprime): un toque es una tanda, aunque lleguen dos a la vez;
  // lo que no es una lista de prendas con cantidades se rechaza; sin la sede, 42501. Con control. Cada caso: ROLLBACK.
  "pruebas:cola-de-etiquetas",

  // El documento del comprobante (/chaos 2026-10-13, decisión de Felipe): boleta con DNI de 8 dígitos y factura con RUC de 11,
  // en emitir_comprobante y en un disparador de respaldo; una boleta vieja sigue cambiando de estado y emitiendo su nota de
  // crédito. Con control. Cada caso: ROLLBACK.
  "pruebas:comprobante-documento-valido",

  // Candados de Apartados y Proformas (/chaos 2026-10-13): el celular «abcdefghi» ya no se descarta en silencio, una proforma
  // no nace vencida y no se marca con una venta de otras prendas. Con controles. Cada caso: ROLLBACK.
  "pruebas:apartados-proformas-candados",

  // Ventas online (ADR-0607): el canal marca el apartado en la misma transacción, un envío exige dirección, la puerta pide el módulo
  // y la venta hereda el canal al entregar; un apartado de tienda sigue igual. Con control. Cada caso: ROLLBACK.
  "pruebas:ventas-online-canal",
  "pruebas:ventas-online-motores",

  // El panel de Actividad no muestra las ventas archivadas como prueba (ADR-0159): fn_actividad y
  // fn_actividad_personas dejan fuera la fila de una venta con es_prueba; la fila queda en la tabla.
  // Con controles (sin la migración la fila sí sale). Cada caso: ROLLBACK.
  "pruebas:actividad-oculta-ventas-de-prueba",

  // Dónde se registró cada producto (ADR-0292): un disparador en productos anota la sede (terminal, x-ubicacion o sede de
  // partida), nunca frena un alta, y la web solo lee por fn_producto_origen (la tabla no tiene políticas). Cada caso: ROLLBACK.
  "pruebas:producto-origen",

  // Cuarentena no sale hacia la clienta (PL-78): un disparador en movimientos rechaza venta, cambio y apartado
  // desde una sububicación Cuarentena; liquidar sigue. Control con el disparador deshecho. Cada caso: ROLLBACK.
  "pruebas:cuarentena-no-se-vende",
  "pruebas:datos-sensibles-proveedores",

  // La cuarentena no se ajusta a mano (ADR-0328 act. 10): un disparador en movimientos rechaza todo `ajuste` sobre una
  // sububicación Cuarentena (descuadraría el stock contra prendas_danadas); sus puertas propias siguen y abrir_conteo
  // rechaza la cuarentena. En producción desde ~2026-10-05; sin archivo en main hasta el 14-oct. Control sin el
  // disparador. Cada caso: ROLLBACK.
  "pruebas:cuarentena-no-se-ajusta",

  // Una prenda solo se mueve en las sedes donde opera su empresa (ADR-0505): un disparador en movimientos rechaza la entrada,
  // el traslado, la venta y el ajuste de una prenda de CLAURE fuera de Lima, y uno diferido en productos no deja cambiarle la
  // empresa con stock fuera. Crear una de CLAURE en Lima sigue. Control sin el candado; la sonda de la migración. Cada caso: ROLLBACK.
  "pruebas:empresa-solo-en-sus-sedes",

  // El stock de una sede con dos empresas (Lima) se parte por dueño (ADR-0542): `stock_dueno` guarda solo lo de CLAURE y CAYLA es el
  // resto; un disparador en movimientos resuelve el dueño (elegido, o el único que tiene con qué; con dos, «elige de cuál es») y
  // CLAURE no sale de Lima; la red al cierre atrapa un reparto que no cuadra con el stock. Cada caso: ROLLBACK.
  "pruebas:stock-dueno",

  // «Ver el valor a costo» de Existencias (ADR-0557): una fila por sede y CERO filas sin el dinero de Compras (la puerta está en la base, y
  // quien solo la ve en Compras recibe solo su sede); lo dañado y lo de CLAURE van aparte; una prenda sin costo no suma y se cuenta; lo que
  // sube la Mercadería del Balance es valor + dañado + CLAURE. Cada caso: ROLLBACK.
  "pruebas:valor-inventario-existencias",

  // Cuánto de lo vendido es de CAYLA y cuánto de CLAURE (ADR-0532): en el Historial la suma de las empresas es el vendido de
  // fn_totales_historial_ventas con los mismos filtros; una prenda de CLAURE suma a CLAURE; en Caja, lo de cada turno es lo de
  // fn_resumen_caja; sin sesión no se lee; anon no ejecuta; aplicarla dos veces es inocuo. Cada caso: ROLLBACK.
  "pruebas:vendido-por-empresa",

  // La cuenta con CLAURE (ADR-0560): lo que una venta de CLAURE cobró en una cuenta de CAYLA, por día, medio y cuenta. Reparte cada pago en
  // proporción a las líneas de cada empresa; el efectivo, lo anterior al arranque, lo anulado y lo de una cuenta de CLAURE no entran; la
  // comisión del POS sale de su tarifa (nula sin ella); una devolución pagada desde una cuenta de CAYLA resta; un cambio se lista sin contar.
  "pruebas:claure-cuenta",
  "pruebas:empresas-aliadas",
  // ADR-0683: la llave de Lucode de una aliada va cifrada al Vault, nunca vuelve a la pantalla y solo el servidor la lee. ROLLBACK.
  "pruebas:empresas-aliadas-lucode",
  "pruebas:aliadas-balance",
  "pruebas:aliadas-cuenta",
  "pruebas:aliadas-cobro",
  // ADR-0683, actividad 5: una aliada nueva queda fuera de las campañas hasta que el Admin la enciende, y el reparto de gastos (Diario, cuenta y «lo que
  // falta del mes») vale para cualquier aliada, sin pasar de 100 % por tienda. ROLLBACK.
  "pruebas:aliadas-campanas-gastos",
  // ADR-0683, actividad 6: una línea de cualquier aliada (activa o dada de baja, desde su arranque) sale de las cifras de CAYLA: la regla de una línea,
  // la de lote, lo que el Inicio deja fuera de «Hoy» y lo vendido en un período. ROLLBACK.
  "pruebas:aliadas-cifras",
  // ADR-0683, actividad 7: las unidades de cada dueña por lugar (Existencias) y de qué empresas es cada venta (Historial), solo donde conviven dos. ROLLBACK.
  "pruebas:aliadas-filtros",

  // El Yape de Claudia sale de los números de CAYLA (ADR-0638, actividad 2 de Lima): la cuenta nace una y de CLAURE; vacía, nada cambia (16 huellas, con y sin los parches);
  // un Yape puesto ahí sale de BCP, de los saldos, del Flujo y del Balance y el Diario cuadra; nadie paga nada con ella, no aparece para elegir y un cobro Yape o Plin en su sede sí se puede.
  // Con CONTROL (sin cada parche, se rompe) y el censo de las columnas con llave a cuentas_dinero: una tabla nueva obliga a decidir. ROLLBACK.
  "pruebas:fuera-de-cayla",

  // Pagar a CLAURE (ADR-0560, actividad 2): un tipo más de movimiento de dinero, como el pago a SUNAT. Sale de un banco, sin destino, sin
  // comisión, de la empresa; solo el líder; el mismo token no lo duplica; baja el banco; el Diario lo asienta 479 | banco; el Flujo real lo
  // cuenta como salida; fn_claure_pagos lo lista y lo quita al anularlo; sin el módulo no se lee y anon no ejecuta. Cada caso: ROLLBACK.
  "pruebas:claure-pago",

  // El líder se lleva efectivo de la caja fuerte sin depositarlo todavía (ADR-0710): un «entre cuentas» de una caja fuerte a «Efectivo entregado
  // al líder». Es de esa sede; baja una y sube la otra; el mismo token no lo duplica; la caja fuerte no queda bajo cero; solo el líder, también
  // escribiendo directo en la tabla; el camino de vuelta sigue cerrado; después se deposita y se puede anular. Cada caso: ROLLBACK.
  "pruebas:lider-se-lleva",

  // El cierre de caja de Lima y CLAURE (ADR-0560, actividad 3): fn_claure_cierre da el saldo con Claudia al terminar el día de esa caja, lo del día
  // por medio y el efectivo de las ventas de la caja partido entre CAYLA y CLAURE (suma exacta de lo que espera la caja; la anulada no cuenta);
  // lo lee quien cierra esa caja aunque no tenga Finanzas, y solo el líder puede pagar; una caja de otra sede dice que no hay. Cada caso: ROLLBACK.
  "pruebas:claure-cierre",

  // CLAURE fuera de las cifras de CAYLA (ADR-0560, actividad 5): el Diario reclasifica lo vendido de CLAURE (7011 y el costo) a lo que se le debe
  // (479), así que el Estado de resultados, el Resumen y el Balance dejan de contarlo sin cambiar; cada asiento cuadra; una anulación o una devolución
  // lo deshacen en su día; el IGV y los cobros no se tocan; lo anterior al arranque, otra sede y lo de CAYLA tampoco; fn_claure_ventas_en lo dice
  // neto y solo lo lee quien ve Finanzas; el Flujo cuenta el pago a CLAURE como salida; las migraciones se repegan. Cada caso: ROLLBACK.
  "pruebas:claure-fuera-de-las-cifras",

  // CLAURE fuera del Inicio y del Observatorio (ADR-0560, actividad 6a): fn_item_es_de_claure es la regla de «esta línea es de CLAURE» (la de la actividad 5);
  // fn_claure_de_hoy dice cuánto de las ventas de hoy y de la semana pasada es de CLAURE (el Inicio lo resta de lo que lee de Caja); el Observatorio de todas
  // las tiendas y el de una tienda suman solo lo de CAYLA (una venta solo de CLAURE no cuenta ni como ticket; las prendas quietas, solo sus unidades);
  // lo anterior al arranque y la sede sin CLAURE no cambian; los candados; las migraciones se repegan. Cada caso: ROLLBACK.
  "pruebas:claure-inicio-y-observatorio",

  // CLAURE fuera de Rendimiento, metas y Comercial (ADR-0560, actividad 6b): once funciones suman solo lo de CAYLA con la regla de 6a (una venta solo de CLAURE no cuenta
  // como venta, la mixta por su línea de CAYLA, una devolución de una prenda de CLAURE no resta); lo anterior al arranque y la sede sin CLAURE no cambian. Cada caso: ROLLBACK.
  "pruebas:claure-rendimiento-y-metas",

  // CLAURE fuera del Club y de la ficha de la cliente (ADR-0560, actividad 6c): una prenda de CLAURE no da puntos del club (fn_club_monto_neto_venta), una compra solo de CLAURE no
  // cuenta como compra del club (fn_club_compras_netas) y la ficha (fn_clienta_compras/cambios/devoluciones) no la lista; la mixta y una devolución mixta sí; lo anterior al
  // arranque y la sede sin CLAURE no cambian. Cada caso: ROLLBACK.
  "pruebas:claure-club-y-clientes",

  // CLAURE fuera de Análisis y de los motores de decisión (ADR-0560, actividad 6d): trece funciones leen solo lo vendido de CAYLA con la regla de 6a (Análisis, Plan del piso, demanda,
  // plan de compra y su historial, rentabilidad, calidad por origen, costo estimado del Resumen, vitrina de la tienda web); lo anterior al arranque y la sede sin CLAURE no
  // cambian; las migraciones se repegan. Cada caso: ROLLBACK.
  "pruebas:claure-analisis-y-motores",

  // Apartados y pedidos web con prendas de CLAURE (ADR-0560, actividad 7): el adelanto de un apartado entregado (abonos de separacion_pagos) y el pago aprobado de un pedido web
  // despachado se le deben a Claudia desde que la prenda sale (el día de la venta), por su parte de CLAURE y en la cuenta donde cayeron; el efectivo no entra; mientras la prenda no
  // sale no se debe nada; lo cobrado de siempre no cambia; las migraciones se repegan. Cada caso: ROLLBACK.
  "pruebas:claure-apartados-y-pedidos-web",

  // Gastos por empresa (ADR-0560, actividad 8): la parte de CLAURE de un gasto de Lima (reparto por categoría: alquiler, luz, servicios básicos y mantenimiento 50 %; limpieza y bolsas 100 %) baja
  // lo que se le debe a Claudia (fn_claure_gastos, el aviso del cierre de caja) y sale del gasto de CAYLA en el Diario (479 al debe) y en el Estado de resultados; no cuenta el gasto de otra sede,
  // el anulado, el de una categoría sin reparto ni el de antes del arranque; los candados; las migraciones se repegan. Cada caso: ROLLBACK.
  "pruebas:claure-gastos-por-empresa",

  // El IGV de lo vendido de CLAURE se le descuenta a Claudia (ADR-0560, actividad 10): la boleta sale con el RUC de CAYLA y CAYLA paga ese IGV; el saldo del aviso del cierre de caja es cobrado − devuelto − IGV −
  // comisión − pagado − gastos suyos, con el IGV neto de devoluciones; la caja de otra sede sigue sin aviso; la migración se repega y, con un texto distinto en la función, aborta sin cambiar nada. Cada caso: ROLLBACK.
  "pruebas:claure-igv",
  "pruebas:claure-igv-lo-pone-cayla",

  // «Se queda con Claudia» al cerrar la caja (ADR-0560, actividad 11): el efectivo de CAYLA que ella guarda sale del cajón (traslado `claudia`, solo donde opera CLAURE), no llega a ninguna cuenta,
  // baja lo que se le debe (aviso del cierre y pantalla CLAURE), se asienta 479 al debe / 101 al haber, el libro no lo trata como depósito y el flujo lo cuenta como pago a CLAURE; los demás
  // destinos no cambian; la migración se repega y aborta con un texto distinto. Parte del estado de ANTES de la migración. Cada caso: ROLLBACK.
  "pruebas:claure-efectivo-claudia",

  // Servicios al 100 % de CLAURE (ADR-0560, actividad 12): la luz sigue 50/50; agua, internet y baño (servicios básicos, agua, internet) van 100 % a CLAURE; solo cambia el reparto (datos);
  // respeta un porcentaje cambiado a mano; la migración se repega. Parte del reparto de la actividad 8. Cada caso: ROLLBACK.
  "pruebas:claure-servicios-100",

  // Pérdidas y dañadas por dueño (ADR-0560, actividad 14): la merma, la anulación y la devolución dañada de una prenda de CLAURE no son de CAYLA (Pérdidas, calidad de dañadas, el Diario 6951 y las
  // mermas sin costo del Estado de resultados); lo de antes del arranque y lo de otra sede sigue siendo de CAYLA; la migración se repega y aborta con un texto distinto. Parte del estado de antes. Cada caso: ROLLBACK.
  "pruebas:claure-perdidas-y-danadas",

  // «¿Me alcanza?» sin la plata de Claudia (ADR-0560, actividad 16): fn_claure_saldo_a (lo que se le debe a una fecha: la misma cuenta que la pestaña CLAURE) y la proyección de caja que parte de lo que hay menos eso
  // (y lo dice en de_claudia); no suma si se le pagó de más; sin prendas de CLAURE da lo de antes; la migración se repega y aborta con un texto distinto. Parte del estado de antes. Cada caso: ROLLBACK.
  "pruebas:claure-proyeccion",

  // La pantalla del reparto de gastos con CLAURE (ADR-0560, actividad 17): fn_reparto_claure (todas las categorías activas con su parte) y guardar_reparto_claure (solo el líder; firma al responsable, deja el antes y el después en
  // la historia); lo que ya lee la tabla (fn_claure_gastos) toma el cambio solo; rango, nulo y categoría inexistente se rechazan; anon no ejecuta; la migración se repega. Cada caso: ROLLBACK.
  "pruebas:claure-reparto-pantalla",

  // El motor de demanda con CIFRA (ADR-0560, deuda de la actividad 6d): fn_motor_demanda_preparacion no cuenta lo vendido de CLAURE (una venta solo de CLAURE deja el resultado igual que sin venta; la misma con una prenda de CAYLA
  // sí aparece; un ticket mixto cuenta solo la línea de CAYLA; sin el parche de 6d sí contaba). Cada caso: ROLLBACK.
  "pruebas:claure-motores-con-cifra",

  // CLAURE de una pasada (ADR-0658): fn_lineas_de_claure marca las mismas líneas que fn_item_es_de_claure (seis ventanas, por sede, el borde del arranque;
  // dueño por producto y por la salida del libro; devolución, cambio, anotada y regularizada, venta anulada), y el plan del piso y el plan de compra
  // salen con el mismo md5 con el cambio y sin él (control: sin CLAURE ligada, la salida cambia). La web no la llama; la migración se repega. Lo mismo para
  // 20261203174000 (act. 2026-12-03): la demanda de Lima y de Trujillo y la preparación del motor de toda la red. Cada caso: ROLLBACK.
  "pruebas:lineas-de-claure",

  // Los cambios con prendas de CLAURE (ADR-0560, actividad 13): la plata sigue a la prenda que se lleva la clienta (CLAURE→CAYLA baja lo que se le debe, CAYLA→CLAURE sube con la diferencia, CLAURE→CLAURE solo la diferencia; el
  // efectivo y CAYLA con CAYLA no mueven nada); la pestaña, la proyección y el aviso del cierre dicen lo mismo; el Diario lo mueve entre 7011 y 479, cuadrado por cambio; la migración se repega y aborta con un texto distinto. Cada caso: ROLLBACK.
  "pruebas:claure-cambios",

  "pruebas:stock-huella",
  "pruebas:candados-pago-y-firma",

  // Dañadas (ADR-0328 act. 10): reportar desde Existencias mueve lo LIBRE del piso o del almacén a la cuarentena y abre
  // su fila (todo o nada, lo apartado no se mueve, firma, marca de reintento, candado de Existencias y de la sede);
  // «Se arregló» la devuelve al ALMACÉN, solo el líder y con nota; ninguna de las dos es pérdida (traslado interno);
  // los candados del esquema (tres orígenes, arreglo con nota, un movimiento por dañada); subir el archivo de la foto pide lo mismo que
  // registrarla (ADR-0775). Cada caso: ROLLBACK.
  "pruebas:danadas-reportar-arreglar",

  // Dañadas (ADR-0640): «Me equivoqué de prenda» devuelve la equivocada a su lugar y lleva la correcta (otra talla o color del mismo
  // modelo) a la cuarentena con dos traslados internos, nunca un ajuste; «No estaba dañada» la devuelve sin anotarla como arreglo ni
  // pérdida. Solo lo reportado en la tienda; lo libre, la marca de reintento y el candado de Existencias. Cada caso: ROLLBACK.
  "pruebas:danadas-corregir",

  // Dañadas (ADR-0640 act. 2026-12-05): el desenlace en palabras vive en UNA función, `fn_estado_danada_en_palabras`, que cubre
  // cada estado de la regla viva; toda función con el aviso «ya se resolvió como «…»» la llama (ninguna trae su propio `case`);
  // «Se arregló» y «Devolver al proveedor» que llegan tarde a una prenda que «No estaba dañada» lo dicen así, con su hint; la
  // migración se repega sin cambiar nada. Cada caso: ROLLBACK.
  "pruebas:danadas-estado-en-palabras",

  // Cron de SUNAT (PL-113): la llave de servicio toma la cola solo de las últimas 4 horas, sin claims el candado
  // sigue cerrado y las tres funciones de la cola la dejan pasar. Control sin la migración. Cada caso: ROLLBACK.
  "pruebas:sunat-reintento-por-cron",

  // Lo que SUNAT aceptó no retrocede (ADR-0386): una respuesta vieja de Lucode no pisa un aceptado ni un anulado (se
  // ignora sin error), el disparador de la tabla frena cualquier paso de estado que no existe, venga de donde venga, y lo
  // que ya intentó salir a SUNAT no se libera. La carrera de dos conexiones (commitea) va aparte, en EXCLUIDAS. ROLLBACK.
  "pruebas:sunat-estado-no-retrocede",

  // Lo que respondió SUNAT lo escribe solo el servidor (ADR-0675): `actualizar_transmision_comprobante` es de `service_role`;
  // ni la integrante de la sede ni el líder lo escriben con su sesión. ROLLBACK.
  "pruebas:actualizar-transmision-permisos",

  // Devolver insumos (ADR-0133, F3b): lo devuelto vuelve al último lote del que salió la orden, el costo de
  // tela/avíos de la orden queda neto, anular devuelve todo al estante y quien no opera el Taller no puede.
  // Cada caso termina en ROLLBACK.
  "pruebas:insumos-devolucion",

  // Candados de unidad de Insumos (ADR-0554, actividad 0): una tela se mide en metros, un insumo con historia no cambia de
  // tipo ni de unidad (la historia se lee del catálogo, así que una tabla nueva queda cubierta sola), un código no se repite
  // aunque cambien mayúsculas o espacios, y la propia migración se detiene si ya hay datos que la contradicen. ROLLBACK.
  "pruebas:insumos-candados",

  // La tela con sus colores (ADR-0554, actividad 1): `crear_material` y `agregar_colores_a_material` arman la tela y sus colores todo o nada, con el código
  // que pone la base y el saldo inicial solo del líder; un reintento con el mismo token no duplica nada; una tela repetida AVISA y dice cuál; el nombre, el
  // código, el tejido y la merma de un color son los de su tela; y los estados imposibles (un color dos veces, kilo sin medidas, NaN, unidad cambiada) no caben. ROLLBACK.
  // Un invisible pegado de la web (ancho cero, BOM, guion suave) no crea dos veces la misma cosa en ningún vocabulario.
  "pruebas:clave-texto-invisibles",
  "pruebas:materiales",
  // Medio botón no existe: lo que se cuenta de uno en uno (unidad, cono, par, docena) no admite partes.
  "pruebas:medio-boton-no-existe",

  // Corregir y eliminar un ingreso de insumo (ADR-0570, actividad 6a; migración 20261030134000): el lote se corrige o queda en cero con su marca, el libro deja el ingreso y el par «deshago + anoto»,
  // el saldo y el valor del color cuadran, un lote que ya se usó no se toca, es del líder, la historia no se edita ni se borra, y la migración se pega dos veces. ROLLBACK.
  "pruebas:insumos-corregir-ingreso",

  // Directorio de proveedores de Producción (ADR-0133, F4a; D-H): solo el líder lo ve y lo escribe (por RPC),
  // RUC/CCI/celular se normalizan y se rechazan con mensaje claro, nombre y RUC no se repiten, se archiva sin
  // borrar, la lista suma lotes y total comprado, y un lote no acepta un proveedor del directorio de Compras.
  "pruebas:proveedores-produccion",

  // Comprobantes de Producción (ADR-0133, F4b; D-H): las reglas de la factura de Compras (ADR-0035) sobre su propio libro —
  // contado exige pago por el total exacto, crédito exige vencimiento, idempotente por token, el total impreso se cuadra
  // con tolerancia, anular exige motivo y no se puede con pagos; solo el líder lee y escribe; líneas y pagos son inmutables.
  "pruebas:comprobantes-produccion",

  // Por pagar de Producción y consolidado D-I (ADR-0133, F4c): un pago parcial o con varios medios baja el saldo, nunca lo supera ni
  // se repite con el mismo token; solo el líder paga; la deuda consolidada suma Compras y Producción por proveedor y el IGV del mes
  // suma los dos libros menos las notas de crédito. Cada caso termina en ROLLBACK.
  "pruebas:por-pagar-produccion",

  // Recibir insumos contra un comprobante de Producción (ADR-0133, F4d): un lote por línea con el costo de la línea, nunca más de lo
  // facturado, lo que no llegará se cierra con motivo, idempotente por token, lo recibe quien opera el Taller SIN ver montos, y con
  // mercadería recibida el comprobante no se puede anular. Cada caso termina en ROLLBACK.
  "pruebas:recibir-comprobante-produccion",

  // Candado del dinero de Producción (ADR-0133, F4e; D-G): un colaborador del Taller no lee los costos de lotes, movimientos ni órdenes por la
  // API directa (privilegio por columna) pero sigue recibiendo, descontando y cerrando órdenes; el líder los lee solo por fn_costos_*; la vista
  // v_insumo_saldos está cerrada; y una guardia avisa si una columna nueva queda sin SELECT. Cada caso termina en ROLLBACK.
  "pruebas:candado-dinero-produccion",

  // Modelo nuevo desde la orden de producción (ADR-0361, segunda parte): `abrir_produccion_con_modelo_nuevo` crea el modelo y abre su orden en UNA
  // transacción y con UN token; la usa quien opera el Taller sin editar el catálogo (el modelo nace pendiente) y el líder (nace aprobado); tallas y colores
  // salen del vocabulario; una producción pide precio y una muestra no; un nombre repetido trae el id del existente. Aplica la migración dentro de cada
  // caso y hace ROLLBACK: no deja rastro en el Postgres compartido.
  "pruebas:abrir-produccion-modelo-nuevo",

  // Vista puente de la planilla de Dynamic (ADR-0133, F7; D-33): agrega la planilla YA PAGADA por sede y período (personas, pagado, provisiones, costo total),
  // solo períodos pagados y sin el grupo «prueba», oculta grupos de menos de 3 personas, no expone a nadie identificable, es security_invoker (sin permiso en
  // Dynamic sale vacía) y sin Dynamic en la base la migración no falla. Arma el stub de Dynamic dentro de cada transacción y hace ROLLBACK.
  "pruebas:planilla-por-sede",

  // Recorrido de PUNTA A PUNTA de Producción por el ERP (ADR-0133): proveedor → comprobante (Por pagar, Deuda consolidada, IGV) → recepción por un colaborador del Taller sin ver montos →
  // pago → orden con insumos → cierre (stock, movimientos, costo de la variante) → traslado a la tienda → lo que ven Inventario y el líder. Una transacción con ROLLBACK; corta en el primer paso que falle.
  "pruebas:produccion-punta-a-punta",

  // Cotización de maquila externa (D-82/D-31, ADR-0156): cargarla es solo del líder (RLS), la vigente es la más
  // reciente que no venció (nunca la primera), una vencida o sin ninguna da null (nunca un precio inventado),
  // cualquier sesión la lee (D-80: la tienda ve el mismo costo de referencia que el Taller) y los dos estados
  // imposibles del esquema (vence antes de empezar, precio negativo) no llegan a existir. Cada caso: ROLLBACK.
  // Estaba en EXCLUIDAS de `ci-paridad.test.ts` a la espera de confirmarse en un Postgres real (medida en rojo,
  // 10/11, en el stack donde se escribió): 11/11 en un Postgres 17 desechable con las migraciones y el seed —
  // cableada el 2026-09-27.
  "pruebas:cotizaciones-maquila",

  // Movimientos con «Referencia» (ADR-0127): el número del traslado/conteo viaja en cada fila,
  // «Traslado 24» / «Boleta B001-000184» / «F001-210» encuentran su proceso, y la lista y las
  // tarjetas de arriba cuentan lo mismo. Cada caso termina en ROLLBACK.
  "pruebas:fn-movimientos-referencias",

  // Filtro de búsqueda especial de Movimientos (ADR-0127, migración 20260921153700): nombre + color + talla en
  // cualquier orden y con plurales, sinónimos de color y singulares, comparado contra los MISMOS casos que la
  // versión TypeScript (filtro-busqueda-especial.casos.json); texto raro/vacío no revienta y no busca nada;
  // RLS + permisos de `fn_movimientos_variantes`/sus ayudas; y `fn_movimientos`/`fn_movimientos_resumen` usan
  // esta misma búsqueda. Complementa a `fn-movimientos-referencias` (esa prueba el número de proceso; esta, la
  // prenda) — no son la misma prueba. Cada caso: ROLLBACK. Estaba en EXCLUIDAS a la espera de confirmarse en un
  // Postgres real (medida en rojo, 134/146, en el stack donde se escribió): 146/146 en un Postgres 17 desechable
  // con las migraciones y el seed — cableada el 2026-09-27.
  "pruebas:fn-movimientos-busqueda-especial",

  // Movimientos leído desde la tienda (ADR-0234): el traslado que llega cuenta en «Entradas» y en «Traslados», una
  // operación es lo guardado de una sola vez sobre un mismo documento (el cambio cuenta una vez; dos ventas en una
  // transacción son dos), los ajustes van aparte y quien no opera la sede no ve sus cifras. Cada caso en ROLLBACK.
  "pruebas:movimientos-desde-la-tienda",

  // «Colgada en piso» y «Guardada en almacén» como tipos de Movimientos (ADR-0345): el filtro de la lista y los grupos de
  // las cifras las separan por el par de lugares (almacén → piso / piso → almacén), «interno» las sigue sumando, el
  // parche es re-pegable. Cada caso en ROLLBACK.
  "pruebas:movimientos-colgada-y-guardada",

  // Un ajuste no es la primera carga (ADR-0235): la base rechaza un ajuste que sería el primer movimiento de una prenda
  // en la tienda (`ajuste_sin_historia`) y `cargar_stock_inicial` la carga como entrada, todas o ninguna, al almacén o
  // al piso con su bajada; después, un ajuste de verdad pasa como siempre. Cada caso en ROLLBACK.
  "pruebas:ajuste-no-es-primera-carga",

  // La carga inicial se cierra por sede (ADR-0328, actividad 4): las tres puertas de carga inicial cargan hasta la fecha de
  // la sede (inclusive) y se cierran al día siguiente; registrar_movimiento no escribe «carga_inicial»; «Encontré prendas»
  // pide nota, solo suma y es la entrada de lo que aparece con la carga cerrada; quién mueve la fecha (el líder aprieta,
  // el Admin afloja) y el guardián de la columna. Fechas relativas a fn_hoy_lima(): sin bomba de calendario. Y la siembra de
  // Felipe en las TRES tiendas (TRU, AQP y LIM al 15-oct; el Taller sin fecha) sobre producción en miniatura, con un reloj
  // puesto a mano: abiertas el 15-oct hasta las 23:59:59 de Lima, cerradas desde el 16-oct 00:00. ROLLBACK.
  "pruebas:cierre-carga-inicial",

  // Descontinuar/reactivar en bloque desde la Tabla de Productos (ADR-0254): todo o nada, al reactivar revisa marca y
  // proveedor como «Editar» y nombra la prenda que falla; sin permiso lo dice en palabras. Cada caso en ROLLBACK.
  "pruebas:productos-estado-en-bloque",

  // Saldo por prenda de Movimientos (ADR-0234, saldo): cada movimiento dice cuántas quedaron en la tienda al terminar
  // su operación, leído de `fn_ledger_puntos` (la bajada no lo cambia, la cuarentena lo baja, el último es el stock
  // de hoy); otra sede no vuelve y sin sesión no responde. En ROLLBACK.
  "pruebas:movimientos-saldo",

  // Existencias: una puerta, un candado; y «Ajustar» de una vez (ADR-0240). «Reponer», «Retirar del piso» y «Apartar»
  // piden su módulo en la base, mover_interno y apartar_stock ya no se llaman desde afuera (y bajar_al_piso sigue
  // bajando), y ajustar_inventario es todo o nada con marca de reintento. Cada caso en ROLLBACK.
  "pruebas:existencias-candados-y-ajuste",

  // Resumen de Inventario v2 (ADR-0121): días con stock reconstruidos del ledger,
  // demanda por FK, costo verificado. Cada caso termina en ROLLBACK.
  "pruebas:fn-resumen-variantes",

  // Resumen: comparar dos períodos (ADR-0129): stock al inicio y al cierre reconstruido del ledger,
  // importe y costo de lo vendido, solo líder. Cada caso termina en ROLLBACK.
  "pruebas:fn-resumen-comparacion",

  // Ledger de piso/almacén con UNA sola fuente (ADR-0202): `fn_resumen_comparacion` y `fn_ledger_timeline` delegan de verdad en
  // `fn_ledger_puntos` (se lee su código, no se confía en que «den el mismo número»), reconstruyen el mismo stock y los mismos días
  // con stock para la misma ventana, la suma de `fn_movimientos` (Inventario ▸ Movimientos) cuadra con el ledger, y el stock de
  // piso/almacén de hoy es NULL —nunca un 0 inventado— en una sede que no los separa. Elige sus actores por rol (una tienda, un
  // admin, una colaboradora de otra sede), no por UUID, así que sobrevive a un reseed. Medido el 2026-09-25 en un Postgres 17
  // desechable con todas las migraciones y el seed: 48/48 dos veces seguidas, con la misma salida, en cuatro zonas horarias de
  // sesión, con un rol sin superusuario y en su lugar de este job (los 74 pasos en este orden, 74/74), sin dejar una sola
  // fila. Cada caso termina en ROLLBACK.
  "pruebas:fn-ledger-fuente-unica",

  // Ritmo reciente de Existencias (rediseño 2026-09-25): `fn_ritmo_reciente_json` reutiliza `fn_ledger_puntos`
  // (ADR-0202) en vez de sumar una cuarta reconstrucción del ledger, sus eventos coinciden exactos con los de
  // `fn_ledger_puntos` filtrado a 'piso', su permiso es el de todo el personal de tienda (nunca solo líder,
  // a diferencia de `fn_resumen_comparacion`), y una variante sin movimiento en la ventana igual aparece con
  // `[]` — nunca ausente. Cada caso termina en ROLLBACK.
  "pruebas:fn-ritmo-reciente",

  // Productos (ADR-0151): una prenda descontinuada no cuenta como «sin stock», «stock bajo» ni «para pedir»
  // (y por tanto no sale en «A quién pedirle»), el contador de arriba dice lo mismo que la lista de abajo, y
  // «N variantes» cuenta variantes, no filas de stock. Cada caso termina en ROLLBACK.
  "pruebas:productos-alertas-de-stock",

  // El dinero de Compras es solo del líder (ADR-0126): que un integrante no lea ni un monto —por
  // función, por tabla ni por el bucket de escaneos—, que recibir siga funcionando y que ninguna
  // migración le quite el candado a las cinco funciones de dinero (el riesgo residual del ADR).
  // Corre sobre una base NUEVA con todas las migraciones aplicadas en orden, así que además prueba
  // que las dos migraciones del cierre aplican limpias. Cada caso termina en ROLLBACK.
  "pruebas:dinero-compras",

  // CCI, Yape/Plin y titular del proveedor (ADR-0134): normaliza («+51 987 654 321», CCI con guiones),
  // rechaza lo inválido con mensaje claro, solo el líder escribe, los CHECK rechazan por su cuenta,
  // fn_proveedores() trae las 4 columnas con UNA sola firma, y la migración se puede pegar dos veces
  // sin perder nada. Cada caso termina en ROLLBACK.
  "pruebas:proveedores-cuentas",

  // Varios rubros por proveedor (ADR-0213): registrar/editar limpian la lista (espacios, vacíos, repetidos sin
  // tildes ni mayúsculas), «sin rubro» es {} y nunca NULL, el CHECK y NOT NULL rechazan por su cuenta, fn_proveedores()
  // devuelve la lista, UNA sola firma de cada función, Gastos sigue naciendo con {Gastos} y la migración se puede
  // pegar dos veces. Cada caso termina en ROLLBACK.
  "pruebas:proveedores-rubros",

  // Pagos de Compras endurecidos (ADR-0135): el total del papel con IGV incluido cuadra sin abrir el candado
  // (5 u × 10.00 … 100 u × 1.00; un +S/ 5 sigue rechazado), el pago desde el detalle es idempotente por token, el
  // reintento de un lote con saldo a favor devuelve el éxito original, las tres rutas rechazan fechas futuras o
  // anteriores a la emisión y montos de más de 2 decimales, el integrante sigue sin poder pagar, UNA sola firma
  // de cada función y la migración se puede pegar dos veces. Cada caso termina en ROLLBACK.
  "pruebas:pagos-compras-endurecimiento",
  // ADR-0421 (/chaos de Compras 2026-10-15): recibir y anular la misma factura no terminan las dos; el token sigue al contenido en la
  // factura y los pagos; NaN, IGV 0–18 %, emisión no futura, serie y vencimiento. Con controles (y anular que espera a la recepción).
  "pruebas:compras-candados-y-token",

  // Lo que le compré a un proveedor (ADR-0502, act. b): una compra recibida cuenta como origen Compras con el costo de su factura y para el
  // proveedor de la factura; lo sin factura y la carga inicial van aparte y nunca se suman a escondidas. Vigila el enlace con Compras. ROLLBACK.
  "pruebas:proveedor-prendas-origen",
  // Las ventas por día de cada proveedor (ranking de la lista, ADR-0521): una venta de hoy suma en su proveedor y una devolución resta; la suma
  // de 90 días no pasa lo vendido del ranking; sin el Taller; días acotados a 7–90; la llave. ROLLBACK.
  "pruebas:proveedores-ventas-diarias",
  // Proveedores no cargaba en las terminales de Almacén (20261116223000): fn_proveedores() pregunta el permiso de la plata UNA vez por
  // consulta, no por proveedor. Cuenta las llamadas con 20 proveedores más (deben ser las mismas), con su control. ROLLBACK.
  "pruebas:proveedores-permiso-una-vez",
  // El reparto entre proveedores (ADR-0521 act. c): en toda la base, lo vendido y el stock de todos los proveedores de una variante suman lo real
  // (por día y por sede); una prenda de dos proveedores no le cuenta a B las ventas de antes de que llegara lo suyo. ROLLBACK siempre.
  "pruebas:proveedor-reparto",
  // El costo de antes de la primera compra (20261205150000): la carga inicial se valúa con la primera fila del libro que LLEGÓ, también cuando
  // dos líneas de una compra empatan en la hora o dos compras se cruzan; pegarla dos veces no cambia nada y se niega sin su ancla. ROLLBACK.
  "pruebas:proveedor-reparto-desempate",

  // El reparto de un comprobante entre tiendas (ADR-0139) y su filtro «Destino»: 24 unidades repartidas 12/12, una suma distinta
  // de lo facturado se rechaza (por la RPC y por la base misma), una tienda no recibe más de lo suyo ni se «come» la de otra,
  // reasignar solo lo pendiente y solo un líder, el faltante es de una tienda concreta, un integrante no ve la parte de otra
  // tienda (RPC y RLS), el candado de dinero sigue en pie, `listar_compras` y `por_pagar_tramos` filtran por tienda de destino
  // con los subtotales cuadrando contra la lista y UNA sola firma de cada función. Usa el mismo seed que `dinero-compras`
  // (Felipe, Micaela, Textiles Andina, Tienda Lima/Trujillo, el Taller). Cada caso termina en ROLLBACK.
  "pruebas:compras-reparto",

  // Compras POR TIENDA (ADR-0184 sobre los roles por módulo de ADR-0161): sin módulo no se llega a ninguna tienda (ni con fila en
  // compradores_de_tienda); con módulo, a la suya y a las extra; una factura que gestiona otra tienda no se ve (ni cabecera, ni
  // líneas, ni pagos) y su parte sale por fn_mis_partes_de_compras / fn_mi_parte_de_compra sin el total de la factura; cada tienda
  // paga desde su tienda y hasta su parte (RPC y candado de esquema); anular/registrar solo sobre la gestora propia; una sola
  // firma y nada abierto a anon. Cada caso termina en ROLLBACK. Mismo seed que `dinero-compras`.
  "pruebas:compras-por-tienda",

  // El dinero de una factura partido por tienda (ADR-0184, F2): 24 unidades 12/12 = 708.00 y 708.00; costos de 3 decimales, 3 tiendas,
  // IGV del papel, boletas y regalos de costo 0 suman la CABECERA al centavo (aunque las líneas sumen distinto); dos lecturas dan lo
  // mismo; la vista respeta los permisos de quien la lee. Carga las tres migraciones DENTRO de cada caso, que termina en ROLLBACK.
  "pruebas:compras-parte-por-tienda",

  // Módulo Notas de crédito: el tablero trae notas y pendientes con sus montos (incluido el
  // monto_esperado del faltante cerrado y el a_favor de la nota que superó la deuda), registrar con
  // destino «a_favor» deja el mismo estado que la RPC de antes, con «reembolso» nacen nota y
  // devolución en UNA transacción (y si no sobra nada no nace ninguna de las dos), el buscador
  // encuentra por documento, proveedor y monto, el integrante no ve ni escribe nada, una sola firma
  // de cada función y la migración se puede pegar dos veces. Cada caso termina en ROLLBACK.
  "pruebas:notas-credito",

  // Arreglos que vivían SOLO en producción, traídos a main (ADR-0255, 20260928200000 y 20260928200100): mira el
  // ESTADO VIVO de la base, así que se pone roja el día que una migración vuelva a abrir una puerta (un `drop function` +
  // `create function` no conserva los `revoke`). emitir_comprobante / emitir_nota / fn_aplicar_movimiento /
  // recalcular_stock solo para su dueña (42501 para authenticated, anon y service_role); stock y movimientos sin
  // escritura directa para nadie de la app, con la lectura intacta (y los permisos, contra la lista EXPLÍCITA de
  // producción, también por columna); notas de crédito: un cierre deja de esperar su nota si tiene una atada o si el
  // comprobante ya tiene la de faltante; fn_rentabilidad solo para el líder; las dos migraciones pegadas sobre la foto
  // de producción (armada desde su propio texto, así que un cambio posterior legítimo no la pone roja) cambian solo lo
  // que dicen; y cerrar las puertas no rompe la tienda
  // (como authenticated, la venta con boleta y la devolución aprobada siguen emitiendo, con su control: sin el EXECUTE
  // de la dueña se caen). Cada caso termina en ROLLBACK.
  "pruebas:arreglos-en-vivo",
  // El aviso en vivo de stock y ventas por Broadcast (ADR-0759, 20261223015000 y 20261223020000): una venta avisa una vez por tabla y por
  // sede, sin datos de la fila; lo que se deshace no avisa; una venta nunca falla por el aviso (ni si `realtime.send` falla o falta); cada
  // cuenta escucha exactamente las sedes que lee en `stock` y `ventas`; las dos migraciones se pegan dos veces. Con 5 controles. ROLLBACK.
  "pruebas:tiempo-real-broadcast",

  // ── Pruebas que ya existían y pasaban pero no corrían en ningún sitio (cableadas el 2026-09-25) ────────────────────
  // Un script en `scripts/pruebas/` que nadie corre es una intención, no un candado (mismo problema que `deriva-produccion`,
  // abajo). Este bloque va en el MEDIO del job, junto a los de Compras, a propósito: cada fase de Finanzas anexa su paso al
  // FINAL, y un bloque nuevo también al final chocaría con ellas en cada merge.
  //
  // QUÉ SIGUE FUERA, y por qué: las pruebas que hoy están rojas (o que necesitan una base que este job no crea) no se
  // cablean —cablear una roja enseña a ignorar el rojo: el día que el job se ponga rojo por una de estas, nadie sabrá si es
  // un bug nuevo o el de siempre—. La lista, con el motivo de cada una, vive en `apps/web/lib/ci-paridad.test.ts`
  // (EXCLUIDAS), que corre en el job `verificar` y falla si un `pnpm pruebas:*` de package.json no corre acá NI está en esa
  // lista, o si un paso de este archivo llama a un nombre que package.json no declara. Cada una entra el día que se arregle.

  // Compras — faltantes con nota de crédito y pago por lote (ADR-0111): «estas N no van a llegar» con o sin nota, el pago de
  // varios comprobantes de un proveedor es todo o nada e idempotente por token, la nota suelta baja el saldo exactamente su
  // monto, el tope de recibir descuenta lo cerrado y las tablas append-only sostienen su RLS. Cada caso termina en ROLLBACK.
  "pruebas:compras-faltantes",

  // Pago por lote con VARIOS medios (ADR-0132): los medios se gastan en orden entre los comprobantes, Σ medios = total − saldo
  // a favor al centavo, todo o nada, un solo proveedor, tope por saldo, idempotente por token, y con UN solo medio escribe
  // exactamente lo mismo que `registrar_pago_compras`. Cada caso termina en ROLLBACK.
  "pruebas:pago-por-lote-medios",

  // Recibir un ENVÍO (ADR-0113): una guía con varios proveedores se registra entera o no se registra (un lote por proveedor,
  // atomicidad, un intento que falla no consume el token), lo fuera de comprobante lleva su origen, el envío interno confirma
  // un traslado sin crear stock de la nada, y la lectura es por sede sin escritura directa. Cada caso termina en ROLLBACK.
  "pruebas:recibir-envio",

  // Traslados: recibir sin perder nada (ADR-0239): entra ya lo que coincide y solo la línea con diferencia espera al
  // líder (que la hace entrar en el mismo lugar), piso o almacén al confirmar (el Taller usa el de siempre), una línea
  // que ya entró no se recuenta, anular devuelve cada prenda a su sububicación de origen (y se rechaza con conteo
  // empezado, sin motivo o desde otra sede; el mismo token no duplica), y el pedido para apartar se aparta cuando su
  // línea entra y vuelve a «pedido» al anular. Cada caso termina en ROLLBACK.
  "pruebas:traslados-recibir-sin-perder-nada",

  // Pedir a otra sede (ADR-0242 D-7): la reposición entre tiendas va en la tabla de pedidos de Apartados con la clienta
  // opcional. Pedir arma un grupo (las prendas repetidas se suman, el token no duplica) y no deja pedir más de lo
  // disponible, a la misma sede ni sin módulo; enviar arma UN traslado con todo el grupo (el reintento devuelve el
  // mismo); al llegar queda «recibido» sin apartar nada (parcial: lo que no llegó se cancela); cancelar; y Apartados no
  // ve la reposición mientras un pedido CON clienta se sigue apartando al llegar. Cada caso termina en ROLLBACK.
  "pruebas:pedir-a-otra-sede",

  // Pedidos que no se pierden (ADR-0328 act. 17): pedir para un cliente (también desde Vender) lo APARTA en la otra sede
  // (almacén primero) y el token no duplica; lo que allá no alcanza no deja nada a medias; lo colgado no sale en un paso
  // (subir_pedido_al_almacen, idempotente) y al salir la reserva se suelta; cancelar la suelta; anular el traslado la
  // vuelve a apartar; avisar al cliente solo tras llegar; fn_pedidos_por_atender (menú y 48 h) de los dos lados; la lista
  // «Para enviar» sale con el traslado a ESE destino y vuelve si se anula; Eliminar un producto la conoce. ROLLBACK.
  "pruebas:pedidos-que-no-se-pierden",

  // Indicadores de Compras (ADR-0111): las cifras de Por pagar, Recibir mercadería, Ingreso sin comprobante y Proveedores (deuda
  // por antigüedad, IGV del mes, concentración, quién cumple) son las de la lista, con permisos (integrante vs. líder, anon) y
  // el borde del día en Lima. Compara contra una línea base, no contra valores absolutos. Cada caso termina en ROLLBACK.
  "pruebas:compras-indicadores",

  // «Por pagar» muestra la parte de MI tienda (ADR-0187): una factura repartida 12/12 la ve cada tienda por su mitad gestione
  // quien gestione, el líder la ve entera, pagar la propia parte la saca de la deuda de esa tienda y no de la del líder, y las
  // cifras suben exactamente lo de mi parte. Una sola firma por función y nada abierto a anon. Cada caso termina en ROLLBACK.
  "pruebas:por-pagar-parte-de-mi-tienda",

  // El motor del stock (`fn_aplicar_movimiento`, principio 4): entrada/salida/ajuste/traslado aplicados a `stock` por su cuenta,
  // sin pasar por las RPC de negocio — no-negativo en salida, atomicidad del traslado, orden fijo de bloqueo contra deadlocks y
  // el signo del ajuste (ADR-0020/0023). Es la función que sostiene TODO el inventario. Cada caso termina en ROLLBACK.
  "pruebas:fn-aplicar-movimiento",

  // Totales de Caja y del Historial de ventas en la base (ADR-0191): `fn_totales_historial_ventas` y `fn_resumen_caja` dan
  // exactamente lo de sumar fila por fila lo que la RLS deja ver (líder y colaboradora), sin cortarse a las 1.000 ventas; el
  // sello de la caja cambia al anular una venta; anon no ejecuta ninguna. Siembra 3.000 ventas y hace ROLLBACK.
  "pruebas:totales-caja-historial",

  // Dos terminales a la vez sobre la misma prenda vendida (ADR-0189): cambio o devolución de la misma línea de venta ya no pasan
  // las dos; la segunda ESPERA a la primera (55P03 en `venta_items`) y la migración se pega dos veces sin duplicar parches. Si el
  // local no tiene una línea vendida con unidades libres, la parte de dos sesiones avisa que no corrió (no falla). ROLLBACK.
  "pruebas:concurrencia-linea-venta",

  // Candados en orden y doble clic (ADR-0190): dos operaciones que piden las mismas prendas en orden contrario ya no se cancelan
  // por deadlock (la segunda espera), el mismo token dos veces devuelve el MISMO id y mueve stock o dinero una sola vez, y las 5
  // funciones con parámetro nuevo quedan sin sobrecarga y sin abrirse a anon. Cada caso termina en ROLLBACK.
  "pruebas:concurrencia-orden-doble-clic",

  // Edición simultánea con versión (ADR-0193): dos personas abren la misma prenda o el mismo rol; la primera guarda y la segunda
  // recibe PT409 en vez de pisarla en silencio, la versión sube con cualquier escritura y no se fija a mano, guardar sin cambios
  // no la sube. Cada caso termina en ROLLBACK.
  "pruebas:edicion-simultanea",

  // Ficha de clienta v1 (D-76/D-77): registrar y editar no dan ni quitan ningún permiso de WhatsApp (desde ADR-0288 tanda 1b)
  // y guardar de nuevo NUNCA revoca uno ya dado; buscar y registrar clienta por DNI. Cada caso termina en ROLLBACK.
  "pruebas:clientas",

  // La ficha de clienta es del módulo «Clientas» y anonimizar borra todo (ADR-0249, actualización 2026-09-28): sus 11
  // funciones rechazan con 42501 `clientas_sin_modulo` a la cuenta cuyo rol no lo tiene (antes de pedir «Responsable») y la
  // política de la tabla le devuelve 0 filas; líder, persona y terminal con el módulo pasan. Registrar con el DNI de una
  // ficha archivada la reactiva (mismo id, historial, version+1). Anonimizar no deja el DNI, el nombre ni el celular en
  // clientas, clientas_fusiones ni en la actividad (Clientas y Apartados). Control sin el candado del módulo (el ataque
  // pasa), la PARTE 2 pegada una y dos veces, la PARTE 1 que hoy aborta sin pisar nada (la tanda 1a del club la superó) y
  // vigilantes que muerden; las cinco ramas de la actividad de un apartado; y dos cajas a la vez con el mismo DNI (dos
  // conexiones: la segunda espera en la lectura de la ficha). Cada caso termina en ROLLBACK (la carrera con COMMIT solo
  // corre con BASE_DESECHABLE=1, no aquí).
  "pruebas:clientas-modulo",

  // Un correo y un documento, una persona (Felipe 2026-10-14): el correo de otra ficha o de la cuenta web de otra ficha se
  // rechaza sin decir de quién es (ficha, cartel, tienda), también con dos escrituras a la vez y en una base sin la tienda;
  // `unir_clientas` ya no existe; entrar a la web cuenta para la conservación de 3 años; y al anonimizarse la ficha, su cuenta
  // web se cierra en la misma escritura (sin correo, usuario, favoritos ni esperas) y su usuario queda por borrar. ROLLBACK.
  "pruebas:clientas-correo",

  // El correo en «Editar» de la ficha (Felipe 2026-10-15, 20261015123000): `editar_clienta` (una sola firma, la de 11) lo guarda
  // normalizado, sin `p_correo` no lo toca y vacío lo borra; mal escrito → `correo_invalido`; el de otra ficha o con el que entra a
  // la tienda online la cuenta de otra → `correo_de_otra_ficha`, diciendo de cuál (también sin el disparador); nunca cambia el correo
  // de la cuenta web. `fn_clienta_tienda_online`: si tiene cuenta abierta y sus pedidos web en curso, con el candado del módulo. Y
  // pegar 20261015054000 después aborta sin pisar nada. ROLLBACK.
  "pruebas:clientas-correo-ficha",

  // El nombre de la ficha sale del padrón (Felipe 2026-10-15, 20261015133000): por la API (la web, el servidor del Club, la tienda)
  // un DNI solo guarda un nombre que un servidor anotó como lectura del padrón en la última hora (`nombre_sin_padron`); carné y
  // pasaporte, sin números (`nombre_con_numeros`); las lecturas, solo su huella y solo para service_role y tienda_web. ROLLBACK.
  "pruebas:nombre-del-padron",
  // «Mi cuenta» de la tienda online (Felipe 2026-10-15, 20261015131000 y 20261015132000): anonimizar espera un pedido web PAGADO (en
  // los tres caminos) y «a pedido suyo» va sin persona y con su nota; cambiar el correo de entrada (los topes de la 2b, el correo de una
  // sola persona sin decir de quién, el reenvío solo al correo pedido, el código de 5 intentos) y aplicarlo solo si se pidió;
  // «Restablecer acceso» desde el ERP (módulo, Responsable, la ficha de un uso guardada como sha256, la página pública con su tope por
  // ip); los intentos de contraseña; «Eliminar cuenta» (frena con pedidos en curso o apartados abiertos; si no, anonimiza y cierra la
  // cuenta); la limpieza al cerrarse por cualquier camino; todo como tienda_web; y el pegado. ROLLBACK.
  "pruebas:tienda-mi-cuenta",

  // Celular para la boleta (ADR-0288, «Actualización 2026-10-03 (o)», actividad 2): `agregar_celular_clienta` SOLO AGREGA. A
  // una ficha sin celular se lo deja normalizado (versión +1, una línea de actividad sin datos personales); a una que ya
  // tiene uno —el mismo u otro, también una socia con publicidad— no la toca y responde false (sin `revoca`); lo inválido,
  // una ficha archivada o inexistente y una cuenta sin el módulo «Clientas» se rechazan con su hint; `anon` no la ejecuta;
  // dos cajas a la vez se turnan (la segunda espera en `for update`); y un control sin la guarda, donde el celular SÍ se
  // pisa. Cada caso termina en ROLLBACK.
  "pruebas:agregar-celular",

  // Club de clientas, tanda 1a (ADR-0288 D-1, D-2 y CL-27): la venta se liga a la ficha que manda Cobrar (a la que quedó si
  // se unió; rechazo `clienta_anonimizada` o `clienta_no_existe` sin guardar nada), y sin clienta sigue igual; el documento
  // con tipo (DNI, carné, pasaporte), su formato y su único por (tipo, número); al registrar o corregir el documento se
  // ligan sus compras anteriores con boleta a ese documento, sin mover las de otra ficha; una sola firma de las RPC,
  // ayudantes sin EXECUTE, nada lee `clientas.dni`, md5 «después» = vivas; pegarla dos veces deja lo mismo y con una
  // función cambiada en vivo aborta sin pisar; y dos cajas a la vez, en dos conexiones: el mismo DNI (la segunda espera en
  // el alta) y una venta mientras otra caja une esa ficha (espera en la lectura de la ficha, antes de elegir a cuál se
  // liga). Cada caso termina en ROLLBACK (las carreras con COMMIT solo corren con BASE_DESECHABLE=1, no aquí).
  "pruebas:club-venta-ligada",

  // Club de clientas, tanda 1b (ADR-0288 D-4 reescrita, Ley 32323): dos permisos. Socia = su «sí» de palabra
  // (`unirse_al_club`: celular válido, documento y nombre, texto `club` vigente y la versión que se leyó; código C-0001
  // correlativo; idempotente); publicidad SOLO si ella escribió (`registrar_mensaje_publicidad`, `registrar_desde_whatsapp`;
  // un insert directo con otro medio lo frena el candado de la ley); la BAJA revoca en toda ficha con ese número y deja el
  // club. `club_permisos` y `club_textos` sin update, delete ni truncate (tampoco postgres) y sin API; candados de la
  // ficha; anonimizar escribe los `revoca`; unir pasa lo más antiguo y el código; registrar/editar sin el permiso de
  // WhatsApp; los textos v2 exactos; el WhatsApp de la tienda; el legado; md5 «después» = vivas, pegarla dos veces (entera
  // y por partes) deja lo mismo, con una función cambiada en vivo aborta sin pisar, ningún `into` en un texto que el SQL
  // Editor pueda confundir; y dos cajas invitan a la vez (la segunda espera en la lectura de la ficha). Cada caso termina
  // en ROLLBACK (la carrera con COMMIT solo corre con BASE_DESECHABLE=1, no aquí).
  "pruebas:club-permisos",

  // Club de clientas, tanda 1d (ADR-0288 D-6): «buscó y no había» y «se la probó y no la llevó» son la misma tabla
  // (`pedidos_no_atendidos.motivo`, con `razon` solo para «se la probó»; la llamada vieja de 5 parámetros sigue anotando
  // `no_habia_talla`; los rechazos no dejan fila; el esquema lo exige igual sin la función; lo de antes queda
  // `no_habia_talla`). Sin «es para regalo» (Felipe, 2026-09-30): la 1d no toca la venta ni la ficha. Una sola firma,
  // md5 «después» = viva, pegar las dos partes dos veces deja lo mismo, con la función cambiada en vivo aborta, la PARTE 2
  // aborta sin la 1, cada parte toma a lo más una tabla con `alter`, sin políticas ni `drop trigger` ni `select … into`
  // en un texto. Cada caso termina en ROLLBACK.
  "pruebas:club-se-probo",

  // Club de clientas, tanda 1f (ADR-0288 «Actualización 2026-09-30 (f)»): la lista y la ficha de /clientas. Su sede (la de
  // más compras NETAS en 12 meses; empate: la de su compra más reciente), última compra y frecuente (3 en 6 meses) con compra
  // neta (CL-25: una venta devuelta entera no cuenta, un cambio sí); cada filtro, el paginado y el término como
  // buscar_clienta; las cifras = el total de la lista; sin el módulo, clientas_sin_modulo; preferencias solo de una socia,
  // del catálogo y con candado de versión (anonimizar y unir las vacían); la historia del permiso en orden; md5 «después» =
  // vivas, pegarla dos veces deja lo mismo, con una función cambiada en vivo aborta sin pisar y ningún `into` en un texto
  // que el SQL Editor pueda confundir. Cada caso termina en ROLLBACK.
  "pruebas:club-lista-y-ficha",

  // Club de clientas, tanda 1g (ADR-0288 «Actualización 2026-10-01 (g)»): ella se une sola desde el cartel. El registro sin
  // sesión (`registrarse_en_el_club`, solo service_role): ficha nueva o reemplazo de sus datos sin moverle `club_desde` ni
  // el código, la prueba del consentimiento (pagina_cartel citando los términos y la casilla, sin persona), menor de 18,
  // versiones de los textos, celular nuevo que revoca y vuelve a dar la publicidad, archivada (no se reactiva) y anonimizada
  // (nunca se reusa); los límites del cartel (`club_intento`); quién puede llamar (anon y authenticated NO); la página y los
  // textos legales EXACTOS del documento aprobado; guardar_beneficios_club con su versión nueva de los términos; la
  // conservación de 3 años; md5 «después» = vivas, pegar las ocho partes dos veces deja lo mismo, con registrar_venta
  // cambiada en vivo aborta sin pisar, y cada `alter` de una tabla en uso en su parte. Cada caso termina en ROLLBACK.
  "pruebas:club-registro-cartel",

  // Puntos del Club, actividad 1: la base. El saldo guardado es SIEMPRE igual a la suma de los movimientos y nunca negativo; no se
  // gasta lo que no hay (puntos_insuficientes); solo una miembro gana puntos; una venta da puntos una vez y el cumpleaños una vez
  // por año; un movimiento no se edita ni se borra; la API no toca las tablas; guardar la configuración (solo el líder; cambiar lo
  // que valen los puntos o el canje rige a los 15 días) y que no toca club_textos. ROLLBACK (la carrera con COMMIT solo corre con
  // BASE_DESECHABLE=1, no aquí).
  "pruebas:club-puntos-base",

  // Puntos del Club, actividad 2: ganar al cobrar. Una venta de una miembro suma lo que PAGA (79.90 → 79; con descuento, cantidad
  // y varias líneas), no suma una ficha «Identificado» ni una venta sin clienta, el mes de su cumpleaños suma el regalo una vez, manda
  // la configuración del día de la venta, anular o devolver resta (reversa enlazada, nunca más de lo que tiene), el mismo token no
  // suma dos veces y, si sumar o restar falla, la venta y la anulación siguen. ROLLBACK.
  "pruebas:club-puntos-ganar",

  // Puntos del Club, actividad 3: canjear en un cupón. Un cupón NUNCA se duplica: una clave de operación (el doble toque devuelve
  // el mismo cupón y descuenta una vez; la misma clave con otra cosa se rechaza, también si llegan dos a la vez), un código único con
  // reintento sin canjes huérfanos y una devolución de puntos por canje, una sola vez. Mínimo y múltiplos, quién canjea, vencer (los
  // puntos vuelven y canjear libera primero lo vencido), la tabla no se edita ni se borra y la puerta de la tienda. ROLLBACK (la
  // carrera con COMMIT solo corre con BASE_DESECHABLE=1, no aquí).
  "pruebas:club-puntos-cupones",

  // Puntos del Club, actividad 4: cobrar con cupón (dinero y boleta). El código viaja en p_codigo_descuento (la firma de
  // registrar_venta NO cambia); el reparto por prenda es el de la web, exacto al céntimo (la tabla de ejemplos y 300 casos al azar);
  // los rechazos (no existe, ya usado, vencido, mínimo, reparto distinto, junto al cumpleaños) no dejan venta ni gastan el cupón; al
  // portador (otra ficha o sin ficha); anular lo devuelve; el mismo token no gasta dos veces; validar_cupon y su bloqueo a los 5
  // códigos que no existen. ROLLBACK (la carrera de dos cajas con COMMIT solo corre con BASE_DESECHABLE=1, no aquí).
  "pruebas:club-puntos-cobrar-cupon",

  // Puntos del Club, actividad 5: lo que la caja muestra de los puntos (resumen_puntos_caja). Una miembro: saldo, lo que valen,
  // configuración y cupones VIVOS con su código; «Identificado» o anonimizada: miembro false y aun así la configuración; leer libera
  // lo vencido; el regalo de cumpleaños (su mes, una vez, otra vez si se revirtió); solo con el módulo Vender o Clientes. ROLLBACK.
  "pruebas:club-puntos-resumen-caja",

  // Puntos del Club, actividad 6: lo que «Mi Club» de la tienda web muestra (tienda_mis_puntos). Una miembro: saldo, lo que valen,
  // configuración y cupones VIVOS con su código; sin cuenta o cerrada: null; leer libera lo vencido; el regalo de cumpleaños; el
  // historial (15, sin venta ni nota ni responsable); solo la ejecuta tienda_web. ROLLBACK.
  "pruebas:club-puntos-tienda",

  // Puntos del Club, actividad 8: el módulo «Beneficios del club» (resumen_beneficios_puntos). El líder lee lo vigente; un cambio de lo que
  // valen los puntos queda programado a 15 días con su historial; las cifras (circulación, deuda en soles, cupones vivos, lo canjeado del
  // mes) suben con lo que pasa; el módulo nace sin rol. ROLLBACK.
  "pruebas:club-puntos-beneficios",

  // Puntos del Club, actividad 9: la conservación de 3 años elimina los datos Y los puntos. El cron elimina a una miembro inactiva con un
  // «pierde» por todo su saldo y no toca a quien compró hace poco; la fecha de «Mi Club» es la del cron; los tres caminos de anonimizar
  // eliminan los puntos; una ficha que falla no frena a las demás; un cupón vivo no se toca; dos corridas no repiten. ROLLBACK.
  "pruebas:club-puntos-conservacion",

  // Puntos del Club en el PEDIDO WEB (20261019224000): separar con cupón rebaja el total y lo RESERVA para ese pedido (ni la caja ni
  // otro «Separar» lo usan); quitar prendas bajo el mínimo, anular, no confirmar o vencer lo libera (vencido y con sus puntos devueltos si
  // pasó su fecha); pagar completo lo reparte en las líneas de la venta (lo vendido = total = boleta), lo deja usado y suma puntos y el
  // regalo de cumpleaños; anular el pedido pagado lo devuelve y resta los puntos; un reservado no vence; la misma marca no duplica;
  // tienda_validar_cupon con su bloqueo. ROLLBACK (la carrera de dos «Separar» con COMMIT solo corre con BASE_DESECHABLE=1, no aquí).
  "pruebas:club-puntos-pedido-web",

  // Club de clientas, tanda 1g (G-8, CL-20, CL-21): Clientas ▸ Avisos. Quién aparece (publicidad de esa tienda; no sin la
  // casilla, con BAJA, de otra tienda), cumpleaños, aniversario, novedades (llegadas de 14 días con stock libre) y rebaja en
  // su talla deducida; el grupo testigo y el tope de 2 promocionales al mes; registrar y deshacer (10 minutos); el módulo
  // avisos_club (nace sin rol) y la BAJA desde Avisos; anonimizar borra teléfono y texto. Cada caso termina en ROLLBACK.
  "pruebas:club-avisos",
  // Los dos permisos de WhatsApp del Club (ADR-0680): la casilla de la tienda online da cada uno por separado; el cartel, el QR y su mensaje
  // dan los dos con una sola fila; la BAJA, el cambio de celular y anonimizar quitan los dos; el cumpleaños y los puntos van a quien tiene
  // los avisos y las novedades a quien tiene la publicidad; el legado sin filas nuevas; las tres partes se pegan dos veces. ROLLBACK.
  "pruebas:club-avisos-del-club",

  // Club de clientas, tanda 1e (ADR-0288 D-3): el comprobante acepta carné de extranjería y pasaporte. Boleta y nota de
  // venta guardan el tipo y el número limpio; fuera de formato (o sin número) → `documento_invalido` sin venta, sin stock
  // movido ni correlativo gastado; la factura sigue exigiendo RUC; el candado de la tabla frena un insert directo; la
  // venta con boleta a un carné se liga al registrar a la clienta con ese carné (no la de un DNI con los mismos dígitos);
  // la nota de crédito copia el tipo y el número; md5 «después» = vivas, pegarla dos veces deja lo mismo y con
  // `emitir_comprobante` cambiada en vivo aborta sin pisar. Nada llama a Lucode ni a SUNAT. Cada caso termina en ROLLBACK.
  "pruebas:comprobante-carne-pasaporte",

  // Alta de colaborador con aprobación (D-70, ADR-0157): `agregar_colaborador` deja a la persona en `pendiente_aprobacion` y no
  // puede operar ninguna ubicación hasta que un líder (o quien tiene el módulo Colaboradores) la apruebe; no se suspende a quien
  // nunca se aprobó. Cada caso termina en ROLLBACK.
  "pruebas:colaboradores-alta-aprobacion",

  // Quien marca asistencia en Dynamic llega solo a retail (ADR-0746): `fn_sincronizar_personas_de_dynamic` crea su fila como
  // Integrante `pendiente_aprobacion` (se elige de responsable, no entra al ERP hasta que un líder la apruebe) y nunca recrea
  // una baja, una suspensión, una cuenta de servicio ni a quien no marcó; `fn_asesoras_de_turno` la trae en la misma lectura
  // y, si Dynamic falla, sigue como siempre. Cada caso termina en ROLLBACK.
  "pruebas:personas-de-dynamic-llegan-solas",

  // Endurecimiento de colaboradores (ADR-0145): `authenticated`/`anon` ya no escriben `retail.colaboradores`
  // directo (solo las RPC, security definer); el CHECK rechaza un colaborador sin ubicación y deja pasar a un
  // líder sin ella; `agregar_colaborador`/`quitar_colaborador` avisan la segunda vez en vez de callar, y
  // quitarse a uno mismo nombra a «otro líder». Cada caso termina en ROLLBACK. Estaba en EXCLUIDAS de
  // `ci-paridad.test.ts` («nunca pudo pasar»): la prueba dependía de una persona «sobrante» del seed sin
  // colaboradores, que no existe (Felipe/Micaela/Sandra ya son las tres colaboradoras) — se corrigió para crear
  // su propia candidata, como el resto de las pruebas de este directorio. 7/7 en un Postgres 17 desechable,
  // también en `--en-seco` — cableada el 2026-09-27.
  "pruebas:colaboradores-endurecimiento",

  // Devoluciones con motivo estructurado (D-79, ADR-0158): `crear_devolucion` rechaza motivo nulo o fuera de la lista cerrada de
  // seis códigos, guarda el código tal cual, y lo devuelto se descuenta de lo ya cambiado y de otras devoluciones (ADR-0189).
  // Cada caso termina en ROLLBACK.
  "pruebas:crear-devolucion-motivo",

  // La devolución lleva marca (20261015162000): el mismo token (un reenvío del navegador o un doble clic) devuelve la misma
  // devolución, con otro contenido se rechaza (token_reusado), sin token sigue igual, y un reenvío simultáneo espera al primero
  // (dos sesiones de psql). Cada caso termina en ROLLBACK.
  "pruebas:crear-devolucion-token",

  // Pedido no atendido en 1 toque (D-79, ADR-0152): se anota con un producto del catálogo o con descripción libre, uno sin
  // ninguno de los dos se rechaza (en la RPC y en el CHECK), el candado de ubicación es real y un pedido no se resuelve dos
  // veces. Cada caso termina en ROLLBACK.
  "pruebas:pedidos-no-atendidos",

  // Prenda sin registrar (ADR-0179): la venta de una prenda que llegó al piso sin pasar por almacén deja una fila pendiente en
  // `prendas_por_regularizar` y `regularizar_prenda` la une con su prenda real; en cada camino el stock cuadra. Cada caso
  // termina en ROLLBACK.
  "pruebas:prendas-por-regularizar",

  // Prendas en consignación (ADR-0751, paso 1): una tanda de BHKM guarda una fila por prenda con su código correlativo, sin huecos ni
  // repetidos aunque etiqueten dos a la vez; el mismo token es la misma tanda; talla de su categoría; sin sede, sin Recibir o en el Taller,
  // 42501; una prenda no se borra y su historia solo se agrega. Con control. Cada caso: ROLLBACK (las dos sesiones limpian su dueño de prueba).
  "pruebas:consignacion",

  // Liquidación retirada (ADR-0653, reemplaza a ADR-0379): el módulo no está en el catálogo ni en un rol, la web no puede llamar a
  // sus seis funciones, las tablas siguen ahí, un código LQ mandado a mano se rechaza y una venta normal sigue entrando. Cada caso
  // termina en ROLLBACK.
  "pruebas:liquidacion-retirada",

  // Cierre de la cola de arranque (ADR-0334): un líder da por hechas, en bloque y dentro de su plazo, las ventas sin registrar que
  // ya no se pueden identificar. Cubre que sea todo-o-nada y solo del líder, que cerrar no mueva stock, que una prenda cerrada no
  // pueda cambiarse ni regularizarse por el camino de siempre, y los estados imposibles del esquema. Cada caso termina en ROLLBACK;
  // la carrera con COMMIT real (`pruebas:cola-arranque-concurrencia`) corre solo en una base desechable, no aquí.
  "pruebas:cola-arranque",

  // Corregir lo anotado de una venta sin registrar (ADR-0369): cambia solo descripción, categoría, talla y color de una venta
  // pendiente o cerrada sin prenda; ni precio, ni stock, ni la línea de venta. Deja su foto y su línea en Actividad. Cada caso
  // termina en ROLLBACK.
  "pruebas:corregir-prenda-sin-registrar",

  // Por qué se anotó a mano (20261106233000): `registrar_venta` guarda el motivo de cada «Prenda sin registrar» y, con «otro», su
  // texto (recortado a 120); un motivo raro o ausente nunca tumba la venta (queda null) y la tabla rechaza uno fuera de la lista. ROLLBACK.
  "pruebas:prenda-sin-registrar-motivo",

  // Limpieza de las ventas sin registrar (ADR-0328, actividad 5; rescatada de #788 el 2026-10-12): las candidatas de cada venta
  // con el saldo del libro a la hora de la venta y lo que cambió después (de ahí la respuesta que sugiere la mesa), que contestar
  // mal descuenta dos veces, que nadie regulariza su propia venta salvo el líder firmando él mismo (ni desde la terminal), que
  // «ya estaba registrada» sale de lo disponible y que una prenda sin cargar en la sede no se regulariza. ROLLBACK.
  "pruebas:ventas-sin-registrar",

  // Familias fuera de los motores (bolsas de despacho): `familias.entra_a_motores` nace true para todas las familias que ya
  // existen, `fn_categoria_entra_a_motores` responde por la familia de la categoría (y true ante lo que no sabe), solo un líder
  // cambia la marca y la migración se puede cargar dos veces. Cada caso termina en ROLLBACK.
  "pruebas:familias-motores",

  // Los motores ignoran una familia apagada (bolsas de despacho): la misma venta, el mismo stock y la misma anotada en una categoría
  // de una familia apagada y en una normal; el motor del piso, la demanda y el plan de campaña traen la normal y NO la apagada, y el
  // interruptor es en vivo. La venta de la bolsa sigue entera en `ventas`. Cada caso termina en ROLLBACK.
  "pruebas:motores-familias-apagadas",

  // El script de una sola vez que pasa a «Bolsas» las ventas de bolsa anotadas como otra cosa (Bolsas de despacho): usa la función de
  // «Corregir lo anotado», cambia solo categoría, talla y la descripción automática, deja su foto y su línea en Actividad, es todo o nada
  // ante una lista mala o un destino que aún cuenta en los motores, volver a pegarlo no hace nada, y después el motor ya no las cuenta.
  "pruebas:reclasificar-bolsas",

  // Una sola firma por función, contra la base REAL (ADR-0009): ningún nombre de `retail` con más de una firma en `pg_proc`
  // tras aplicar todas las migraciones y el seed. Un `create or replace function` con OTROS parámetros no reemplaza, crea una
  // sobrecarga y la vieja sigue viva (PostgREST ya no sabe a cuál llamar). Solo `retail`: `public` es de Dynamic. Lleva un
  // caso de control que crea una sobrecarga a propósito (ROLLBACK) para probar que la consulta muerde.
  "pruebas:una-sola-firma",

  // Solo el líder de equipo cierra la caja y ajusta stock fuera de una venta (D-13, decidido el 2026-09-21): que el
  // candado esté en la base y no solo en el menú — una colaboradora no cierra ni la caja de su propia tienda ni
  // registra una entrada, salida o ajuste suelto (42501, y el stock y la caja quedan intactos), sin sesión tampoco;
  // el líder hace exactamente lo mismo que antes (mismo arqueo, mismo stock, mismos rechazos), UNA sola firma por
  // función, permiso de ejecución de authenticated intacto y la migración se puede pegar dos veces.
  // Cada caso termina en ROLLBACK.
  "pruebas:candado-lider",

  // Cierre con traslado y apertura verificada (ADR-0186): el esperado que ve quien cierra es el mismo que
  // congela `cerrar_caja` (y una colaboradora no lo lee); el traslado rechaza más de lo contado, un destino
  // inválido o "entregado al líder" sin decir a quién (el depósito bancario SIN n.º de operación NO se
  // rechaza desde el 2026-09-23: es opcional); el cierre con traslado deja su fila en `caja_traslados` y
  // `monto_fondo` = contado − trasladado; `abrir_caja` compara con el último fondo y exige motivo si difiere;
  // `revisar_apertura_caja` es solo del líder y una sola vez; y el check `caja_apertura_explica_diferencia`
  // frena una escritura directa. Cada caso termina en ROLLBACK.
  "pruebas:caja-cierre-traslado",

  // Una caja cerrada real cumple contado = fondo + trasladado (ADR-0186; auditoría de Finanzas 2026-10-16, G01): un candado
  // diferido rechaza regularizar un traslado sin corregir el fondo (el caso de Trujillo: 977.20 en vez de 277.20), tocar solo
  // el fondo o borrar un traslado; un cierre normal con traslado, una caja de prueba o una abierta no se miran; y
  // `archivar_caja_prueba` recalcula lo esperado por la primera caja real posterior (el caso de Arequipa). ROLLBACK.
  "pruebas:caja-fondo-coherente",
  // Caja lee menos veces y muestra lo mismo (ADR-0764): los gastos de hoy sacados de la lista de 90 días son las mismas filas en el mismo
  // orden; los nombres pedidos juntos son la unión de pedirlos por separado; y un cierre con su fondo y sus traslados en una lectura es el
  // de las cuatro de antes, cuenta por cuenta (líder, terminal, integrantes de dos sedes, sin sesión). Con 3 controles. ROLLBACK.
  "pruebas:caja-lecturas-compartidas",

  // Una sola regla de «quién ve todas las tiendas y la empresa» en Finanzas (auditoría 2026-10-16, G16; ADR-0433 act. 8; ADR-0585): las
  // doce lecturas del diario preguntan `fn_ve_diario_de_todo()`; un candado estructural exige que ninguna pregunte `fn_es_lider()` ni
  // `fn_ve_finanzas_de_todo()` por su cuenta. Con Estados financieros se ve CAYLA entera (también el flujo y el Balance entero), sin
  // escribir; una terminal con el módulo sigue con su tienda (42501 en otra). ROLLBACK.
  "pruebas:finanzas-alcance",

  // Un mes cerrado se queda cerrado (auditoría 2026-10-16, G09; ADR-0433 act. 9): el Estado de resultados lee el diario congelado, archivar una
  // caja de prueba y una vigencia retroactiva del IGV o del tope de planilla de un mes cerrado se rechazan, y DOS SESIONES reales prueban el
  // entrelazado del cerrojo de cierre (quien registra espera al cierre y el cierre espera a quien registra; lo de hoy no espera). ROLLBACK.
  "pruebas:finanzas-mes-cerrado",

  // Lecturas de Finanzas que escalan (ADR-0583): `fn_diario` no rearma el diario vivo de un mes cerrado entero y `fn_item_es_de_claure` mira
  // la sede antes que el dueño de la línea; las dos responden EXACTAMENTE lo mismo que antes (comparadas con su copia). ROLLBACK.
  "pruebas:finanzas-lecturas-que-escalan",

  // Cada pago de un apartado se asienta el día en que entró la plata (auditoría 2026-10-16, G02; ADR-0433 act. 10): el diario trae un asiento por pago
  // (el primero y cada abono) con su IGV por pago; agregar un abono no cambia el diario de un mes anterior; devolver el adelanto o entregar el apartado
  // reversan exactamente lo que entró (122 y 4011 en cero, con los céntimos por pago) y el Balance suma lo recibido hasta el corte. ROLLBACK.
  "pruebas:finanzas-apartados-por-pago",

  // Tres candados de dinero que vivían solo en el modal, no en la base (20260922235000): `registrar_movimiento_caja`
  // decide `es_ajuste` del MOTIVO (no de lo que manda el navegador) con vocabulario cerrado y referencia exigida
  // para "Depósito bancario"/"Otro"; `registrar_cambio` con diferencia negativa no exige líder (revertido a
  // propósito el 2026-09-23, "agilidad para la clienta"); `aprobar_devolucion` no la aprueba quien la registró y
  // el reembolso no supera lo que la clienta pagó de verdad (con descuento); y un `update`/`insert`/`delete`
  // directo sobre `devoluciones`/`devolucion_items`/`prendas_danadas`/`cambios` con el rol real de la API ya no
  // tiene privilegio de tabla (con su prueba de mutación: sin el `revoke`, el mismo `update` sí pasaba). Cada
  // caso termina en ROLLBACK.
  "pruebas:candado-dinero-caja-cambios-devoluciones",

  // Archivar datos de prueba de producción sin borrar nada (D-54, ADR-0159): las cuatro funciones
  // (`archivar_venta_prueba`, `archivar_caja_prueba`, `archivar_conteo_prueba`, `archivar_producto_prueba`)
  // exigen líder primero; archivar una caja ABIERTA la cierra con el mismo cálculo que `cerrar_caja` y libera el
  // índice único de la sede; archivar un conteo `abierto` se rechaza (22023); el trigger de `conteos` bloquea
  // `es_prueba` por UPDATE directo aunque la colaboradora pueda editar su propio conteo; y el mismo candado
  // ahora también en `productos` (20260928110000: `productos_write_lider` dejó de exigir líder para TODA
  // escritura cuando ADR-0161 sumó el módulo Productos/Atributos, reabriendo la puerta que esta migración creía
  // cerrada). Cada caso termina en ROLLBACK. Estaba en EXCLUIDAS («no pasa: 1 de 16»): el script llamaba a
  // `ventas`/`cajas`/`archivar_venta_prueba()` sin el prefijo `retail.` — `search_path` por defecto de una
  // conexión nueva es `"$user", public` (ni `supabase start` lo cambia para `-U postgres`: `extra_search_path`
  // de `config.toml` solo lo aplica PostgREST a los roles de la API). 16/16 en un Postgres 17 desechable, en
  // modo normal y en `--en-seco` — cableada el 2026-09-27.
  "pruebas:archivar-datos-prueba",

  // Cuentas TERMINAL por tienda (poderes del ADR-0160, identidad del ADR-0162): la de ventas cierra caja y mueve caja; la
  // administrativa ajusta stock, cierra conteos y traslados con diferencia, escribe en el Catálogo y edita las cuentas de
  // proveedores; y NADA más se abrió (etiquetas con descuento, anulaciones, devoluciones y series siguen siendo solo del
  // líder). La terminal es un aparato SIN persona: cada operación la firma el responsable presente (`x-responsable`) y
  // queda su `terminal_id`; sin responsable, 42501. `agregar_terminal` y `colaboradores.terminal` quedaron retiradas. Un
  // escenario por actor. Cada caso termina en ROLLBACK.
  "pruebas:terminales",

  // Terminales SIN persona (ADR-0162): el aparato nunca firma solo — `fn_actor_persona_id()` exige un responsable
  // PRESENTE en la tienda de la terminal (en pausa, con salida, sin marcas u otra tienda → rechazado); los permisos
  // son de la cuenta (con una líder como responsable, la terminal sigue sin ser líder); `terminal_id` se sella al
  // insertar; la pantalla es solo del líder. Asistencia de Dynamic simulada dentro de cada caso. ROLLBACK siempre.
  "pruebas:terminales-sin-persona",

  // La puerta de lectura de retail y las terminales (ADR-0289): `fn_tiene_acceso_retail()` solo reconocía personas, así que
  // una terminal con el módulo Proveedores recibía `[]` de fn_proveedores/fn_proveedores_resumen/fn_existencias y la pantalla
  // lanzaba («Esta pantalla no está mostrando datos», 2026-09-30). Pasan las terminales activas, no las desactivadas ni
  // las de una sede apagada ni una persona de Dynamic sin colaborador; el dinero sigue por rol y por tienda; el BARRIDO exige
  // que toda lectura sin argumentos que use la puerta le dé filas a la terminal cuando se las da al líder. La migración se
  // puede pegar dos veces y su guardia se detiene si alguien cambió la puerta en vivo. ROLLBACK siempre.
  "pruebas:terminales-lecturas",

  // «Dónde más hay» y las terminales (ADR-0289, segunda tanda): `fn_stock_por_sede()` tenía su PROPIA puerta «persona con
  // colaborador» en vez de `fn_tiene_acceso_retail()`, así que una terminal recibía cero filas sin error (y `[]` por
  // `fn_stock_por_sede_json`): Vender, Cambios, Apartados y «Pedir a otra sede» la veían como «ninguna otra sede tiene
  // stock». Pasan persona y terminal activas y reciben las MISMAS filas; no pasan una terminal apagada, la cuenta de afuera,
  // una persona de Dynamic sin colaborador ni un alta pendiente; la puerta se evalúa una vez por consulta; y el INVENTARIO
  // de funciones con puerta propia es una lista cerrada: la próxima que copie la puerta pone este paso en rojo. ROLLBACK siempre.
  "pruebas:terminales-red",

  // El motor del piso (ADR-0328 act. 7): `fn_piso_plan_lectura` junta lo libre en piso y almacén (la cifra de ADR-0270), lo
  // vendido en 14 días por prenda y por categoría × talla × familia de color con las ventas «sin registrar» que siguen sin
  // prenda (pendientes o cerradas sin prenda, ADR-0334: `20261005160100`), lo anotado hoy y ayer, y la fecha del último cuadre
  // del piso. Vigila que una venta cuente UNA vez y en el día en que se cobró (al regularizarla con la función real pasa de
  // anotada a escaneada sin moverse de fecha; cerrarla, reabrirla y regularizarla no la duplica), que cuente lo que el cliente se
  // llevó (cambio = la prenda nueva; sin devoluciones aprobadas ni liquidaciones de dañadas), las dos puertas (la de retail y
  // la de la sede: otra sede, terminal apagada, de afuera o sin sesión → NULL, nunca «al día»), el día de Lima, el cuadre de
  // SU sede, que las tallas de la base sean las que recorre `piso-plan.test.ts`, y el costo (~800 unidades y ~150 ventas,
  // `fn_existencias_base` una sola vez). ROLLBACK siempre.
  "pruebas:piso-plan",

  // El motor de demanda, etapa 0 (ADR-0346): `fn_motor_demanda_preparacion` cuenta por tienda y por día de Lima las unidades
  // vendidas y cuántas apuntan a una prenda real (no a la centinela «sin registrar»), más el último cuadre del piso y si el
  // almacén tuvo su conteo de arranque. Vigila las puertas (sin sede solo CAYLA Global; con sede, quien la opera), el día de
  // Lima, que anuladas, de prueba, de otra sede, viejas y liquidaciones de dañadas no cuenten, y que una venta regularizada
  // después cuente identificada en el día en que se cobró. ROLLBACK siempre.
  "pruebas:motor-demanda",

  // El motor de demanda, etapa 1 (ADR-0347): `fn_demanda_sede` entrega por prenda lo que el cliente se llevó y las jornadas en que
  // estuvo colgada (≥ 10 minutos, desde el día siguiente al cuadre, sin hoy), y por grupo las «sin registrar» sin prenda. Vigila
  // las puertas, que un día sin la prenda a la vista no cuente, que una prenda colgada sin tocar y una agotada ayer conserven sus
  // días, y que lo vendido sea EXACTAMENTE lo que cuenta el motor del piso. ROLLBACK siempre.
  "pruebas:motor-demanda-lectura",

  // Análisis v4 (ADR-0357): las dos lecturas de la pantalla, `fn_analisis_sede` (las prendas de una tienda: libre, vendido en 30
  // días y por semana, días sin venderse, lo que llegó, origen y rebaja) y `fn_analisis_por_llegar` (compras y traslados en
  // camino). Vigila las puertas (quien analiza lee las tres tiendas; sin Análisis, nada), que lo vendido cuente igual que el
  // motor del piso (cambios y devoluciones aprobadas) y que una sede de 200 prendas responda rápido. ROLLBACK siempre.
  "pruebas:analisis-lecturas",

  // Plan de campaña (ADR-0349): el módulo nace en Compras sin rol; solo quien lo tiene lee y guarda (42501 si no; nadie lee las
  // tablas directo); `guardar_plan_compra_linea` rechaza escenarios desordenados, costo ≥ precio, recupero fuera de 0-100 y una
  // curva ajena o que no suma 100, y guardar dos veces deja una línea firmada; la hoja trae el stock libre de la red, la curva
  // vendida en 90 días y lo vendido dentro de la campaña. ROLLBACK siempre.
  "pruebas:plan-compra",

  // La historia del plan (ADR-0372, C2–C6): Sinatra manda antes de la primera venta en el ERP y el ERP desde ella; «lo que sobra» solo
  // lo fija un líder y se hereda; la propuesta trae lo vendido en 90 días, la misma campaña del año anterior, el multiplicador real de la
  // tienda y si la categoría se agotó (sin Cuarentena); los resultados, lo vendido por prenda y a qué % se vendió lo de después. ROLLBACK.
  "pruebas:plan-compra-historia",

  // El descuento de la campaña en el Plan (ADR-0499): `descuento_pct` por categoría (0 a menos de 100, ni con la tabla directo), la web de antes
  // no borra el guardado, dos personas con descuentos distintos no se pisan (B4), el sugerido es el mayor % que alcanza a la categoría con su
  // fuente, días y tiendas, y la lectura responde al rol de la tienda (no solo al dueño). ROLLBACK siempre.
  "pruebas:plan-compra-descuento",

  // El historial de las líneas del Plan (ADR-0520): cada guardado de una categoría deja UNA fila (lo guardado, su versión, quién y la propuesta
  // que mostró la pantalla) en la misma transacción; un guardado rechazado o un historial que no puede escribir no dejan nada; la fila no se edita
  // ni se borra ni con la tabla directo; responde al rol de la tienda; y la migración se pega dos veces y se niega si la función ya no es la leída.
  "pruebas:plan-compra-historial-lineas",
  "pruebas:plan-compra-versiones",

  // El calendario del Plan (ADR-0525): una fila por campaña de Insignias a lo sumo y una propia con su nombre y sus dos fechas, «pausada» como la única con regreso
  // (y a futuro), fechas que existen (el 29 de febrero sí, el 31 de abril no), quitar archiva y restaurar devuelve, el plan de una propia nace con su vínculo y sus
  // fechas llevadas al año (también si cruzan de año), dos personas a la vez no chocan, responde al rol de la tienda y se cierra sin el módulo. ROLLBACK, salvo
  // el caso de las sesiones paralelas, que confirma sobre filas «ZZ Cal concurrencia» y las borra al terminar.
  "pruebas:plan-compra-calendario",

  // El paso 2 del Plan (ADR-0526): la lectura cuenta lo mismo que `fn_plan_compra` (ventas completadas y no de prueba en 90 días, stock libre de apartados y sin Cuarentena,
  // sin modelos de prueba, las «sin registrar» aparte); guardar rechaza lo imposible (un reparto que se pasa del total del paso 1, un modelo de otra categoría, una talla ajena,
  // la misma celda dos veces) sin escribir nada; lo idéntico no crea otra foto; quien edita sobre una versión vieja no pisa a otra persona; la tabla no se edita ni se borra;
  // responde al rol de la tienda y se cierra sin el módulo; y cuatro personas a la vez dejan UNA foto vigente. ROLLBACK, salvo el caso de las sesiones paralelas, que confirma
  // sobre filas «ZZ Paso2 Concurrencia» y las borra al terminar.
  "pruebas:plan-compra-paso-2",

  // Cómo se paga la campaña y si Finanzas la ve (ADR-0527): la lista de pagos (fecha, %) solo se guarda si suma exacto 100, con fechas que existen y sin repetir (la función Y el CHECK
  // de la tabla); lo idéntico no crea otra foto y quien edita sobre una versión vieja no pisa a otra persona; la tabla no se edita ni se borra; la visibilidad toma uno de tres valores,
  // firmada; «lo pagado» cuenta solo comprobantes vigentes de mercadería de órdenes generadas de la campaña y SIN IGV; responde al rol de la tienda y se cierra sin el módulo; y cuatro
  // personas a la vez dejan UNA foto vigente. ROLLBACK, salvo el caso de las sesiones paralelas, que confirma sobre «ZZ Pagos Concurrencia» y lo borra al terminar.
  "pruebas:plan-compra-pagos",

  // Enviar a Compras (ADR-0530): el paso 2 guardado se agrupa por proveedor y se envía como pedido PENDIENTE (sin pedir nada); enviar rechaza lo imposible sin escribir nada (otra versión del paso 2,
  // el Taller, una fecha pasada, un proveedor o una marca inactivos) y repetirlo idéntico no crea otro; cambiar la fecha y rectificar solo valen mientras está pendiente; confirmar crea LA orden de compra
  // (una línea por modelo, el costo del plan, entrega para el inicio de la campaña: el Plan la cuenta) y la deja ligada, una sola vez aunque se confirme dos veces, y si la orden no se puede crear el
  // pedido sigue pendiente; el esquema hace imposibles los estados que nunca deben existir; responde al rol de la tienda, se cierra sin el módulo que toca y a anon. ROLLBACK, salvo las sesiones
  // paralelas (cuatro que envían lo mismo, cuatro que confirman lo mismo, una que confirma contra una que rectifica), que confirman sobre «ZZ Envio Real» y lo borran al terminar.
  "pruebas:plan-compra-envio",

  // El plazo de pedido del Plan (ADR-0499): `dias_para_llegar` por campaña (1 a 365, nunca sin autor, ni con la tabla directo), quitarlo deja anotado
  // quién, solo con el módulo (42501 si no) y responde al rol de la tienda. ROLLBACK siempre.
  "pruebas:plan-compra-plazo",

  // «Fijar un mínimo» con el módulo (ADR-0362, decisión 64): lo fija quien tiene «Plan de campaña», sea o no líder; sin el módulo,
  // 42501; la suma de una campaña no pasa de 100 % ni con dos personas a la vez (el plan se bloquea: la segunda espera y se rechaza).
  // ROLLBACK en todo, menos el caso de las dos sesiones, que confirma sobre un plan de prueba y lo borra al terminar.
  "pruebas:plan-compra-minimo",

  // Órdenes de compra (ADR-0362, fase 1): el módulo nace en Compras sin rol; solo quien lo tiene lee la lista (42501 si no) y, con
  // él, ve las órdenes de TODAS las sedes; nadie lee las tablas directo; la lista suma bien (descuento incluido), filtra por destino,
  // estado, proveedor y texto, y pagina; y el esquema no deja guardar lo imposible (descuento mayor que la línea, % que no cuadra,
  // anulada sin motivo, entrega antes de la emisión, número repetido). ROLLBACK siempre.
  "pruebas:ordenes-compra",

  // Compras: el módulo es la llave (ADR-0387, fase 2 de ADR-0362): en Compras nada es «solo del líder» si se tiene el módulo (Plan,
  // tienda gestora, costo atípico al recibir); quien tiene un módulo de plata ve y paga las facturas de TODAS las tiendas a nombre de
  // la empresa, y Proveedores ve los montos de la empresa; sin módulo, nada; Recibir sigue viendo solo su sede. Carga sus migraciones
  // dentro de cada caso (dos veces: se pueden pegar de nuevo). ROLLBACK siempre.
  "pruebas:compras-llave",

  // El comprobante de una orden de compra (ADR-0362, fase 2, actividades 4 a 8): solo con el módulo Órdenes de compra; boleta,
  // nota de venta y factura con IGV, al crédito o al contado a nombre de la empresa; lo de más y lo que no estaba en la orden se acepta
  // y se avisa; varias entregas; el mismo token no duplica; anular y registrar de nuevo el mismo papel; una orden con comprobante no se
  // edita ni se anula. ROLLBACK siempre.
  "pruebas:ordenes-compra-comprobante",

  // Líneas de comprobante sin prenda (ADR-0362, fase 2, actividad 3): Recibir no las ofrece ni las recibe (llegan por guía) y las
  // lecturas que nombran la prenda de una línea no se rompen. ROLLBACK siempre.
  "pruebas:compras-lineas-sin-prenda",

  // Envíos a una sede (ADR-0362, fase 3): una guía a una sola sede, desde una orden «directo» (solo a su tienda) o «Por repartir» (a
  // varias); no se envía más de lo pedido o facturado; se anula solo en camino; una orden con envío no se edita; la deuda del comprobante
  // es de la sede de quien hizo la orden (decisión 46). ROLLBACK siempre.
  "pruebas:ordenes-compra-envios",

  // La compra «Sin comprobante» de una orden (ADR-0362, decisión 50): el cuarto tipo, sin serie ni número (la base le pone SC-000001),
  // sin IGV, al crédito o al contado, y fuera del Registro de Compras de Impuestos. ROLLBACK siempre.
  "pruebas:ordenes-compra-sin-comprobante",

  // El precio de venta SUGERIDO que viaja con la línea de la orden (ADR-0362, decisión 21): se guarda con sus motivos, las reglas son las mismas al
  // crear y al editar, editar SOLO el sugerido cuenta como cambio (la huella lo mira), el comprobante lo hereda sin pisar lo que el papel traiga y
  // quien recibe lo ve aunque no haya papel. ROLLBACK siempre.
  "pruebas:orden-compra-sugerido",

  // Qué categorías maneja cada proveedor, derivado de lo que ya existe (productos, marcas de un solo proveedor, órdenes generadas y
  // comprobantes vigentes), para que Nueva orden ofrezca primero lo suyo: solo con el módulo Órdenes de compra; una orden o un
  // comprobante anulado, un producto rechazado o de prueba, y una marca que traen dos proveedores no cuentan. ROLLBACK siempre.
  "pruebas:proveedor-categorias",

  // Registrar un proveedor nuevo desde la orden de compra con lo básico (nombre + RUC o «sin RUC»): solo con el módulo Órdenes de compra; no
  // duplica (mismo RUC o mismo nombre devuelve el que ya estaba), el mismo nombre con otro RUC y un desactivado se rechazan, no escribe banco
  // ni rubros ni toca lo que ya existía, y los errores no repiten lo escrito. ROLLBACK siempre.
  "pruebas:proveedor-de-orden",

  // Recibir en la sede un envío de orden de compra (ADR-0362, fase 4): con solo Recibir se abre, se crea la prenda que llegó y se
  // cuenta talla por talla (buenas al almacén, dañadas a la cuarentena), con el costo corregido promediado, un lote por proveedor y el
  // papel hasta su cupo; faltante y sobrante con causa; quien hizo la orden no la recibe; token y costo atípico. ROLLBACK siempre.
  "pruebas:recepcion-de-envio",

  // Recibir ▸ «Sumar tallas o colores» a una prenda «Sin color» (ADR-0393 act. 2026-11-14): sin historia, cada «Sin color» toma el color que
  // llegó en su talla y la que no toma ninguno se desactiva; con stock se frena sin escribir; llegar «Sin color» o mezclado, igual que antes. ROLLBACK.
  "pruebas:recibir-sin-color-toma-color",

  // El conteo guardado de un envío (ADR-0393): lo contado queda en la base línea por línea; gana el último con aviso de lo que pisó;
  // lo separado no pasa de lo contado ni trae prendas ajenas; lo de fuera de la guía; el formulario de la fase 4 deja su conteo; un
  // envío cerrado no se cuenta. ROLLBACK siempre.
  "pruebas:conteo-de-envio",
  "pruebas:observaciones-de-envio",

  // Cerrar lo contado con pendientes y «Hacer ahora» (ADR-0393, actividad 3): entra solo lo que tiene talla y color; lo demás queda
  // pendiente («detalle», «crear») o sin separar; lo que faltó se mide con lo contado; quien cierra firma lo que vio; «Hacer ahora» entra
  // como el cierre (costo del cierre, papel hasta su cupo), nunca más de lo que queda ni dos veces; la base no deja descuadrar una línea
  // aunque se escriba a mano; el número del aviso por sede. ROLLBACK siempre.
  "pruebas:pendientes-de-envio",

  // Reabrir un envío recibido (ADR-0393, actividad 4; decisión 5): lo que faltó deja de valer sin borrarse y sale de «Nos debe», lo
  // pendiente vuelve al borrador, lo que entró no se toca ni entra dos veces, y queda el rastro; no se reabre si Compras ya resolvió.
  // ROLLBACK, salvo los dos casos de dos sesiones (reabrir y resolver la deuda a la vez): commitean un envío de prueba y lo borran.
  "pruebas:reabrir-envio",

  // El envío sin aviso (ADR-0393, actividad 4; decisiones 2 y 10): la sede lo abre al llegar, lo cuenta por categoría y lo cierra
  // con los mismos pendientes; nada sobra ni deja deuda; el costo solo lo escribe quien ve el dinero de Compras (ADR-0330) y lo que
  // entra sin costo no toca el de la prenda. ROLLBACK siempre.
  "pruebas:envio-sin-aviso",

  // Cancelar la recepción de un envío sin aviso (ADR-0605, Felipe 2026-11-03): abierto → anulado con su motivo, quién y cuándo; lo contado queda como historia;
  // no se cancela lo cerrado, lo que ya metió stock ni lo que vino de Compras; un UPDATE a mano no salta el candado. ROLLBACK siempre.
  "pruebas:cancelar-recepcion",

  // La portada de Recibir (ADR-0781): cuánto falta y qué envío ya está completo, sin aviso y de Compras; y a quien no recibe en esa sede no le dice
  // nada, ni un costo a nadie. ROLLBACK.
  "pruebas:portada-de-recibir",

  // Recibir: lo que cuidaba solo la pantalla lo cuida también la base (ADR-0781, 20261230221000): la portada no pide proveedor de lo «Sin marca» y
  // dice las dañadas; una versión vieja no vuelve a repartir lo que ya entró al stock; «Anular» frena si lo contado ya es otro (encabezado
  // x-contadas-vistas, sin cambiar su firma); y el precio nuevo y el stock entran juntos o no entra ninguno. ROLLBACK.
  "pruebas:recibir-defensas",

  // «Nos debe» (ADR-0362, fase 5a): solo un faltante «no vino» es deuda del proveedor; se salda con la prenda, a mano con nota o en la
  // próxima recepción (la más antigua primero), nunca más de lo debido (tampoco con dos sesiones a la vez); lo resuelto solo se agrega;
  // saldo a favor y depósito, «todavía no». ROLLBACK, salvo el caso de dos sesiones: commitea un envío de prueba y lo borra al terminar.
  "pruebas:nos-debe",

  // Órdenes de insumos retirada (ADR-0702, retira la fase 7 de ADR-0362): el módulo no está en el catálogo ni en un rol, la web no puede
  // llamar a sus nueve funciones, las tablas siguen ahí, el aviso de faltantes pide Producción y «Llegó una compra» / «Pagar servicio»
  // siguen abiertos. Reemplaza a pruebas:ordenes-insumo, pruebas:comprobante-orden-insumo y pruebas:recepcion-orden-insumo. ROLLBACK.
  "pruebas:ordenes-insumo-retirada",

  // Fondos por rendir (ADR-0362, fase 6 · actividad 1): el módulo es la llave; la primera entrega crea el fondo de la persona (1413) y
  // las demás suman en el mismo; nadie se entrega plata a sí mismo, registra su propia devolución ni anula su propio fondo; lo del líder
  // solo lo entrega el líder; no se devuelve más de lo que hay ni se anula una entrega ya usada; el validador, el registro genérico,
  // «¿De dónde sale la plata?» y el candado de la cuenta no dejan mover un fondo por otro lado. ROLLBACK siempre.
  "pruebas:fondos",

  // Gastos del viaje (ADR-0362, fase 6 · actividad 3): con Órdenes de compra; «Traer la mercadería» (609, fletes) o «Viaje de compra» (631);
  // desde «Mi fondo» el Diario lo saca de la 1413, desde la caja fuerte de la 101; a una o varias órdenes, repartido según su total; sin
  // comprobante solo taxi o cargador; un anulado no cuenta y devuelve la plata al fondo; la firma de la decisión 39. ROLLBACK siempre.
  "pruebas:gastos-viaje",
  "pruebas:rendicion-fondo",
  // Lo no deducible (ADR-0362, fase 6 · actividad 6): en un comprobante de S/ 2 000 o más, lo pagado en efectivo o desde un fondo; y lo
  // que pasa el tope diario de la planilla de movilidad, por persona y por día. ROLLBACK siempre.
  "pruebas:no-deducible",
  // Saldar la deuda de un faltante (ADR-0362, fase 6 · actividad 7): lo registra quien recibe la plata, no más de lo que debe, la más
  // vieja primero, anular devuelve la deuda, y la 1419 y la 1413 por dos caminos. ROLLBACK siempre.
  "pruebas:deuda-fondo",
  // El IGV de la fase 6 (ADR-0362, actividad 8): la factura con RUC de un gasto del viaje va al crédito fiscal; el IGV de lo pagado sin
  // banco se pierde en el mes del PAGO (Impuestos en negativo, el aviso del panel y, en el Diario, 64 contra 4011). ROLLBACK siempre.
  "pruebas:igv-fase6",
  // Finanzas ▸ Gastos con los gastos del viaje (ADR-0362, fase 6): la lista y sus cifras leen el papel de su ficha (factura, boleta,
  // ticket o planilla de movilidad, con su número y quien la dio), sin cambiar columnas ni lo de un gasto de Finanzas; y la pantalla
  // sabe decir todo papel que la base acepta. ROLLBACK siempre.
  "pruebas:gastos-lista-viaje",
  // Finanzas ▸ Gastos con el IGV perdido (ADR-0362, fase 6, decisión 76): la fila dice qué gasto perdió IGV por pagar sin banco, cuánto,
  // cuándo y cómo; la tarjeta lo resta en el mes del PAGO y se mueve igual que el crédito de gastos de Impuestos; misma visibilidad que
  // la lista; todo origen de fn_igv_perdido llega a un gasto o está fuera a propósito. ROLLBACK siempre.
  "pruebas:gastos-igv-perdido",
  // Corregir un gasto de Finanzas sin anularlo (ADR-0588): la categoría y el «qué fue» cambian con rastro inmutable; el monto, el pago y el
  // comprobante no; todo o nada, el mismo guardado dos veces, anulado, viaje, mes cerrado (solo la categoría), el disparador con su marca y los
  // permisos por tienda. ROLLBACK siempre.
  "pruebas:gastos-corregir",
  // «Llegó el comprobante» (ADR-0588): un gasto pagado sin comprobante recibe su papel y queda IGUAL a uno registrado con él al contado
  // (transferencia y efectivo del cajón: el mismo egreso), sin mover el saldo de ninguna cuenta ni la caja; fecha del papel e IGV; dos toques;
  // todo o nada; anulado, viaje, fondo y mes cerrado; las marcas de los disparadores y los permisos por tienda. ROLLBACK siempre.
  "pruebas:gastos-comprobante-tardio",
  // «No tendrá comprobante» (ADR-0588): la marca con su motivo y su rastro, «otro» con nota, idempotente; no en anulado, con comprobante ni
  // del viaje (sí en mes cerrado); al llegar el papel deja de contar; inmutable; la lectura con la visibilidad de la lista. ROLLBACK siempre.
  "pruebas:gastos-no-emite",
  // Lo que la base del fondo no acepta (ADR-0362, fase 6; /chaos 2026-10-14): un monto que no es un número (en las funciones y en las
  // tablas de plata), más de 2 decimales, diez mil millones, fechas de antes del 13/10/2026, textos invisibles, y el token que sigue al
  // contenido en las cinco funciones del fondo con su revisión en fn_resolver_intento. ROLLBACK siempre.
  "pruebas:fondos-entradas",
  // Compras simple (ADR-0480, actividad 2): la compradora anota su plata (por confirmar, sin mover plata; «ya tenía» solo la primera
  // vez; el token sigue al contenido) y Compras la confirma (entrega al fondo desde la cuenta elegida, o el saldo inicial del fondo).
  "pruebas:compras-simple-plata",
  // Compras simple (ADR-0480, actividad 3): «Compré ropa» es un papel por completar y una orden por tienda, sin mover plata en los libros;
  // los habituales del proveedor (lo comprado aquí y su catálogo) y el reintento que no duplica.
  "pruebas:compras-simple-compra",
  // ADR-0660: «Por definir» en Mis compras: la prenda se anota sin categoría o sin precio, lo vacío se dice, el aviso, definir (y su reintento), lo
  // definido no vuelve, y Recibir no cuenta ni cierra una línea sin categoría.
  "pruebas:mis-compras-por-definir",
  // Compras simple (ADR-0480, actividad 5): «Gasté en otra cosa» por completar y sin mover plata; «Mandar a la tienda» arma el envío de
  // todo lo que va a esa tienda, con sus fardos y sin repetirse; «Terminé de comprar hoy» guarda lo que tenía y qué hace con eso.
  "pruebas:compras-simple-dia",
  // Compras simple (ADR-0480, actividad 6): la tienda recibe mirando el papel de la compra (sin montos) y con la prenda que eligió la
  // compradora; Recibir lee las fotos de papeles/ y nada más del depósito.
  "pruebas:compras-simple-recibir",
  "pruebas:costo-sin-igv",
  "pruebas:compras-simple-revisar",
  // Compras reestructurado (ADR-0704): Compradores y Todas las compras piden su módulo; una compra entra al libro al salir en un
  // envío y, revisada, sigue en UNA fila con su comprobante; lo de la oficina se va al filtrar por persona. ROLLBACK.
  "pruebas:compras-compradores",
  // Compradores lee la plata del fondo (ADR-0704, act. 2026-11-26): la ronda abierta dice lo que la persona tiene en la mano aunque no
  // lo haya anotado en la ronda, y quien tiene plata sin ronda abierta sale en su propia lectura. ROLLBACK.
  "pruebas:compras-compradores-plata",
  // La marca nueva de «Algo nuevo» (Felipe 2026-10-24): con «Mis compras» se crea unida al proveedor, sin duplicarse.
  "pruebas:compras-simple-marca",
  // Recibir crea el proveedor (razón social y RUC opcional) y la marca que no están, con solo el módulo Recibir (ADR-0635).
  "pruebas:recibir-crea-proveedor-y-marca",
  // Corregir una compra ya anotada (ADR-0561): la plata vuelve sola mientras Compras no la completa, el papel acompaña si ya cuadraba, no se baja de lo
  // enviado, todo o nada, rastro que no se borra.
  "pruebas:compras-simple-corregir",
  // Corregir con el envío sin recibir (ADR-0561 act. 2026-11-16): bajar lo que viajó baja también su línea del envío (al menos 1, nunca lo ya
  // recibido); quitar lo que se anotó por error la saca de la compra y del envío con su rastro; no se quita lo que la tienda ya está contando.
  "pruebas:corregir-compra-envio-abierto",
  "pruebas:compras-simple-reabrir",
  "pruebas:compras-simple-corregir-gasto",
  // «¿A qué cuenta de CAYLA devolviste?» al cerrar la ronda (Felipe 2026-10-29): la compradora indica la cuenta, la base valida que Compras pueda recibirla.
  "pruebas:compras-simple-cuenta-devolucion",
  // «Compras solo ve historial» (ADR-0574): la serie y el número que la compradora escribe al comprar (con las reglas de completar), sin duplicados, y los gastos que pasan solos al cerrar la ronda.
  "pruebas:compras-simple-historial",
  // La plata que Compras manda antes de abrir la ronda es de la ronda que se abre (Felipe 2026-11-13): la adopta al abrirla, nada más. ROLLBACK.
  "pruebas:compras-simple-ronda-adopta",

  // La orden con sus fases, quién hace cada una y su tela (ADR-0400, actividad 1): la espina obligatoria, el servicio con
  // proveedor y tarifa congelados, la tela por color con su plan, el estado derivado, cambiar quién solo antes de empezar,
  // lo anotado inmutable y las puertas (módulo + Taller). ROLLBACK.
  "pruebas:produccion-fases",

  // Editar la tela y los avíos de una orden ya abierta (ADR-0510, actividad 1): la lista que llega REEMPLAZA a la declarada con la misma validación que al abrir,
  // el plan se recalcula con la merma, lo que no cambió no se mueve, una tela con consumo anotado no se quita, una lista rota no vacía el plan, todo o nada y las
  // puertas (módulo + Taller). La carrera con «Anotar lo que usaste» se comprueba por su forma (el mismo `for update`). ROLLBACK.
  "pruebas:produccion-editar-tela",

  // El consumo de tela POR TALLA de una orden (ADR-0513, actividad 2): el plan es la suma por talla, sin cifra por talla todo igual, y abrir, editar y la lectura de la orden lo llevan. ROLLBACK.
  "pruebas:produccion-consumo-por-talla",

  // Los avíos del MODELO (ADR-0513, actividad 3): la primera orden los declara, una posterior no los pisa, el líder los corrige (los anteriores se archivan, no se borran), quien no edita el catálogo no, y Nueva orden los recibe. ROLLBACK.
  "pruebas:produccion-avios-modelo",

  // Los complementos de la prenda en la orden (ADR-0563, actividad 1): un forro o una segunda tela se marca por fila, no declara el consumo del modelo ni suma a lo medido al pasar al stock, su costo sí entra a la orden, cambiar solo el rol no mueve el plan, y las migraciones de antes se pueden volver a cargar encima. ROLLBACK.
  "pruebas:produccion-complementos",

  // La FICHA de consumo del modelo (ADR-0513, actividad 4): Producción la escribe sin abrir una orden (tela por talla y avíos, todo o nada), guardar lo mismo no cambia nada ni reinicia lo medido, Catálogo la lee y no la escribe. ROLLBACK.
  "pruebas:produccion-ficha-consumo",

  // Las fases nuevas de la orden, «expandir» (ADR-0400 act. k y l, R1, actividad 1): la base acepta la ruta nueva (Ploteo · Corte · Habilitado · Costura ·
  // Ojales y botones · Limpiar hilos y revisar · Planchado · Etiquetar y embolsar) sin dejar de aceptar la anterior; mezclarlas se rechaza; «Cambiar quién»
  // valida contra las fases reales de la orden; la lista de precios acepta las claves nuevas; el candado de md5 y el pegado repetido. ROLLBACK.
  "pruebas:produccion-fases-nuevas",

  // Ploteo, la fase de un toque (ADR-0400 act. k y l, R1, actividad 2): se marca «hecha» y se deshace sin contar prendas; no entra a la cadena
  // (Corte conserva su tope plan × 1,10); avance, salida y vuelta la rechazan; un servicio de ploteo cobra el fijo por orden y devenga al marcarse;
  // lo marcado solo se agrega; la línea de tiempo y las puertas. ROLLBACK.
  "pruebas:produccion-ploteo",
  "pruebas:insumo-compra-con-deuda",

  // «Pendiente de registrar» (ADR-0551 pendiente de registrar): una fase de servicio sin proveedor que puede llevar su costo (tarifa, fijo, mínimo) y lo devenga igual, y se registra quién después aunque ya haya empezado (conserva el costo; bloquea la orden; deja su rastro en Actividad). El CHECK, la apertura, el devengado, las puertas. ROLLBACK.
  "pruebas:produccion-proveedor-pendiente",

  // Una orden completa con la ruta nueva, de punta a punta (ADR-0400 act. k y l, R1, actividad 6): ploteo marcado, costura y planchado afuera con su Salida y su Vuelta, etiquetado y
  // pasar al stock con el costo devengado repartido entre las buenas; el candado mira la última fase; nada se cierra ni se anula con prendas afuera; un ploteo sin marcar no devenga;
  // revertir devuelve el stock. ROLLBACK.
  "pruebas:produccion-ruta-nueva",
  // Los CINCO pasos fijos de una orden (ADR-0551, actividad 1; migración 20261028052000): una orden se abre con Ploteo, Corte, Habilitado, Costura y Planchado (Limpiar hilos y revisar, Etiquetar y
  // embolsar y Ojales y botones son opcionales); cada uno de los cinco hace falta (`fases_espina`); la de siete pasos y la ruta anterior siguen igual; el cierre mira la última fase que tenga.
  "pruebas:produccion-cinco-pasos",
  "pruebas:produccion-quitar-paso",

  // Agregar un paso a una orden abierta (ADR-0566, actividad 1): hermana de «quitar paso». Entra en su lugar de la ruta (Ojales y botones entre Costura y Planchado), la ruta resultante pasa la validación de abrir, no se agrega si un paso posterior ya empezó (aunque esté deshecho), no mueve dinero, todo o nada y comparte el candado por orden. ROLLBACK.
  "pruebas:produccion-agregar-paso",
  // Agregar un paso que se olvidó (ADR-0586, actividad 1): solo el líder y con motivo; entra en su lugar YA hecho con todas las prendas que le llegaron (Taller: «Terminé»; afuera: salida y
  // vuelta que devengan), la cadena queda cuadrada (Planchado sigue y la orden cierra), queda en la historia (paso_tarde) y en Actividad; sin un paso posterior empezado, no es «tarde». ROLLBACK.
  "pruebas:produccion-paso-tarde",
  // «Terminé» con falla y con fecha (ADR-0570, actividad 2): segunda y perdida cierran la fase sin pasar a la siguiente; un arreglo no cierra hasta volver bueno; buenas + fallas
  // nunca pasan de lo que entró (tampoco por el registrar_avance de siempre); el día real, desde la apertura y nunca futuro; una falla se deshace una vez; nada se edita. ROLLBACK.
  "pruebas:produccion-termine-con-falla",
  // Corregir, eliminar y restaurar cualquier anotación de una orden, con su historia (ADR-0570, actividad 3): uno que no es el último, el día, lo que la fase siguiente ya usó, la marca
  // de Ploteo, restaurar una sola vez y sin pasarse, notas del equipo; nada se borra y cada cambio queda en produccion_cambios en la misma transacción. ROLLBACK.
  "pruebas:produccion-correcciones",
  // La tela al cortar (ADR-0570, actividad 4): «¿cuánto quedó?» descuenta de los lotes del más antiguo al más nuevo, todo o nada; «Encontré tela» entra como lote «encontrada» al último
  // precio; sin tela anotada (también un forro) no pasa al stock salvo el permiso de un líder, que queda en la historia; una muestra y una orden sin tela declarada pasan. ROLLBACK.
  "pruebas:produccion-tela-al-cortar",
  // El corte con su tela, todo o nada (ADR-0587): «Terminé» y la tela que quedó (y la Salida con la tela que sale) en una transacción con token —un reintento
  // no anota dos veces—; «Deshacer» devuelve prendas, fallas y tela a su lote una sola vez; el candado del estante (tela, sede) antes de leer cuánto había. ROLLBACK.
  "pruebas:produccion-corte-con-su-tela",
  // El estimado de la tela y los avíos de una orden (ADR-0400, act. 2026-10-31): al gastarse el último lote de una tela su estimado ya no cae a 0 (en la orden real, Estimado 355.20 contra Real 761.92 con casi
  // toda la tela usada): si la orden ya consumió de ese insumo, cuesta lo que le costó; si no, el lote con saldo; sin ninguno, 0. No cambia el costo real. Pegar dos veces, ancla perdida y camino de vuelta. ROLLBACK.
  "pruebas:produccion-estimado-de-tela",
  // Las telas cortadas sin anotar (ADR-0570, actividad 4): Insumos avisa «la OP-3 ya cortó con esta tela y no tiene nada anotado» solo cuando el Corte tiene prendas y el libro no descontó
  // la tela; calla sin Corte, con la tela anotada, en una muestra o una orden anulada; quien no lee Producción en ese Taller recibe []. ROLLBACK.
  "pruebas:produccion-telas-cortadas-sin-anotar",
  // Cambiar el tipo de una orden abierta (ADR-0581): de muestra a lote y al revés, con su rastro (historia y Actividad); pedir el mismo tipo no hace nada; sin precio no pasa a lote; una orden
  // cerrada no cambia; una muestra que pasa a lote entra al stock al cerrar y una que sigue muestra no. ROLLBACK.
  "pruebas:produccion-cambiar-tipo",
  // El catálogo de procesos (ADR-0570, actividad 5): los doce de siempre con su mismo lugar en la ruta, Pegar cierre y Lavado o teñido, la llave foránea en fases y tarifas;
  // solo un líder da de alta o apaga (el nuevo cae entre sus vecinos; la espina no se apaga; lo apagado no entra a una orden ni a una tarifa); lo que lleva cada modelo. ROLLBACK.
  "pruebas:produccion-catalogo-de-procesos",
  // La propuesta del SIRE (ADR-0601, actividades 1 y 2): se guarda entera o nada, otra subida del mismo mes agrega una versión sin borrar (la vigente es la última),
  // solo quien ve Impuestos la sube o la lee, la base frena un mes futuro, un registro desconocido o una línea mal formada; una diferencia se resuelve una vez
  // (deshacer no borra) y la resolución sobrevive a otra versión; lo que trae la API (actividad 5) solo lo guarda la llave de servicio y sin repetir versión. ROLLBACK.
  "pruebas:sire-propuestas",
  // Agregar una talla o un color a un modelo desde Nueva orden (migración 20261031172000): una variante por color o por talla con el precio y el costo de su hermana y sin stock;
  // no duplica, no reclama una desactivada, talla habilitada y color activo, sin mezclar «Sin color» ni «Única»; solo quien opera el Taller y edita el catálogo. ROLLBACK.
  "pruebas:produccion-agregar-variantes",
  // «Lleva ojales y botones», un dato del MODELO (ADR-0551, migración 20261028053000): sin fila = nadie lo ha preguntado; guardar lo mismo no escribe ni anota; solo quien opera ese Taller guarda;
  // la tabla no se lee ni se escribe directo; la fila se va con el modelo. ROLLBACK.
  "pruebas:producto-taller",

  // El avance de una fase, la Salida a un servicio, su Vuelta y la orden en una lectura (ADR-0400, actividades 3 y 4): «Terminé N» dentro
  // de lo que de verdad entró (por talla y color; plan × 1,10 en el corte), Deshacer solo del último y mientras nadie lo use, Salida y
  // Vuelta que no pasan de lo que hay, faltantes con motivo, devengado, nada que toque movimientos ni stock, lo rechazado no deja nada,
  // las puertas (módulo + Taller) y la forma de fn_orden_produccion. ROLLBACK.
  "pruebas:produccion-avances",

  // Anular una Salida o una Vuelta mal anotada (ADR-0400, actividad 4b): fila contraria con su motivo, solo si nada avanzó después, las sumas cuadran
  // sin saberlo, la fase vuelve a «no empezó» y la anulación no se anula. ROLLBACK.
  "pruebas:produccion-anulaciones",

  // La lista de Órdenes del Taller en una lectura (ADR-0400, actividad 5): lo mismo que la página de cada orden, sin costos, con su tope de históricas y
  // «al stock este mes» exacto. ROLLBACK.
  "pruebas:produccion-lista",

  // Pasar la orden al stock (ADR-0400, actividad 6): el candado de las buenas, no cerrar ni anular con prendas afuera, el costo de servicios devengado, lo medido en el
  // modelo, las órdenes de antes de las fases como siempre y quién ve los costos del Taller. ROLLBACK.
  "pruebas:produccion-cierre",

  // El cierre «ya estaban registradas» (ADR-0551 C, actividad 3): cerrar la orden SIN tocar el stock ni variantes.costo, solo un líder la marca, nunca una muestra, el tope
  // de cordura (`ya_estaba_sin_registro`), desmarcar vuelve al cierre de siempre y «Revertir» no descuenta un stock que nunca entró. ROLLBACK.
  "pruebas:produccion-ya-estaba",

  // Los avíos salen del estante al anotar «Terminé» de Habilitado (ADR-0732, decisión 3): el kit de las habilitadas por color, solo lo que falta,
  // estante corto sin frenar, «Deshacer» y las correcciones devuelven al lote de origen, y el cierre no descuenta dos veces. ROLLBACK.
  "pruebas:produccion-avios-al-habilitar",

  // Lo que pierde la maquila (ADR-0732, decisiones 2 y 4): una vuelta con faltantes o segundas no se guarda sin decidir el cobro, el monto lo calcula
  // la base, baja el devengado de la fase y una vuelta anulada lo suelta; la tabla no se toca directo. ROLLBACK.
  "pruebas:produccion-faltantes-cobrables",

  // El destino de la segunda sin arreglo (ADR-0732, decisión 5): cuenta las del Taller y las de la maquila, no deja anotar más de lo que queda,
  // donación y destrucción piden nota, Deshacer una sola vez y la tabla no se toca directo. ROLLBACK.
  "pruebas:produccion-destino-de-segundas",

  // Revertir el cierre devuelve el costo de la prenda (ADR-0614, actividad 1): el costo exacto de antes, rechazo si ya está mezclado con otra compra
  // o cierre, en orden inverso sí se puede, y el par cierre + reversión no sale en la pestaña «Costo». ROLLBACK.
  "pruebas:produccion-revertir-costo",

  // Deshacer una tanda de «Llevar al stock» devuelve el costo POR EL LIBRO (ADR-0735): una fila `reversion` que apunta a la entrada y nombra la salida,
  // el costo de antes, la cadena del libro sin roturas y la pestaña «Costo» sin el par; el Balance valúa la salida al costo con que entró (residuo 0);
  // con otra tanda o una compra encima se rechaza («costo mezclado») y con el costo movido por fuera también («desalineado»), sin dejar nada escrito;
  // una tanda sin costo no escribe fila y una con dos tallas escribe una por talla; deshacer dos veces no repite. ROLLBACK.
  "pruebas:costo-deshacer-salida",

  // «Ajustar stock» avisa cuando la prenda entró por una tanda vigente de un envío abierto de la sede (ENV-000049: 31 vestidos en vez de
  // 18): la corregida, el envío cerrado y la otra sede no salen; `se_deshace` coincide con lo que responde `corregir_salida` (ya bajó,
  // apartada o dañada: falso); quien no opera la sede no lee nada y sin «Recibir» se avisa sin ofrecer abrirlo. ROLLBACK.
  "pruebas:envios-abiertos-de-las-prendas",

  // El costo que se escribe al crear una prenda en Recibir queda en el envío, no en el navegador (ADR-0737): quien solo recibe lo anota en
  // `costos_prendas` sin tocar lo contado, su versión, el stock ni la ficha, y deja su fila en la actividad sin el monto; «Llevar al stock» sin
  // costo entra a ese costo; fuera de rango, la línea o la prenda ajena, el envío anulado, otra sede, sin módulo ni responsable, nada escrito. ROLLBACK.
  "pruebas:costo-al-crear-la-prenda",

  // «Editar» un modelo agregado al contar con otra categoría o marca lo pasa, con lo contado, a otra línea en UNA transacción
  // (`mover_modelo_al_contar`, Felipe 2026-12-21): a una línea que ya está o a una nueva, pedirlo otra vez no escribe (ya_estaba), lo contado sin
  // modelo del destino se respeta, el nombre se compara sin espacios de más ni invisibles; si la segunda escritura falla no queda la primera. ROLLBACK.
  "pruebas:mover-modelo-al-contar",

  // Quien solo recibe guarda las fotos de la prenda que llegó (ADR-0737): `anotar_fotos_al_recibir` las suma detrás de las que tiene, la principal
  // solo si no había, sin duplicar un reintento y sin abrir la tabla; una dirección de afuera, un archivo que no está, la prenda ajena, el envío
  // anulado, otra sede, sin módulo ni responsable, nada escrito. La prenda nacida en el envío, aunque no se haya contado ninguna de su categoría
  // (ADR-0781, 20261230193000). ROLLBACK.
  "pruebas:fotos-al-recibir",

  // Deshecha una tanda por «Precio o costo», el envío no vuelve a ofrecer ese costo y queda el de antes (ADR-0735, act. 2026-12-07); por talla o
  // color se conserva, un costo escrito después manda y el que dejó otra pantalla por talla y color también se suelta. ROLLBACK.
  "pruebas:costo-descartado-al-deshacer",

  // Sin costo y sin precio de venta, la prenda no entra al stock (ADR-0699, act. 2026-12-29 c): al llevar, al cerrar y al detallar lo que quedó
  // para después; el costo de la orden o el anotado al crearla alcanzan; el regalo de fuera de la guía entra a S/ 0, también detallado después, y
  // una bolsa no pide precio; el rechazo nombra la prenda y no deja nada escrito. ROLLBACK.
  "pruebas:sin-costo-ni-precio-no-entra",

  // Lo que se le debe a un servicio llega a Por pagar (ADR-0614, actividad 3): devengado menos lo documentado, se suma a la deuda de Producción,
  // solo lo ve el líder, y el nombre se registra con la orden cerrada sin tocar el monto. ROLLBACK.
  "pruebas:produccion-servicios-por-pagar",
  "pruebas:finanzas-servicios-por-pagar",

  // Pagar a un servicio con el papel que dio (ADR-0614, actividad 4): cada papel, la deuda que baja sin IGV, de más no, sin nombre no, y el token. ROLLBACK.
  "pruebas:produccion-pagar-servicio",

  // «Llegó una compra» (ADR-0614, actividad 5): varias líneas, todo o nada, deuda o pago, nota por lote y el token. ROLLBACK.
  "pruebas:produccion-llego-una-compra",

  // Regularizar lo que ya entró (ADR-0614, actividades 6 y 7): proveedor de un lote, papel provisional y ajustar lo que queda como merma. ROLLBACK.
  "pruebas:produccion-regularizar-lotes",

  // Cortar de más: hasta 3 por talla y color (ADR-0614, actividad 8). ROLLBACK.
  "pruebas:produccion-tope-de-corte",

  // Anular con tela cortada (ADR-0614, actividad 10): la puerta de siempre frena, y cada destino deja el libro de insumos como corresponde. ROLLBACK.
  "pruebas:produccion-anular-tela-cortada",

  // Datos al abrir y cambiar una orden abierta (ADR-0614, actividades 11 y 12): nunca bajo lo cortado, con motivo y en la historia. ROLLBACK.
  "pruebas:produccion-datos-y-plan",

  // Los avíos declarados se descuentan solos al cerrar (ADR-0614, actividad 13), sin frenar si no alcanza y sin descontar dos veces. ROLLBACK.
  "pruebas:produccion-avios-al-cerrar",
  "pruebas:produccion-etapas-de-prenda",
  // La etapa de una prenda del Taller, prenda por prenda (20261223004000, ADR-0756): md5 contra la función de antes en 19 prendas y 14
  // formas de p_ids, la puerta como líder e integrante, y lee solo filas de las prendas con orden. Con controles. ROLLBACK.
  "pruebas:productos-por-etapa-rapida",

  // La tela pendiente de la orden (ADR-0400, actividad 7): lo que otras órdenes ya reservan, lo pedido, y que la lista diga lo mismo que la página. ROLLBACK.
  "pruebas:produccion-tela",

  // La lista de precios de los servicios de afuera (ADR-0400, actividad 8): tarifa nueva desde hoy, historia, solo el líder, sin monto en la actividad. ROLLBACK.
  "pruebas:produccion-tarifas",

  // La tela del Taller (ADR-0400, actividad 8d): lo comprometido (la cuenta de Nueva orden y de la página), lo pedido y las órdenes sin tela declarada. ROLLBACK.
  "pruebas:produccion-tela-del-taller",

  // Roles por módulo (ADR-0150 retomado por el ADR-0161 B): siembra de los 4 roles con lo que cada cuenta ve hoy; Líder
  // fijo; Integrante editable y no archivable; solo el líder escribe; historial inmutable; `fn_ve_modulo` para persona y
  // terminal; y el PUNTO DE ENCHUFE: todas las `fn_puede_*()` dan lo mismo que con las definiciones fijas del ADR-0160
  // para líder, integrante y las dos terminales (ninguna capacidad nueva). ROLLBACK siempre.
  "pruebas:roles",

  // Coherencia módulo ↔ base (ADR-0150: «una prueba debe fallar si…»):
  // Roles y accesos apaga módulos en la pantalla, pero lo que de verdad detiene a una cuenta es lo que la BASE exige. Todo
  // módulo delegable tiene un guardián en `retail` —`fn_ve_modulo('x')` o `fn_capacidad_por_modulos(array['x'])` en una
  // política RLS, una vista o una función que está en el camino de una operación (la pantalla la llama con `.rpc`, un
  // disparador, otra función, política o vista)— o está en la lista SOLO_PANTALLA del guion, con su razón. Esa lista
  // solo puede encogerse (un módulo que ya tiene guardián y sigue en ella falla) y un módulo delegable NUEVO sin guardián ni
  // entrada falla diciendo qué hacer. La otra cara: toda función que exige SOLO LÍDER por un ayudante `fn_exigir_*` está
  // declarada en SOLO_LIDER con lo que hace la pantalla con quien no es líder. Los controles crean módulos, funciones,
  // políticas, vistas y disparadores falsos y terminan en ROLLBACK, para probar que la regla muerde. Qué cuenta como
  // «guardián» y qué no: encabezado de `scripts/pruebas/roles_cobertura_modulos.mjs`.
  "pruebas:roles-cobertura",

  // ADR-0253: ningún módulo es «solo del líder» (Configuración, Impuestos y Cierre de mes se dan como cualquiera, con
  // todo lo del líder dentro) y el Líder de equipo se edita (lo que se le quita, sin Roles y accesos, lo mueve un
  // Admin). Vigila además que ninguna de las 36 funciones reescritas vuelva a preguntar fn_es_lider(): una migración
  // que las recree desde un archivo viejo del repo les devolvería el candado sin que nada más avise. ROLLBACK siempre.
  "pruebas:roles-lider-editable",

  // ADR-0657: «quién eres» en un viaje. `fn_mi_sesion()` da, cuenta por cuenta, lo mismo que las seis preguntas del marco (admin,
  // integrante, terminales, rol propio y once casos raros: líder sin admin, terminal desactivada, cuenta sin fila, sin sesión…), y
  // `fn_mis_modulos()` lo mismo que su regla de antes escrita como consulta. ROLLBACK siempre.
  "pruebas:mi-sesion",

  // ADR-0657: el vigía de las reglas por fila. Toda función de `retail` marcada «[regla por fila]» sigue sin security definer ni set
  // search_path (sql, no volatile, no strict, sin leer personas, con nombres calificados), y las marcadas a la fecha siguen marcadas.
  // Con controles que muerden (reglas falsas con cada ajuste prohibido). ROLLBACK siempre.
  "pruebas:reglas-por-fila",
  // ADR-0755: las quince puertas de identidad y de permisos, ahora en PL/pgSQL (plan guardado), responden lo mismo que cuando eran
  // SQL: 23 cuentas por 23 preguntas (las puertas, lo que vive de ellas y las filas que ve cada cuenta en cada tabla con política),
  // en un orden y en el inverso en la misma conexión; el candado de la migración; y siguen siendo PL/pgSQL. ROLLBACK siempre.
  "pruebas:identidad-plan-guardado",

  // ADR-0275: CAYLA Global (la vista de toda la empresa) nace SOLO para el Admin. Vigila el «módulo del Admin» (el Admin
  // lo conserva aunque se le quite al Líder de equipo; con Caja, en cambio, lo pierde como decidió el ADR-0253), que un
  // líder que no es Admin no la dé ni la asigne («solo das lo que ves»), que no vaya a una terminal y el candado de
  // `fn_global_cobertura`. ROLLBACK siempre.
  "pruebas:cayla-global",

  // El Observatorio, el Inicio del Admin (ADR-0322): lo de hoy por tienda cuadra con cada venta, sin las de prueba ni las
  // anuladas; categorías, prendas y equipo suman lo vendido; horas pico = promedio de 4 semanas; solo Admin.
  "pruebas:observatorio",

  // Los dos arreglos de octubre que vivían solo en producción y hoy están en `main` (20261022200000 y 20261022201000): Roles y
  // accesos no lista a quien Dynamic dio de baja, y el panel de una tienda cuenta la prenda sin registrar en la categoría que
  // se declaró en caja; cada caso con su control (la versión de antes los pisa), los permisos, los atributos y la huella del cuerpo de producción. ROLLBACK.
  "pruebas:arreglos-en-vivo-roles-observatorio",

  // Aprobar una etiqueta propuesta (trigger `fn_etiquetas_estado_trigger`): la base exige un comentario en toda transición
  // a «aprobado» —también al reactivar una rechazada— y la pantalla de Etiquetas tiene que mandarlo (cuerpo con `notas`;
  // antes mandaba solo el estado y ninguna propuesta se podía aprobar). También fija que una propuesta pendiente no entra
  // al alta de producto ni a «Prendas» hasta aprobarse, y quién puede aprobar (líder o rol con Etiquetas). ROLLBACK siempre.
  "pruebas:etiquetas-aprobar",

  // Quién FIRMA (ADR-0162, F3): ninguna función de retail conserva `select id into … from personas where auth_user_id =
  // auth.uid()` salvo las de permiso/identidad listadas (una nueva obliga a clasificarla); 36 firman con el actor de tienda
  // y 29 con el de no-tienda; la migración se pega dos veces y aborta ante una función sin clasificar. Venta, caja, ajuste,
  // traslado, Catálogo: terminal + responsable presente → firma el responsable y queda `terminal_id`; sin responsable →
  // 42501; persona sin encabezado → firma ella. Desde 20260923230000 Compras también firma con el responsable.
  // El tope de descuento y liberar apartados siguen siendo permisos de la CUENTA. ROLLBACK siempre.
  "pruebas:actor-firma",

  // Las 30 acciones que Felipe soltó del combo «Responsable» (2026-09-29, 20260929230000): persona + clave → firma ella sin
  // asistencia; terminal + clave → la acción queda sin persona (NULL); sin clave, o con una que no está en la lista (la
  // caja, la venta) → el candado de siempre; con tabla vacía («volver») todo vuelve a exigir responsable. ROLLBACK siempre.
  "pruebas:responsable-omitido",

  // ADR-0454 (temporal, hasta integrar Lima con Dynamic): una terminal con `terminales.firma_respaldo_id` no pide responsable y firma
  // siempre como esa persona (Caja Lima y Almacén Lima, a nombre de Felipe); sin respaldo, o con el respaldo suspendido, el candado de
  // siempre; el respaldo no da poderes de líder; «volver» es vaciar la columna. La activación solo toca «Tienda LIM». ROLLBACK siempre.
  "pruebas:terminal-sin-responsable",

  // ADR-0533: una terminal ya no llena el registro de errores al abrir una pantalla. `fn_mi_persona_id()` y `fn_mi_pantalla_principal()` devuelven NULL
  // sin rechazar; una persona recibe lo mismo que antes; `fn_actor_persona_id` (el candado de permisos) sigue rechazando a la terminal. ROLLBACK siempre.
  "pruebas:terminal-lecturas-sin-ruido",

  // ADR-0161 act. d: las acciones que guardaban sin firmar anotan al responsable del combo (anular compra y
  // comprobante de producción, etapas, proveedores de producción, alta de insumo, terminales). ROLLBACK siempre.
  "pruebas:quien-pendientes",

  // Deriva de producción (las migraciones que producción tenía y el repo no): una sola firma de
  // registrar_movimiento, catalogo_actualizar_producto y registrar_compra (con p_token, idempotente por
  // token), el historial de «estado» no se pisa, el TRUNCATE del libro de movimientos se frena, y las
  // columnas/índices de tejidos y patrones existen. Se agrega el 2026-09-21: llevaba semanas sin correr en
  // ningún sitio y un caso quedó roto sin que nadie lo notara cuando el reparto (ADR-0139) retiró
  // `compras.ubicacion_destino_id`. Cada caso termina en ROLLBACK.
  "pruebas:deriva-produccion",

  // Contrato de venta ampliado — asesora, emisor y descuento con tope de líder (D-56/57/62/67/85/86/87,
  // ADR-0152): la llamada de hoy sin los 5 parámetros nuevos se comporta exactamente igual (mismo stock,
  // mismo comprobante reservado); fn_asesoras_de_turno nunca falla, ni sin sede_dynamic_id ni sin las
  // tablas de Dynamic; un descuento de venta sobre el tope del rol sin autorización de líder falla con
  // SQLSTATE 42501 exacto, y el mismo descuento con un líder real autorizando pasa y queda auditado;
  // p_emisor = 'alegra' no reserva comprobante; anular_venta NO libera un comprobante que ya estaba en la
  // cola de reintento de SUNAT (pendiente_reintento): pudo haber llegado (ADR-0386, opción A). Cada caso termina en ROLLBACK.
  "pruebas:venta-contrato-ampliado",

  // Catálogo ▸ Marcas ▸ Editar (20260926150000): nombre y proveedores todo o nada; un proveedor con productos (también
  // descontinuados) no se quita y el nombre del mismo guardado no cambia; una marca activa nunca queda sin proveedor;
  // el proveedor nuevo se registra en el mismo paso y no queda huérfano si el guardado falla; dos ediciones de la
  // misma marca no se pisan (sumar/quitar, no la lista final). Cada caso termina en ROLLBACK.
  "pruebas:editar-marca",

  // Los candados del árbol de categorías que sostienen los disparadores, no la pantalla: 18 casos, cada uno en ROLLBACK. Se escribió el
  // 2026-09-26 y nunca había corrido en el CI (2026-12-30).
  "pruebas:categorias-candados",

  // Catálogo ▸ Marcas ▸ Eliminar (20260926213000): una marca sin ningún producto se elimina con todos sus vínculos y los
  // proveedores quedan; con productos (activos o descontinuados) se rechaza sin llevarse nada; corregida la marca del
  // producto («Cayla 2») se elimina; la llave de `productos` frena un DELETE directo; el nombre queda libre.
  // Cada caso termina en ROLLBACK.
  "pruebas:eliminar-marca",

  // Un producto puede crearse sin marca y/o sin proveedor (20260930020000, ADR-0283, Felipe 2026-09-29): el alta acepta
  // cualquier combinación de vacíos; sigue prohibida una pareja que nadie registró (función y llave compuesta, aun con un
  // INSERT directo) y lo desactivado; editar completa lo que falta pero no borra lo guardado y deja rastro con «antes»
  // vacío; el filtro de Productos entiende el uuid nulo como «sin marca»/«sin proveedor»; la migración se pega dos veces.
  // Cada caso termina en ROLLBACK.
  "pruebas:producto-sin-marca",

  // El costo se corrige a mano solo hasta la primera compra (20260927190000, Felipe 2026-09-26): sin compras
  // (costo declarado) un líder lo corrige y el historial lo anota como 'costo_declarado', no 'costo' (Resumen no
  // la lee como «alterada»); con compras (costo oficial) ni la API ni un update directo lo pisan; el camino
  // oficial (recibir_compras, recibir_lote, cerrar_produccion) sigue anotando 'costo'; `fn_variantes_con_costo_oficial`
  // distingue las dos y `anon` no la ejecuta; sin el disparador el update directo sí pisa (el hueco existía); el
  // parche se puede pegar dos veces. Cada caso termina en ROLLBACK.
  "pruebas:costo-hasta-primera-compra",

  // La regla del «costo atípico» (20260930120000, Felipe 2026-09-30): función pura que dice si un costo por prenda merece
  // una segunda mirada (sin costo, mayor que el precio, sube a más de 2× o baja a menos de 2/3 del vigente). Fronteras
  // exactas, sin referencia no hay opinión relativa, el orden de los motivos, interna (sin execute para la API) y
  // llamable desde una SECURITY DEFINER; se puede pegar dos veces. Ninguna escritura.
  "pruebas:costo-fuera-de-banda",

  // Cerrar una orden del Taller pide confirmación si el costo por prenda es atípico (20260930121000, Felipe 2026-09-30): un
  // líder recibe `costo_atipico` con el dato en `detail` y la orden queda intacta (todo o nada: sin buenas, sin
  // movimientos, sin historial de costo); confirma con `p_confirma_costo_atipico` y el costo entra al promedio ponderado
  // exacto con constancia SIN montos en la nota; un integrante (no ve montos) recibe `costo_atipico_sin_lider` sin cifras
  // y mandar la confirmación por la API directa no cambia nada; una talla con cero buenas no cuenta; una muestra no
  // pregunta; una sola función (sin sobrecargas); `anon` no la ejecuta; se puede pegar dos veces. Cada caso termina en ROLLBACK.
  "pruebas:produccion-costo-atipico",
  "pruebas:produccion-costo-atipico-motivo",

  // Recibir un lote sin factura pide confirmación si el costo de una línea es atípico (20260930122000, Felipe 2026-09-30): el
  // líder recibe `costo_atipico` con las líneas raras que faltan por confirmar en `detail.items` (numeradas; las normales no) y no
  // se escribe nada (sin lote, sin movimientos, sin historial); la confirmación viaja EN CADA LÍNEA (`confirma_costo`): una marca
  // parcial vuelve a preguntar solo por lo no marcado y una marca en una línea normal no hace nada; el rechazo no consume el
  // token (el reintento con las marcas es un solo lote); con las marcas entra al promedio ponderado exacto y el lote deja
  // constancia SIN montos; un integrante recibe `costo_atipico_sin_lider` sin cifras y no puede forzarlo por la API; sin costo y
  // costo 0 (obsequio) no se juzgan; la firma de seis parámetros no cambió; se puede pegar dos veces. Cada caso termina en ROLLBACK.
  "pruebas:lote-costo-atipico",

  // Registrar una factura pide confirmación si el costo de una línea es atípico (20260930123000, Felipe 2026-09-30): el costo se
  // compara con el de la variante que la línea nombra (o la mediana de las del producto, y el precio más bajo); el aviso numera
  // las líneas que faltan por confirmar y no se escribe nada (sin compra, sin líneas, sin token); la confirmación viaja EN CADA
  // LÍNEA (`confirma_costo`), sin cambiar la firma de 15 parámetros; la constancia sale SIN montos en la nota; registrar NO mueve
  // `variantes.costo`; quien registra con el módulo Facturas de compra confirma aunque no sea líder (sin el módulo, el permiso
  // de siempre); sin referencia solo vale el precio; costo 0 (obsequio) no se juzga; se puede pegar dos veces.
  "pruebas:factura-costo-atipico",

  // Una compra sin fecha de emisión queda en el día de Lima a cualquier hora (20261031013000): el default de `registrar_compra`
  // era `current_date` (UTC) y de 19:00 a 24:00 en Lima toda compra sin fecha salía «futura». Reloj falso; ROLLBACK.
  "pruebas:registrar-compra-emision-lima",

  // Recibir lo FUERA de comprobante de un envío pide confirmación si su costo es atípico (20260930124000, Felipe 2026-09-30): el
  // líder recibe `costo_atipico` con los extras raros que faltan por confirmar (numerados por su posición en `p_extras`) y no se
  // escribe nada (ni el envío, ni la línea de comprobante, ni el token); la confirmación viaja EN CADA EXTRA (`confirma_costo`),
  // sin cambiar la firma de 9 parámetros; un integrante recibe `costo_atipico_sin_lider` sin cifras y no puede forzarlo; regalo,
  // sin costo y costo 0 (obsequio) no se juzgan; las líneas DE comprobante no se vuelven a preguntar; se puede pegar dos veces.
  "pruebas:envio-costo-atipico",

  // Corregir el color y la talla de una variante que ya existe, siempre (20260929045000, ADR-0263 D-136/137/138; corre
  // después de 20260928235500, ADR-0258, y reemplaza su regla «solo sin historia»): una prenda «Sin color» con carga
  // inicial se corrige a Negro desde la ficha sin mover stock ni movimientos, con códigos nuevos y los viejos sonando en
  // la misma variante, historial firmado y versión nueva; el choque con una variante existente (activa o no) se rechaza
  // todo o nada; vendida, separada o entregada en un cambio, solo líder; el candado de la tabla (UNO solo: el del 0258 renombrado) frena el
  // update directo; «Sin color» cuenta como un color (índice nulls not distinct); fotos y temporada siguen al color;
  // sin mezcla «Sin color» + colores; fn_variantes_estado y la foto general en fn_productos; la ficha de main (la del
  // 0258) sigue guardando precio sin tocar identidad ni pedir líder. Cada caso termina en ROLLBACK.
  "pruebas:corregir-variantes",

  // Purga de un producto de prueba con sus documentos (ADR-0224 y su actualización del 2026-09-28, `scripts/purga/`): ventas
  // (nota interna, boleta de sandbox o nunca enviada), separaciones y compras con su recepción. Ensayo por defecto que no deja
  // nada (la base entera, tabla por tabla); corrida definitiva que devuelve a stock lo ajeno, deja el libro cuadrando y los
  // candados en su modo, y nunca toca un comprobante que llegó a SUNAT en producción; purgar + restaurar devuelve la base
  // idéntica; rechaza lo que no se nombró o no entiende (otra venta, separación o compra, venta anulada, cambio, proforma,
  // efectivo en caja, pago de compra, libro descuadrado). Cada caso termina en ROLLBACK.
  "pruebas:purgar-producto",

  // Productos ▸ Eliminar (20260926220000, solo Líder/Admin): un producto que nunca se movió se elimina completo (variantes,
  // códigos de barras, fotos), deja UNA fila de rastro y libera su nombre; con historia (movimientos, ventas, un pedido no
  // atendido…) se rechaza diciendo cuál y sin llevarse nada; la pieza «Monto manual» del punto de venta nunca se elimina, ni
  // sin historia; una integrante que edita el catálogo tampoco elimina; y una prueba de deriva falla si nace una tabla nueva
  // que cita productos/variantes sin clasificar. Cada caso termina en ROLLBACK.
  "pruebas:eliminar-producto",

  // Productos ▸ Eliminar con su historia (20260928230000, ADR-0252, solo Admin): un producto cuya historia es solo de stock
  // (carga, ajuste, bajada al piso, conteo, apartado cerrado, pedido no atendido) se elimina completo sin tocar a otro, el
  // libro de movimientos sigue cuadrando, deja rastro y línea en Actividad, los candados vuelven a su modo y siguen frenando;
  // el respaldo se restaura idéntico con scripts/purga/restaurar-purga.sql; un Líder que no es Admin no puede; ventas,
  // apartados abiertos, ingresos de proveedor y costos frenan hasta al Admin; y dos pruebas de deriva fallan si nace una
  // tabla que cita movimientos, o un candado de DELETE, sin clasificar. Cada caso termina en ROLLBACK.
  "pruebas:eliminar-producto-con-historia",

  // Fusionar productos duplicados (ADR-0650): la previsualización dice qué variante se muda y cuál se junta, con las ventas y la
  // fecha de alta de cada producto, y frena con su frase lo que dejaría el stock en un estado imposible; la fusión mueve stock,
  // ventas, fotos y códigos sin perder una unidad (el libro cuadra antes y después, también por dueño). ROLLBACK.
  "pruebas:fusionar-productos",

  // Una sola cifra de stock (20260929010000, ADR-0270): fn_existencias devuelve por talla y sede físico, dañado, apartado y
  // disponible = físico − dañado − apartado = piso + almacén + sin lugar, en TODA fila del seed; el físico cuadra con `stock`;
  // la Cuarentena y lo apartado no se ofrecen; pruebas y «Monto manual» no cuentan; una talla retirada con unidades se ve;
  // «en camino» es solo lo en_transito (no lo recibido con diferencia); sin cuenta activa, nada. Cada caso termina en ROLLBACK.
  "pruebas:fn-existencias",

  // El Catálogo y «Dónde más hay» leen la cifra única (20260929020000, ADR-0270): «Stock total» es lo disponible de la
  // red (no la suma cruda con dañadas y apartadas), la cabecera cuenta con la misma cifra que la lista, un producto de
  // prueba no enciende alertas, fn_stock_por_sede ofrece lo disponible, y la tarjeta por sede (fn_existencias_productos)
  // separa aquí / otras tiendas / Taller / en camino / tallas retiradas. Con control: las versiones viejas fallan.
  "pruebas:catalogo-cifra-unica",

  // Productos se ordena por «más recientes», «más antiguos», «más vendidos» y «menos vendidos» (20260929180000, Felipe
  // 2026-09-29): el orden se decide en la base antes de cortar la página; «vendidos» cuenta las ventas de 30 días (las de
  // hace 40 no); precio y nombre salen igual que antes; un orden desconocido se rechaza; aplicarla dos veces es inocuo.
  // Con control: sin la migración, «recientes» se rechaza.
  "pruebas:productos-orden",

  // El listado nuevo de Productos (20261002200000, ADR-0308): color, talla, precio, temporada y stock de la sede se exigen
  // a LA MISMA variante; las variantes desactivadas no cuentan; talla, familia, temporada, faltas y disponibilidad en la
  // sede y en la red; buscador sin tildes, por categoría y color, «%» literal. Con controles contra `fn_productos`.
  "pruebas:productos-listado",

  // Cuántas prendas hay en cada opción del filtro de Productos (20261002200100, ADR-0308): CADA conteo es el total que
  // trae el listado al elegir esa opción, en ocho escenas; conteo disyuntivo; ninguna opción vacía; rango de precio y tramos.
  "pruebas:productos-facetas",

  // El filtro «Tienda» de Productos (20261021004000, ADR-0467): sin empresa, lo mismo que antes; con una, la lista y los conteos ven solo
  // sus prendas y las dos suman el total; los permisos no cambian; una sola firma de cada función; aplicarla dos veces es inocuo.
  "pruebas:productos-empresa",

  // «Por completar ▸ Sin costo» de Productos (20261112155000): una variante sin costo (0 o vacío) trae su prenda; el conteo dice lo mismo
  // que la lista; quien no ve el dinero de Compras no encuentra nada; las faltas de antes no cambian. Con control. ROLLBACK.
  "pruebas:productos-sin-costo",

  // Los conteos de Productos leen las ventas de 30 días UNA vez (20261113225000, ADR-0656 act. d): sobre el volumen del presupuesto y con
  // poco stock, lo que devuelve fn_productos_facetas es idéntico al de antes (siete combinaciones de filtros, líder e integrante); con la
  // demanda rota a propósito, cambia (control); se pega dos veces; con otra «demanda», no toca nada. ROLLBACK.
  "pruebas:productos-facetas-demanda",
  // Productos en un viaje (20261223005000, ADR-0756): cada parte de fn_productos_pagina es idéntica a fn_productos_listado y a
  // fn_productos_facetas (51 combinaciones como líder, 8 como integrante), la copia es el texto vivo y el filtro corre una vez. ROLLBACK.
  "pruebas:productos-pagina",

  // Una talla con prendas no se retira (20260929030000, ADR-0270 decisión 13): con prendas en cualquier sede (Cuarentena
  // incluida) o en camino, pasar `variantes.activo` a false se rechaza diciendo dónde están; en 0 se retira; reactivar
  // siempre se puede; una talla ya retirada con prendas (datos viejos) no bloquea otros cambios. Con control.
  "pruebas:talla-con-prendas",

  // La función con llave que GitHub llama cada mañana en producción (20260928210000 y 20261224200000): con la llave, anon
  // recibe EXACTAMENTE la celda de deriva.sql; sin ella, 42501; nadie más crea llaves ni lee la tabla de la llave. Cambiar
  // una política de archivos de Retail mueve su línea y ninguna otra; una de Dynamic, ninguna.
  "pruebas:huellas-catalogo",

  // Lo que el paso `supabase` hace con las migraciones de un PR (ADR-0251, act. 2026-10-12): aparta, aplica una por una
  // en su transacción, toma huellas y devuelve. En una base APARTE del mismo Postgres: la de las pruebas no se toca.
  "pruebas:huellas-del-pr",

  // Colores combinados (ADR-0643): `color_combinado` busca o crea «Crudo con azur» (la misma mezcla en otro orden es la misma),
  // con la familia y el hex de la base; el candado rechaza un color que no existe, repetido o una mezcla dentro de otra, y una
  // mezcla con prendas no cambia de colores. ROLLBACK.
  "pruebas:colores-combinados",

  // El precio del Taller (ADR-0733, act. 1): solo lo ve y lo fija quien usa Producción en el Taller (o el líder), nunca en una muestra ni
  // en una orden sin terminar; el primero entra sin motivo, otro precio pide motivo, el mismo no agrega fila, el token evita el doble
  // toque, nada se cambia ni se borra; el mes normal deja su historia; el contexto trae costo, gasto del Taller, «antes» y «afuera». ROLLBACK
  // (la carrera de dos sesiones, que commitea, corre solo con BASE_DESECHABLE=1).
  "pruebas:precio-del-taller",

  // Lo que sale del Taller lleva su precio y su costo real (ADR-0733, act. 2): sin precio no sale ninguna línea de la caja; cada línea de un
  // modelo del Taller guarda el vigente y el costo de las últimas cosidas sin las órdenes revertidas; el precio queda congelado; lo que el
  // Taller no cosió, entre tiendas y de vuelta al Taller no pide precio; lo enviado no se toca; el detalle muestra el costo solo a quien ve
  // los del Taller. ROLLBACK (la carrera precio nuevo contra caja que sale, que commitea, corre solo con BASE_DESECHABLE=1).
  "pruebas:traslado-con-precio-del-taller",

  // La guía de remisión electrónica de un traslado (ADR-0745): la reserva frena sin datos de sede o sin serie y no gasta número; da serie y número y
  // copia lo que dirá; pedirla dos veces devuelve la misma; solo la sede que envía y el líder la reservan y la leen (la que recibe, no); lo copiado no
  // cambia con la sede; la respuesta de SUNAT solo la escribe el servidor y una guía aceptada no retrocede; «sin guía» ignora lo anterior a la serie;
  // un solo transportista por defecto; ninguna tabla se toca por la API. ROLLBACK.
  "pruebas:guia-de-remision-traslados",

  // El Taller y la tienda con dos costos (ADR-0734, act. 3a): la orden entra al costo del Taller sin mezclarse con lo de la tienda; una
  // compra de la tienda no lo mueve (la apertura guarda el de antes) y sin libro la ficha corrige los dos; la caja que cruza lleva el costo
  // de su origen (la del Taller entra a la tienda a su precio, 3b); Existencias y el balance valen cada sede a su costo; revertir y el costo
  // atípico miran el del Taller; corregir una compra del Taller se niega; el historial solo agrega y la migración se pega dos veces. ROLLBACK.
  "pruebas:dos-costos",

  // La venta interna del Taller (ADR-0734, act. 3b): la caja del Taller entra a la tienda a su precio; el diario asienta la venta en el
  // Taller (1699/7019 y 691/201) y la entrada en la tienda (201/1699), por lo recibido, y la prenda de más al costo del día en que salió;
  // la columna «Venta interna» la quita de CAYLA; el cuadre de Ventas no la ve y el presupuesto no le da topes; el balance cuadra (diario
  // = stock + redondeo); la caja de vuelta y entre tiendas no venden; la migración se pega dos veces y se deshace. ROLLBACK.
  "pruebas:venta-interna-taller",

  // La falla vuelve al Taller (ADR-0734, act. 3c): «Devolver al Taller» saca la prenda dañada en su caja y dice qué ventas deshace (la caja
  // más nueva primero, nunca más de lo que trajo); al recibirla, el Taller la vuelve a su costo y el diario deshace la venta por lo recibido
  // (la tienda sale a lo que valía al salir, congelado); lo que no llegó es merma; anular la devuelve a Dañadas; permisos, la red del insert
  // directo y la migración que se pega dos veces. ROLLBACK (la carrera de dos fallas contra la misma caja se mide con commit, aparte).
  "pruebas:falla-vuelve-al-taller",
  "pruebas:cuarentena-del-taller",
  // Una orden sin tela anotada entra con costo estimado (ADR-0734, 5a): el estimado sale del modelo, la categoría o el Taller, pesa por prendas y
  // no cuenta muestras, órdenes sin tela ni estimadas; entra al stock, al libro y al diario a esa cifra; frena si cambió desde que se mostró; la
  // guarda quien opera el Taller; el costo atípico sigue preguntando; revertir la deja pidiendo su tela; la fila no se cambia. Y completar el
  // costo (5a-2): la tela por sus lotes, el costo real, la diferencia al diario del Taller (6919 contra 231) y su línea en Estados financieros;
  // frena si cambió; una orden completada no se revierte. ROLLBACK.
  "pruebas:orden-costo-estimado",
  // Una sola puerta (ADR-0734, actividad 6): ningún lote nuevo con el proveedor del Taller («CAYLA SAC»), por Recibir, por el alta con llegada
  // o por cualquier otra función; aunque alguien lo reactive; una recepción vieja se edita y su proveedor se corrige; el alias sale de las listas
  // (archivado) y la regla lo lee también desde una cuenta normal. ROLLBACK.
  "pruebas:una-sola-puerta-del-taller",
  // El Taller ofrece y la sede pide (ADR-0738, 7a): una oferta por tienda, nunca más de lo libre (stock menos lo pedido y lo ofrecido a otras);
  // ofrecer otra vez retira la anterior; la tienda pide hasta lo ofrecido y nace un pedido de siempre (origen el Taller) o dice que no; permisos
  // y estados imposibles. ROLLBACK.
  "pruebas:oferta-del-taller",
  // El Taller cobra lo que la tienda pidió y lo de más queda a prueba (ADR-0738, 7b-1): sin pedido, toda la caja a la 4697 y la 2097; con pedido,
  // lo pedido es venta y lo de más espera, en la misma entrada si hace falta; el margen sin vender deja fuera lo a prueba (y baja de cero si la
  // tienda ya lo vendió, con su mutante); el Balance de CAYLA no muestra las dos cuentas de gestión (con su mutante); la foto del diario se
  // vence con el pedido; la migración se pega dos veces, se deshace y las capas de abajo pasan por ella. ROLLBACK.
  "pruebas:venta-contra-el-pedido",
  // Lo a prueba se cobra al venderse (ADR-0738, 7b-2): con lo pagado primero, el Taller cobra lo a prueba el día en que el stock de esa talla
  // y color en la tienda baja de lo que sigue a prueba (por una venta o cualquier salida), caja por caja en el orden en que llegaron; nunca
  // baja; CAYLA ve su costo real, también con el costo promedio (con su mutante); la migración se pega dos veces y las capas de abajo pasan
  // por ella. ROLLBACK.
  "pruebas:lo-a-prueba-se-cobra",

  // La devolución al Taller (ADR-0738, 7c): hasta 90 días desde que llegó, lo a prueba primero (también en una falla), lo pagado deshace la
  // venta y lo a prueba se libera; la caja común de una tienda al Taller se frena; si llega con menos, lo a prueba que no llegó se cobra; la red,
  // los permisos y la migración que se pega dos veces y vuelve encima de la 7b-2. ROLLBACK.
  "pruebas:devolucion-al-taller",
  "pruebas:lo-que-rinde-el-taller",
  "pruebas:entregas-del-taller",
  "pruebas:parametros-del-taller",
  "pruebas:ventas-del-taller",

  // Las líneas del Balance (ADR-0734, antes de la act. 4): la cuenta de prendas al corte sale de `fn_bal_stock_lineas` y
  // `fn_bal_transito_lineas`, y el Balance solo valoriza; da lo mismo que antes a cuatro fechas (con tres mutantes que prueban que la
  // comparación mira), lo que viaja sale de su origen, a una fecha pasada vale lo de ese día; con una lista de prendas, las mismas líneas,
  // solo las suyas (con su mutante); la migración se pega dos veces, se deshace y las capas viejas (la 3a, CLAURE) pasan por ella; nadie
  // ejecuta las líneas por fuera. ROLLBACK.
  "pruebas:lineas-del-balance",

  // El margen del Taller en lo que las tiendas no vendieron (ADR-0734, act. 4): la caja del Taller deja en la tienda un margen por prenda
  // que se promedia como el costo; «Venta interna» resta de CAYLA la venta y solo el costo de lo vendido; el Balance resta el margen de la
  // mercadería y de las utilidades, el patrimonio de la ganancia; Taller + tiendas + «Venta interna» = ventas − costo real, al céntimo; lo
  // que viaja entre tiendas lo lleva, el Taller no; deshacer una compra lo devuelve; cinco mutantes; el relleno = el disparador; el margen
  // no se cambia ni se borra; nadie lo lee por fuera; la migración se pega dos veces, se deshace y las capas viejas pasan por ella. ROLLBACK.
  "pruebas:margen-sin-vender",

  // La fecha del papel en «Mis compras» (20261215000000): por las dos puertas, el día en que compró; nunca de mañana, de hace más de un año, de un
  // mes cerrado ni de antes del saldo inicial de su plata; el reintento con otra fecha dice que ya se guardó; el papel, la orden y el pago en los
  // libros llevan esa fecha; una sola firma de cada función. La migración se pega dos veces. ROLLBACK.
  "pruebas:mis-compras-fecha-del-papel",

  // Toda función `security definer` que una cuenta puede llamar pregunta si es del equipo y obedece la respuesta, o está declarada pública con
  // su motivo (ADR-0770): las llama de verdad, todas, como el líder y como cuatro cuentas sin acceso (solo Dynamic, alta pendiente, cesada,
  // sin persona), en una base propia que copia de la local y borra al final. Una función nueva que no pregunta sale roja con qué hacer. Trae su
  // control: cinco funciones hechas a propósito. Y lo mismo en las subidas (ADR-0775): toda política que deja escribir en un bucket `retail-…`
  // pregunta por el permiso, y esas cuentas no suben, cambian ni borran un archivo. No toca la base compartida.
  "pruebas:puerta-de-cada-funcion",

  // Toda función que llama una ruta de cron (`RUTAS_DE_CRON`) la puede ejecutar `service_role`: una función nueva de `retail` no nace con ese
  // permiso, y `/api/empresas/bajas` falló cada madrugada por eso (20261224170000). Lee del código qué llama el GET de cada ruta y lo compara
  // con su lista: un cron nuevo sin declarar sale rojo. Trae su control (quita el permiso y exige que nombre la ruta y la función). ROLLBACK.
  "pruebas:permisos-de-los-cron",

  // Una venta sin conexión que la base rechazó y alguien descarta queda anotada en Actividad, una sola vez, y no toca stock ni caja; quién puede
  // hacerlo; y que `venta_pagos`, `cajas`, `comprobantes` y las clases de avío no acepten una escritura de más (ADR-0780 act. 2026-12-30). ROLLBACK.
  "pruebas:venta-descartada",

  // Cada `.rpc("x", { … })` del ERP llama a una función que existe, con parámetros que acepta, en la base de `main` más este PR. `tsc` no lo ve:
  // compara con `packages/database/src/types.ts`, escrito a mano, donde faltan 306 de las 686 funciones que usa la web (H8). Con controles.
  "pruebas:llamadas-de-la-web",

  // Las tres consultas que se pegan a mano al recuperar la base (ADR-0783, docs/datos/16-RECUPERACION.md): comprobar qué volvió, cambiar la
  // dirección de las fotos y adelantar las series. Se usan una vez cada mucho y en el peor momento: si una migración les cambia una tabla, sale
  // rojo aquí y no ese día. Corre los archivos de verdad. ROLLBACK.
  "pruebas:recuperacion-consultas",
];

/**
 * Las que guardan de verdad: al final de su tanda y con `BASE_DESECHABLE=1`, que ellas mismas exigen. Una por línea; cuentan como cableadas.
 */
export const AL_FINAL = [
  // La misma compra por bolsa o el mismo sticker, dos veces a la vez (ADR-0721).
  "pruebas:compras-por-bolsa-concurrencia",
  // Bajar al piso la misma prenda desde dos equipos (ADR-0208).
  "pruebas:bajada-al-piso-concurrencia",
  // Cinco sesiones leyendo el mismo barrido del piso (ADR-0690).
  "pruebas:barrido-piso-concurrencia",
  // Reportar y resolver la misma prenda dañada a la vez (ADR-0328, act. 10).
  "pruebas:danadas-concurrencia",
  // El candado de la prenda y el de la marca al bajar en mano (ADR-0328, act. 9).
  "pruebas:bajar-en-mano-concurrencia",
  // Pagar dos veces el mismo comprobante del Taller con el mismo token (20261012214000).
  "pruebas:pago-produccion-concurrencia",
  // La respuesta de SUNAT que llega tarde no hace retroceder el estado de la boleta (ADR-0386).
  "pruebas:sunat-estado-no-retrocede-concurrencia",
  // Dos cierres de la cola de arranque a la vez, y regularizar mientras se cierra (ADR-0334).
  "pruebas:cola-arranque-concurrencia",
  // El cupo de las lecturas pesadas, con varias sesiones a la vez: dos corren, la que no cabe espera su turno o recibe PT429, y el lugar se
  // suelta solo. Enciende el cupo y, en su control, devuelve a su texto anterior las cinco funciones que piden turno; deja todo como estaba (ADR-0786).
  "pruebas:cupo-de-lecturas-pesadas",
];

/** Las de `AL_FINAL` que le tocan a la tanda `n` de `de`: una a cada una, por turno. */
export const alFinalDe = ({ n, de }) => AL_FINAL.filter((_, i) => i % de === n - 1);

/** `"2/4"` → `{ n: 2, de: 4 }`. Lanza si no calza: un error de tipeo en ci.yml no debe correr cero pruebas en verde. */
export function leerTanda(texto) {
  const m = /^(\d+)\/(\d+)$/.exec(texto ?? "");
  const n = Number(m?.[1]);
  const de = Number(m?.[2]);
  if (!m || de < 1 || n < 1 || n > de) throw new Error(`--tanda espera «N/T» con 1 ≤ N ≤ T, y llegó «${texto}»`);
  return { n, de };
}

function mediana(valores) {
  if (valores.length === 0) return 3;
  const orden = [...valores].sort((a, b) => a - b);
  return orden[Math.floor(orden.length / 2)];
}

/**
 * Reparte `pruebas` en `tandas` grupos de duración parecida: la más larga primero, a la tanda que va más corta (empate:
 * la de número menor). Devuelve un arreglo de tandas; cada una conserva el orden de `pruebas`.
 */
export function repartir(pruebas, duraciones, tandas) {
  const porDefecto = mediana(Object.values(duraciones));
  const dur = (p) => duraciones[p] ?? porDefecto;
  const indice = new Map(pruebas.map((p, i) => [p, i]));
  const grupos = Array.from({ length: tandas }, () => ({ total: 0, pruebas: [] }));
  const porDuracion = [...pruebas].sort((a, b) => dur(b) - dur(a) || indice.get(a) - indice.get(b));
  for (const prueba of porDuracion) {
    const destino = grupos.reduce((min, g) => (g.total < min.total ? g : min));
    destino.total += dur(prueba);
    destino.pruebas.push(prueba);
  }
  return grupos.map((g) => g.pruebas.sort((a, b) => indice.get(a) - indice.get(b)));
}

function leerDuraciones() {
  return JSON.parse(readFileSync(DURACIONES, "utf8"));
}

/**
 * La base del CI va en UTC (la imagen de Postgres) y las funciones miden «hoy» en hora de Lima. Después de las 19:00 de Lima,
 * `current_date` ya es «mañana», y las pruebas que arman datos con la fecha de hoy chocaban con la base («La fecha de emisión
 * (16/10/2026) no puede ser futura: hoy es 15/10/2026»): las tandas quedaban en rojo en cualquier PR de 19:00 a 24:00 (2026-10-15;
 * el seed ya lo arregló así, `set timezone` al comienzo de supabase/seed.sql). Toda sesión nueva de la tanda empieza en hora de
 * Lima; la prueba que mide en UTC lo pide en su sesión (`set local timezone = 'UTC'`) y le gana a esto. Solo en GitHub Actions: en
 * local la base es compartida y no se le cambia nada a nadie.
 */
function baseEnHoraDeLima() {
  if (process.env.GITHUB_ACTIONS !== "true") return;
  execFileSync(
    "docker",
    ["exec", "-i", "supabase_db_cayla-retail", "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-q", "-c", "alter database postgres set timezone to 'America/Lima'"],
    { stdio: "inherit" },
  );
}

function correr({ n, de }) {
  baseEnHoraDeLima();
  const duraciones = leerDuraciones();
  const alFinal = alFinalDe({ n, de });
  const mias = [...repartir(PRUEBAS, duraciones, de)[n - 1], ...alFinal];
  console.log(`Tanda ${n}/${de}: ${mias.length} de ${PRUEBAS.length + AL_FINAL.length} pruebas.`);
  const resultados = [];
  for (const prueba of mias) {
    console.log(`::group::pnpm ${prueba}`);
    const inicio = Date.now();
    let ok = true;
    try {
      const env = alFinal.includes(prueba) ? { ...process.env, BASE_DESECHABLE: "1" } : process.env;
      execFileSync("pnpm", [prueba], { cwd: RAIZ, stdio: "inherit", env });
    } catch {
      ok = false;
    }
    const segundos = (Date.now() - inicio) / 1000;
    console.log("::endgroup::");
    // `--medir` lee esta línea del log de la corrida para recalcular el reparto.
    console.log(`⏱ ${prueba} ${segundos.toFixed(1)} ${ok ? "ok" : "falló"}`);
    if (!ok) console.log(`::error title=${prueba} falló::Busca «pnpm ${prueba}» en el log de la tanda ${n}/${de}.`);
    resultados.push({ prueba, segundos, ok });
  }
  const fallaron = resultados.filter((r) => !r.ok);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const filas = resultados.map((r) => `| ${r.ok ? "✓" : "✗"} | \`${r.prueba}\` | ${r.segundos.toFixed(1)} s |`);
    appendFileSync(
      process.env.GITHUB_STEP_SUMMARY,
      `### Tanda ${n}/${de}: ${resultados.length - fallaron.length}/${resultados.length} pasaron\n\n| | Prueba | Tiempo |\n|---|---|---|\n${filas.join("\n")}\n`,
    );
  }
  if (fallaron.length > 0) {
    console.error(`\n✗ Tanda ${n}/${de}: fallaron ${fallaron.length}: ${fallaron.map((r) => r.prueba).join(", ")}`);
    process.exit(1);
  }
  console.log(`\n✓ Tanda ${n}/${de}: las ${resultados.length} pruebas pasaron.`);
}

function listar(de) {
  const duraciones = leerDuraciones();
  const porDefecto = mediana(Object.values(duraciones));
  repartir(PRUEBAS, duraciones, de).forEach((tanda, i) => {
    const total = tanda.reduce((s, p) => s + (duraciones[p] ?? porDefecto), 0);
    console.log(`Tanda ${i + 1}/${de}: ${tanda.length} pruebas, ~${total} s`);
    for (const p of tanda) console.log(`  ${p}${p in duraciones ? "" : "  (sin medir)"}`);
    for (const p of alFinalDe({ n: i + 1, de })) console.log(`  ${p}  (al final: guarda de verdad)`);
  });
}

/** Lee del log de una corrida las líneas `⏱ <prueba> <segundos>` que deja `correr` y reescribe las duraciones. */
function medir(idCorrida) {
  const log = execFileSync("gh", ["run", "view", idCorrida, "--log"], { cwd: RAIZ, encoding: "utf8", maxBuffer: 1 << 28 });
  const medidas = {};
  for (const [, prueba, segundos] of log.matchAll(/⏱ (\S+) ([\d.]+) /g)) medidas[prueba] = Math.max(1, Math.round(Number(segundos)));
  const enLista = Object.keys(medidas).filter((p) => PRUEBAS.includes(p));
  if (enLista.length < PRUEBAS.length / 2) throw new Error(`La corrida ${idCorrida} trae ${enLista.length} medidas: ¿corrió con las tandas?`);
  const nuevas = Object.fromEntries(enLista.sort().map((p) => [p, medidas[p]]));
  writeFileSync(DURACIONES, `${JSON.stringify(nuevas, null, 2)}\n`);
  console.log(`✓ ${enLista.length} duraciones reescritas desde la corrida ${idCorrida}.`);
}

function main() {
  const args = process.argv.slice(2);
  const valor = (bandera) => args[args.indexOf(bandera) + 1];
  if (args.includes("--medir")) return medir(valor("--medir"));
  if (args.includes("--listar")) return listar(TANDAS);
  return correr(leerTanda(valor("--tanda")));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
