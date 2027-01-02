/**
 * Cómo se leen los errores de ESCRITURA en las pantallas.
 *
 * EL HERMANO QUE FALTABA. `lib/resultado.ts` resolvió el lado de la lectura y dejó la regla
 * escrita: los mensajes se muestran "sin jerga de Postgres, que no le sirve de nada y la
 * asusta". Pero ese archivo solo cubre `select`. Del lado de la escritura, 29 llamadas en 17
 * componentes hacían `setError(error.message)` — o sea, le ponían delante a una Encargada, con
 * la clienta en el mostrador, un texto como:
 *
 *     new row for relation "stock" violates check constraint "stock_cantidad_no_negativa"
 *
 * Eso no le dice qué pasó ni qué hacer. Peor: enseña que el sistema es hostil, y quien recién
 * aprende no vuelve a probar nada por su cuenta.
 *
 * LO QUE ESTE ARCHIVO NO HACE, Y ES DELIBERADO. No re-traduce lo que ya está bien dicho. Las
 * RPC del repo levantan sus errores en castellano de CAYLA —"Esta caja ya está cerrada — no se
 * pueden registrar más ventas ahí", "No tienes permiso para vender en esa caja"— y Postgres los
 * devuelve con `code = 'P0001'`. Esos pasan tal cual: reescribirlos sería alejar el mensaje de
 * la regla de negocio que lo produjo, y dejaría dos textos que se pueden desincronizar.
 *
 * Lo que sí traduce es lo que Postgres escribe por su cuenta: violaciones de `check`, de índice
 * único, de RLS y de llave foránea. Son las redes de seguridad del esquema (principio 2), y
 * cuando saltan siempre hay una frase humana equivalente — porque sabemos exactamente qué
 * estado imposible estaban impidiendo.
 *
 * LO QUE NO RECONOCE, NO SE LO TRAGA. Cae a un mensaje honesto con el texto original detrás de
 * "Código:", igual que `app/(app)/error.tsx` hace con `error.digest`. Un error escondido es
 * peor que uno feo: si mañana aparece una huella nueva, queremos verla para agregarla acá.
 *
 * Generaliza el caso suelto que ya existía en `RecibirLoteForm.tsx` (el de
 * `productos_sku_padre_key`), incluida su mejor idea: el mensaje no solo dice qué falló, dice
 * A DÓNDE IR EN VEZ DE.
 */

import { esLecturaOcupada, FRASE_LECTURA_OCUPADA } from "./lectura-ocupada";
import { mensajeErrorResponsable } from "./responsable-reglas";
import { montosSinCorte } from "./montos-sin-corte";

/** La forma del error de supabase-js, sin acoplarnos a su tipo. */
export type ErrorEscritura = {
  message: string;
  code?: string | null;
  details?: string | null;
  hint?: string | null;
} | null;

/**
 * Huellas técnicas conocidas → frase accionable.
 *
 * La marca es el nombre real de la restricción en `supabase/migrations/*.sql`, no una palabra
 * suelta del mensaje: los nombres los elegimos nosotros y no cambian con la versión de Postgres.
 *
 * Desde 2026-09-14 también valen para los `raise exception` de las RPC que necesitan meter un
 * DATO en la frase (qué prenda, qué código, qué tope): la RPC levanta el nombre estable como
 * mensaje y pone el dato en `detail`; acá `frase` puede ser una función que lo recibe.
 */
type Huella = { marca: string; frase: string | ((detalle: string) => string) };

