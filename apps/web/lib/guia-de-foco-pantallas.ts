// Registro de la GUÍA DE FOCO por pantalla (regla — CLAUDE.md «Guía de foco», ADR-0284, Felipe 2026-09-29).
//
// La regla: toda pantalla o modal donde alguien llena campos o avanza por pasos le dice, en el propio lugar, qué está hecho, qué
// sigue y qué falta (`components/alta-producto/guia.tsx`, `useGuiaAlta.ts`, `lib/alta-producto-guia.ts`; en una ficha que se edita,
// `ConMarca` de `components/ficha-producto/TiraFicha.tsx`). Este archivo es cómo se vigila y, a la vez, el tablero del despliegue módulo por
// módulo: `lib/guia-de-foco.test.ts` exige que CADA `page.tsx` de `app/(app)` esté aquí con uno de tres estados.
//
//   aplicada   la pantalla ya tiene su guía. `evidencia`: los archivos que usan las piezas (la prueba los abre y busca el uso: no se
//              puede declarar «aplicada» sin haberla puesto).
//   no-aplica  no hay nada que llenar ni pasos que seguir (un mensaje, una lista de solo lectura, una ruta técnica). `motivo` en
//              palabras del negocio; sin motivo, la prueba falla.
//   pendiente  DEUDA de las pantallas hechas antes de la regla. Una pantalla NUEVA no puede nacer aquí: o trae su guía o declara por
//              qué no aplica. Al terminar una, se pasa a «aplicada» y se baja `PENDIENTES_HOY` (la prueba exige la cuenta exacta:
//              así el tablero no miente ni en un sentido ni en el otro).
//
// Un modal o un componente con campos no es una `page.tsx`: la prueba no lo ve, pero la regla vale igual (casilla del PR).

export type PantallaGuia =
  | { estado: "aplicada"; evidencia: readonly string[] }
  | { estado: "no-aplica"; motivo: string }
  | { estado: "pendiente" };

/** Lo que una pantalla «aplicada» tiene que usar: al menos una de estas piezas aparece en cada archivo de su evidencia. */
export const PIEZAS_DE_LA_GUIA = ["MarcaCampo", "ConMarca", "FaltanDelPaso", "EtiquetaAhora", "CampoGuiado", "PieGuia", "useGuiaCampos"] as const;

/** Cuántas pantallas siguen `pendiente`. Baja a medida que se hacen; subir es romper la regla (una pantalla nueva no nace pendiente). */
export const PENDIENTES_HOY = 44;

const PENDIENTE: PantallaGuia = { estado: "pendiente" };