const HUELLAS: Huella[] = [
  // «Una tela con sus colores»: tras el script de deshacer (o antes de pegar 20261028203000) las funciones de telas ya no son de `authenticated`: no es que se cerrara la sesión.
  { marca: "permission denied for function crear_material", frase: "Crear telas está desactivado por ahora. No se guardó nada." },
  { marca: "permission denied for function agregar_colores_a_material", frase: "Sumar colores a una tela está desactivado por ahora. No se guardó nada." },
  { marca: "permission denied for function editar_material", frase: "Editar telas está desactivado por ahora. No se guardó nada." },
  // «Una tela con sus colores» (ADR-0554, revisión del 28-oct): las restricciones que la base deja sin mensaje propio. La pantalla frena casi todo antes; esto es el respaldo (y lo que ve la web vieja).
  { marca: "insumos_tela_en_metros", frase: "Una tela se lleva en metros: el kilo y el rollo se declaran al crear la tela, en «+ Nueva tela»." },
  { marca: "insumos_codigo_clave_unico", frase: "Ya hay un insumo con ese código (aunque cambien las mayúsculas, las tildes o los espacios). Elige otro código." },
  { marca: "materiales_nombre_tipo_medida_unico", frase: "Ya existe una ficha con ese nombre y esa medida (quizá otra persona la creó hace un momento). Actualiza la pantalla y agrégale los colores a esa." },
  { marca: "insumos_material_color_unico", frase: "Ese color ya está en la tela (quizá otra persona lo agregó hace un momento). Actualiza la pantalla." },
  { marca: "materiales_medidas_plausibles", frase: "El ancho va en centímetros, entre 20 y 400 (por ejemplo 160, no 1.60), y el gramaje en gramos por metro cuadrado, entre 30 y 1500." },
  // Montos de Ventas y Caja (/chaos 2026-10-13, 20261013204000): el respaldo de la tabla cuando una pantalla no lo frenó antes.
  { marca: "recibido_con_tope", frase: "El vuelto pasa de S/\u00a0500: revisa con cuánto paga el cliente y vuelve a intentar." },
  { marca: "_montos_finitos", frase: "Uno de los montos no es un número válido. Revísalo y vuelve a intentar." },
  // Nombres con tope en Catálogo (/chaos 2026-10-14, 20261014182000): la pantalla ya corta antes; esto es el respaldo.
  // Precio y costo de una prenda hasta S/ 5 000 (20261015152000, ADR-0415): la pantalla corta antes; esto es el respaldo.
  { marca: "_precio_con_tope", frase: "Un precio o un costo pasa de S/\u00a05000: revisa que no falte el punto (59.90, no 5990)." },
  { marca: "_textos_con_tope", frase: "Un nombre o una descripción es demasiado largo. Acórtalo y vuelve a intentar." },
  // Montos con tope en Finanzas (/chaos 2026-10-14, 20261015002000, ADR-0412): un gasto o un movimiento de dinero, hasta un millón de soles.
  { marca: "_monto_con_tope", frase: "El monto pasa de S/\u00a01 000 000: revisa que no sobre un cero y vuelve a intentar." },
  // Gasto que cierra un fijo (20260925000000, revisión del 22-oct): `registrar_gasto` levanta «Ese gasto fijo ya tiene su gasto de este mes.» con 23505
  // ante CUALQUIER choque único cuando el gasto lleva un fijo, también un comprobante repetido. La frase no afirma cuál de los dos fue.
  { marca: "ya tiene su gasto de este mes", frase: "No se registró: ese gasto fijo ya tiene su gasto de este mes (quizá otra persona lo registró hace un momento) o ese comprobante ya estaba registrado. Mira «Fijos del mes» antes de volver a intentar." },
  // Costo atípico (20260930120000 y siguientes): un costo por prenda fuera de lo normal (sin costo, mayor que el precio,
  // más del doble o menos de dos tercios del vigente) no entra al costo de la prenda sin que un líder lo confirme.
  // ORDEN: `costo_atipico_sin_lider` va ANTES que `costo_atipico`, porque la búsqueda es por «contiene» y la segunda marca
  // está dentro de la primera. Sin cifras a propósito: quien recibe este aviso no ve montos.
  {
    marca: "costo_atipico_sin_lider",
    frase: "El costo de esta operación está fuera de lo normal y solo un líder puede confirmarlo. Avísale a un líder: debe revisar el costo y hacer esta operación.",
  },
  // Lo que ve el líder si su pantalla no armó la confirmación (una pantalla vieja): el dato exacto se pide en la pantalla nueva.
  {
    marca: "costo_atipico",
    frase: "El costo por prenda está fuera de lo normal. Revisa los montos y las cantidades, y vuelve a intentar.",
  },
  // Prendas sin registrar (ADR-0179): 20260923161700 y 20260923162300.
  {
    marca: "prenda_sin_registrar_incompleta",
    frase: "A la prenda sin registrar le falta un dato (descripción, categoría, talla, color o precio). Quítala del ticket y vuelve a agregarla.",
  },
  {
    marca: "prenda_sin_regularizar",
    frase: "Esta prenda se vendió sin registrar y almacén todavía no la regulariza. Pide que la regularicen en Existencias ▸ Ventas sin registrar y vuelve a intentarlo.",
  },
  {
    marca: "prenda_ya_regularizada",
    frase: "Esta prenda ya se regularizó (o su venta se anuló). Recarga la página para ver cómo quedó.",
  },
  // Cierre de la cola de arranque (ADR-0334): 20261005100100.
  {
    marca: "prenda_cerrada_sin_prenda",
    frase: "Esta venta se cerró sin identificar la prenda, así que todavía no se puede cambiar ni devolver. Pide que la reabran en Existencias ▸ Ventas sin registrar y vuelve a intentarlo.",
  },
  // ADR-0534 (20261027164000): cerrar, reabrir y las sugerencias de la cola ya no son solo del líder; las hace quien ve Existencias.
  { marca: "cola_sin_modulo", frase: "Esto se hace desde Existencias: pide que le den ese módulo a tu rol." },
  { marca: "cola_sin_persona", frase: "No se sabe quién cierra la cola. Entra con tu cuenta y vuelve a intentarlo." },
  { marca: "cola_sin_permiso_sede", frase: "No tienes permiso para cerrar la cola de esa tienda." },
  { marca: "cola_motivo_invalido", frase: "Elige por qué se cierran sin identificar la prenda." },
  { marca: "reabrir_motivo_invalido", frase: "Elige por qué se reabre la venta." },
  { marca: "cola_pares_invalidos", frase: "Una de las ventas ya no calza con la prenda sugerida, o no elegiste ninguna. Cierra esta hoja, ábrela otra vez y vuelve a revisar." },
  { marca: "prenda_no_cerrada", frase: "Esa venta ya no está cerrada sin prenda (alguien la reabrió, la regularizó o se anuló). Recarga la página para ver cómo quedó." },
  { marca: "cola_corte_invalido", frase: "No se pudo fijar hasta qué venta se cierra. Recarga la página y vuelve a intentarlo." },
  { marca: "cola_sin_plazo", frase: "Esta tienda no tiene plazo abierto para cerrar su cola de ventas sin registrar." },
  { marca: "cola_plazo_vencido", frase: "El plazo para cerrar la cola de esta tienda ya venció." },
  // ADR-0334 act. 2026-10-14 (A6), en main desde 20261027174000: cerrar en bloque pide un cuadre del piso posterior a la última venta.
  {
    marca: "cola_sin_cuadre",
    frase: "Primero cuadra el piso de esta tienda (Existencias ▸ Cuadrar el piso) después de la última venta sin registrar: cerrar sin contar entierra las prendas que sí están en el sistema.",
  },
  {
    marca: "cola_vacia",
    frase: "Ya no hay ventas sin registrar pendientes hasta ese momento: otra persona las regularizó o las cerró. Recarga la página para ver cómo quedó.",
  },
  {
    // 20261026224000 (Felipe 2026-10-26): llega con 42501 y este hint. Una terminal no cambia el precio de la prenda, que vale en
    // todas las tiendas; la ficha ya no se lo ofrece, así que esto solo sale si una pantalla vieja o dos pestañas lo intentan.
    marca: "terminal_precio_de_la_prenda",
    frase: "Desde una terminal el precio se cambia solo en su tienda: usa «Precio en tu tienda» en la ficha de la prenda. No se guardó nada.",
  },
  {
    // Desde 20261004204000 «Perdió la etiqueta» descuenta solo de lo DISPONIBLE (como las cifras de la mesa): las apartadas y las
    // de Cuarentena no se descuentan, aunque la tienda las tenga.
    marca: "prenda_sin_stock_para_descontar",
    frase:
      "Esa prenda no tiene unidades libres en esta tienda (las apartadas y las de Cuarentena no cuentan). Si llegó en un lote que se contó sin ella, elige «Llegó nueva».",
  },
  {
    // Toda RPC que llama la web tiene EXECUTE para `authenticated`; si Postgres dice «permission denied for
    // function», la petición llegó como `anon`: el navegador perdió la sesión (típico: alguien salió con la misma
    // cuenta en otro equipo y la cerró en todos). Pasó el 2026-09-22 en el Punto de Venta. Postgres rechaza antes
    // de ejecutar, así que no se guardó nada.
    marca: "permission denied for function",
    frase: "Tu sesión se cerró (quizá alguien salió con esta cuenta en otro equipo). No se guardó nada: recarga la página, vuelve a entrar e inténtalo de nuevo.",
  },
  {
    // 20260922100000_colaboradores_endurecimiento.sql — un Colaborador siempre queda fijo a una ubicación.
    // `agregar_colaborador` ya lo valida antes; esto es la red si otro camino inserta sin ubicación.
    marca: "colaboradores_colaborador_con_ubicacion",
    frase: "Un colaborador tiene que quedar fijo a una ubicación. Elige cuál y vuelve a intentar.",
  },
  {
    // 20260918230000_producto_nombre_una_sola_forma.sql — «rechazado» es terminal. `catalogo_actualizar_producto` avisa
    // antes con su propia frase; esto es la red si otro camino intenta reactivar una prenda rechazada.
    marca: "productos_rechazado_descontinuado_check",
    frase: "Esta prenda se rechazó al revisar un alta al vuelo y no se puede reactivar. Créala de nuevo con Nuevo producto.",
  },
  {
    // 20260918231000_marcas_y_proveedor_en_productos.sql — dos marcas no pueden compartir nombre (ni con otra
    // forma: «adidas» / «Adidas»). Aparece al RENOMBRAR una marca; al crear, `crear_marca` reutiliza la que ya existe.
    marca: "marcas_nombre_unico",
    frase: "Ya existe una marca con ese nombre (sin importar tildes o mayúsculas). Si es la misma, agrégale el proveedor en vez de crearla otra vez.",
  },
  {
    // Misma migración — la llave compuesta: un producto solo puede citar una pareja marca↔proveedor registrada.
    // Las RPC de alta y edición avisan antes con su propia frase; esto es la red si algún camino se salta el aviso.
    marca: "productos_marca_proveedor_fk",
    frase: "Ese proveedor no trae esa marca. Agrégalo a la marca en Catálogo → Marcas y vuelve a intentar.",
  },
  {
    // 20260918230000_producto_nombre_una_sola_forma.sql — un nombre, un producto. Las RPC de alta
    // avisan antes con su propia frase; esto es la red si alguna se salta el aviso.
    // 20261002120000 (ADR-0294): pasó a ser único POR MARCA (`productos_marca_referencia_clave_unica`); el nombre viejo queda por si
    // una base todavía no recibió esa migración.
    marca: "productos_marca_referencia_clave_unica",
    frase: "Ya existe un producto con ese nombre en esa marca (sin importar tildes, mayúsculas o puntos). Búscalo en Productos en vez de crearlo otra vez.",
  },
  {
    marca: "productos_referencia_clave_unica",
    frase: "Ya existe un producto con ese nombre (sin importar tildes, mayúsculas o puntos). Búscalo en Productos en vez de crearlo otra vez.",
  },
  {
    // Índice único de variantes: una talla y un color van una sola vez por producto. En el censo
    // aparece cuando el código de barras escaneado es nuevo pero la talla+color ya existía.
    marca: "variantes_producto_talla_color_unico",
    frase: "Ese producto ya tiene esa talla y ese color. Búscalo en el catálogo: el código que escaneaste puede ser un duplicado de la etiqueta.",
  },
  // Las fechas de una factura de compra (/chaos de Compras 2026-10-15, 20261015170000, ADR-0421): la pantalla ya lo frena.
  { marca: "compras_vence_despues_de_emitir", frase: "El vencimiento no puede ser anterior a la emisión: revisa las fechas del documento." },
  // La ficha de un cliente (/chaos 2026-10-15, 20261015154000, ADR-0416): la pantalla ya lo frena; esto es el respaldo.
  { marca: "clientas_con_algun_dato", frase: "La ficha necesita al menos el documento, el nombre o el celular." },
  { marca: "clientas_cumple_fecha_real", frase: "Ese cumpleaños no existe: revisa el día y el mes." },
  {
    // Un documento, una clienta: `clientas_dni_unico` (20260922140000) pasó a `clientas_documento_unico`, por tipo y
    // número, en 20260930160000 (ADR-0288 D-2). `registrar_clienta` hace upsert por documento y `editar_clienta` lo
    // avisa con su propio hint (`documento_de_otra_ficha`); esto es la red si algún camino inserta directo.
    marca: "clientas_documento_unico",
    frase: "Ya hay un cliente con ese documento. Búscalo arriba en vez de crearlo de nuevo.",
  },
  {
    // 20260914215059_candado_precio_venta.sql — `registrar_venta` compara cada precio con
    // `variantes.precio`: la caja ya no edita precios, y la base deja de confiar en el
    // navegador. El detalle es «referencia (sku)».
    marca: "venta_precio_cambiado",
    frase: (prenda) => `El precio de ${prenda} cambió: quítala del ticket y vuelve a agregarla.`,
  },
  {
    // 20261114011000 y 20261114032000 (ADR-0655) — la caja o Apartar mandaron otra parte de una oferta de grupo (3x2, N por S/, la N.ª al
    // X %) que la de la regla: la oferta cambió o terminó mientras la pantalla estaba abierta. El detalle es «referencia (sku)».
    marca: "venta_grupo_omitido",
    frase: (prenda) => `La oferta de grupo de ${prenda} cambió mientras cobrabas: vuelve a abrir el cobro para ver el precio de ahora.`,
  },
  {
    marca: "venta_grupo_no_coincide",
    frase: (prenda) => `La oferta de grupo de ${prenda} ya no da lo que dice el ticket: vuelve a abrir el cobro para ver el precio de ahora.`,
  },
  {
    // 20261114155000 (ADR-0655, decisión 2 de Felipe) — la caja mandó la parte de un 3x2 y la rebaja de la misma prenda: nunca las dos. Pasa
    // con una pantalla vieja (antes de la regla). El detalle es «referencia (sku)».
    marca: "venta_dos_ofertas",
    frase: (prenda) => `${prenda} va con su oferta de grupo en vez de su rebaja: vuelve a abrir el cobro para ver el precio de ahora.`,
  },
  {
    // El candado de venta_items: el descuento de una línea no pasa su precio. Con una oferta de grupo pasa si el descuento a mano más la
    // parte del grupo superan el precio (casuística 2026-11-16); «Quedaría en» ya lo frena, esto es la red.
    marca: "venta_items_descuento_no_supera_precio",
    frase: "Una prenda quedaría bajo S/ 0: su descuento a mano más su parte de la oferta pasan su precio. Baja el descuento de esa prenda.",
  },
  {
    marca: "separacion_grupo_no_coincide",
    frase: (prenda) => `La oferta de grupo de ${prenda} cambió mientras apartabas: la pantalla ya trae el precio de ahora. Revisa el total y vuelve a confirmar.`,
  },
  {
    // 20261012190000_precio_cero_solo_empaque.sql (ADR-0384) — una prenda de mercadería con precio 0 en el catálogo no se vende
    // (solo la bolsa de obsequio, de Empaque, va en S/ 0). La caja ya no la deja entrar al ticket; esto es la red si llega igual
    // (una venta sin conexión, una pantalla vieja). El detalle es «referencia (sku)».
    marca: "venta_sin_precio",
    frase: (prenda) => `${prenda} no tiene precio en el catálogo: quítala del ticket y pide que le pongan precio en su ficha antes de venderla.`,
  },
  {
    // 20260917100700_movimientos_respetan_restriccion_sede.sql — una etiqueta con
    // `sedes_permitidas` (ADR-0095) restringe en qué sede se puede VENDER una variante. El
    // detalle es «referencia (sku)», mismo formato que venta_precio_cambiado.
    marca: "venta_variante_restringida_a_otra_sede",
    frase: (prenda) => `${prenda} está restringida a otra sede — no se puede vender desde acá.`,
  },
  {
    // Misma migración — el mismo candado, del lado de Traslados: no se puede sacar de una
    // sede una variante que una etiqueta restringe a otra.
    marca: "traslado_variante_restringida_a_otra_sede",
    frase: (prenda) => `${prenda} está restringida a otra sede — no se puede trasladar desde acá.`,
  },
  {
    // 20260916150000_traslados_dos_fases.sql — `unique (transferencia_id, variante_id)`: una prenda va una sola vez por
    // traslado. «Nuevo traslado» ya no deja elegirla en dos líneas y suma las repetidas antes de enviar
    // (`lib/traslado-lineas-reglas.ts`); esto es la red si otro camino llama a `iniciar_traslado` con la misma dos veces.
    marca: "transferencia_items_transferencia_id_variante_id_key",
    frase: "Esa prenda ya está en otra línea del traslado. Deja una sola línea por prenda y suma sus cantidades.",
  },
  {
    // 20261128165000_compras_comprobante_unico_por_clave.sql (auditoría 2026-11-28, N.º 10 y 31) — un comprobante vigente es
    // uno solo por proveedor, tipo, serie y número sin ceros a la izquierda (F001-5 y F001-0005 son el mismo). Compra rápida y
    // el escritorio lo frenan antes con su propio mensaje; esto es la red de Gastos y Activos, que comparan el texto tal cual.
    marca: "compras_comprobante_clave_vigente_unico",
    frase: "Ese comprobante ya está registrado para este proveedor (con o sin ceros a la izquierda es el mismo). Búscalo antes de anotarlo otra vez.",
  },
  {
    // Misma migración — el mismo candado sobre los papeles de «Mis compras» que esperan pasar al libro.
    marca: "compra_papeles_comprobante_unico",
    frase: "Ese comprobante ya está anotado en otra compra de este proveedor (con o sin ceros a la izquierda es el mismo). Búscalo antes de anotarlo otra vez.",
  },
  {
    // 20260914220804_nota_en_ventas.sql — la nota del ticket tiene tope; la pantalla ya
    // corta en 200, esto es por si llega por otro camino.
    marca: "ventas_nota_corta",
    frase: "La nota es muy larga: hasta 200 caracteres. Acórtala y vuelve a cobrar.",
  },
  {
    // 20260915140000_descuento_motivo_y_escalonado.sql — cualquier descuento > 0 pide un
    // motivo de la lista (R-45). El detalle es «referencia (sku)».
    marca: "venta_descuento_requiere_motivo",
    frase: (prenda) => `Elige por qué se aplica el descuento en ${prenda} antes de cobrar.`,
  },
  {
    // Misma migración — el motivo "Otro" pide un texto que lo explique.
    marca: "venta_descuento_otro_sin_detalle",
    frase: (prenda) => `Cuenta en una línea por qué es "Otro" el motivo del descuento en ${prenda}.`,
  },
  {
    // Misma migración — candado universal de R-45: nunca por debajo del costo, sin
    // importar quién descuente. No revela el número — el candado tampoco lo hace.
    marca: "venta_descuento_bajo_costo",
    frase: (prenda) => `Ese descuento en ${prenda} deja el precio por debajo de lo que cuesta. Bájalo un poco.`,
  },
  {
    // Pasado el 15 % (Felipe, 2026-09-25; antes 20-35 % de un Líder, R-45): pide un argumento escrito.
    marca: "venta_descuento_requiere_argumento",
    frase: (prenda) => `El descuento en ${prenda} pasa el 15 %: escribe el argumento antes de cobrar.`,
  },
  {
    // Misma migración — más de 35 % nadie, ni un Líder (decisión de Felipe, 2026-09-15):
    // la base no puede distinguirlo de cualquier otra de las 9 personas registradas.
    marca: "venta_descuento_supera_autorizacion",
    frase: (prenda) => `El descuento en ${prenda} pasa el 35 % — nadie puede aplicarlo así. Bájalo.`,
  },
  {
    // 20260918170000_venta_aplica_descuento_de_campana.sql — la prenda tiene una campaña
    // vigente y la caja mandó menos descuento (ticket armado antes de que empezara, o
    // campañas que no cargaron). Recargar trae las campañas de hoy. El detalle es
    // «referencia (sku)».
    marca: "venta_campana_omitida",
    frase: (prenda) => `${prenda} tiene una campaña vigente y el ticket no la aplicó. Recarga la pantalla de Vender y vuelve a armar el ticket.`,
  },
  {
    // Misma migración — la etiqueta de campaña ya no alcanza a la prenda (o terminó hace
    // más de 3 días, o no está aprobada).
    marca: "venta_campana_no_vigente",
    frase: (prenda) => `La campaña de ${prenda} ya no está vigente. Recarga la pantalla de Vender y vuelve a armar el ticket.`,
  },
  {
    // Misma migración — el monto no es el % de la etiqueta: la campaña cambió de % entre
    // que se armó el ticket y se cobró.
    marca: "venta_campana_monto_no_coincide",
    frase: (prenda) => `El descuento de campaña de ${prenda} cambió. Recarga la pantalla de Vender y vuelve a armar el ticket.`,
  },
  {
    marca: "venta_campana_sin_etiqueta",
    frase: (prenda) => `El descuento de campaña de ${prenda} llegó incompleto. Recarga la pantalla de Vender y vuelve a armar el ticket.`,
  },
  {
    // Misma migración — un descuento a mano menor o igual que la campaña no vale: un solo
    // descuento por prenda, el mayor.
    marca: "venta_descuento_no_supera_campana",
    frase: (prenda) => `${prenda} ya tiene una campaña con igual o más descuento. Quita el descuento manual o aplica uno mayor.`,
  },
  {
    // 0010_stock_concurrencia.sql:14 — la red que impide dejar el stock en negativo.
    marca: "stock_cantidad_no_negativa",
    frase:
      "No hay suficiente stock para eso. Revisa la cantidad, o mira en Inventario si la prenda está en el almacén y todavía no bajó a piso.",
  },
  {
    // 0045_ajuste_con_signo.sql:97 — la misma red, sobre el almacén interno de la sede.
    // Los dos nombres no se solapan (`stock_almacen_…` no contiene a `stock_…` de forma
    // contigua), así que el orden entre ambas no decide nada. Va primera igual, porque la
    // regla de esta lista es que gana la PRIMERA que coincide y conviene que lo específico
    // quede delante de lo general el día que alguien renombre una.
    marca: "stock_almacen_cantidad_no_negativa",
    frase:
      "No hay tanto en el almacén de esta sede. Revisa la cantidad — puede que parte ya esté abajo, en el piso de venta.",
  },
  {
    // 0045_ajuste_con_signo.sql:106 — solo el ajuste lleva signo; un movimiento de cero
    // no significa nada.
    marca: "movimientos_cantidad_coherente",
    frase:
      "Esa cantidad no sirve: tiene que ser mayor que cero. Solo un ajuste de inventario puede ir en negativo, y es para cuando cuentas MENOS de lo que dice el sistema.",
  },
  {
    // 0002_esquema.sql — dos variantes no pueden compartir SKU.
    marca: "variantes_sku_key",
    frase: 'Ya existe una variante con ese SKU — revisa el catálogo en vez de crear uno nuevo.',
  },
  {
    // 20260929045000_corregir_siempre_color_y_talla_de_variantes.sql (ADR-0263) — vuelve el candado de identidad con
    // `nulls not distinct`: una talla y un color van una sola vez por prenda, y «Sin color» cuenta como un color. La talla
    // ya no se compara por texto (es de la lista cerrada, `talla_id`). Las funciones avisan antes con su frase y el código
    // de la que ya existe (D-138); esto es la red si algún camino se salta el aviso.
    marca: "variantes_identidad_unica",
    frase:
      // El censo (alta al vuelo) cae aquí cuando el código escaneado es nuevo pero la talla+color ya existía: la frase de
      // `variantes_producto_talla_color_unico` (que se borró) lo decía; esta lo sigue diciendo.
      "Esta prenda ya tiene una variante con esa talla y ese color («Sin color» cuenta como un color). Si está desactivada, reactívala en vez de crear otra; si escaneaste un código nuevo, puede ser otra etiqueta de la misma prenda: búscala en el catálogo.",
  },
  {
    // 20260912235500_vocabulario_cerrado.sql — el código impreso es único.
    marca: "variantes_codigo_unico",
    frase: "Ya existe una prenda con ese código (modelo, color y talla). Revisa el catálogo en vez de crearla de nuevo.",
  },
  {
    // 0008_caja_y_pagos.sql — una sola caja abierta por ubicación.
    marca: "cajas_ubicacion_abierta_unica",
    frase: "Esta ubicación ya tiene una caja abierta. Ciérrala antes de abrir otra.",
  },
  {
    // 0010_facturacion.sql — el correlativo no se repite jamás.
    // Texto de 2026-09-30 (caso «boleta sin DNI con Yape», pasada ciega): el anterior mandaba a «Facturación» (ya no existe: hoy se llama
    // Comprobantes y el comprobante se emite DENTRO de la venta) y no decía si lo que se intentaba guardar se guardó. No se guardó: la
    // venta y su comprobante son una sola transacción, así que un número repetido la deshace entera.
    marca: "comprobantes_tipo_serie_numero",
    frase:
      "No se pudo emitir el comprobante: ese número ya estaba usado, y lo que intentabas guardar NO se guardó. Avisa a tu líder de equipo para que revise las series en Ventas ▸ Comprobantes ▸ Series.",
  },
  {
    // 20260914160000_igv_solo_en_factura.sql — boleta y nota de venta no discriminan IGV.
    marca: "compras_igv_solo_factura",
    frase:
      "Una boleta o una nota de venta no lleva IGV aparte: el precio del documento ya es el costo. Pon el IGV en 0 o cambia el tipo a factura.",
  },
  {
    // 20260914150000_proveedores_administrables.sql — dos proveedores no pueden compartir RUC.
    marca: "proveedores_ruc_unico",
    frase: "Ese RUC ya está registrado en otro proveedor. Búscalo en Compras → Proveedores en vez de crear uno nuevo.",
  },
  {
    // 20260914150000_proveedores_administrables.sql — ni el mismo nombre con distinta forma.
    marca: "proveedores_nombre_clave_unica",
    frase: "Ya existe un proveedor con ese nombre (aunque esté escrito distinto). Búscalo en Compras → Proveedores.",
  },
  {
    // 20260922160000_cotizaciones_maquila.sql — insertar/editar una cotización es solo de
    // líder; no tiene que ver con la ubicación (por eso va ANTES del genérico de abajo, que sí
    // habla de ubicación y sería engañoso acá).
    marca: 'row-level security policy for table "cotizaciones_maquila"',
    frase: "Solo un líder de equipo puede cargar o corregir una cotización de maquila.",
  },
  {
    // 20260922160000_cotizaciones_maquila.sql — check (vigente_hasta >= fecha_cotizacion).
    marca: "cotizaciones_maquila_vigencia_coherente",
    frase: "La vigencia no puede terminar antes de la fecha de la cotización. Revisa las dos fechas.",
  },
  {
    // 20260922160000_cotizaciones_maquila.sql — check (precio_maquila >= 0), sin nombre propio:
    // Postgres la nombra <tabla>_<columna>_check.
    marca: "cotizaciones_maquila_precio_maquila_check",
    frase: "El precio de maquila no puede ser negativo. Corrígelo y vuelve a intentar.",
  },
  {
    // RLS: la política rechazó la fila. Pasa cuando se opera sobre una ubicación que no es la tuya.
    marca: "row-level security",
    frase:
      "No tienes permiso para hacer eso en esta ubicación. Si estás cubriendo otra tienda, pídeselo a un Líder.",
  },
  {
    // 20260918010000_familias_tabla_propia.sql — antes de esta huella, un FK
    // roto acá caía en el genérico de abajo ("recarga la pantalla"), que no
    // dice qué elegir. Tiene que ir ANTES del genérico: el mensaje de
    // Postgres para un FK siempre incluye también "violates foreign key
    // constraint", y HUELLAS.find() se queda con la primera que calce.
    marca: "categorias_familia_fk",
    frase: "Esa familia ya no existe o fue desactivada. Recarga la lista y elige otra.",
  },
  // 20260928100000_temporadas_como_atributo.sql (ADR-0246) — la temporada es una clave de la lista cerrada, no texto:
  // la llave foránea rechaza «Verano 26» en el producto, la categoría o el color. Antes del genérico, por lo mismo que
  // la de familias. La del color no tiene nombre propio en la migración (`references` en línea): Postgres la llama
  // `producto_color_temporadas_temporada_fkey`, y la marca de abajo la contiene.
  ...["productos_temporada_fk", "categorias_temporada_fk", "producto_color_temporadas_temporada_fk"].map((marca) => ({
    marca,
    frase: "Esa temporada no está en la lista. Elige una del desplegable.",
  })),
  {
    // Misma migración: las dos redes del calendario que Postgres escribe por su cuenta (sin `hint`). El check guarda la
    // holgura en días; la frase no repite el número para no quedar vieja si la base lo cambia.
    marca: "temporada_fechas_cerca_de_su_estacion",
    frase:
      "Esa fecha queda demasiado lejos del inicio normal de su estación (el 21 de marzo, junio, setiembre o diciembre). Acércala y vuelve a guardar.",
  },
  {
    marca: "temporada_fechas_inicio_unico",
    frase: "Otra estación ya empieza en ese mismo instante. Elige otra hora.",
  },
  {
    marca: "violates foreign key constraint",
    frase:
      "Falta un dato al que esto se engancha (una prenda, una ubicación o un proveedor que ya no existe). Recarga la pantalla y vuelve a intentar.",
  },
  {
    // El token venció mientras el modal estaba abierto.
    marca: "JWT expired",
    frase: "Tu sesión venció. Vuelve a entrar y repite la operación — no se guardó nada.",
  },
  {
    // 0002_esquema.sql:58 — `check (costo >= 0)` sin nombre propio, Postgres
    // la nombra `variantes_costo_check`. `fijarCosto` (lib/llegada-reglas.ts) ya recorta un
    // costo negativo en el campo, esto es la red de seguridad si llega igual.
    marca: "variantes_costo_check",
    frase: "El costo no puede ser negativo. Corrígelo y vuelve a intentar.",
  },
  {
    // 20260912235500_vocabulario_cerrado.sql — el código son 3 mayúsculas y
    // es la clave primaria de retail.colores.
    marca: "colores_pkey",
    frase: "Ese código de 3 letras ya lo usa otro color. Prueba con otro.",
  },
  {
    // 20260912235500_vocabulario_cerrado.sql — el candado real: "Azul
    // marino" y "azul marino" son el mismo color para fn_clave_texto,
    // aunque el texto no calce byte a byte.
    marca: "colores_clave_unica",
    frase:
      "Ya existe un color muy parecido en el vocabulario (mayúsculas, tildes o espacios de más no cuentan como distinto). Revisa la lista antes de crear uno nuevo.",
  },
  {
    // 20261113234000_insignias_sin_descuento.sql (ADR-0655, Felipe 2026-11-13): una insignia describe la prenda y nunca baja su precio.
    marca: "etiquetas_descuento_solo_campana",
    frase: "Una insignia no baja el precio. Para un descuento, arma una campaña en Catálogo ▸ Campañas y ofertas.",
  },
  {
    // 20260917100200_etiquetas_catalogo.sql — «Nueva colección» y «nueva coleccion» son la misma etiqueta para
    // fn_clave_texto. El índice cuenta TAMBIÉN las pendientes, las rechazadas y las desactivadas: puede saltar aunque la
    // lista de la pantalla (solo aprobadas y activas) no muestre ninguna igual — por eso la frase lo dice.
    marca: "etiquetas_clave_unica",
    frase:
      // Insignias y campañas son la misma tabla (ADR-0473): el nombre no se repite entre los dos.
      "Ya existe una insignia o una campaña con ese nombre (aunque esté escrita distinto, pendiente de aprobar o desactivada). Búscala en Catálogo ▸ Insignias en vez de crearla otra vez.",
  },
  {
    // 20260915160000_categorias_editar_desactivar.sql — el candado real:
    // "Blusas" y "BLUSAS"/"blusas" son la misma categoría para
    // fn_clave_texto, aunque el texto no calce byte a byte. Reemplaza al
    // viejo `categorias_nombre_key` (unique plano, case/accent-sensitive),
    // que esa misma migración eliminó.
    marca: "categorias_nombre_clave_unica",
    frase: "Ya existe una categoría con ese nombre (aunque esté escrito distinto) — en cualquier familia.",
  },
  {
    // 20260912235500_vocabulario_cerrado.sql — el prefijo son exactamente 3 mayúsculas.
    marca: "categorias_prefijo_formato",
    frase: "El prefijo tiene que ser exactamente 3 letras mayúsculas (ej. BLU).",
  },
  {
    // 20260912235500_vocabulario_cerrado.sql — dos categorías no pueden
    // compartir prefijo, o el código de la prenda dejaría de ser único.
    marca: "categorias_prefijo_unico",
    frase: "Ese prefijo ya lo usa otra categoría. Prueba con otras 3 letras.",
  },
  {
    // 20260918010000_familias_tabla_propia.sql — mismo candado que
    // colores_clave_unica: "Belleza" y "belleza " son la misma familia para
    // fn_clave_texto, aunque el texto no calce byte a byte.
    marca: "familias_nombre_unico",
    frase: "Ya existe una familia muy parecida (mayúsculas, tildes o espacios de más no cuentan como distinto).",
  },
  {
    // 20261012201000_cambio_sin_precio.sql (ADR-0385) — no se cambia por una prenda sin precio: la diferencia le devolvería al
    // cliente lo que pagó. Cambios ya lo frena antes (`validarCambio`); esto es la red. El detalle es «referencia (código)».
    marca: "cambio_sin_precio",
    frase: (prenda) => `${prenda} no tiene precio en el catálogo: elige otra prenda para el cambio, o pide que le pongan precio en su ficha.`,
  },
  {
    // `separacion_items` exige `precio_unitario > 0` desde que existe Apartados (20260923090000): una prenda en S/ 0 no se
    // aparta. Antes llegaba el nombre crudo del candado (ADR-0385).
    marca: "separacion_items_precio_unitario_check",
    frase: "Una de las prendas no tiene precio en el catálogo: quítala del apartado y pide que le pongan precio en su ficha.",
  },
];