/** La ruta es la de la carpeta bajo `app/(app)`: «/» es Inicio y `[id]` se escribe tal cual. */
export const PANTALLAS: Record<string, PantallaGuia> = {
  // ---- Inicio ----
  "/": { estado: "no-aplica", motivo: "Panel de lectura: muestra lo que toca, lo nuevo y los accesos, sin campos que llenar ni pasos que seguir; su «Te toca» y «Sigue ahora» ya dicen qué sigue (Inicio de Almacén, ADR-0292). El único control parecido a un campo es la casilla «Ver N más»." },
  // ---- actividad ----
  "/actividad": PENDIENTE,
  // ---- buscar ----
  "/buscar": PENDIENTE,
  // ---- caja ----
  "/caja": PENDIENTE,
  "/caja/historial": PENDIENTE,
  // ---- cambios ----
  "/cambios": PENDIENTE,
  // ---- clientas ----
  "/clientas": { estado: "no-aplica", motivo: "Lista de clientas con buscador y filtros; todo lo que se llena vive en sus ventanas (registrar clienta, la ficha, «Llegó un mensaje de WhatsApp»), cada una con su guía en el registro de modales." },
  // ADR-0288 act. g (tanda 1g): una bandeja; lo único que se llena es quién envía (se enciende si falta). «Beneficios del club» es un modal.
  "/clientas/avisos": { estado: "aplicada", evidencia: ["components/clientas/AvisosClubPanel.tsx"] },
  // Programa de puntos (actividad 8): Clientes ▸ Beneficios del club. Llega con lo vigente (o lo ya programado): la guía se mueve cuando algo se
  // borra o se escribe mal (`lib/club-puntos-config-guia.ts`, la misma regla que apaga «Guardar», probada contra `problemasDeConfig`).
  "/clientas/beneficios": { estado: "aplicada", evidencia: ["components/clientas/BeneficiosPuntosPanel.tsx"] },
  "/clientas/cartel": { estado: "no-aplica", motivo: "Hoja de impresión del cartel del club: una hoja A4 por tienda con su QR; se revisa y se imprime, no hay campos que completar ni pasos." },
  // ---- colaboradores ----
  // Rediseño del 2026-10-05 (Equipo): una lista agrupada por sede con buscador y atajos; lo que se cambia vive en la ficha.
  "/colaboradores": { estado: "no-aplica", motivo: "Lista del equipo por sede, con buscador y atajos: no hay formulario que llenar. Lo que se cambia de una persona vive en su ficha (registro de modales), y las altas por aprobar se resuelven con un botón." },
  // ---- comercial ----
  "/comercial": PENDIENTE,
  "/comercial/calidad": PENDIENTE,
  // ---- compras ----
  // Todas las compras (ADR-0704): una lista que solo se lee; su único campo es el buscador.
  "/compras": { estado: "no-aplica", motivo: "Todas las compras: una lista que solo se lee; su único campo es el buscador y no hay nada que llenar ni pasos que seguir." },
  "/compras/@modal/(.)factura/[compraId]": PENDIENTE,
  "/compras/@modal/(.)ordenes/ver/[id]": { estado: "no-aplica", motivo: "Una orden de compra abierta sobre la lista (ADR-0362): se lee, no se llena. Editarla y anularla llegan con su propia guía." },
  "/compras/@modal/[...catchAll]": { estado: "no-aplica", motivo: "Ruta técnica de una ranura paralela: devuelve vacío para cerrar el modal, no dibuja nada." },
  "/compras/factura/[compraId]": PENDIENTE,
  // Revisar compras (ADR-0480; rediseño 2026-10-23): lo que se llena vive en el detalle de la bandeja, al lado de la lista y sin hoja —confirmar
  // la plata (cuánto llegó y de qué cuenta), completar el papel (serie y número según el papel; el monto si se anotó mal), revisar un gasto
  // (qué papel; su número y RUC, opcionales) y recibir un cierre (la cuenta y el monto); desde una terminal, quién lo hace—, cada uno con su
  // guía. Lo de los fondos (Entregar plata, Lo que devuelve, Anular) sigue en sus hojas (registro de modales).
  // Compradores (ADR-0704): la portada de Compras, una lista de tarjetas por persona que solo se lee; lo que se llena vive en el detalle de cada
  // persona (su papel, sus gastos, su cierre) y en la hoja «Entregar plata» (registro de modales).
  "/compras/compradores": { estado: "no-aplica", motivo: "Portada de Compras: tarjetas por persona y rondas cerradas que solo se leen. Lo que se llena vive en el detalle de cada persona y en la hoja «Entregar plata»." },
  // El detalle de una persona (ADR-0704): lo que se llena es la bandeja de Revisar compras de siempre, filtrada a esa persona, con su guía.
  "/compras/compradores/[personaId]": { estado: "aplicada", evidencia: ["components/mi-plata/PlataPorConfirmar.tsx", "components/mi-plata/PapelesPorCompletar.tsx", "components/mi-plata/GastosPorRevisar.tsx", "components/mi-plata/CierresPorRecibir.tsx"] },
  "/compras/fondos": { estado: "no-aplica", motivo: "Solo redirige a Compradores (ADR-0704): lo que se revisaba aquí vive en el detalle de cada persona." },
  "/compras/mi-plata": { estado: "no-aplica", motivo: "ADR-0480: la pantalla no tiene campos propios; los tiene la hoja «Me dieron plata» (declarada en MODALES) y la compra (/compras/mi-plata/compra)." },
  // ADR-0480, actividad 3: «Compré ropa». Una pregunta por pantalla; el paso del papel dice qué falta (qué te dieron, la foto si hay papel, cuánto).
  "/compras/mi-plata/envios": { estado: "no-aplica", motivo: "ADR-0480: solo se lee; su único campo es el buscador de códigos y no hay nada que llenar ni pasos por recorrer." },
  "/compras/mi-plata/rondas": { estado: "no-aplica", motivo: "Historial de rondas (Felipe 2026-11-30): solo se lee; no hay campos ni pasos." },
  "/compras/mi-plata/compra": { estado: "aplicada", evidencia: ["components/mi-plata/RegistrarCompra.tsx"] },
  "/compras/mi-plata/bolsa": { estado: "aplicada", evidencia: ["components/mi-plata/ApuntarBolsa.tsx"] },
  "/compras/notas-credito": { estado: "no-aplica", motivo: "Redirige al Historial de compras: Notas de crédito se retiró (ADR-0480)." },
  "/compras/ordenes": { estado: "no-aplica", motivo: "Lista de órdenes de compra (ADR-0362): se mira y se filtra, no se llena. Lo que se llena (proveedor, destino, líneas) vive en «Nueva orden de compra», con su guía." },
  "/compras/ordenes/comprobante/[id]": { estado: "aplicada", evidencia: ["components/ordenes-compra/RegistrarComprobanteOrden.tsx"] },
  "/compras/ordenes/editar/[id]": { estado: "aplicada", evidencia: ["components/ordenes-compra/NuevaOrdenCompra.tsx"] },
  // ADR-0362 (fase 3): «Enviar a una sede». Falta lo que `crear_envio` rechazaría: la sede (en una «Por repartir»), al menos una prenda con cantidad y, desde una terminal, quién envía.
  "/compras/ordenes/envio/[id]": { estado: "aplicada", evidencia: ["components/ordenes-compra/EnviarOrdenASede.tsx"] },
  "/compras/ordenes/nueva": { estado: "aplicada", evidencia: ["components/ordenes-compra/NuevaOrdenCompra.tsx"] },
  "/compras/ordenes/ver/[id]": { estado: "no-aplica", motivo: "Una orden de compra en página completa (ADR-0362), lo que se ve al recargar la ventana: se lee, no se llena." },
  "/compras/parte/[compraId]": PENDIENTE,
  "/compras/por-pagar": PENDIENTE,
  // Plan de campaña (ADR-0349): lo que se llena (escenarios, precio, costo, lo que sobra, curva) vive en `FormularioCategoria`, el mismo formulario de la hoja de cada categoría y del paso a paso, con su guía de foco hecha. `PlanCategoriaModal` ya no tiene campos propios: por eso no figura entre los modales.
  "/compras/plan": { estado: "aplicada", evidencia: ["components/plan-compra/FormularioCategoria.tsx"] },
  "/compras/plan/calendario": { estado: "no-aplica", motivo: "Se lee y se prende o apaga: la lista no tiene campos; sus interruptores guardan en un toque y los lápices abren la hoja de cada campaña, que sí lleva su guía en este registro (HojaDeCampanaCalendario). No hay campos que llenar en la pantalla misma." },
  "/compras/plan/presupuesto/pagos": { estado: "no-aplica", motivo: "No hay campos obligatorios ni pasos que completar: arranca con tandas y pagos que ya suman 100 % y se pueden guardar tal cual. Lo único que se elige (la semana, la forma de pago, el %, si el costo trae IGV) tiene siempre un valor; lo que podría salir mal lo dice en el lugar: «llega tarde» en la tanda y «los pagos tienen que sumar 100 %» sobre el botón. Elegir quién guarda lo resuelve su combo, con el mismo candado de siempre." },
  "/compras/plan/presupuesto": { estado: "no-aplica", motivo: "Se lee y se simula: un deslizador para mover el tope y botones que abren las hojas de siempre (el tope, lo que sobra, el reparto, los días), cada una con su guía en este registro. No hay campos que llenar ni pasos que completar." },
  "/compras/plan/resultados": { estado: "no-aplica", motivo: "Solo lectura (ADR-0372, C6): lo vendido en una campaña por tienda, prenda y color; elegir la tienda es una píldora y la campaña, el selector." },
  "/compras/plan/historial": { estado: "no-aplica", motivo: "Solo lectura (ADR-0372, C3): lo vendido por tienda en cada campaña, un año a la vez; elegir el año es una píldora, no un campo." },
  "/compras/proveedores": PENDIENTE,
  "/compras/proveedores/[id]": PENDIENTE,
  // ---- configuracion ----
  "/configuracion": PENDIENTE,
  // ---- devoluciones ----
  "/devoluciones": PENDIENTE,
  // ---- etiquetas-de-precio ----
  "/etiquetas-de-precio": { estado: "no-aplica", motivo: "Hoja de impresión de etiquetas de precio: se revisa y se imprime; no hay campos que completar ni pasos." },
  // ---- rotulos ----
  "/rotulos": { estado: "no-aplica", motivo: "Hoja de impresión de rótulos de anaquel (ADR-0366): se eligen modelos con un solo buscador y se imprime; no hay campos obligatorios ni pasos." },
  // ---- finanzas ----
  "/finanzas": PENDIENTE,
  "/finanzas/cierre": PENDIENTE,
  "/finanzas/dinero": { estado: "no-aplica", motivo: "Dónde está (El telar) no tiene campos: el círculo que reparte la plata, las cuentas de cada sede, «¿Me alcanza?» y listas de solo lectura. Lo que se llena vive en sus hojas (Registrar movimiento, Poner o sacar plata, Decir de qué cuenta fue), que se declaran como modales." },
  "/finanzas/dinero/conciliacion": { estado: "aplicada", evidencia: ["components/finanzas/CuentasDinero.tsx"] },
  "/finanzas/dinero/efectivo": { estado: "no-aplica", motivo: "Solo redirige a Cuentas y dinero ▸ Dónde está (Efectivo por tienda se retiró: las cuentas de Dónde está dicen el efectivo de hoy)." },
  "/finanzas/dinero/claure": { estado: "no-aplica", motivo: "CLAURE (Cuentas y dinero) solo mira: lo que CLAURE cobró en cuentas de CAYLA y lo que se le debe. No hay campos ni pasos; el pago a Claudia y el aviso del cierre vienen en otra actividad y traerán su guía." },
  "/finanzas/dinero/por-pagar": { estado: "no-aplica", motivo: "Qué debes (El telar) solo mira y filtra: el buscador y los filtros puestos no son un formulario. El pago se abre en la hoja de Compras o de Producción, que tiene su propia guía." },
  "/finanzas/gastos": PENDIENTE,
  "/finanzas/impuestos": PENDIENTE,
  "/finanzas/impuestos/sire": { estado: "no-aplica", motivo: "Comparar con SUNAT (ADR-0601) solo mira: las cifras filtran la lista y nada se llena aquí. El archivo y quién lo sube se eligen en la hoja «Propuesta de compras» (SubirPropuestaSireModal), que lleva su registro aparte." },
  "/finanzas/reportes": { estado: "no-aplica", motivo: "Ganancias y pérdidas (Estados financieros, ADR-0611) solo mira: la cifra, la línea y las partes de la barra se tocan para ver más, nada se llena. El mes y la sede los elige la barra del telar." },
  "/finanzas/reportes/balance": { estado: "no-aplica", motivo: "Balance general (ADR-0611) solo mira: la fecha es un filtro, y los saldos de arranque se llenan en su propia hoja (SaldosArranqueModal)." },
  "/finanzas/reportes/campanas": { estado: "no-aplica", motivo: "La lista de campañas y cómo le fue a cada una (ADR-0585: la puerta desde Ganancias y pérdidas): solo mira, sin campos ni pasos." },
  "/finanzas/reportes/cuentas": { estado: "no-aplica", motivo: "Ver ▸ Saldos por cuenta o Libro diario (ADR-0585): solo mira. Su único campo es el buscador del diario, que filtra; no hay nada que llenar." },
  "/finanzas/reportes/escenarios": { estado: "no-aplica", motivo: "Solo redirige a «¿Y si…?», dentro de Flujo de efectivo (ADR-0585)." },
  "/finanzas/reportes/flujo": { estado: "no-aplica", motivo: "Flujo de efectivo (ADR-0611) solo mira. Sus controles son filtros (las fechas, cuántas semanas) y las palancas de «¿Y si…?», una simulación que no guarda nada." },
  "/finanzas/reportes/patrimonio": { estado: "no-aplica", motivo: "Cambios en el patrimonio (ADR-0611) solo mira: no hay campos ni pasos; las fechas son un filtro." },
  "/finanzas/reportes/presupuesto": { estado: "no-aplica", motivo: "Solo redirige a Ganancias y pérdidas (ADR-0585): el presupuesto vive dentro de esa pantalla y ya no tiene campos propios." },
  "/finanzas/resumen": PENDIENTE,
  // ---- global ----
  "/gestion": { estado: "no-aplica", motivo: "Solo redirige: la puerta del grupo «Gestión» (ADR-0392) manda a la primera de sus cuatro pantallas que la cuenta ve; no hay campos ni pasos." },
  "/global": PENDIENTE,
  "/global/elige-sede": PENDIENTE,
  // ---- inventario ----
  "/inventario": { estado: "no-aplica", motivo: "Lista de existencias con buscador y filtros: su único campo es el buscador, y lo que sigue lo dice «Para hoy» (tareas con su cifra y su botón, en orden; rediseño 2026-10-04). Lo que se llena vive en sus ventanas (Reponer, Subir, Ajustar, Dañadas), cada una con su guía en el registro de modales." },
  "/inventario/bajar": PENDIENTE,
  // ADR-0328 (actividad 3): nace con su guía. Escanear: «Lo guardado» (o «no hay nada guardado») y lo que hay que volver a escanear;
  // confirmar: quién cuadra y, si la sede ya se cuadró, por qué se vuelve a cuadrar (lo exige la base). Lógica en lib/cuadre-piso-reglas.ts.
  "/inventario/cuadrar": { estado: "aplicada", evidencia: ["components/cuadre-piso/CuadrarPisoForm.tsx"] },
  // El barrido del piso (ADR-0690): quién escanea (sin eso la base no guarda) y, ya abierto, lo colgado. Lógica en lib/barrido-piso-reglas.ts.
  "/inventario/barrido": { estado: "aplicada", evidencia: ["components/barrido-piso/BarridoPiso.tsx"] },
  "/inventario/barrido/historial": { estado: "no-aplica", motivo: "Historial de solo lectura de los barridos del piso (ADR-0690, actividad 9): una lista, sin campos que llenar." },
  "/inventario/barrido/historial/[id]": { estado: "no-aplica", motivo: "Detalle de solo lectura de un barrido del piso (ADR-0690, actividad 9): cifras y listas; la hoja de lecturas se abre sin «Quitar»." },
  "/inventario/conteo": { estado: "aplicada", evidencia: ["components/AbrirConteo.tsx"] },
  "/inventario/conteo/[id]": PENDIENTE,
  // ADR-0328 (actividad 15): su único campo es «¿Quién cierra el conteo?», que aparece solo cuando hay que preguntarlo (terminal y conteo
  // de otro día); con él a la vista, la guía lo enciende y el pie dice qué falta. Sin él no hay nada que llenar: un botón.
  "/inventario/conteo/[id]/confirmar": { estado: "aplicada", evidencia: ["components/conteo/ConfirmarConteo.tsx"] },
  "/inventario/conteo/[id]/revisar": PENDIENTE,
  // «Ya decidí» (ADR-0208, paso 4b): el formulario de la hoja lleva la guía (qué hiciste, el traslado si es «La trasladé», quién anota;
  // la nota es opcional). Lo que cuenta como «falta» es lo mismo que apaga «Anotar»; la guía no agrega ninguna regla de negocio.
  "/gestion/frescura": { estado: "aplicada", evidencia: ["components/frescura/FrescuraDecidir.tsx"] },
  // ADR-0379: la pantalla tiene un solo control propio (el buscador); lo que se llena vive en sus dos hojas, que traen su guía.
  // Plan del piso (ADR-0329, actividad 12): la lista de categorías dice cuáles están confirmadas, por revisar o sin grupo, y «Siguiente por
  // revisar» lleva a la fila; la hoja de guardado dice que lo único que falta es quién lo hace.
  "/gestion/plan-del-piso": { estado: "aplicada", evidencia: ["components/plan-piso/GruposDelMix.tsx"] },
  // Preguntas del equipo (ADR-0536, actividad 9): solo lee. Cifras que filtran, píldoras y una lista; ningún campo que llenar ni pasos.
  "/gestion/preguntas": { estado: "no-aplica", motivo: "La pantalla solo lee: cifras que filtran, píldoras, la lista de preguntas y dos columnas de resumen, sin campos ni pasos." },
  // Mudó a `/inventario/traslados/nuevo` (ADR-0242 D-4, 2026-10-03): esta ruta solo redirige, no tiene campos.
  "/inventario/mover": { estado: "no-aplica", motivo: "Solo redirige a /inventario/traslados/nuevo con los mismos parámetros: no tiene campos ni pasos." },
  "/inventario/movimientos": PENDIENTE,
  // ADR-0360 (maqueta A2 «Puente», Felipe 2026-10-07): el modal «Regularizar» pasó a ser el puente de la mesa; la guía dice qué prenda
  // elegir, cómo estaba y quién lo hace, y lo que falta sale de lo que ya apagaba el botón «Regularizar» (la regla de negocio no cambió).
  "/inventario/por-regularizar": { estado: "aplicada", evidencia: ["components/por-regularizar/MesaRegularizar.tsx", "components/por-regularizar/PuenteUnion.tsx", "components/por-regularizar/PanelPrendas.tsx"] },
  // Análisis v4 (ADR-0357): se lee, no se llena. El buscador filtra lo que se ve y los botones abren el flujo de cada acción en su
  // pantalla (ADR-0245), con su propia guía.
  "/gestion/analisis": {
    estado: "no-aplica",
    motivo: "Pantalla de lectura (Análisis v4, ADR-0357): no se llena ningún campo ni se avanza por pasos; cada botón abre el flujo de su acción en su propia pantalla.",
  },
  // ADR-0355: la billetera de pases. Abre el pase de lo primero que te toca, con su reverso (contar, revisar, anular): la misma guía
  // que «/inventario/traslados/(billetera)/[id]».
  "/inventario/traslados/(billetera)": { estado: "aplicada", evidencia: ["components/traslados-pases/ReversoPase.tsx", "components/traslados-pases/PasePedido.tsx"] },
  // La deuda de «/inventario/mover» se mudó aquí tal cual (el formulario de envío; tarea #8 del análisis de Traslados). Aplicada el 2026-12-03:
  // «falta» = lo que el envío ya rechazaba (hacia, llegada desde hoy, prenda y cantidad en cada línea, Responsable), probado en
  // `lib/traslado-nuevo-guia.test.ts`; la nota es opcional y no entra.
  "/inventario/traslados/nuevo": { estado: "aplicada", evidencia: ["components/MoverMercaderiaFormV2.tsx"] },
  "/inventario/traslados/guias": { estado: "no-aplica", motivo: "La lista solo se lee; lo que se llena vive en la hoja «Emitir guía de remisión» (`HojaEmitirGuia`, declarada en MODALES con su guía de foco)." },
  "/inventario/traslados/guias/[id]": { estado: "no-aplica", motivo: "La página solo muestra el estado de la guía y sus botones; lo que se llena vive en su hoja (`HojaEmitirGuia`, declarada en MODALES con su guía de foco)." },
  "/inventario/traslados/guias/[id]/imprimir": { estado: "no-aplica", motivo: "Hoja de impresión de la guía de remisión (ADR-0748): se ve el papel y se imprime o se guarda en PDF; no hay campos que completar ni pasos." },
  "/inventario/traslados/guia-de-remision/[id]": { estado: "no-aplica", motivo: "La página solo muestra el estado de la guía y sus botones; lo que se llena vive en su hoja «Emitir» (`HojaEmitirGuia`, declarada en MODALES con su guía de foco)." },
  // ADR-0738 (7a): la lista no tiene campos; lo que se llena está en su hoja (`ResponderOfertaModal`, aplicada).
  "/inventario/traslados/ofertas": { estado: "aplicada", evidencia: ["components/ofertas-taller/ResponderOfertaModal.tsx"] },
  "/inventario/traslados/devolver": { estado: "aplicada", evidencia: ["components/devolucion-taller/DevolverAlTallerModal.tsx"] },
  // ADR-0355: el pase y su reverso. «Falta» = lo que ya bloquea la base: al contar, cada prenda enviada sin número (lo mismo que
  // apaga «Terminé de contar»; la siguiente se enciende y el pie las nombra); quién recibe (ADR-0328); al cerrar con diferencia, la
  // nota; al anular, el motivo y quién. Piso o almacén no es «falta»: viene marcado (D-131).
  "/inventario/traslados/(billetera)/[id]": { estado: "aplicada", evidencia: ["components/traslados-pases/ReversoPase.tsx", "components/traslados-pases/PasePedido.tsx"] },
  "/inventario/traslados/guia/[id]": { estado: "no-aplica", motivo: "Hoja de impresión de la guía de una caja (ADR-0242 D-3): se elige la hoja (térmica o A4, con valor de fábrica) y se imprime; no hay campos que completar ni pasos." },
  // ---- movimientos ----
  "/movimientos": PENDIENTE,
  // ---- pedidos-no-atendidos ----
  "/pedidos-no-atendidos": PENDIENTE,
  // ---- produccion ----
  "/produccion": PENDIENTE,
  "/produccion/comprobantes": PENDIENTE,
  "/produccion/cotizaciones-maquila": PENDIENTE,
  "/produccion/eficiencia": PENDIENTE,
  "/produccion/insumos": { estado: "aplicada", evidencia: ["components/insumos-taller/NuevaTelaModal.tsx", "components/insumos-taller/EditarTelaModal.tsx", "components/insumos-taller/NuevoAvioModal.tsx", "components/insumos-taller/FichaDeLaTelaModal.tsx", "components/insumos-taller/CorregirIngresoModal.tsx", "components/insumos-taller/RestaurarIngresoModal.tsx", "components/InsumoModales.tsx"] },
  "/produccion/ordenes": { estado: "aplicada", evidencia: ["components/NuevaOrdenProduccionForm.tsx", "components/ModeloNuevoCampos.tsx"] },
  "/produccion/ordenes/[numero]": { estado: "no-aplica", motivo: "Una orden se lee, no se llena: la ruta de fases, la tela, el costo y la línea de tiempo. Lo que se anota vive en sus hojas «Terminé» y «Cambiar quién», cada una con su guía en el registro de modales." },
  "/produccion/por-pagar": PENDIENTE,
  "/produccion/proveedores": PENDIENTE,
  "/produccion/ventas": { estado: "no-aplica", motivo: "Lo que el Taller les vendió a las tiendas en un mes (ADR-0739): tres cifras y una tabla por tienda que solo se leen; su único control es el mes." },
  // ---- productos ----
  "/productos": PENDIENTE,
  "/productos/@modal/(.)[id]/historial": { estado: "no-aplica", motivo: "El mismo historial de solo lectura abierto como ventana (ADR-0354); solo hay filtros de tipo y de persona." },
  "/productos/@modal/[...catchAll]": { estado: "no-aplica", motivo: "Ruta técnica de una ranura paralela: devuelve vacío para cerrar el modal, no dibuja nada." },
  "/productos/[id]/editar": { estado: "aplicada", evidencia: ["components/ProductoForm.tsx"] },
  "/productos/[id]/historial": { estado: "no-aplica", motivo: "Historial de solo lectura de una prenda (ADR-0354); solo hay filtros de tipo y de persona." },
  "/productos/atributos": { estado: "no-aplica", motivo: "Tablero de tarjetas, búsqueda y filtros por pestaña; todo lo que se llena vive en ventanas propias (colores, tejidos, patrones, tallas, temporadas), cada una con su guía en el registro de modales." },
  "/productos/categorias": PENDIENTE,
  "/productos/familias": { estado: "no-aplica", motivo: "Muestra las familias como tarjetas de solo lectura; lo que se llena vive en la ventana «Nueva familia», que lleva su propia guía (registro de modales)." },
  "/productos/insignias": { estado: "no-aplica", motivo: "Billetera de pases de las insignias (Rotación, Artesanal, General): se elige uno y se mira; todo lo que se llena (nueva insignia, configurar, prendas, aprobar con su comentario, rechazar) vive en ventanas propias, cada una en el registro de modales." },
  "/productos/campanas": { estado: "no-aplica", motivo: "Billetera de pases de las campañas (ADR-0655): se elige una y se mira; sus tres preguntas solo abren las ventanas que las responden (ofertas, prendas, fechas), cada una en el registro de modales. El panel de un descuento (ADR-0677) solo trae un buscador que agrega cada prenda al tocarla y quién firma: no hay nada que completar ni pasos que seguir; crear o cambiar el % vive en su hoja, con su guía." },
  "/productos/marcas": { estado: "aplicada", evidencia: ["components/alta-producto/NuevaMarcaForm.tsx"] },
  "/productos/nuevo": { estado: "aplicada", evidencia: ["components/NuevoProductoForm.tsx", "components/alta-producto/piezas.tsx"] },
  "/productos/por-revisar": { estado: "no-aplica", motivo: "Cola de solo lectura de las prendas que alguien propuso (ADR-0371): cada fila trae sus datos y dos botones, Aprobar y Rechazar; no hay campos que llenar ni pasos que seguir. Lo único que se elige —quién firma— vive en la hoja de cada decisión (components/RevisarProductoHoja.tsx)." },
  "/productos/revisar-precios": { estado: "no-aplica", motivo: "Lista de solo lectura de las prendas cuyo precio conviene mirar (ADR-0641): cuatro cifras que filtran y una tabla; no hay campos que llenar ni pasos que seguir. Proponer y aplicar un precio se hace por fila." },
  // ---- recibir ----
  // ADR-0330: la puerta «Llegó mercadería» trae su guía (proveedor → prendas → quién recibe). La rama «contra factura»
  // (`RecepcionEnvio`) sigue declarada como modal pendiente más abajo.
  // ADR-0393: con la base al día, la puerta es «Llegó sin aviso» (de quién es → guía opcional → quién recibe).
  "/recibir": { estado: "aplicada", evidencia: ["components/LlegoMercaderia.tsx", "components/recepcion-conteo/LlegoSinAviso.tsx"] },
  // ADR-0362 (fase 4): recibir un envío de orden de compra. Falta lo que `abrir_despacho` y `recibir_despacho` rechazarían: quién recibe, y
  // por línea qué prenda es (o que no llegó), el costo bien escrito, las cantidades, las dañadas con su arreglo y la causa de lo que faltó o
  // vino de más; en lo que no estaba en la guía, además categoría, marca, costo y (con dos proveedores) de cuál. Contar es lo que SIGUE, pero
  // no bloquea: la base acepta una línea con todo faltante si dice por qué.
  // ADR-0393 (la cara A): Contar enciende la próxima categoría sin su número; Cerrar pide lo que `cerrar_conteo_envio` rechazaría (contar
  // toda línea de la guía, la causa de lo que no cuadró, el costo de lo de fuera de la guía salvo sin aviso, quién cierra). Separar y
  // detallar no son «falta»: son pendientes (decisión 1).
  "/recibir/envio/[id]": { estado: "aplicada", evidencia: ["components/recepcion-envio/FormularioRecepcion.tsx", "components/recepcion-envio/EmpezarARecibir.tsx", "components/recepcion-conteo/mesa/PrendaNueva.tsx", "components/recepcion-conteo/CerrarElEnvio.tsx"] },
  // ADR-0751: etiquetar prendas en consignación. Dos guías: «Agregar» pide categoría, talla, color y precio (lo mismo que `prendaLista`);
  // «Guardar», la tanda y quién etiqueta (lo mismo que la base). Con la tanda vacía, la de guardar se calla y la luz es de la prenda.
  "/recibir/consignacion": { estado: "aplicada", evidencia: ["components/consignacion/EtiquetarPrendas.tsx"] },
  // ---- rendimiento ----
  "/rendimiento": { estado: "aplicada", evidencia: ["components/rendimiento/FilaAbierta.tsx"] },
  // ---- sin-acceso ----
  "/sin-acceso": { estado: "no-aplica", motivo: "Solo muestra un mensaje y un enlace: no hay campos ni pasos." },
  // ---- tienda-web ----
  // ADR-0430 (2026-10-16): lo de la tienda online se juntó aquí; antes vivía en Clientas, Productos, Vender y una pestaña de Configuración.
  "/tienda-web": { estado: "no-aplica", motivo: "El Resumen de Tienda web (ADR-0430) solo mira: la ventana de la vitrina, las tiendas, lo que pide acción y el camino de los pedidos, cada cosa con un enlace a su pantalla. No hay campos ni pasos; sin su módulo, redirige." },
  // Era la pestaña «Tienda web» de Configuración (ADR-0408 act. 6). Cada casilla de cada tienda se guarda al salir de ella; la guía
  // enciende lo que le falta a una tienda para mostrarse en la web (la misma regla que la base: `faltaParaMostrar`).
  "/tienda-web/ajustes": { estado: "aplicada", evidencia: ["components/ConfiguracionTiendaWeb.tsx"] },
  // ADR-0408 act. 8: la lista solo lee; lo que se llena vive en sus dos hojas (abiertas desde la misma pantalla, `?pedido=`). «Falta» es
  // lo que la base rechazaría: una decisión por prenda (por conseguir, con fecha de hoy a 60 días), quién lo hace, el motivo al cerrar o
  // anular y, al enviar a otra tienda, el día de llegada.
  "/tienda-web/pedidos": { estado: "aplicada", evidencia: ["components/pedidos-web/PedidoWebHoja.tsx", "components/pedidos-web/EnviarPedidoWebHoja.tsx", "components/pedidos-web/RegistrarPagoHoja.tsx", "components/pedidos-web/AnularPagoHoja.tsx", "components/pedidos-web/AnularPedidoPagadoHoja.tsx"] },
  // ADR-0408 (Felipe 2026-10-15): la lista solo lee y filtra; lo que se llena vive en la hoja de cada recomendación (abierta desde la misma
  // pantalla, `?r=`): la respuesta (opcional sin leer, obligatoria ya leída) y quién lo hace.
  "/tienda-web/recomendaciones": { estado: "aplicada", evidencia: ["components/recomendaciones/RecomendacionHoja.tsx"] },
  // ADR-0679 (Felipe 2026-11-18): el Libro de Reclamaciones. La lista solo lee y filtra; lo que se llena vive en el cajón de cada hoja (`?h=`):
  // la respuesta (de 10 a 3000 letras, lo que `responder_hoja_reclamacion` rechazaría) y quién responde.
  "/tienda-web/libro-de-reclamaciones": { estado: "aplicada", evidencia: ["components/libro-reclamaciones/HojaCajon.tsx"] },
  // ADR-0408 (actividad 3): Tienda web ▸ Vitrina. Lo que se llena vive en sus dos hojas: la del modelo (precio web —lo que la base
  // rechaza: vacío, inválido o bajo el costo—, descripción opcional y quién lo cambia) y la del lote (cuánto subir o bajar, y quién).
  "/tienda-web/campanas/[id]": { estado: "aplicada", evidencia: ["components/campanas-web/EditorCampana.tsx"] },
  "/tienda-web/trafico": { estado: "no-aplica", motivo: "Tienda web ▸ Tráfico (ADR-0495) solo mira: cuánta gente entró, el recorrido y dónde se atora, con su «¿Por qué?». No hay campos que llenar ni pasos; los filtros (período, camino, ciudad) son toques que no guardan nada." },
  "/tienda-web/campanas": { estado: "no-aplica", motivo: "Tienda web ▸ Campañas (Felipe 2026-10-21), primera entrega: la lista de las campañas con su diseño. Solo mira: unas cifras, un filtro por estado y una tabla, sin campos que llenar ni pasos. Cuando llegue el editor de diseño (ambiente, colores, movimiento, textos), su pantalla y sus hojas se declaran `aplicada` con su guía de foco." },
  "/tienda-web/vitrina": { estado: "aplicada", evidencia: ["components/vitrina/VitrinaModeloHoja.tsx", "components/vitrina/VitrinaLoteHoja.tsx"] },
  // ADR-0408 (actividad 12): lo que los clientes esperan con «Avísame». Solo se lee: un buscador y píldoras de tienda, nada que guardar.
  "/tienda-web/vitrina/esperan": { estado: "no-aplica", motivo: "Lista de solo lectura de lo que los clientes de la tienda online esperan (Esperan una talla): un buscador y píldoras de tienda para filtrar, sin campos que llenar ni pasos que seguir." },
  // ADR-0408 (actividad 11): Vitrina web ▸ Looks. Lo que se llena vive en sus dos hojas: la del look (nombre, de 2 a 4 prendas, que se vean
  // en la web si se va a mostrar, y quién lo cambia; la frase es opcional y el lugar viene puesto) y la de mostrar u ocultar (quién).
  "/tienda-web/vitrina/looks": { estado: "aplicada", evidencia: ["components/vitrina/LookHoja.tsx", "components/vitrina/LookMostrarHoja.tsx"] },
  "/tienda-web/vitrina/probador": { estado: "aplicada", evidencia: ["components/vitrina/PrepararRecortesHoja.tsx", "components/vitrina/RevisarRecorteHoja.tsx", "components/vitrina/ProbadorPrendaHoja.tsx", "components/vitrina/LargosTipicosHoja.tsx"] },
  // ---- vender ----
  "/vender": PENDIENTE,
  "/vender/apartados": PENDIENTE,
  "/vender/comprobantes": PENDIENTE,
  "/vender/comprobantes/emitidos": PENDIENTE,
  "/vender/comprobantes/por-reintentar": PENDIENTE,
  "/vender/comprobantes/proformas": PENDIENTE,
  "/vender/comprobantes/series": PENDIENTE,
  "/vender/historial": PENDIENTE,
  // Reportes de ventas (2026-11-03): son de solo lectura; sus filtros miran, no llenan un formulario ni avanzan por pasos.
  "/vender/reportes": { estado: "no-aplica", motivo: "Reporte de solo lectura: sus filtros (mes, tienda) miran la misma pantalla de otra forma; no hay formulario que llenar ni pasos que seguir." },
  "/vender/reportes/empresas": { estado: "no-aplica", motivo: "Reporte de solo lectura (ADR-0667): sus controles (período, tienda, filtros de la lista) miran las mismas ventas de otra forma; no hay formulario que llenar ni pasos que seguir." },
  "/vender/reportes/ranking": { estado: "no-aplica", motivo: "Reporte de solo lectura: sus filtros (fechas, tienda, categoría, marca, talla, color) miran el mismo ranking de otra forma; no hay formulario que llenar ni pasos que seguir." },
};