/**
 * Las frases que ya ve la persona cuando algo no la deja guardar, para «Pregúntale a CAYLA» (ADR-0536, actividad 7): «¿por qué no me
 * deja…?» se contesta con la MISMA frase de la pantalla, nunca con una inventada. Solo las fijas (las que llevan un dato del error no).
 */
export function frasesDeErrores(): { marca: string; frase: string }[] {
  return HUELLAS.flatMap((h) => (typeof h.frase === "string" ? [{ marca: h.marca, frase: h.frase }] : []));
}

/**
 * `hint` de las RPC de temporadas (ADR-0246) cuyo mensaje ya viene en castellano de CAYLA. Casi todos llegan como
 * `P0001` y pasarían igual; los de PERMISO (`temporada_sin_permiso`, `calendario_sin_permiso`) llevan `42501`, y sin
 * esto caían al genérico «No se pudo… Código: …» en vez de decir «Solo el líder puede cambiar el calendario».
 * Lo mismo los del fondo por rendir (ADR-0362 fase 6): `fondo_propio` («Nadie se entrega plata a sí mismo…») y `fondo_ajeno`
 * («Desde tu fondo pagas tú: elige tu nombre en «Responsable».») llegan con `42501` y una frase que dice qué hacer; y los de la rendición
 * (actividad 5): `rendicion_quien_aprueba` («Le entregaste plata en esta rendición…», `42501`), `rendicion_abierta`, `rendicion_sobra`,
 * `rendicion_cambio`, `rendicion_sin_explicacion` y `en_rendicion` («Ese gasto ya está en una rendición…»). Y `plata_ya_tenia_solo_lider` (20261027231000, Mis compras):
 * confirmar la plata «Ya tenía» es del líder; llega con `42501` y una frase que dice a quién pedírselo. Y los de corregir o eliminar un ingreso de insumo (`ingreso_*`,
 * 20261030134000, ADR-0570): `ingreso_sin_lider` llega con `42501` y `ingreso_no_corregible` con `23514`; sin esto caerían al genérico con «Código:». Y `paso_tarde_solo_lider`
 * (20261031002000, Producción): agregar un paso que se olvidó es del líder (ADR-0586). Y `marca_solo_lider` (20261031160000, Producción): quitar o restaurar la marca de
 * Ploteo es del líder (ADR-0586 act. 2).
 */
const HINT_EN_CASTELLANO =
  /^((temporada|calendario|fondo|rendicion|oferta)_[a-z_]+|en_rendicion|plata_ya_tenia_solo_lider|paso_tarde_solo_lider|agregar_variante_sin_permiso|marca_solo_lider|saldo_sin_lider|editar_material_sin_lider|avio_sin_lider|copia_de_la_tela|insumo_otra_unidad|insumo_otra_tela|insumo_sin_tela|insumo_unidad_firme|material_tipo_firme|retirar_color_[a-z_]+|insumo_retirado|ingreso_[a-z_]+|solo_propietario|por_cuenta_[a-z_]+)$/;

/**
 * `hint` de la corrección de color y talla de una variante (ADR-0263, 20260929045000). Su mensaje ya viene en castellano
 * de CAYLA y dice qué hacer («Ya existe Negro S en esta prenda (BOD-0003-NEG-S), pero está desactivada: reactívala…»).
 * Tres llegan con `42501` (el candado de la tabla, el permiso de catálogo y el «solo un líder»), que sin esto caerían al
 * genérico con «Código:».
 * Se miran ANTES que las huellas: el hint es nuestro y exacto, y el mensaje trae un código de prenda que no debe
 * confundirse con el nombre de ninguna restricción.
 */