// ---------------------------------------------------------------------------------------------------------------------------------
// MODALES (ADR-0284, actualización f). Un MODAL es todo archivo bajo `components/` o `app/(app)/` que dibuja un `<Modal>`, un `<ModalRuta>`
// o un `Dialog.Content` y tiene campos. Igual que las pantallas, cada uno se declara aquí, y la prueba falla si aparece uno sin declarar.
// Dentro de un modal la guía ENCIENDE el control que sigue —caja de texto, combo, chips, interruptor, un grupo de cajas— con
// `useGuiaCampos` + `<CampoGuiado>` + `<PieGuia>` (`components/guia-de-foco/`); la clave es la ruta del archivo bajo `apps/web`.
// El comentario de cada `pendiente` dice cuántos controles trae: con UNO solo no hay camino que indicar y suele ser «no-aplica» (con motivo).
// Un archivo que es a la vez el formulario principal de una pantalla y dibuja un `<Modal>` cuenta como modal: sepáralo si hace falta.
// ---------------------------------------------------------------------------------------------------------------------------------

/** Cuántos modales siguen `pendiente`. Baja a medida que se hacen; un modal nuevo no nace pendiente. (55 → 54 con «Ingresar insumo» del rediseño de Producción y 54 → 53 con la ficha de la clienta de `main`: dos archivos distintos que se suman al fusionar; 53 → 52 el 2026-10-17: la orden de Producción pasó a `<Cajon>` y ya no arma su propia hoja, ADR-0358 ronda 17; 52 → 54 ese mismo día, cuando la prueba aprendió a ver el `<Cajon>`: la orden de Producción vuelve —su cajón sigue llevando el cierre y los insumos, sin guía— y entra la ficha de una persona del Equipo, que nació el 2026-10-05 en un cajón hecho a mano que la prueba no veía. Ninguno es un modal nuevo: es deuda que estaba escondida; 54 → 53 ese mismo día, con la guía de la ficha del Equipo.) */
export const MODALES_PENDIENTES_HOY = 41;