const HINTS_VARIANTE: ReadonlySet<string> = new Set([
  "identidad_variante",
  "catalogo_sin_permiso",
  "correccion_solo_lider",
  "variante_ya_existe",
  "mezcla_sin_color",
]);

/**
 * `hint` del documento de la clienta y de la venta ligada a su ficha (ADR-0288, `20260930160000`). Su mensaje ya viene en
 * castellano de CAYLA y dice qué hacer, pero dos no llegan como `P0001`: `documento_invalido` trae `22023` («El DNI tiene 8
 * dígitos.») y `documento_de_otra_ficha` trae `23505` («Ese documento ya es de la ficha de …», con el nombre de esa ficha desde
 * 20261015054000: ya no se unen fichas); sin esto caerían al genérico con «Código:». Van ANTES que las huellas, como los de
 * variante: el hint es nuestro y exacto. La frase de acá es solo el respaldo por si el mensaje no llega.
 *   · `correo_repetido` (20261015054000, Felipe 2026-10-14): un correo es de una sola persona; trae `23505` y no dice de quién es
 *     (la misma frase sale en el cartel público). En el ERP casi no llega: «Editar» de la ficha recibe el de abajo.
 *   · `correo_de_otra_ficha` (20261015123000, Felipe 2026-10-15: «Editar» de la ficha escribe el correo): `23505`, y SÍ dice de qué
 *     ficha es (nombre y código del club; o que con ese correo entra a la tienda online la cuenta de otra ficha): lo ve solo quien
 *     edita fichas. La hoja lo pone bajo la caja del correo (`esRechazoDelCorreo`, lib/correo-clienta-reglas.ts).
 *   · `correo_invalido` (20261015123000): `22023`, el correo no tiene la forma algo@algo.algo.
 *   · `nombre_sin_padron` (20261015133000, Felipe 2026-10-15): `P0001`, el nombre de un DNI no es una lectura del padrón anotada
 *     por el servidor en la última hora (se escribió a mano, o la hoja quedó abierta mucho rato). Se vuelve a consultar el padrón.
 *   · `nombre_con_numeros` (20261015133000): `22023`, el nombre escrito de un carné o un pasaporte trae números.
 *   · `clienta_anonimizada`: la ficha pidió borrar sus datos (Ley 29733) y la venta no se puede guardar a su nombre.
 *   · `clienta_no_existe`: la ficha del ticket ya no está en la libreta (típico: una venta sin conexión que llegó tarde).
 * Tanda 1b (club: socia, publicidad por WhatsApp y el número de cada tienda), con el mismo criterio:
 *   · `club_sin_texto`: no hay texto `club` vigente para leerle, y sin él no se registra su «sí».
 *   · `celular_invalido`: el celular de la clienta (o el número que escribió) no tiene 9 dígitos que empiecen en 9.
 *   · `no_es_socia`: «Llegó su mensaje» de alguien que todavía no es socia.
 *   · `socia_sin_celular`: a una socia no se le puede dejar sin celular.
 *   · `whatsapp_tienda_invalido`: el WhatsApp de una tienda (Configuración ▸ Empresa y tiendas) no es un celular.
 *   · `socia_sin_documento`: para ser socia hacen falta documento y nombre, además del celular (CL-1).
 *   · `club_texto_cambio`: el texto `club` cambió desde que la asesora lo leyó; el permiso guarda exactamente lo leído.
 * Camino B (ADR-0288, «Actualización 2026-09-30 (c)»):
 *   · `ya_tiene_publicidad`: «Mostrar su QR» de una socia que ya recibe novedades (`crear_invitacion_club`). La cara del QR
 *     no lo muestra como error: pasa a «Ya recibe novedades» y actualiza la caja o la ficha.
 *   · `celular_con_publicidad`: el celular de una socia con novedades se cambió por un camino que no se las quita (el
 *     disparador `clientas_celular_con_publicidad`). `editar_clienta` se las quita sola; la ficha lo avisa ANTES de guardar
 *     (`avisoCambioDeCelular`, lib/club-clientas-reglas.ts).
 * Programa de puntos (2026-10-19): el cupón del Club en `registrar_venta` y el canje de puntos. Llegan con su frase; la de acá es el
 * respaldo. En Cobrar, además, la caja quita el cupón y dice qué hizo (`rechazoDelCupon`, lib/club-puntos-reglas.ts):
 *   · `cupon_no_existe`, `cupon_ya_usado`, `cupon_vencido`: el código no sirve (otra caja se adelantó, o venció).
 *   · `cupon_reservado`: lo tiene un pedido web por recoger (20261019224000); `cupon_no_reservado`: al cobrar el pedido, su cupón ya
 *     no estaba reservado para él (no debería pasar: la base lo hace imposible).
 *   · `cupon_compra_minima`: la compra no llega al mínimo del cupón.
 *   · `cupon_cubre_todo`, `cupon_sin_monto`: el cupón cubriría toda la compra, o no descontaría nada.
 *   · `cupon_descuento_distinto`: el reparto por prenda no coincide con el de la base (misma regla que `repartirVale`).
 *   · `club_un_cupon_por_compra`: va un solo cupón del Club por compra.
 *   · `beneficio_retirado`: el 10 % de cumpleaños y el vale de aniversario ya no existen (los reemplazaron los puntos).
 *   · `puntos_insuficientes`, `canje_menor_al_minimo`, `canje_no_multiplo`: el canje de puntos no alcanza o no es de a 100.
 * Avisos, «Editar mensajes» (20261020144000): `mensaje_aviso_invalido` (`22023`, el mensaje no pasa `fn_club_aviso_problema`; su
 * `detail` dice cuál) y `avisos_otra_tienda` (`42501`, 20261020151000: cada tienda edita sus mensajes, y solo donde se puede operar).
 */
const HINTS_CLIENTA: ReadonlyMap<string, string> = new Map([
  ["documento_invalido", "El documento del cliente no tiene el formato de su tipo: el DNI tiene 8 dígitos; el carné y el pasaporte, de 6 a 12 letras o números."],
  ["documento_de_otra_ficha", "Ese documento ya es de otra ficha. Un documento es de una sola persona: búscala en Clientes y corrige la que esté mal."],
  ["correo_repetido", "Ese correo ya está registrado con los datos de otra persona. Usa otro correo."],
  ["correo_de_otra_ficha", "Ese correo ya es de otra ficha. Un correo es de una sola persona: búscala en Clientes y corrige la que esté mal."],
  ["correo_invalido", "Revisa el correo: parece incompleto. Si no lo tiene, déjalo vacío."],
  ["nombre_sin_padron", "El nombre de un DNI sale del padrón y no se escribe a mano. Vuelve a consultarlo y guarda el nombre que trae."],
  ["nombre_con_numeros", "El nombre no lleva números: escríbelo tal cual está en su documento."],
  ["clienta_anonimizada", "Este cliente pidió borrar sus datos: la venta no se puede guardar a su nombre. Quítalo del ticket y vende sin cliente."],
  ["clienta_no_existe", "Ese cliente ya no está en la libreta. Quítalo del ticket y vuelve a buscarlo."],
  ["club_sin_texto", "El club todavía no tiene su texto vigente para leerle al cliente, así que no se puede registrar su «sí». Avisa al líder."],
  ["celular_invalido", "El celular tiene 9 dígitos y empieza en 9, sin +51 ni espacios. Revísalo y vuelve a intentar."],
  ["no_es_socia", "Este cliente todavía no es miembro del club: primero únelo al club y después registra su mensaje."],
  ["socia_sin_celular", "Un miembro del club necesita su celular: no se puede dejar vacío."],
  ["whatsapp_tienda_invalido", "El WhatsApp de la tienda tiene 9 dígitos y empieza en 9. Si la tienda no tiene uno, déjalo vacío."],
  ["socia_sin_documento", "Para unirlo al club, su ficha necesita documento y nombre: complétalos primero."],
  ["club_texto_cambio", "El texto del club cambió mientras lo invitabas: vuelve a leérselo."],
  ["ya_tiene_publicidad", "Ya recibe novedades por WhatsApp: no hace falta mostrarle su QR."],
  ["celular_con_publicidad", "Cambió su celular: pierde la publicidad hasta que la vuelva a pedir desde el número nuevo."],
  ["club_un_cupon_por_compra", "Va un solo cupón del Club por compra: quita uno y vuelve a cobrar."],
  ["beneficio_retirado", "El descuento de cumpleaños y el vale de aniversario ya no existen: ahora el club da puntos y cupones. Quita el canje y vuelve a cobrar."],
  ["cupon_no_existe", "Ese código de cupón no existe. Revisa que esté completo (CAY-XXXX-XXXX)."],
  ["cupon_ya_usado", "Ese cupón ya se usó: cada cupón vale una sola vez."],
  ["cupon_reservado", "Ese cupón está reservado para un pedido web: se usa cuando se cobre ese pedido."],
  ["cupon_no_reservado", "El cupón de este pedido web ya no está reservado para él. Vuelve a abrir el pedido para ver su total."],
  ["cupon_vencido", "Ese cupón venció: sus puntos ya volvieron a su dueño."],
  ["cupon_compra_minima", "La compra no llega al mínimo del cupón: agrega prendas o cobra sin él."],
  ["cupon_cubre_todo", "El cupón cubriría toda la compra, y una venta en S/\u00a00 no se puede registrar: agrega otra prenda o cobra sin él."],
  ["cupon_sin_monto", "En esta venta no queda nada que descontar con el cupón: queda para otra compra."],
  ["cupon_descuento_distinto", "El descuento del cupón no coincide con el que calcula el sistema. Quítalo, vuelve a ponerlo y cobra."],
  ["puntos_insuficientes", "Ya no le alcanzan los puntos para ese canje. Vuelve a abrir «Usar puntos»."],
  ["canje_menor_al_minimo", "Todavía no llega al mínimo de puntos para canjear."],
  ["canje_no_multiplo", "Los puntos se canjean de 100 en 100."],
  ["mensaje_aviso_invalido", "Uno de los mensajes no se puede guardar así: revisa el que está marcado."],
  ["avisos_otra_tienda", "No puedes cambiar los mensajes de esa tienda: elige una tienda donde trabajas en el selector de sede."],
]);