export const MODALES: Record<string, PantallaGuia> = {
  "components/AdjuntosCompra.tsx": PENDIENTE, // 3 controles
  "components/AjustarInventarioModal.tsx": { estado: "aplicada", evidencia: ["components/AjustarInventarioModal.tsx"] },
  "components/punto-de-venta/ImpresionDelEquipo.tsx": { estado: "no-aplica", motivo: "La tuerca de Vender (ADR-0670 act. 2026-11-25 b): solo interruptores del equipo («Imprimir en la caja», «Imprimir solo al cobrar» y, en la caja, la estación y su voz) que valen al tocarlos y se tocan una vez; no hay nada que llenar ni camino que indicar." },
  "components/MarcasLista.tsx": { estado: "no-aplica", motivo: "El modal que dibuja es la hoja «Resumen» de Marcas (Felipe 2026-11-17): cuatro cifras que se tocan para filtrar la lista, sin campos que llenar ni pasos. El buscador de este archivo vive en la pantalla, no en la hoja; crear y editar una marca son sus propios modales (NuevaMarcaForm, EditarMarcaModal), con su guía." },
  "components/existencias/BuscarPrendaParaAjustar.tsx": { estado: "no-aplica", motivo: "«¿Qué prenda vas a ajustar?» (ADR-0494): un solo campo, el buscador, y su único paso es elegir la prenda; lo que se llena (la planilla, el motivo y quién) vive en el modal de la prenda, con su guía." },
  "components/asistente/CajonAsistente.tsx": { estado: "no-aplica", motivo: "«Pregúntale a CAYLA» (ADR-0536): un solo campo obligatorio, la pregunta, que busca mientras se escribe; su único paso es elegir la demo que arranca. Tras un «No» a «¿Te sirvió?» aparece una caja opcional («¿Qué buscabas?») que no bloquea nada. Lo que se llena de verdad vive en la pantalla a la que lleva, con su propia guía." },
  "components/AnularVentaForm.tsx": PENDIENTE, // 4 controles
  "components/ApartadosModal.tsx": PENDIENTE, // 3 controles
  // ADR-0328 (actividad 9): «La tengo en la mano» en Bajar al piso. Lo que falta es solo quién lo hace (lo mismo que apaga el botón);
  // de dónde salió es opcional (la nota automática va siempre).
  "components/BajarEnManoModal.tsx": { estado: "aplicada", evidencia: ["components/BajarEnManoModal.tsx"] },
  "components/BuscadorGlobal.tsx": PENDIENTE, // 1 control — un solo control: candidato a no-aplica
  "components/CambiarEstadoProductosHoja.tsx": { estado: "no-aplica", motivo: "Confirmación de UN solo control (quién firma): el título dice qué prendas cambian y a qué estado, y la nota cómo volver atrás; no hay camino que indicar. Salió de ProductosTabla.tsx (que era pendiente por esta misma hoja) para que la use también la vista rápida." },
  "components/CategoriasLista.tsx": PENDIENTE, // 14 controles
  // «Falta» = lo mismo que apaga el botón «Cerrar»: la tienda (si se elige entre varias) y el motivo. La nota es opcional (ADR-0334).
  "components/CerrarColaArranqueModal.tsx": { estado: "aplicada", evidencia: ["components/CerrarColaArranqueModal.tsx"] },
  "components/CerrarCajaModalV2.tsx": PENDIENTE, // 10 controles
  "components/CerrarFaltanteModal.tsx": PENDIENTE, // 5 controles
  // ADR-0328 (actividad 4): la hoja «Cierre de la carga inicial» de Configuración ▸ Empresa y tiendas. Falta: la fecha (que cambie y la
  // base la acepte: `validarCierre`) y quién hace el cambio.
  // ADR-0354: la hoja de «Revisar y guardar» de Editar producto suma UN solo control, «Quién hace estos cambios»; su porqué va
  // bajo el combo y el botón espera hasta que haya alguien de turno.
  "components/ConfirmarCambios.tsx": { estado: "no-aplica", motivo: "Hoja de confirmación con un solo control obligatorio (Responsable): el botón dice por qué espera. Las casillas «Igualar … al precio nuevo» (precio por tienda, 2026-10-10) son opcionales y no bloquean." },
  "components/ConfiguracionCargaInicial.tsx": { estado: "aplicada", evidencia: ["components/ConfiguracionCargaInicial.tsx"] },
  // ADR-0683: la hoja de una empresa aliada (nombre, RUC, régimen y tiendas son lo que falta; correo, teléfono y cuentas, opcionales) y, en el mismo archivo,
  // la segunda confirmación de su baja, de un solo control (escribir el nombre).
  "components/vitrinas-sedes/HojaEmpresaAliada.tsx": { estado: "aplicada", evidencia: ["components/vitrinas-sedes/HojaEmpresaAliada.tsx"] },
  "components/vitrinas-sedes/HojaComprobantesAliada.tsx": { estado: "aplicada", evidencia: ["components/vitrinas-sedes/HojaComprobantesAliada.tsx"] },
  "components/plan-piso/GruposDelMix.tsx": { estado: "aplicada", evidencia: ["components/plan-piso/GruposDelMix.tsx"] },
  "components/plan-piso/ConfigurarPiso.tsx": { estado: "aplicada", evidencia: ["components/plan-piso/ConfigurarPiso.tsx"] },
  // ADR-0288 tanda 1b: la ficha ganó las acciones del club y, con ellas, la guía en cada acción que se llena. Tanda 1g: se fueron «Unirse al
  // club», su QR y «Llegó su mensaje» (ella se une desde el cartel); quedan editar, archivar y «Registrar su BAJA» (un solo control:
  // quién la registra, dentro de la misma hoja). «Unir con otra ficha» se fue el 2026-10-14 (el documento y el correo son de una persona).
  // «Restablecer acceso» a la tienda online (2026-10-15) es otro modo de la misma hoja, con su guía en su propio archivo: el correo
  // nuevo (obligatorio, bien escrito y no rechazado por la base) y quién lo hace.
  "components/ClientaFichaModal.tsx": { estado: "aplicada", evidencia: ["components/ClientaFichaModal.tsx", "components/clientas/TiendaOnlineDeLaFicha.tsx"] },
  // Desde ADR-0341 solo queda aquí confirmar desactivar o reactivar una terminal («Dar acceso» se mudó a colaboradores/DarAccesoModal).
  "components/ColaboradoresModales.tsx": { estado: "no-aplica", motivo: "Confirmación de desactivar o reactivar una terminal: lo único que pide es quién lo hace (el combo de toda la pantalla) y un botón." },
  "components/ColoresLista.tsx": { estado: "aplicada", evidencia: ["components/ColoresLista.tsx"] },
  "components/ComboResponsable.tsx": PENDIENTE, // 2 controles
  "components/CompraDetallePanel.tsx": PENDIENTE, // 7 controles
  "components/ComprobanteProduccionDetalle.tsx": PENDIENTE, // 2 controles
  "components/ComprobantesPanel.tsx": PENDIENTE, // 6 controles
  "components/vistas-config/NuevaVigenciaModal.tsx": { estado: "aplicada", evidencia: ["components/vistas-config/NuevaVigenciaModal.tsx"] },
  "components/vistas-config/CasillaDePrecioModal.tsx": { estado: "aplicada", evidencia: ["components/vistas-config/CasillaDePrecioModal.tsx"] },
  "components/ConfirmarConResponsable.tsx": { estado: "no-aplica", motivo: "Confirmación corta de una acción de un clic (aprobar, desactivar, reactivar), hoy sin responsable: un solo botón, no hay camino que indicar." },
  "components/ConfirmarTransmision.tsx": PENDIENTE, // 1 control — un solo control: candidato a no-aplica
  "components/CotizacionesMaquilaPanel.tsx": PENDIENTE, // 6 controles
  "components/DetalleMuestraModal.tsx": { estado: "no-aplica", motivo: "Es el detalle de un tejido o patrón: se mira la foto y las prendas que lo usan, y subir una foto, generar un dibujo o quitar la imagen son acciones opcionales de un clic; no hay campo obligatorio ni pasos." },
  "components/EditarMarcaModal.tsx": { estado: "aplicada", evidencia: ["components/EditarMarcaModal.tsx"] },
  "components/historial-prenda/CorregirCostoModal.tsx": { estado: "aplicada", evidencia: ["components/historial-prenda/CorregirCostoModal.tsx"] },
  "components/EliminarProductoModal.tsx": { estado: "no-aplica", motivo: "Confirmación de UN solo control (quién firma): el texto ya dice qué se borra y por qué; no hay camino que indicar." },
  "components/EtiquetasLista.tsx": { estado: "aplicada", evidencia: ["components/EtiquetasLista.tsx"] },
  "components/sellos/EditarEtiquetaModal.tsx": { estado: "aplicada", evidencia: ["components/sellos/EditarEtiquetaModal.tsx"] },
  // «Tres preguntas» (Felipe 2026-10-23): una pregunta por pantalla, los pasos con su ✓, la etiqueta que dice «de fábrica» / «por elegir» y
  // el «Falta: …» tocable al pie (`FaltanDelPaso`) que lleva a la pregunta que lo arregla. Sale de lo mismo que apaga «Guardar»
  // (`problemasDeOferta` y haber elegido qué se da), sin reglas nuevas.
  "components/sellos/OfertasHoja.tsx": { estado: "aplicada", evidencia: ["components/sellos/OfertasHoja.tsx"] },
  // «Nuevo descuento» / «Cambiar el %» (ADR-0677): el % y quién lo hace, con la luz de «Sigue». El % llega puesto, así que es «sugerido»
  // hasta que la persona lo toca (ADR-0284 act. h); lo que bloquea es lo mismo que exige la base (1 a 70 y quién firma).
  "components/campanas/HojaDeDescuento.tsx": { estado: "aplicada", evidencia: ["components/campanas/HojaDeDescuento.tsx"] },
  "components/sellos/SellosPantalla.tsx": { estado: "no-aplica", motivo: "Sus dos ventanas propias tienen UN solo campo cada una (el comentario al aprobar, el motivo al rechazar) y el botón dice por qué espera; las que se llenan de verdad (nueva insignia o campaña, configurar) son de EtiquetasLista.tsx, con su guía." },
  "components/FamiliasLista.tsx": { estado: "aplicada", evidencia: ["components/FamiliasLista.tsx"] },
  "components/analisis/FiltrosAnalisis.tsx": { estado: "no-aplica", motivo: "Hoja de filtros de Análisis en el celular (cara B, ADR-0357 act. 2026-11-21; misma estructura que Productos): cada píldora filtra al tocarla y el botón dice cuántos modelos quedan; no hay nada que completar ni pasos que seguir." },
  "components/FiltrosExistencias.tsx": { estado: "no-aplica", motivo: "Hoja de filtros de Existencias en el celular (misma estructura que Productos, 2026-10-03): cada control filtra la lista al tocarlo y el botón dice cuántos productos quedan; no hay nada que completar ni pasos que seguir." },
  "components/FiltrosHistorialVentas.tsx": PENDIENTE, // 3 controles
  "components/FiltrosProductos.tsx": { estado: "no-aplica", motivo: "Hoja de filtros de Productos en el celular (ADR-0308): cada control filtra la lista al tocarlo y el botón dice cuántas prendas quedan; no hay nada que completar ni pasos que seguir." },
  "components/FiltrosMovimientos.tsx": PENDIENTE, // 3 controles
  "components/GastosFijosYActivos.tsx": PENDIENTE, // 17 controles
  "components/GastosPanel.tsx": PENDIENTE, // 13 controles
  "components/HistorialCierresModal.tsx": { estado: "no-aplica", motivo: "Hoja de solo lectura (Felipe 2026-10-12): los cierres de un mes como tickets, con su gráfico. Lo único que se toca es el mes (SelectorMes) y el filtro Todos / Faltó / Sobró, que cambian lo que se ve al instante; no hay nada que completar ni pasos que seguir." },
  "components/InsumoModales.tsx": { estado: "aplicada", evidencia: ["components/InsumoModales.tsx"] },
  "components/insumos-taller/LlegoUnaCompraModal.tsx": { estado: "aplicada", evidencia: ["components/insumos-taller/LlegoUnaCompraModal.tsx"] },
  "components/insumos-taller/AjustarLoteModal.tsx": { estado: "aplicada", evidencia: ["components/insumos-taller/AjustarLoteModal.tsx"] },
  "components/insumos-taller/ProveedorDelLoteModal.tsx": { estado: "no-aplica", motivo: "Un solo dato, quién fue, con su responsable: no hay un orden que guiar." },
  "components/ReemplazarPapelModal.tsx": { estado: "no-aplica", motivo: "Hoja corta de un papel que ya se tiene en la mano; lo que falta sale sobre el botón." },
  "components/MovimientoCajaModal.tsx": PENDIENTE, // 6 controles
  "components/NuevaClientaModal.tsx": { estado: "aplicada", evidencia: ["components/NuevaClientaModal.tsx"] },
  // ADR-0751: corregir una prenda en consignación (los mismos campos de Etiquetar, `CamposPrenda`, y quién corrige) y anular su etiqueta
  // (el motivo y quién anula): «falta» es lo que `corregir_prenda_consignada` y `anular_prenda_consignada` rechazarían.
  "components/consignacion/CorregirPrendaModal.tsx": { estado: "aplicada", evidencia: ["components/consignacion/CorregirPrendaModal.tsx", "components/consignacion/CamposPrenda.tsx"] },
  "components/consignacion/AnularPrendaModal.tsx": { estado: "aplicada", evidencia: ["components/consignacion/AnularPrendaModal.tsx"] },
  "components/guia-remision/HojaEmitirGuia.tsx": { estado: "aplicada", evidencia: ["components/guia-remision/HojaEmitirGuia.tsx"] },
  "components/guia-remision/HojaBajaGuia.tsx": { estado: "aplicada", evidencia: ["components/guia-remision/HojaBajaGuia.tsx"] },
  "components/recepcion-conteo/LlegoSinAviso.tsx": { estado: "aplicada", evidencia: ["components/recepcion-conteo/LlegoSinAviso.tsx"] },
  // Registrar proveedor desde Nueva orden (2026-10-21): el RUC y la razón social (un solo campo: la consulta los pinta juntos), o solo el nombre con
  // «No tiene RUC», y el WhatsApp si se escribió; la pregunta «¿no será uno que ya tienes?» sin contestar también bloquea. Sale de lo que la función
  // `registrar_proveedor_de_orden` ya exige (`lib/proveedor-de-orden-reglas.ts`, con su prueba).
  "components/ordenes-compra/RegistrarProveedorOrden.tsx": { estado: "aplicada", evidencia: ["components/ordenes-compra/RegistrarProveedorOrden.tsx"] },
  // Recibir crea lo que no está (ADR-0635): el proveedor pide su razón social (el RUC es opcional y solo cuenta si se escribió) y contestar «¿no será…?»;
  // la marca, su nombre (y la misma pregunta) y quién la trae. Lo que falta sale de lo que rechazan `registrar_proveedor_de_recepcion` y `registrar_marca_de_recepcion`.
  "components/recepcion-conteo/ProveedorNuevoRecepcion.tsx": { estado: "aplicada", evidencia: ["components/recepcion-conteo/ProveedorNuevoRecepcion.tsx"] },
  "components/recepcion-conteo/MarcaNuevaRecepcion.tsx": { estado: "aplicada", evidencia: ["components/recepcion-conteo/MarcaNuevaRecepcion.tsx"] },
  "components/campanas-web/VistaPreviaCampana.tsx": { estado: "no-aplica", motivo: "Una hoja de un solo paso: «Crear enlace» y copiarlo. El único control es el «Responsable» de siempre y la hoja dice qué hace antes de pedir nada." },
  // Avisos, «Editar mensajes» (2026-10-20): cada aviso es un campo (lo que rechazaría `fn_club_aviso_problema`), el cierre opcional y quién lo cambia.
  "components/clientas/EditarMensajesAvisos.tsx": { estado: "aplicada", evidencia: ["components/clientas/EditarMensajesAvisos.tsx"] },
  // Pedidos web (ADR-0408 act. 8): confirmar enciende prenda por prenda y después quién; cerrar y anular, el motivo y quién; enviar, el día.
  "components/pedidos-web/PedidoWebHoja.tsx": { estado: "aplicada", evidencia: ["components/pedidos-web/PedidoWebHoja.tsx"] },
  "components/pedidos-web/EnviarPedidoWebHoja.tsx": { estado: "aplicada", evidencia: ["components/pedidos-web/EnviarPedidoWebHoja.tsx"] },
  // ADR-0408 act. 9: registrar un pago (monto, cómo pagó, su n.º si es digital, responsable) y anularlo o devolverlo (la caja si es
  // efectivo, el motivo, responsable). «Falta» es lo que `registrar_pago_pedido_web` y `anular_pago_pedido_web` rechazarían.
  "components/pedidos-web/RegistrarPagoHoja.tsx": { estado: "aplicada", evidencia: ["components/pedidos-web/RegistrarPagoHoja.tsx"] },
  "components/pedidos-web/AnularPagoHoja.tsx": { estado: "aplicada", evidencia: ["components/pedidos-web/AnularPagoHoja.tsx"] },
  "components/pedidos-web/AnularPedidoPagadoHoja.tsx": { estado: "aplicada", evidencia: ["components/pedidos-web/AnularPedidoPagadoHoja.tsx"] },
  "components/pedidos-web/EditarMensajePredeterminadoHoja.tsx": { estado: "no-aplica", motivo: "Un solo campo de texto (el mensaje) con su vista previa; los botones no dependen de otros campos." },
  // Precio por tienda (Felipe 2026-10-09): «Precio distinto en una sede» (tienda, precio, por qué, quién) y «Quitar» (quién).
  "components/ficha-producto/PrecioSedeModal.tsx": { estado: "aplicada", evidencia: ["components/ficha-producto/PrecioSedeModal.tsx"] },
  // «Agregar color» y «Agregar talla» (ADR-0494, actividad 3): dos pasos, con su guía de foco y las unidades de partida de lo que nace.
  "components/ficha-producto/AgregarColoresModal.tsx": { estado: "aplicada", evidencia: ["components/ficha-producto/AgregarColoresModal.tsx"] },
  "components/ficha-producto/AgregarTallasModal.tsx": { estado: "aplicada", evidencia: ["components/ficha-producto/AgregarTallasModal.tsx"] },
  "components/GastoRapidoModal.tsx": { estado: "aplicada", evidencia: ["components/GastoRapidoModal.tsx"] },
  "components/IngresoRapidoModal.tsx": { estado: "aplicada", evidencia: ["components/IngresoRapidoModal.tsx"] },
  "components/CorregirPagoModal.tsx": { estado: "aplicada", evidencia: ["components/CorregirPagoModal.tsx"] },
  "components/RevisarProductoHoja.tsx": { estado: "no-aplica", motivo: "Confirmación de UN solo control (quién firma): el título dice qué prenda se aprueba o se rechaza y la nota qué pasa después; cuando el rechazo está bloqueado (orden en proceso o stock) la hoja no pide nada, dice qué lo frena y a dónde ir. No hay camino que indicar (ADR-0371)." },
  "components/AplicarPrecioHoja.tsx": { estado: "no-aplica", motivo: "Confirmación de UN solo control (quién firma): el título dice qué prenda cambia de precio, la cifra muestra el precio de antes tachado y el nuevo con su margen, y la nota dice qué tallas cambian. No hay camino que indicar (ADR-0641)." },
  "components/plan-compra/NuevaCampanaModal.tsx": { estado: "aplicada", evidencia: ["components/plan-compra/NuevaCampanaModal.tsx"] },
  "components/plan-compra/HojaDeCampanaCalendario.tsx": { estado: "aplicada", evidencia: ["components/plan-compra/HojaDeCampanaCalendario.tsx"] },
  "components/plan-compra/EditarCampanaModal.tsx": { estado: "aplicada", evidencia: ["components/plan-compra/EditarCampanaModal.tsx"] },
  // El cajón «Resumen y avisos» del Plan de compra (Felipe 2026-10-12). El campo que ve el detector es el selector de campaña, que vive
  // en la cabecera de la pantalla, fuera del cajón.
  "components/plan-compra/CampanasArchivadasModal.tsx": { estado: "no-aplica", motivo: "Una lista de campañas archivadas con «Ver» y «Restaurar» en cada fila y un solo control (quién restaura): no se llenan campos ni hay pasos." },
  "components/plan-compra/TopeModal.tsx": { estado: "aplicada", evidencia: ["components/plan-compra/TopeModal.tsx"] },
  "components/finanzas/SubirPropuestaSireModal.tsx": { estado: "aplicada", evidencia: ["components/finanzas/SubirPropuestaSireModal.tsx"] },
  "components/finanzas/ResolverDiferenciaSireModal.tsx": { estado: "aplicada", evidencia: ["components/finanzas/ResolverDiferenciaSireModal.tsx"] },
  "components/plan-compra/RectificarPedidos.tsx": { estado: "no-aplica", motivo: "UN solo control (la razón de rectificar, con «Cambié de idea» de fábrica) y quién lo hace: no hay campos que completar ni pasos. La base solo se niega si el pedido ya es una orden, y la hoja lo dice antes con su aviso." },
  "components/ordenes-compra/PendientesDeCampana.tsx": { estado: "no-aplica", motivo: "Dos hojas sin nada obligatorio: «Confirmar y pedir» no tiene campos (resume el pedido, avisa si llega tarde y pide quién lo hace) y «Cambiar fecha» arranca con la fecha que ya tenía el pedido, un valor válido; lo que podría salir mal lo dice en el lugar (la fecha que ya pasó, el proveedor que cambió, la orden que la base no acepta)." },
  "components/plan-compra/NotaDeVersionModal.tsx": { estado: "no-aplica", motivo: "Una nota opcional de hasta 120 letras y quién lo hace: no hay nada que falte ni pasos que completar. Sirve a tres caminos (guardar una versión, usar el plan con tope y volver a una) y nunca bloquea: la base solo se niega si el plan no cambió." },
  "components/plan-compra/PlazoModal.tsx": { estado: "aplicada", evidencia: ["components/plan-compra/PlazoModal.tsx"] },
  "components/plan-compra/RecuperoModal.tsx": { estado: "aplicada", evidencia: ["components/plan-compra/RecuperoModal.tsx"] },
  "components/plan-compra/RepartoModal.tsx": { estado: "aplicada", evidencia: ["components/plan-compra/RepartoModal.tsx"] },
  "components/NuevaProformaModal.tsx": PENDIENTE, // 10 controles
  // ADR-0400 (actividad 3): la página de la orden. «Terminé» lo único que falta es lo que ya viene precargado (cuántas) y quién lo anota; «Cambiar quién» es la fila de la fase entera.
  "components/orden-pagina/AnotarAvanceModal.tsx": { estado: "aplicada", evidencia: ["components/orden-pagina/AnotarAvanceModal.tsx"] },
  "components/orden-pagina/AgregarPasoModal.tsx": { estado: "aplicada", evidencia: ["components/orden-pagina/AgregarPasoModal.tsx"] },
  // «+ Talla» de la matriz de Nueva orden (2026-10-31): un solo control (la talla que falta, en chips) y el responsable, que ya tiene su candado; el botón dice qué falta y la hoja explica lo que se va a crear.
  "components/orden-produccion/AgregarTallaModal.tsx": { estado: "no-aplica", motivo: "«Agregar tallas» a un modelo desde Nueva orden (2026-10-31): un solo control, las tallas que faltan (se eligen con un toque), más el responsable, que ya tiene su propio candado; el botón dice qué falta y la hoja explica en una frase lo que se va a crear. No hay pasos ni campos que se llenen en orden." },
  "components/orden-produccion/AgregarColorAlModeloModal.tsx": { estado: "no-aplica", motivo: "«Agregar colores» a un modelo desde Nueva orden (2026-10-31): un solo control, los colores que faltan (el mismo buscador y la misma carta de Nuevo producto, con su propia guía), más el responsable, que ya tiene su candado; el botón dice qué falta y la hoja explica en una frase lo que se va a crear. No hay pasos ni campos que se llenen en orden." },
  "components/orden-pagina/CambiarQuienModal.tsx": { estado: "aplicada", evidencia: ["components/orden-pagina/CambiarQuienModal.tsx"] },
  // Actividad 4: lo que sale a un servicio y lo que vuelve. «Salida»: cuántas mandas (precargado con lo que puede salir) y quién lo anota. «Vuelta»: cuántas volvieron, qué pasó con lo que no volvió bueno y quién lo anota.
  "components/orden-pagina/AnotarSalidaModal.tsx": { estado: "aplicada", evidencia: ["components/orden-pagina/AnotarSalidaModal.tsx"] },
  "components/orden-pagina/AnotarVueltaModal.tsx": { estado: "aplicada", evidencia: ["components/orden-pagina/AnotarVueltaModal.tsx"] },
  // Actividad 4b: «Anular» una salida o una vuelta mal anotada. «Falta» = el porqué (la base lo exige, `anular_sin_motivo`) y quién lo anota.
  "components/orden-pagina/AnularSalidaOVueltaModal.tsx": { estado: "aplicada", evidencia: ["components/orden-pagina/AnularSalidaOVueltaModal.tsx"] },
  "components/proveedores-produccion/TarifaServicioModal.tsx": { estado: "aplicada", evidencia: ["components/proveedores-produccion/TarifaServicioModal.tsx"] },
  "components/proveedores-produccion/ProcesoModal.tsx": { estado: "aplicada", evidencia: ["components/proveedores-produccion/ProcesoModal.tsx"] },
  "components/insumos-taller/NuevaTelaModal.tsx": { estado: "aplicada", evidencia: ["components/insumos-taller/NuevaTelaModal.tsx"] },
  "components/insumos-taller/EditarTelaModal.tsx": { estado: "aplicada", evidencia: ["components/insumos-taller/EditarTelaModal.tsx"] },
  "components/insumos-taller/NuevoAvioModal.tsx": { estado: "aplicada", evidencia: ["components/insumos-taller/NuevoAvioModal.tsx"] },
  "components/AvioClasesLista.tsx": { estado: "aplicada", evidencia: ["components/AvioClasesLista.tsx"] },
  "components/insumos-taller/FichaDeLaTelaModal.tsx": { estado: "aplicada", evidencia: ["components/insumos-taller/FichaDeLaTelaModal.tsx"] },
  "components/insumos-taller/CorregirIngresoModal.tsx": { estado: "aplicada", evidencia: ["components/insumos-taller/CorregirIngresoModal.tsx"] },
  "components/insumos-taller/RestaurarIngresoModal.tsx": { estado: "aplicada", evidencia: ["components/insumos-taller/RestaurarIngresoModal.tsx"] },
  "components/insumos-taller/RetirarColorModal.tsx": { estado: "no-aplica", motivo: "Confirmación de UN solo control (quién retira el color): el título dice qué color sale de la lista, la bajada avisa que no se borra nada y el aviso de la hoja dice por qué no se puede si tiene saldo; la base rechaza el resto (orden en proceso, tela por recibir, receta) con su frase." },
  // Actividad 6: pasar la orden al stock (cuántas salieron buenas, precargado con lo terminado, y quién lo anota; «falta» sale de los candados de `cerrar_produccion`), anular la orden y revertir el cierre.
  "components/orden-pagina/PasarAlStockModal.tsx": { estado: "aplicada", evidencia: ["components/orden-pagina/PasarAlStockModal.tsx"] },
  // ADR-0734 (5a-2): la tela que se usó y quién la anota; «falta» sale de `problemasDeCompletar`, lo mismo que rechaza la base.
  "components/orden-pagina/CompletarCostoModal.tsx": { estado: "aplicada", evidencia: ["components/orden-pagina/CompletarCostoModal.tsx"] },
  "components/orden-pagina/PrecioDelTallerModal.tsx": { estado: "aplicada", evidencia: ["components/orden-pagina/PrecioDelTallerModal.tsx"] },
  "components/orden-pagina/PrecioSugeridoTaller.tsx": { estado: "aplicada", evidencia: ["components/orden-pagina/PrecioSugeridoTaller.tsx"] },
  // ADR-0738 (7a): la propuesta se lee tal cual; el único control es quién ofrece.
  "components/orden-pagina/OfrecerALasSedesModal.tsx": { estado: "no-aplica", motivo: "Un solo control (quién ofrece): la propuesta del sistema se lee, no se llena." },
  "components/ofertas-taller/ResponderOfertaModal.tsx": { estado: "aplicada", evidencia: ["components/ofertas-taller/ResponderOfertaModal.tsx"] },
  "components/devolucion-taller/DevolverAlTallerModal.tsx": { estado: "aplicada", evidencia: ["components/devolucion-taller/DevolverAlTallerModal.tsx"] },
  // ADR-0734, 3d: las prendas con falla en la cuarentena del Taller. La lista no tiene campos; la confirmación de cada prenda pide quién lo anota (la nota es opcional).
  "components/fallas-del-taller/FallasDelTaller.tsx": { estado: "aplicada", evidencia: ["components/fallas-del-taller/FallasDelTaller.tsx"] },
  "components/orden-pagina/CambiarPlanYDatosModal.tsx": { estado: "no-aplica", motivo: "Dos hojas cortas sobre una orden que ya existe: se cambia lo que se quiere, sin un orden que guiar; lo que falta sale sobre el botón." },
  "components/orden-pagina/AnularLaOrdenModal.tsx": { estado: "no-aplica", motivo: "Confirmación con UN dato obligatorio (quién la anula): el título dice qué orden se anula, qué pasa con la tela y los avíos y, si hay prendas afuera, por qué no se puede; el motivo es opcional. No hay camino que indicar." },
  "components/orden-pagina/CambiarTipoModal.tsx": { estado: "no-aplica", motivo: "Confirmación con UN dato obligatorio (quién lo cambia): el título dice a qué tipo pasa, el texto dice qué cambia al cerrar la orden y si falta el precio, y el motivo es opcional. No hay camino que indicar." },
  "components/orden-pagina/RevertirLaOrdenModal.tsx": { estado: "no-aplica", motivo: "Confirmación de UN solo control (quién lo revierte): el texto dice qué pasa con el stock; no hay camino que indicar." },
  // Actividad 7: anotar lo que se usó de la tela (o devolver lo que sobró): cuánto —con lo que hay en el estante o lo ya descontado— y quién lo anota.
  "components/orden-pagina/TelaUsadaModal.tsx": { estado: "aplicada", evidencia: ["components/orden-pagina/TelaUsadaModal.tsx"] },
  // ADR-0570, actividad 4: «¿Cuánto quedó en el estante?» y «Encontré tela».
  "components/orden-pagina/AnotarLoUsadoModal.tsx": { estado: "aplicada", evidencia: ["components/orden-pagina/AnotarLoUsadoModal.tsx"] },
  "components/orden-pagina/EncontreTelaModal.tsx": { estado: "aplicada", evidencia: ["components/orden-pagina/EncontreTelaModal.tsx"] },
  "components/orden-pagina/EditarTelaModal.tsx": { estado: "aplicada", evidencia: ["components/orden-pagina/EditarTelaModal.tsx"] },
  "components/orden-produccion/FichaDeConsumoHoja.tsx": { estado: "aplicada", evidencia: ["components/orden-produccion/FichaDeConsumoHoja.tsx"] },
  "components/orden-pagina/MarcarFaseModal.tsx": { estado: "no-aplica", motivo: "Confirmación de UN solo control (quién la marca): el título dice qué fase queda hecha y no cuenta prendas; no hay camino que indicar. Quitar la marca vive en CambioConMotivoModal (ADR-0586 act. 2)." },
  "components/orden-pagina/QuitarPasoModal.tsx": { estado: "no-aplica", motivo: "Confirmación de UN solo control (quién quita el paso): el título dice qué paso sale de la orden y la bajada avisa que se puede volver a agregar; la base rechaza el resto." },
  // ADR-0570, actividad 3: corregir o eliminar lo anotado, quitar la marca o restaurar, y la nota del equipo.
  "components/orden-pagina/CorregirAnotacionModal.tsx": { estado: "aplicada", evidencia: ["components/orden-pagina/CorregirAnotacionModal.tsx"] },
  "components/orden-pagina/CambioConMotivoModal.tsx": { estado: "aplicada", evidencia: ["components/orden-pagina/CambioConMotivoModal.tsx"] },
  "components/orden-pagina/NotaDeLaOrdenModal.tsx": { estado: "aplicada", evidencia: ["components/orden-pagina/NotaDeLaOrdenModal.tsx"] },
  "components/orden-pagina/DestinoDeSegundasModal.tsx": { estado: "aplicada", evidencia: ["components/orden-pagina/DestinoDeSegundasModal.tsx"] },
  "components/PagarServicioModal.tsx": { estado: "aplicada", evidencia: ["components/PagarServicioModal.tsx"] },
  "components/PagarComprobanteProduccionModal.tsx": PENDIENTE, // 3 controles
  "components/PagoJuntosModal.tsx": PENDIENTE, // 5 controles
  "components/PatronesLista.tsx": { estado: "aplicada", evidencia: ["components/PatronesLista.tsx"] },
  // ADR-0328 act. 17: «Para enviar» en Traslados. Su ventana «Ya no la envío»: «falta» = el porqué (la base lo exige) y quién lo hace.
  "components/ParaEnviar.tsx": { estado: "aplicada", evidencia: ["components/ParaEnviar.tsx"] },
  // ADR-0328 act. 17: «Subir al almacén» (el primer paso de un pedido colgado), «Avisar al cliente» que llegó o que no va a
  // llegar, y «¿Sigue en pie?» (a los 7 días; decisión del 2026-10-04).
  "components/PedidoClienteModales.tsx": { estado: "no-aplica", motivo: "Tres ventanas de confirmación de un solo control: elegir quién lo hace (el combo Responsable). «Subir al almacén» confirma que la prenda del pedido se guardó; «Avisar al cliente» abre WhatsApp con el mensaje listo; «¿Sigue en pie?» se responde con uno de dos botones. No hay campos que llenar ni pasos." },
  // «Falta» = lo mismo que apaga el botón «Pedir»: la tienda (si se elige), al menos una prenda y quién registra. La nota es opcional.
  "components/PedirAOtraSedeModal.tsx": { estado: "aplicada", evidencia: ["components/PedirAOtraSedeModal.tsx"] },
  // ADR-0328 act. 17: «Pedir y apartar para el cliente» (Vender y Apartados). «Falta» = lo que apaga el botón y la base rechaza:
  // talla y tienda (si hay más de una), nombres, apellidos, celular de 9 dígitos que empieza en 9, y quién atiende. Nota opcional.
  "components/PedirYApartarModal.tsx": { estado: "aplicada", evidencia: ["components/PedirYApartarModal.tsx"] },
  "components/PerfilModal.tsx": { estado: "aplicada", evidencia: ["components/PerfilModal.tsx"] }, // la contraseña (2026-10-31): nueva y confírmala
  "components/PrendaSinRegistrarModal.tsx": { estado: "aplicada", evidencia: ["components/PrendaSinRegistrarModal.tsx"] },
  "components/PrendasDeEtiquetaModal.tsx": { estado: "aplicada", evidencia: ["components/PrendasDeEtiquetaModal.tsx"] },
  "components/ProveedorModal.tsx": PENDIENTE, // 13 controles
  "components/ProveedorProduccionModal.tsx": { estado: "aplicada", evidencia: ["components/ProveedorProduccionModal.tsx"] },
  "components/PuntoDeVenta.tsx": PENDIENTE, // 1 control — un solo control: candidato a no-aplica
  "components/PuntoDeVentaTicket.tsx": PENDIENTE, // 12 controles
  // «Falta» = lo mismo que apaga el botón «Reabrir»: el motivo (único control obligatorio) (ADR-0334).
  "components/ReabrirPrendaModal.tsx": { estado: "aplicada", evidencia: ["components/ReabrirPrendaModal.tsx"] },
  // ADR-0650: «falta» la ficha repetida y quién la hace; «lo que es distinto» es sugerido (viene armado con el del que queda).
  "components/fusionar-productos/FusionarProductosHoja.tsx": { estado: "aplicada", evidencia: ["components/fusionar-productos/FusionarProductosHoja.tsx"] },
  "components/AnularPagoModal.tsx": { estado: "aplicada", evidencia: ["components/AnularPagoModal.tsx"] },
  "components/SugerenciasColaModal.tsx": {
    estado: "no-aplica",
    motivo: "Es una revisión, no un formulario (ADR-0334): la persona marca o desmarca sugerencias ya armadas por la base; no hay campos que llenar ni pasos. El único requisito —al menos una marcada— lo dice el propio botón («Marca al menos una»).",
  },
  "components/ReasignarReparto.tsx": PENDIENTE, // 9 controles
  "components/RecepcionEnvio.tsx": PENDIENTE, // 16 controles
  "components/RegistrarGastoModal.tsx": PENDIENTE, // 29 controles
  // El telar (ADR-0493): la hoja nueva de «Registrar gasto». Cuentan como «falta» lo que `validarHoja` exige (monto, sede, en qué, qué
  // fue, si tiene comprobante; con comprobante, el RUC y la serie; a crédito, cuándo vence; si no, de dónde salió) y el responsable;
  // `lib/hoja-gasto-reglas.test.ts` cruza la guía con la validación en cada camino.
  "components/finanzas/estados/SelectorPeriodo.tsx": { estado: "no-aplica", motivo: "En el celular, el calendario de Estados financieros (ADR-0611) es una hoja. Elige qué fechas mirar y no guarda nada: cada toque se aplica, y sus dos campos son la misma fecha escrita, con su error en la línea de arriba." },
  "components/finanzas/gastos/HojaRegistrarGasto.tsx": { estado: "aplicada", evidencia: ["components/finanzas/gastos/HojaRegistrarGasto.tsx"] },
  // ADR-0588: los dos datos llegan llenos del gasto; lo que falta es CAMBIAR algo (lo que apaga «Guardar») y el responsable.
  // `lib/gastos-corregir-reglas.test.ts` cruza la guía con lo que bloquea guardar.
  "components/finanzas/gastos/HojaCorregirGasto.tsx": { estado: "aplicada", evidencia: ["components/finanzas/gastos/HojaCorregirGasto.tsx"] },
  // ADR-0588 («Llegó el comprobante»): qué llegó, el RUC, la serie y el número, la fecha y el responsable; lo mismo que `agregar_comprobante_a_gasto`
  // exige. `lib/gastos-comprobante-tardio-reglas.test.ts` cruza la guía con lo que bloquea guardar.
  "components/finanzas/gastos/HojaComprobanteDeGasto.tsx": { estado: "aplicada", evidencia: ["components/finanzas/gastos/HojaComprobanteDeGasto.tsx"] },
  // ADR-0588 («No tendrá comprobante»): el motivo, la nota solo con «Otro motivo», y el responsable (lo que exige `marcar_gasto_no_emite`).
  "components/finanzas/gastos/HojaNoEmiteGasto.tsx": { estado: "aplicada", evidencia: ["components/finanzas/gastos/HojaNoEmiteGasto.tsx"] },
  "components/finanzas/PorPagarTodas.tsx": { estado: "no-aplica", motivo: "«Todo lo que CAYLA debe» (Felipe 2026-10-31): una lista de solo lectura con buscador, filtros y páginas; no hay nada que llenar ni guardar. «Pagar» abre el pago de siempre." },
  "components/finanzas/AjustesResumen.tsx": { estado: "no-aplica", motivo: "«Qué se ve» en el Resumen (Felipe 2026-10-26): son interruptores que se aplican al momento y no hay nada que llenar ni un orden que seguir; no guarda, solo cambia lo que se ve. Su ícono tiene su paso en la guía de la pantalla." },
  // ADR-0328 act. 10: cuál (color y talla), dónde estaba, cuántas, qué tiene y quién: todo cuenta como «falta» (lo exige la base).
  // ADR-0328 act. 10 («Se arregló»): la guía enciende lo del panel abierto —qué se arregló, o precio y forma de pago al liquidar— y
  // quién decide. La nota de «Se botó» / «Donada» es opcional.
  "components/ResolverDanadosModal.tsx": { estado: "aplicada", evidencia: ["components/ResolverDanadosModal.tsx"] },
  "components/ResumenPrevioEnvio.tsx": PENDIENTE, // 1 control — un solo control: candidato a no-aplica
  "components/RolesModales.tsx": PENDIENTE, // 17 controles
  "components/RolesPanel.tsx": PENDIENTE, // 5 controles
  "components/SaldoFavorAcciones.tsx": PENDIENTE, // 7 controles
  "components/SeriesPanel.tsx": PENDIENTE, // 8 controles
  "components/TallasLista.tsx": { estado: "aplicada", evidencia: ["components/TallasLista.tsx"] },
  "components/TejidosLista.tsx": { estado: "aplicada", evidencia: ["components/TejidosLista.tsx"] },
  "components/TemporadasLista.tsx": { estado: "aplicada", evidencia: ["components/TemporadasLista.tsx"] },
  "components/TerminalesModales.tsx": PENDIENTE, // 6 controles
  // ADR-0341: Dar acceso en una hoja. Falta = lo mismo que apaga el botón: a quién, la sede, el rol (si se leyeron los roles) y quién lo da.
  "components/colaboradores/DarAccesoModal.tsx": { estado: "aplicada", evidencia: ["components/colaboradores/DarAccesoModal.tsx"] },
  // ADR-0340: la ficha de una persona del Equipo, en su `<Cajon>`. La guía vive en el panel abierto (`lib/ficha-colaborador-guia.ts`): «Cambiar
  // rol» pide quién lo hace, el rol nuevo y, solo al bajar a un líder sin sede, la sede donde queda (lo que exige `asignar_rol`); «Suspender»,
  // quién lo hace y el motivo como sugerido (Felipe 2026-10-17: se enciende y sale en «Falta», pero nunca bloquea); cambiar la sede, reactivar y quitar el acceso son un toque y solo piden quién lo hace.
  "components/colaboradores/FichaColaborador.tsx": { estado: "aplicada", evidencia: ["components/colaboradores/FichaColaborador.tsx"] },
  // Recomendaciones (ADR-0408): desde el 2026-10-17 la hoja es un `<Cajon>`, que la prueba también cuenta como hoja. Su guía: la respuesta,
  // que falta hasta estar bien escrita, y quién lo hace. «Falta» = lo que `responder_recomendacion` rechazaría (`lib/recomendaciones-guia.ts`).
  "components/recomendaciones/RecomendacionHoja.tsx": { estado: "aplicada", evidencia: ["components/recomendaciones/RecomendacionHoja.tsx"] },
  // ADR-0679: el cajón de una hoja del Libro de Reclamaciones. «Falta» es lo que `responder_hoja_reclamacion` rechazaría (`lib/libro-reclamaciones-guia.ts`):
  // la respuesta, de 10 a 3000 letras, y quién responde.
  "components/libro-reclamaciones/HojaCajon.tsx": { estado: "aplicada", evidencia: ["components/libro-reclamaciones/HojaCajon.tsx"] },
  "components/alta-producto/ElegirColores.tsx": { estado: "no-aplica", motivo: "Elegir colores sirve a la fila «Colores» de Nuevo producto, que ya lleva su guía (FilaAlta). Su hoja «Nuevo color» lleva su guía en `NuevoColorAlta` (`camposDeNuevoColor`, ADR-0634): nombre y tono, o patrón, color y nombre si es estampado. «+ Mezclar con…» (`ArmarMezcla`, ADR-0643) ya no es una hoja (Felipe 2026-11-12): es un panel sobre la carta con un solo control —los colores que acompañan a la base, que se tocan en la misma carta—, y muestra la mezcla en grande, su nombre armado y qué falta sobre sus botones." },
  "components/alta-producto/ProponerValor.tsx": { estado: "no-aplica", motivo: "Modal «Nuevo tejido / patrón / talla» (2026-10-02): un solo campo, el nombre; «Agregar» se apaga mientras está vacío o mientras queda sin contestar «¿no será uno que ya existe?» (ADR-0576)." },
  "components/alta-producto/ElegirEtiquetas.tsx": { estado: "no-aplica", motivo: "Hoja de elegir etiquetas que sirve a la fila «Etiquetas» de Nuevo producto, que ya lleva su guía (FilaAlta); elegir es opcional y «Listo» aplica lo marcado." },
  "components/alta-producto/ElegirMuestra.tsx": { estado: "no-aplica", motivo: "Hoja de elegir tejido o patrón que sirve a esas filas de Nuevo producto, que ya llevan su guía (FilaAlta); no tiene campo obligatorio propio: tocar una muestra la elige." },
  "components/alta-producto/ElegirTallas.tsx": { estado: "no-aplica", motivo: "Hoja de elegir tallas que sirve a la fila «Tallas» de Nuevo producto, que ya lleva su guía (FilaAlta); no tiene campo obligatorio propio: «Listo» aplica lo marcado." },
  "components/alta-producto/HojaParecidas.tsx": { estado: "no-aplica", motivo: "Hoja «Ver y comparar» de Nuevo producto: un solo campo (el buscador, opcional) y una respuesta por prenda («Es el mismo diseño» o «No, es otro diseño»); lo que falta y lo que sigue lo dicen la alerta del resumen y el pie del paso 2, que ya llevan la guía." },
  // ADR-0357 (Análisis v4): «Liquidar desde … para todas las tiendas». El número se mueve en «No se vende»; esta hoja solo lo confirma.
  "components/analisis/HojaLiquidarDesde.tsx": { estado: "no-aplica", motivo: "Hoja de confirmación de UN solo control (quién lo cambia, el combo Responsable): dice el nuevo «Liquidar desde» y cuántas prendas de tu tienda entran a «Liquidar»; el botón se apaga hasta elegir y dice por qué." },
  // ADR-0414: el detalle de un apartado. Solo se llena al aplazar: hasta cuándo (+3, +7 u otra fecha) y quién atiende, lo mismo que apaga
  // «Aplazar». El modo «Registrar abono» es el formulario de `ModalesApartado.tsx` (pendiente, se cuenta allí).
  "components/apartados/DetalleApartado.tsx": { estado: "aplicada", evidencia: ["components/apartados/DetalleApartado.tsx"] },
  "components/apartados/ModalesApartado.tsx": PENDIENTE, // 22 controles
  // ADR-0584: la hoja «Descuento» de Apartar. Cuentan como «falta» lo mismo que exige la base al apartar: cuánto, el motivo (y su
  // detalle si es «Otro»), el argumento pasado el 15 % y al menos una prenda.
  "components/conteo/AltaAlVuelo.tsx": PENDIENTE, // 7 controles
  // Apartar en el barrido del piso (ADR-0690, actividad 4): lo único que falta es algo para reconocerla (foto o nota; con código, la foto es sugerida).
  "components/barrido-piso/HojaApartar.tsx": { estado: "aplicada", evidencia: ["components/barrido-piso/HojaApartar.tsx"] },
  // Confirmar el barrido (actividad 5): quién confirma y «se escaneó todo lo colgado» (lo exige la base: barrido_falta_todo).
  "components/barrido-piso/HojaConfirmar.tsx": { estado: "aplicada", evidencia: ["components/barrido-piso/HojaConfirmar.tsx"] },
  "components/barrido-piso/HojaResolver.tsx": { estado: "aplicada", evidencia: ["components/barrido-piso/HojaResolver.tsx"] },
  "components/conteo/CancelarConteoModal.tsx": PENDIENTE, // 1 control — un solo control: candidato a no-aplica
  "components/ficha-producto/FotosPorColor.tsx": PENDIENTE, // 2 controles
  "components/finanzas/CierreMes.tsx": PENDIENTE, // 5 controles
  // Felipe 2026-11-05: «Agregar cuenta», salida de Configuración ▸ Dinero. Falta = lo mismo que frena `agregar`: el nombre, una fecha que no sea futura y quién lo hace.
  "components/finanzas/AgregarCuentaModal.tsx": { estado: "aplicada", evidencia: ["components/finanzas/AgregarCuentaModal.tsx"] },
  // Felipe 2026-11-05: la hoja de la propuesta solo muestra lo que cambiaría; lo único que se llena es el Responsable, que ya trae su candado.
  "components/vistas-config/TopesDeGasto.tsx": { estado: "no-aplica", motivo: "La hoja solo muestra lo propuesto y confirma; su único control es el Responsable." },
  "components/finanzas/CuentasDinero.tsx": PENDIENTE, // 20 controles
  "components/finanzas/EditarCuentaModal.tsx": PENDIENTE, // 9 controles
  // ADR-0429 (act. 4): «Cambiar la tarifa» de una máquina de cobro. Falta = lo mismo que apaga «Guardar» (`validarTarifa`): la tasa, los
  // días de abono y quién hace el cambio; el cargo fijo es opcional y el IGV viene marcado (lo usual en Perú).
  "components/finanzas/dinero/CuadrarConExtracto.tsx": { estado: "no-aplica", motivo: "ADR-0629, Fase B: un solo control, el extracto (el .txt o la tabla pegada), que se lee al momento. Lo demás son acciones ya armadas que se hacen con un toque y el Responsable de siempre: «Guardar este extracto» (ADR-0637), que si falta el Responsable lo dice al tocarlo, y cada lote, que dice si cuadra y se registra; no hay campos que llenar en un orden." },
  "components/finanzas/CuadrarDepositos.tsx": { estado: "no-aplica", motivo: "Tarea 14: la hoja es una vista previa con un solo botón, y el reemplazo son dos campos que viven dentro del detalle de un movimiento; no hay un camino de pasos que guiar." },
  "components/finanzas/TarifaMaquinaModal.tsx": { estado: "aplicada", evidencia: ["components/finanzas/TarifaMaquinaModal.tsx"] },
  "components/finanzas/dinero/SalidasPlanillaModal.tsx": { estado: "aplicada", evidencia: ["components/finanzas/dinero/SalidasPlanillaModal.tsx"] },
  "components/finanzas/EstadoResultadosPanel.tsx": { estado: "no-aplica", motivo: "«De dónde sale» solo se lee: las líneas del diario detrás de una cifra del cuadro por sede. No tiene campos ni guarda nada; su único control es la × que la cierra." },
  "components/finanzas/PagosSinCuenta.tsx": PENDIENTE, // 2 controles
  "components/finanzas/SaldosArranqueModal.tsx": { estado: "aplicada", evidencia: ["components/finanzas/SaldosArranqueModal.tsx"] },
  // ADR-0288 tanda 1a: la hoja ganó el alta de la clienta. Tanda 1g: solo el documento (tipo, número, nombre) y quién atiende.
  "components/punto-de-venta/ClientaDelTicket.tsx": { estado: "aplicada", evidencia: ["components/punto-de-venta/ClientaDelTicket.tsx"] },
  // Programa de puntos (actividad 5): «Usar puntos» es un stepper (un solo control: cuántos canjear, con el rango que la base aceptaría)
  // y «Código de cupón» es un campo con su resultado al instante (se pregunta solo al completar el código): ninguno lleva pasos.
  "components/punto-de-venta/PuntosYCuponModales.tsx": { estado: "no-aplica", motivo: "Dos hojas de UN solo control cada una: el stepper de puntos a canjear y el campo del código del cupón, con su resultado a la vista al instante." },
  "components/punto-de-venta/RegistrarBajadaModal.tsx": { estado: "aplicada", evidencia: ["components/punto-de-venta/RegistrarBajadaModal.tsx"] },
  // ADR-0362 (actividad 5): «Anular orden». Falta lo que la base rechazaría: el motivo y, desde una terminal, quién la anula.
  // «Cerrar su ronda» (ADR-0704): sin campos con la cuenta de una persona; desde una terminal, quién la cierra, con su guía.
  "components/compras/CerrarRonda.tsx": { estado: "aplicada", evidencia: ["components/compras/CerrarRonda.tsx"] },
  // ADR-0752: decir de quién llegó lo que se cerró sin saberlo. Pide al menos una y quién lo dice.
  "components/compras/LlegadasPorConfirmar.tsx": { estado: "aplicada", evidencia: ["components/compras/LlegadasPorConfirmar.tsx"] },
  "components/fondos/AccionesFondos.tsx": { estado: "aplicada", evidencia: ["components/fondos/AccionesFondos.tsx"] },
  // Compras simple (ADR-0480, actividad 2): «Me dieron plata» (cómo le llegó, cuánto; la foto del voucher, opcional) y «Confirmar la plata»
  // (cuánto llegó y, salvo «ya tenía», de qué cuenta salió; desde una terminal, quién confirma).
  "components/mi-plata/AnotarPlata.tsx": { estado: "aplicada", evidencia: ["components/mi-plata/AnotarPlata.tsx"] },
  "components/mi-plata/AnotarGasto.tsx": { estado: "aplicada", evidencia: ["components/mi-plata/AnotarGasto.tsx", "components/mi-plata/CamposDelGasto.tsx"] },
  // Corregir un gasto de «otra cosa» (ADR-0572): los mismos campos de «Gasté en otra cosa» (`CamposDelGasto`) con lo anotado ya puesto; la luz solo
  // se queda en lo que de verdad falta («Otro» sin su nota) y el botón dice cuántos cambios guarda.
  "components/mi-plata/HojaCorregirGasto.tsx": { estado: "aplicada", evidencia: ["components/mi-plata/HojaCorregirGasto.tsx", "components/mi-plata/CamposDelGasto.tsx"] },
  // La hoja de la prenda de «Compré ropa» (rediseño 2026-10-23): cuántas, costo, venta y tienda; falta lo que antes frenaba cada paso.
  "components/mi-plata/HojaPrenda.tsx": { estado: "aplicada", evidencia: ["components/mi-plata/HojaPrenda.tsx"] },
  // ADR-0660: la hoja «Definir» de una prenda por definir. «Falta» es lo mismo que rechaza `definir_prenda_de_compra`: con la categoría y el precio por definir,
  // basta uno de los dos (un campo de grupo); un precio mal escrito; y, desde una terminal, quién define.
  "components/mi-plata/PorDefinir.tsx": { estado: "aplicada", evidencia: ["components/mi-plata/PorDefinir.tsx"] },
  "components/mi-plata/RegistrarCompra.tsx": {
    estado: "no-aplica",
    motivo: "Su único modal es «¿Quién te trajo esta marca?» (ADR-0644): una lista de proveedores donde un toque elige y sigue, sin nada que llenar. Los campos de la compra viven en la pantalla, que ya tiene su guía.",
  },
  // Corregir una compra ya anotada (ADR-0561): todos los datos ya están llenos; la persona solo cambia los que están mal. La luz de «sigue aquí» no
  // tiene a dónde llevar y una marca de «falta» sería mentira. Lo que no se puede guardar lo dice cada dato bajo su campo y el botón queda apagado.
  "components/mi-plata/HojaCorregirCompra.tsx": { estado: "no-aplica", motivo: "ADR-0561: corrige una compra que ya está completa; ningún campo falta ni hay pasos que seguir, solo se cambian los datos que están mal. Cada dato dice bajo su caja qué no se entiende y el botón queda apagado hasta que todo se lea." },
  "components/mi-plata/TerminarDia.tsx": { estado: "no-aplica", motivo: "ADR-0480: una sola pregunta (qué haces con lo que te queda), con el botón apagado y su frase hasta elegir; sin plata no hay nada que elegir." },
  // La rendición (ADR-0362 fase 6 · actividad 5): «Rendir tu fondo» (el efectivo; la explicación, sugerida si falta plata) y «Revisar la
  // rendición» (quién asume lo que falta, cuando hay explicación; la nota; desde una terminal, quién aprueba).
  "components/fondos/RendirFondo.tsx": { estado: "aplicada", evidencia: ["components/fondos/RendirFondo.tsx"] },
  "components/fondos/RevisarRendicion.tsx": { estado: "aplicada", evidencia: ["components/fondos/RevisarRendicion.tsx"] },
  "components/ordenes-compra/AccionesOrden.tsx": { estado: "aplicada", evidencia: ["components/ordenes-compra/AccionesOrden.tsx"] },
  "components/ordenes-compra/ComprobantesDeOrden.tsx": { estado: "aplicada", evidencia: ["components/ordenes-compra/ComprobantesDeOrden.tsx"] },
  // ADR-0362 (fase 3): «Anular envío». Falta lo que `anular_envio` rechazaría: el motivo y, desde una terminal, quién lo anula.
  "components/ordenes-compra/AnularEnvioModal.tsx": { estado: "aplicada", evidencia: ["components/ordenes-compra/AnularEnvioModal.tsx"] },
  "components/ordenes-compra/GastoDelViaje.tsx": { estado: "aplicada", evidencia: ["components/ordenes-compra/GastoDelViaje.tsx"] },
  // ADR-0362 (fase 7): «Anular orden» de una orden de insumos. Falta lo que `anular_orden_insumo` rechazaría: el motivo (hasta 300 letras)
  // y, desde una terminal, quién la anula.
  // ADR-0362 (fase 4): la hoja de la prenda al recibir («Es nueva» y «+ talla o color»). Falta lo que `crear_producto_con_variantes` rechazaría
  // (nombre con una letra o un número, precio mayor que 0, tejido y patrón si la familia los pide) más lo que Nuevo producto exige (al menos
  // una talla si la categoría las tiene); al sumar, que haya algo nuevo que crear. Los colores son opcionales.
  "components/recepcion-envio/HojaPrenda.tsx": { estado: "aplicada", evidencia: ["components/recepcion-envio/HojaPrenda.tsx"] },
  // ADR-0362 (fase 4, decisión 48): «Recibir sin guía». Lo único que falta es quién recibe (lo mismo que apaga el botón).
  "components/recepcion-conteo/ObservacionesDeLinea.tsx": { estado: "aplicada", evidencia: ["components/recepcion-conteo/ObservacionesDeLinea.tsx"] },
  "components/recepcion-conteo/mesa/PieDeLlevar.tsx": { estado: "aplicada", evidencia: ["components/recepcion-conteo/mesa/PieDeLlevar.tsx"] },
  "components/recepcion-envio/DetalleEnvioPorRecibir.tsx": { estado: "aplicada", evidencia: ["components/recepcion-envio/DetalleEnvioPorRecibir.tsx"] },
  "components/recepcion-envio/RecibirSinGuia.tsx": { estado: "aplicada", evidencia: ["components/recepcion-envio/RecibirSinGuia.tsx"] },
  // «Contar sin decir cuál» (ADR-0781): lo que falta es qué son, de qué proveedor (si hay dos o más) y cuántas llegaron. No lleva `PieGuia`: su botón dice qué falta.
  "components/recepcion-conteo/mesa/SinDecirCual.tsx": { estado: "aplicada", evidencia: ["components/recepcion-conteo/mesa/SinDecirCual.tsx"] },
  // Ponerle su nombre a un modelo: el nombre es lo que falta; la descripción es opcional.
  "components/recepcion-conteo/EditarModelo.tsx": { estado: "aplicada", evidencia: ["components/recepcion-conteo/EditarModelo.tsx"] },
  "components/recepcion-conteo/YaExisteLaPrenda.tsx": { estado: "no-aplica", motivo: "Una pregunta con su buscador y dos salidas a la vista. La categoría viene puesta y corregirla es opcional: no hay nada que llenar en orden." },
  // «¿Quién va a contar?» al entrar a Contar desde una terminal: UN solo control (el combo del responsable, que se enciende solo y sale al elegir).
  "components/recepcion-conteo/ElegirQuienCuenta.tsx": { estado: "no-aplica", motivo: "Hoja de un solo control: el combo «Quién cuenta», que la hoja pide al entrar y se cierra sola al elegir; no hay campos ni pasos que guiar." },
  // ADR-0393: «Hacer ahora». Separar pide al menos una prenda y nunca más de lo que queda; las tallas y la prenda nueva son las hojas de
  // siempre (HojaTallas, HojaPrenda), con su guía.
  "components/recepcion-conteo/PapelesDeLaCompra.tsx": { estado: "no-aplica", motivo: "Sus hojas solo muestran los papeles y su foto en grande: nada que llenar. El único control de archivo es el botón «Subir foto» de un papel sin foto: un toque que abre la cámara o la galería, sin campos ni pasos." },
  // ADR-0781: el cierre es una hoja («¿La caja quedó vacía?») y sus preguntas llevan la guía adentro.
  "components/recepcion-conteo/CerrarElEnvio.tsx": { estado: "aplicada", evidencia: ["components/recepcion-conteo/CerrarElEnvio.tsx"] },
  "components/recepcion-conteo/mesa/ElegirEtiquetas.tsx": { estado: "no-aplica", motivo: "Casillas y cantidades que ya vienen marcadas todas: se quita lo que no se quiere imprimir y nada falta por llenar." },
  "components/recepcion-conteo/mesa/DistintoPor.tsx": { estado: "aplicada", evidencia: ["components/recepcion-conteo/mesa/DistintoPor.tsx"] },
  "components/recepcion-conteo/ConfirmarPrecios.tsx": { estado: "no-aplica", motivo: "La hoja de confirmación solo lista los precios que cambian (compra y venta) y pide confirmar: no tiene campos. Los campos de «Hacer ahora», que es quien la usa, ya traen su guía en su hoja." },
  "components/recepcion-conteo/HacerAhora.tsx": { estado: "aplicada", evidencia: ["components/recepcion-conteo/HacerAhora.tsx"] },
  // ADR-0393: las tallas y colores de una prenda separada: qué prenda es, cuántas de cada talla y color y, si llegaron dañadas, cuántas y
  // si tienen arreglo (lo que la base rechazaría al meterlas al stock).
  "components/recepcion-conteo/HojaTallas.tsx": { estado: "aplicada", evidencia: ["components/recepcion-conteo/HojaTallas.tsx"] },
  // ADR-0393 (maqueta A, decisión 8): «Describir ahora» las nuevas contadas sin crearlas: qué son (3 letras o más) y cuántas (de 1 a las
  // que quedan sin describir). No guarda en la base: va al borrador de la línea.
  "components/recepcion-conteo/DescribirNuevas.tsx": { estado: "aplicada", evidencia: ["components/recepcion-conteo/DescribirNuevas.tsx"] },
  // ADR-0393 (decisión 5): reabrir pide el motivo (3 letras o más) y quién lo reabre.
  "components/recepcion-conteo/ReabrirEnvio.tsx": { estado: "aplicada", evidencia: ["components/recepcion-conteo/ReabrirEnvio.tsx"] },
  // ADR-0605: cancelar la recepción de un envío sin aviso pide el motivo (3 letras o más) y quién lo cancela.
  "components/recepcion-envio/CerrarJuntos.tsx": { estado: "aplicada", evidencia: ["components/recepcion-envio/CerrarJuntos.tsx"] },
  "components/recepcion-conteo/CancelarRecepcion.tsx": { estado: "aplicada", evidencia: ["components/recepcion-conteo/CancelarRecepcion.tsx"] },
  "components/recepcion-conteo/CorregirProveedor.tsx": { estado: "aplicada", evidencia: ["components/recepcion-conteo/CorregirProveedor.tsx"] },
  // Felipe 2026-11-12: corregir la categoría y la marca de un modelo «por crear» mientras se cuenta. Falta lo que `corregir_linea_al_contar` rechazaría: la
  // categoría, la marca (una línea de la compra siempre lleva una) y, si cambió algo, quién lo corrige.
  "components/recepcion-conteo/CorregirCategoriaModelo.tsx": { estado: "aplicada", evidencia: ["components/recepcion-conteo/CorregirCategoriaModelo.tsx"] },
  "components/recepcion-conteo/LlevarAlStock.tsx": { estado: "aplicada", evidencia: ["components/recepcion-conteo/LlevarAlStock.tsx"] },
  // ADR-0362 (fase 5a): «Llegó la reposición» en la ficha del proveedor. Falta lo que `resolver_deuda_proveedor` rechazaría: cuántas (de 1 a lo
  // que debe; viene puesto todo, «sugerido» hasta que se toca, y con una sola no se pregunta), cómo llegó (la nota, obligatoria) y quién lo anota.
  "components/nos-debe/HojaReposicion.tsx": { estado: "aplicada", evidencia: ["components/nos-debe/HojaReposicion.tsx"] },
  "components/nos-debe/HojaSaldoAFavor.tsx": { estado: "aplicada", evidencia: ["components/nos-debe/HojaSaldoAFavor.tsx"] },
  // ADR-0362 fase 5b, actividad 5: «Depositó». Falta lo que `resolver_deuda_proveedor` rechazaría con la forma `deposito`: cuánto te depositó
  // (lo que quedó a favor, exacto), la fecha (ni futura ni antes de la recepción), cómo te lo devolvió y quién lo hace; la cantidad, la fecha,
  // el medio y la cuenta vienen puestos y son «sugeridos».
  "components/nos-debe/HojaDeposito.tsx": { estado: "aplicada", evidencia: ["components/nos-debe/HojaDeposito.tsx"] },
  // ADR-0362 fase 5b, actividad 3: «Llegó su nota de crédito».
  // ADR-0408 (actividad 3): las hojas de la Vitrina web. «Falta» es lo que `vitrina_guardar_modelo` y `vitrina_mostrar` rechazarían: quién
  // lo cambia. La descripción para la web es opcional, y no hay precio que llenar (es el de cada tienda, Felipe 2026-10-14).
  "components/vitrina/VitrinaModeloHoja.tsx": { estado: "aplicada", evidencia: ["components/vitrina/VitrinaModeloHoja.tsx"] },
  "components/vitrina/VitrinaLoteHoja.tsx": { estado: "aplicada", evidencia: ["components/vitrina/VitrinaLoteHoja.tsx"] },
  // ADR-0408 (actividad 11): las hojas de los looks. «Falta» es lo que `vitrina_guardar_look` y `vitrina_mostrar_look` rechazarían: el
  // nombre (hasta 60 letras), de 2 a 4 prendas, que cada una se vea en la web si el look se va a mostrar, y quién lo cambia. La frase es
  // opcional; «Mostrar en la web» y el lugar ya vienen elegidos.
  "components/vitrina/LookHoja.tsx": { estado: "aplicada", evidencia: ["components/vitrina/LookHoja.tsx"] },
  "components/vitrina/LookMostrarHoja.tsx": { estado: "aplicada", evidencia: ["components/vitrina/LookMostrarHoja.tsx"] },
  // ADR-0434 (actividad 1): las hojas de los recortes del probador. «Falta» es lo que `registrar_recorte` y `revisar_recorte` rechazarían:
  // quién lo hace. Lo demás lo hace el recortador.
  "components/vitrina/PrepararRecortesHoja.tsx": { estado: "aplicada", evidencia: ["components/vitrina/PrepararRecortesHoja.tsx"] },
  "components/vitrina/RevisarRecorteHoja.tsx": { estado: "aplicada", evidencia: ["components/vitrina/RevisarRecorteHoja.tsx"] },
  // ADR-0434 (actividad 3): el largo de una prenda y los largos típicos. «Falta» es lo que `vitrina_guardar_largo` y
  // `vitrina_guardar_largos_tipicos` rechazarían (de 5 a 250 cm) y, sin típico, el largo que deja a la prenda fuera del probador.
  "components/vitrina/ProbadorPrendaHoja.tsx": { estado: "aplicada", evidencia: ["components/vitrina/ProbadorPrendaHoja.tsx"] },
  "components/vitrina/LargosTipicosHoja.tsx": { estado: "aplicada", evidencia: ["components/vitrina/LargosTipicosHoja.tsx"] },
};