/**
 * `hint` de las reglas del Conteo (rediseño 2026-09-29, `20260930010100_conteo_rediseno_funciones.sql`): `abrir_conteo`,
 * `conteo_contar`, `conteo_recontar`, `conteo_confirmar_diferencia` y `cerrar_conteo` levantan `P0001` con un `hint` estable
 * por cada regla. Cada uno tiene su frase acá —dicha desde quien cuenta, con qué hacer— y se mira ANTES que el `P0001`
 * genérico: así el texto que ve la colaboradora no depende de cómo redacte el mensaje la función de Postgres.
 *
 * Los dos que traen un NÚMERO («Faltan 3 variantes por contar») usan el mensaje de la base cuando llega, porque esa cifra
 * solo la sabe ella; la frase fija es solo el respaldo si el mensaje no viene. `conteo_cerrado` (el conteo ya no está
 * abierto: otra persona lo cerró o lo canceló mientras esta pantalla seguía abierta) todavía no lo levanta ninguna función
 * —hoy dicen «Ese conteo ya está cerrado» sin hint—, pero queda escrito para cuando la base lo estrene.
 */
const HINTS_CONTEO: ReadonlyMap<string, string | ((mensajeDeLaBase: string) => string)> = new Map<string, string | ((mensajeDeLaBase: string) => string)>([
  ["cantidad_invalida", "La cantidad contada no puede ser negativa. Si no queda ninguna, escribe 0."],
  ["fuera_de_alcance", "Esta prenda no pertenece al conteo actual. Puedes agregarla igual o dejarla fuera."],
  ["recontar_no_aplica", "Solo se puede volver a contar una variante que tiene diferencia. Recarga la pantalla para ver cómo quedó."],
  ["confirmar_no_aplica", "Solo se puede confirmar una variante que tiene diferencia. Recarga la pantalla para ver cómo quedó."],
  ["conteo_vacio", "Este conteo no tiene ninguna variante verificada, así que no se puede cerrar. Si no vas a contar, cancélalo."],
  ["conteo_pendientes", (m) => m || "Todavía quedan variantes sin contar. Vuelve a contar o cierra como conteo parcial."],
  ["diferencias_sin_confirmar", (m) => m || "Hay diferencias sin confirmar. Confirma o vuelve a contar cada una antes de cerrar."],
  ["sububicacion_requerida", "Esta sede separa el piso de venta y el almacén de tienda: elige dónde vas a contar."],
  ["sububicacion_invalida", "Solo se puede contar el piso de venta o el almacén de tienda de esta sede."],
  ["conteo_cerrado", "Este conteo ya se cerró o se canceló. Recarga la pantalla para ver cómo quedó."],
]);

/**
 * `hint` `<módulo>_sin_modulo`: la cuenta no tiene ese módulo en su rol (ADR-0161). Llega con `42501` y un mensaje ya en
 * castellano que dice qué pedir («Tu rol no tiene el módulo «Clientas». Pídele al líder que lo active en Roles y
 * accesos.»): lo escriben `retail.fn_exigir_modulo` (ADR-0249, 2026-09-28) y los candados de módulo que ya existían
 * (`ajuste_sin_modulo`, `bajada_sin_modulo`, `apartar_sin_modulo`). Sin esto, los de `42501` caían al genérico «No se
 * pudo… Vuelve a intentar», que manda a reintentar algo que no se arregla reintentando.
 */
const HINT_SIN_MODULO = /^[a-z_]+_sin_modulo$/;

/**
 * Módulos que cambiaron de nombre después de que la base escribiera su mensaje. Las funciones de Compras simple (ADR-0480) dicen «Mi plata para
 * compras» en el texto del error; el módulo se llama «Mis compras» en el menú y en Roles y accesos, y la persona busca ese nombre. La migración que
 * dice el nombre viejo ya está en producción (y se pega tal cual), así que el nombre nuevo se pone aquí, al mostrarlo.
 */
const NOMBRE_ACTUAL_DEL_MODULO: ReadonlyArray<readonly [viejo: string, nuevo: string]> = [["«Mi plata para compras»", "«Mis compras»"]];

/** El mensaje de un rechazo por módulo, con el nombre de módulo vigente (`NOMBRE_ACTUAL_DEL_MODULO`). */
export function mensajeSinModulo(mensaje: string): string {
  return NOMBRE_ACTUAL_DEL_MODULO.reduce((texto, [viejo, nuevo]) => texto.split(viejo).join(nuevo), mensaje);
}

/**
 * ¿La base rechazó porque el rol de la cuenta no tiene el módulo? (hint `<módulo>_sin_modulo`, ver arriba). Lo usan las
 * pantallas que muestran su propio aviso en lugar del de `traducirError` (el buscador de clienta del Punto de venta): ahí
 * «vuelve a intentar» sería mentira, y lo que sirve es el mensaje de la base, que dice qué pedir.
 */
export function esSinModulo(error: ErrorEscritura): boolean {
  return !!error && !!error.hint && HINT_SIN_MODULO.test(error.hint) && !!error.message;
}

/**
 * Textos que delatan que la RESPUESTA no llegó. No dicen si la petición salió: el navegador escribe lo mismo cuando no había
 * internet que cuando la base guardó y la respuesta se perdió de vuelta (/chaos de Producción, ADR-0409 y ADR-0410).
 */
const SIN_RED = ["failed to fetch", "networkerror", "load failed", "fetch failed", "aborted"];

/**
 * ¿El error tiene forma de corte de red, no de rechazo del servidor? Se usa para
 * bifurcar ANTES de mostrar nada — la cola de ventas offline (`lib/ventas-offline.ts`,
 * BACKLOG "resiliencia sin internet") la reusa para decidir si una venta se encola en vez
 * de mostrarse como fallo. Misma lista `SIN_RED` que `traducirError` ya usaba: una sola
 * fuente de verdad para «la respuesta no llegó» (principio 4). Que la respuesta no llegue no
 * quiere decir que la base no haya guardado: por eso la venta se encola con la MISMA marca.
 */
export function esFalloDeRed(error: ErrorEscritura): boolean {
  if (!error) return false;
  const crudo = [error.message, error.details, error.hint].filter(Boolean).join(" · ").toLowerCase();
  return SIN_RED.some((t) => crudo.includes(t));
}

/**
 * ¿La respuesta NO trae el veredicto de la base? Un corte de red, o un error sin código de Postgres (un 502/504 del
 * camino, una excepción del cliente, un envío cortado por tiempo): en esos casos la transacción pudo confirmarse
 * igual. Un error CON código es la base diciendo que no: la transacción se deshizo. Lo usan las pantallas que envían
 * con marca (la bajada al piso, «Reponer» y «Retirar del piso»): mientras la respuesta es incierta, solo se puede
 * reenviar lo mismo con la misma marca.
 */
export function esRespuestaIncierta(error: ErrorEscritura): boolean {
  return !!error && (esFalloDeRed(error) || !error.code);
}

/**
 * SQLSTATE que dicen «ahora no, intenta de nuevo» y no «esto está mal»: choque de transacciones, bloqueo que no se
 * soltó a tiempo (`lock_timeout`), consulta cortada por tiempo, base reiniciando o sin conexiones libres. Y los de
 * PostgREST cuando no alcanza a la base (PGRST000–003).
 */
const CODIGOS_PASAJEROS = ["40001", "40P01", "55P03", "57014", "53300", "57P01", "57P03", "08000", "08003", "08006", "PGRST000", "PGRST001", "PGRST002", "PGRST003"];

/**
 * ¿El servidor SÍ respondió, pero con un error que se arregla solo al reintentar? (ADR-0210, «huecos»). Un 5xx, un
 * 429 (demasiadas peticiones), un 408, o uno de los SQLSTATE de arriba. Hasta hoy la cola trataba todo lo que no era
 * corte de red como rechazo definitivo y lo dejaba esperando un «Descartar» que no hacía falta (hueco anotado en
 * ADR-0063). Como las operaciones encoladas son idempotentes por token, reintentarlas no duplica nada.
 */
export function esErrorPasajero(error: ErrorEscritura, status?: number | null): boolean {
  if (!error) return false;
  if (error.code && CODIGOS_PASAJEROS.includes(error.code)) return true;
  return typeof status === "number" && (status >= 500 || status === 429 || status === 408);
}

/** Qué significa un fallo al SUBIR una operación guardada sin conexión (ver `clasificarFalloDeSubida`). */
export type TipoFalloSubida = "red" | "espera" | "pasajero" | "definitivo";

/**
 * La API todavía no conoce la función, una de sus tablas o su firma: pasa unos segundos mientras se pega una migración (PostgREST recarga
 * su copia del esquema) o cuando la web se publica antes que la base. Traen código, así que sin esta lista contaban como veredicto: un solo
 * 404 dejaba la venta rechazada para siempre con la base ya sana (auditoría del 2026-12-29, CM2). Solo al SUBIR: en línea se muestra el error.
 */
const CODIGOS_ESQUEMA_VIEJO = ["PGRST202", "PGRST205", "42883"];

/** «No hay una caja abierta»: la venta está bien, falta que alguien abra la caja. Con el hint de ADR-0780 o, en una base que aún no lo tiene, por su texto. */
function faltaAbrirLaCaja(error: ErrorEscritura): boolean {
  return !!error && (error.hint === "sin_caja_abierta" || /no hay una caja abierta en esta ubicación/i.test(error.message ?? ""));
}

/**
 * La ÚNICA regla de «¿esto que falló al subir es un rechazo de verdad?», compartida por la cola de ventas
 * (`PuntoDeVenta.tsx`) y la cola genérica (`useColaOffline.ts`). Solo es `definitivo` cuando la base RESPONDIÓ con un
 * veredicto (trae código de Postgres) y ese veredicto no es «ahora no, intenta de nuevo». Todo lo demás se reintenta:
 *  · `red`: ni siquiera llegó al servidor.
 *  · `espera`: la base no llegó a mirar la operación, y lo que falta se arregla afuera (ADR-0780). Un 401: la sesión venció y el servicio de
 *    acceso no la renovó, así que el pedido salió sin nombre. O la caja está cerrada. No se cuenta como intento: cuando la sesión o la caja
 *    vuelvan, sube sola. Ojo: 403 es otra cosa (hay sesión y no tiene permiso) y sí es un veredicto.
 *  · `pasajero`: respondió con un 5xx/429/408, o con un bloqueo/deadlock (`esErrorPasajero`), o con algo SIN código de
 *    Postgres (un 502/504 del camino, una excepción del cliente: `esRespuestaIncierta`), o la API aún no conoce la función
 *    (`CODIGOS_ESQUEMA_VIEJO`) — en esos casos la transacción
 *    pudo confirmarse igual, y marcar la venta «rechazada» invita a cobrarla de nuevo a mano y duplicarla.
 * Reintentar es seguro porque cada operación viaja con su `p_token` y la base devuelve lo ya guardado (ADR-0063/0210).
 */
export function clasificarFalloDeSubida(error: ErrorEscritura, status?: number | null): TipoFalloSubida {
  if (esFalloDeRed(error)) return "red";
  if (status === 401 || faltaAbrirLaCaja(error)) return "espera";
  if (esErrorPasajero(error, status) || esRespuestaIncierta(error) || CODIGOS_ESQUEMA_VIEJO.includes(error?.code ?? "")) return "pasajero";
  return "definitivo";
}

/** ¿Guardar esto en la cola en vez de mostrar el error? Sin red, o con el servidor momentáneamente mal. */
export function debeEncolarse(error: ErrorEscritura, status?: number | null): boolean {
  return esFalloDeRed(error) || esErrorPasajero(error, status);
}

/** SQLSTATE propio de «otra persona cambió esto mientras lo editabas» (ADR-0193). PostgREST lo devuelve como 409. */
export const CODIGO_VERSION_CAMBIADA = "PT409";

/**
 * ¿La base rechazó el guardado porque otra persona cambió la ficha (producto, rol) después de que esta pantalla la
 * leyó? (ADR-0193, control optimista de versión). La pantalla no debe cerrar el formulario: ofrece recargar.
 */
export function esVersionCambiada(error: ErrorEscritura): boolean {
  return !!error && (error.code === CODIGO_VERSION_CAMBIADA || error.hint === "version_cambiada");
}

/**
 * Convierte el error de una escritura en una frase que una Encargada puede leer y usar.
 *
 * `contexto` describe la acción en el idioma del negocio ("registrar la venta", "cerrar la
 * caja"), no la RPC: termina dentro de la frase que ella lee con prisa.
 *
 * UN CORTE DE RED NO DICE SI SE GUARDÓ (ADR-0410). La conexión puede cortarse DESPUÉS de que la base guardó y antes de que
 * la respuesta llegue, y el navegador lo cuenta igual que si la petición nunca hubiera salido. Hasta el 2026-10-14 la frase
 * de siempre decía «No se guardó nada — vuelve a intentar», y solo las pantallas que pedían `confirmarAntesDeRepetir` decían
 * la verdad: en Ingresar insumo un lote que SÍ entró se anunció como no guardado (/chaos, ADR-0409), y en una pantalla sin
 * token repetir duplica lo hecho. Ahora toda escritura dice que no se sabe y pide mirar antes de repetir.
 * `lectura`: el error es de una LECTURA (cargar, buscar, revisar antes de borrar): ahí no hay nada que pudo guardarse, y la
 * frase dice solo que se cortó la conexión.
 * `confirmarAntesDeRepetir`: lo que pedían las escrituras de dinero antes de ADR-0410. Ya es lo de siempre y no cambia
 * nada; queda mientras haya pantallas que la pasan.
 *
 * Los montos de la frase no se parten al bajar de renglón: el mensaje de la base trae «S/ 25.00» con un espacio normal
 * (`raise exception '… S/ % …'`, en 38 migraciones), y aquí pasa al espacio que no se parte, como `soles` (ADR-0413).
 */
export function traducirError(error: ErrorEscritura, contexto: string, opciones: { lectura?: boolean; confirmarAntesDeRepetir?: boolean } = {}): string {
  return montosSinCorte(fraseDelError(error, contexto, opciones));
}

function fraseDelError(error: ErrorEscritura, contexto: string, opciones: { lectura?: boolean; confirmarAntesDeRepetir?: boolean }): string {
  if (!error) return `No se pudo ${contexto}.`;

  // La base rechazó una lectura pesada porque está ocupada (`PT429`, ADR-0786). En el servidor esas lecturas hacen fila; desde el
  // navegador el rechazo llega en el acto (hoy, «Sugerir» de Configuración ▸ Topes de gasto). No es un corte ni algo que la persona
  // pueda corregir: se dice la frase de `lectura-ocupada.ts` y nada más, sin «Código: …».
  if (esLecturaOcupada(error)) return FRASE_LECTURA_OCUPADA;

  if (esFalloDeRed(error)) {
    if (opciones.lectura) return `No se pudo ${contexto}: se cortó la conexión. Revisa el internet y vuelve a intentar.`;
    return `Se cortó la conexión mientras se intentaba ${contexto}: no podemos confirmar si llegó a guardarse. Antes de volver a intentarlo, revisa si ya aparece registrado.`;
  }

  // El combo «Responsable» (ADR-0161/0162): la base rechaza con 42501 y un `hint` estable. Va antes de las huellas:
  // su frase dice qué hacer (volver a elegir, marcar entrada) y es la misma en todas las pantallas. Lleva `contexto`
  // (2026-09-27): es un aviso global que puede quedar flotando sobre una acción distinta a la que lo causó.
  const porResponsable = mensajeErrorResponsable(error, contexto);
  if (porResponsable) return porResponsable;

  // ADR-0193: la base ya lo dice en castellano («Otra persona cambió esta prenda… Recarga para ver sus cambios.»).
  if (esVersionCambiada(error)) return error.message || "Otra persona cambió esto mientras lo editabas. Recarga para ver sus cambios.";

  if (error.hint && HINTS_VARIANTE.has(error.hint) && error.message) return error.message;

  // El documento de la clienta y la venta ligada a su ficha (ADR-0288): el mensaje de la base, o su respaldo.
  const deClienta = error.hint ? HINTS_CLIENTA.get(error.hint) : undefined;
  if (deClienta !== undefined) return error.message || deClienta;

  // Las reglas del Conteo: su frase, no la del mensaje crudo (salvo las dos que traen la cuenta, ver arriba).
  const deConteo = error.hint ? HINTS_CONTEO.get(error.hint) : undefined;
  if (deConteo !== undefined) return typeof deConteo === "function" ? deConteo(error.message ?? "") : deConteo;

  const crudo = [error.message, error.details, error.hint].filter(Boolean).join(" · ");
  const enMinusculas = crudo.toLowerCase();

  const huella = HUELLAS.find((h) => enMinusculas.includes(h.marca.toLowerCase()));
  if (huella) return typeof huella.frase === "function" ? huella.frase(error.details ?? "") : huella.frase;

  // `P0001` es un `raise exception` de nuestras propias RPC: ya viene en idioma CAYLA. Igual los de temporadas con otro
  // código (el permiso, `42501`), que se reconocen por su `hint`.
  if (error.code === "P0001" && error.message) return error.message;
  if (error.hint && HINT_EN_CASTELLANO.test(error.hint) && error.message) return error.message;
  if (esSinModulo(error)) return mensajeSinModulo(error.message ?? "");

  return `No se pudo ${contexto}. Vuelve a intentar; si sigue igual, avisa a Felipe. Código: ${crudo}`;
}
