import { describe, it, expect } from "vitest";
import { clasificarFalloDeSubida, debeEncolarse, esErrorPasajero, esRespuestaIncierta, esSinModulo, esVersionCambiada, traducirError } from "./error-escritura";
import { FRASE_LECTURA_OCUPADA } from "./lectura-ocupada";

// Este traductor solo se ve cuando algo sale mal, o sea justo cuando nadie está mirando el
// código. Si un día alguien renombra una restricción en una migración y no toca esta lista,
// el error vuelve a salir en inglés y nadie se entera hasta que una Encargada lo lee en el
// mostrador. Estas pruebas fijan las dos mitades del contrato: lo que traduce y —más
// importante— lo que deja pasar tal cual.

describe("traduce lo que escribe Postgres por su cuenta", () => {
  it("una RPC rechazada por falta de sesión pide volver a entrar, no cita a Postgres", () => {
    const salida = traducirError({ message: "permission denied for function registrar_venta", code: "42501" }, "registrar la venta", { confirmarAntesDeRepetir: true });
    expect(salida).not.toContain("permission denied");
    expect(salida).toContain("vuelve a entrar");
  });

  it("renombrar una marca a un nombre existente se explica, no cita el índice", () => {
    const salida = traducirError({ message: 'duplicate key value violates unique constraint "marcas_nombre_unico"', code: "23505" }, "renombrar la marca");
    expect(salida).not.toContain("marcas_nombre_unico");
    expect(salida).toContain("Ya existe una marca con ese nombre");
  });

  it("reactivar una prenda rechazada dice qué hacer, sin citar la restricción", () => {
    const salida = traducirError({ message: 'new row for relation "productos" violates check constraint "productos_rechazado_descontinuado_check"', code: "23514" }, "guardar el producto");
    expect(salida).not.toContain("productos_rechazado_descontinuado_check");
    expect(salida).toContain("no se puede reactivar");
    expect(salida).toContain("Nuevo producto");
  });

  it("una pareja marca-proveedor inválida dice cómo arreglarla", () => {
    const salida = traducirError({ message: 'insert or update on table "productos" violates foreign key constraint "productos_marca_proveedor_fk"', code: "23503" }, "guardar el producto");
    expect(salida).not.toContain("productos_marca_proveedor_fk");
    expect(salida).toContain("no trae esa marca");
  });

  it("un nombre de producto repetido dice a dónde ir, sin nombrar el índice", () => {
    const salida = traducirError(
      {
        message: 'duplicate key value violates unique constraint "productos_referencia_clave_unica"',
        code: "23505",
      },
      "crear el producto"
    );
    expect(salida).not.toContain("productos_referencia_clave_unica");
    expect(salida).toContain("Ya existe un producto con ese nombre");
  });

  it("el mismo nombre en la misma marca (índice por marca, ADR-0294) dice a dónde ir, sin nombrar el índice", () => {
    const salida = traducirError(
      { message: 'duplicate key value violates unique constraint "productos_marca_referencia_clave_unica"', code: "23505" },
      "crear el producto",
    );
    expect(salida).not.toContain("productos_marca_referencia_clave_unica");
    expect(salida).toContain("en esa marca");
  });

  it("una etiqueta repetida (aunque esté pendiente o desactivada) dice a dónde ir, sin nombrar el índice", () => {
    const salida = traducirError({ message: 'duplicate key value violates unique constraint "etiquetas_clave_unica"', code: "23505" }, "agregar la etiqueta");
    expect(salida).not.toContain("etiquetas_clave_unica");
    expect(salida).toContain("Ya existe una insignia o una campaña con ese nombre");
    expect(salida).toContain("Catálogo ▸ Insignias");
  });

  it("una talla y color repetidos en un producto se explican, no se citan", () => {
    const salida = traducirError(
      {
        message: 'duplicate key value violates unique constraint "variantes_producto_talla_color_unico"',
        code: "23505",
      },
      "dar de alta esta prenda"
    );
    expect(salida).not.toContain("variantes_producto_talla_color_unico");
    expect(salida).toContain("ya tiene esa talla y ese color");
  });

  it("el check de stock negativo se vuelve una instrucción, no una restricción", () => {
    const salida = traducirError(
      {
        message: 'new row for relation "stock" violates check constraint "stock_cantidad_no_negativa"',
        code: "23514",
      },
      "registrar la venta"
    );
    expect(salida).not.toContain("constraint");
    expect(salida).not.toContain("stock_cantidad_no_negativa");
    expect(salida).toContain("No hay suficiente stock");
  });

  it("el almacén tiene su propia red, y su frase distingue almacén de piso", () => {
    const salida = traducirError(
      {
        message:
          'new row for relation "stock_almacen" violates check constraint "stock_almacen_cantidad_no_negativa"',
        code: "23514",
      },
      "bajar la prenda a tienda"
    );
    expect(salida).toContain("almacén de esta sede");
    // La huella del piso NO debe ganarle a la del almacén: son dos avisos distintos.
    expect(salida).not.toContain("todavía no bajó a piso");
  });

  it("un movimiento de cero explica que solo el ajuste lleva signo", () => {
    const salida = traducirError(
      { message: 'new row for relation "movimientos" violates check constraint "movimientos_cantidad_coherente"', code: "23514" },
      "registrar el movimiento"
    );
    expect(salida).toContain("mayor que cero");
    expect(salida).toContain("ajuste");
  });

  it("la referencia duplicada dice A DÓNDE ir, no solo qué falló", () => {
    const salida = traducirError(
      { message: 'duplicate key value violates unique constraint "variantes_sku_key"', code: "23505" },
      "crear la variante"
    );
    expect(salida).toContain("revisa el catálogo");
  });

  it("el rechazo de RLS explica el permiso por ubicación en vez de hablar de políticas", () => {
    const salida = traducirError(
      { message: 'new row violates row-level security policy for table "movimientos"', code: "42501" },
      "registrar el movimiento"
    );
    expect(salida).toContain("permiso");
    expect(salida).toContain("ubicación");
  });

  it("la caja duplicada por índice único queda en una sola frase", () => {
    const salida = traducirError(
      { message: 'duplicate key value violates unique constraint "cajas_ubicacion_abierta_unica"', code: "23505" },
      "abrir la caja"
    );
    expect(salida).toBe("Esta ubicación ya tiene una caja abierta. Ciérrala antes de abrir otra.");
  });

  it("una colaboradora cargando una cotización de maquila recibe el mensaje de líder, no el genérico de ubicación", () => {
    const salida = traducirError(
      { message: 'new row violates row-level security policy for table "cotizaciones_maquila"', code: "42501" },
      "cargar la cotización"
    );
    expect(salida).toBe("Solo un líder de equipo puede cargar o corregir una cotización de maquila.");
    expect(salida).not.toContain("ubicación");
  });

  it("una cotización de maquila con vigencia al revés dice qué revisar, no cita el constraint", () => {
    const salida = traducirError(
      {
        message: 'new row for relation "cotizaciones_maquila" violates check constraint "cotizaciones_maquila_vigencia_coherente"',
        code: "23514",
      },
      "cargar la cotización"
    );
    expect(salida).not.toContain("constraint");
    expect(salida).toContain("no puede terminar antes");
  });

  it("un precio de maquila negativo se explica, no se cita la restricción", () => {
    const salida = traducirError(
      {
        message: 'new row for relation "cotizaciones_maquila" violates check constraint "cotizaciones_maquila_precio_maquila_check"',
        code: "23514",
      },
      "cargar la cotización"
    );
    expect(salida).not.toContain("constraint");
    expect(salida).toContain("no puede ser negativo");
  });
});

describe("no re-traduce lo que las RPC ya dicen bien", () => {
  it("un raise exception nuestro pasa palabra por palabra", () => {
    const delaRpc = "Esta caja ya está cerrada — no se pueden registrar más ventas ahí";
    expect(traducirError({ message: delaRpc, code: "P0001" }, "registrar la venta")).toBe(delaRpc);
  });

  it("también el de permisos, que ya nombra la sede", () => {
    const delaRpc = "No tienes permiso para vender en esa caja";
    expect(traducirError({ message: delaRpc, code: "P0001" }, "registrar la venta")).toBe(delaRpc);
  });
});

describe("los bordes de red y el fallback", () => {
  // ADR-0410: «Failed to fetch» sale igual si la petición nunca salió que si la base guardó y se perdió la respuesta
  // (/chaos de Producción: un lote de insumo entró y la pantalla dijo «No se guardó nada»).
  it.each(["TypeError: Failed to fetch", "NetworkError when attempting to fetch resource.", "Load failed", "TypeError: fetch failed", "AbortError: signal is aborted without reason"])(
    "una escritura cortada (%s) no promete que no se guardó: pide revisar antes de repetir",
    (message) => {
      const salida = traducirError({ message }, "ingresar el insumo");
      expect(salida).toBe(
        "Se cortó la conexión mientras se intentaba ingresar el insumo: no podemos confirmar si llegó a guardarse. Antes de volver a intentarlo, revisa si ya aparece registrado."
      );
      expect(salida).not.toMatch(/no se guardó/i);
    }
  );

  it("`confirmarAntesDeRepetir` ya es lo de siempre: misma frase con o sin la opción", () => {
    const corte = { message: "TypeError: Failed to fetch" };
    expect(traducirError(corte, "registrar el pago", { confirmarAntesDeRepetir: true })).toBe(traducirError(corte, "registrar el pago"));
  });

  it("una lectura cortada dice solo que se cortó la conexión: no habla de guardar", () => {
    const salida = traducirError({ message: "TypeError: Failed to fetch" }, "cargar las prendas", { lectura: true });
    expect(salida).toBe("No se pudo cargar las prendas: se cortó la conexión. Revisa el internet y vuelve a intentar.");
    expect(salida).not.toMatch(/guard/i);
  });

  it("`lectura` no cambia lo que no es corte de red: la base respondió", () => {
    const delaRpc = "No tienes permiso para ver esa caja";
    expect(traducirError({ message: delaRpc, code: "P0001" }, "cargar la caja", { lectura: true })).toBe(delaRpc);
  });

  it("lo desconocido no se traga: cae con el texto crudo detrás de «Código:»", () => {
    const raro = 'relation "tabla_que_nadie_espera" does not exist';
    const salida = traducirError({ message: raro, code: "42P01" }, "registrar la venta");
    expect(salida).toContain("Código:");
    expect(salida).toContain(raro);
  });

  it("sin error, la frase sigue nombrando la acción del negocio", () => {
    expect(traducirError(null, "cerrar la caja")).toBe("No se pudo cerrar la caja.");
  });
});

// ADR-0786: una lectura pesada que la base rechaza por ocupada llega con `code: PT429` (HTTP 429). En el servidor hace fila; en el
// navegador no hay fila y el error llega en el acto. Hoy la única que se llama desde el navegador es «Sugerir» de Configuración ▸ Topes
// de gasto (`fn_presupuesto_propuesta`). Antes caía al genérico: «No se pudo preparar la propuesta… Código: Las lecturas pesadas están
// ocupadas · cuenta · Reintenta en unos segundos».
describe("la base rechazó la lectura por ocupada (PT429): la frase y nada más", () => {
  const ocupada = (detalle: string) => ({ code: "PT429", message: "Las lecturas pesadas están ocupadas", details: detalle, hint: "Reintenta en unos segundos" });

  it.each(["pausa", "cuenta", "fila", "espera"])("con el detalle «%s» dice «Finanzas está ocupada…», sin «Código:» ni el texto de la base", (detalle) => {
    for (const opciones of [{ lectura: true }, {}, { confirmarAntesDeRepetir: true }]) {
      const salida = traducirError(ocupada(detalle), "preparar la propuesta", opciones);
      expect(salida).toBe(FRASE_LECTURA_OCUPADA);
      expect(salida).toBe("Finanzas está ocupada. Reintenta en un momento.");
      expect(salida).not.toContain("Código:");
      expect(salida).not.toContain("lecturas pesadas");
      expect(salida).not.toContain(detalle);
    }
  });

  it("basta el código: con otro mensaje, o sin detalle ni pista, también", () => {
    expect(traducirError({ code: "PT429", message: "otro texto" }, "leer la cuenta", { lectura: true })).toBe(FRASE_LECTURA_OCUPADA);
    expect(traducirError({ code: "PT429", message: "" }, "leer la cuenta")).toBe(FRASE_LECTURA_OCUPADA);
  });

  it("solo ese código: un 429 de otra cosa, o ese mensaje con otro código, siguen diciendo lo de siempre", () => {
    const otroCodigo = traducirError({ code: "XX000", message: "Las lecturas pesadas están ocupadas" }, "preparar la propuesta", { lectura: true });
    expect(otroCodigo).toContain("Código:");
    // Un `raise` propio (P0001) pasa tal cual, como siempre.
    expect(traducirError({ code: "P0001", message: "Las lecturas pesadas están ocupadas" }, "preparar la propuesta")).toBe("Las lecturas pesadas están ocupadas");
    // «Otra persona cambió esto» (PT409) no se confunde.
    expect(traducirError({ code: "PT409", message: "Otra persona cambió esta prenda. Recarga para ver sus cambios." }, "guardar")).toBe("Otra persona cambió esta prenda. Recarga para ver sus cambios.");
  });

  it("no es una respuesta en duda ni un corte: la base respondió que no, y era una lectura", () => {
    expect(esRespuestaIncierta(ocupada("cuenta"))).toBe(false);
    expect(debeEncolarse(ocupada("cuenta"))).toBe(false);
  });
});

// ---- Candado de precio y códigos de descuento en `registrar_venta` (2026-09-14). La RPC
// levanta un NOMBRE estable (como las restricciones) y pone el dato humano en `details`;
// acá se arma la frase. Si el nombre cambia en la migración y no acá, la colaboradora vuelve
// a leer `venta_precio_cambiado` crudo en el mostrador.

describe("un cambio o un apartado con una prenda sin precio (ADR-0385) se dice en palabras de tienda", () => {
  it("cambio_sin_precio nombra la prenda y dice qué hacer", () => {
    const salida = traducirError(
      { message: "cambio_sin_precio", details: "Vestido Sofía (VES-0001-NEG-M)", hint: "La prenda que se lleva no tiene precio en el catálogo…", code: "P0001" },
      "registrar el cambio"
    );
    expect(salida).toBe("Vestido Sofía (VES-0001-NEG-M) no tiene precio en el catálogo: elige otra prenda para el cambio, o pide que le pongan precio en su ficha.");
  });

  it("el candado de precio de un apartado ya no llega crudo", () => {
    const salida = traducirError(
      { message: 'new row for relation "separacion_items" violates check constraint "separacion_items_precio_unitario_check"', code: "23514" },
      "apartar"
    );
    expect(salida).toBe("Una de las prendas no tiene precio en el catálogo: quítala del apartado y pide que le pongan precio en su ficha.");
  });
});

describe("las ofertas de grupo (ADR-0655) se dicen en palabras de tienda, no con su código", () => {
  it.each([
    ["venta_grupo_omitido", "registrar la venta", "La oferta de grupo de Blusa Emma (BLU-EMMA-BEI-S) cambió mientras cobrabas: vuelve a abrir el cobro para ver el precio de ahora."],
    ["venta_grupo_no_coincide", "registrar la venta", "La oferta de grupo de Blusa Emma (BLU-EMMA-BEI-S) ya no da lo que dice el ticket: vuelve a abrir el cobro para ver el precio de ahora."],
    ["separacion_grupo_no_coincide", "apartar", "La oferta de grupo de Blusa Emma (BLU-EMMA-BEI-S) cambió mientras apartabas: la pantalla ya trae el precio de ahora. Revisa el total y vuelve a confirmar."],
  ])("%s", (codigo, contexto, frase) => {
    expect(traducirError({ message: codigo, details: "Blusa Emma (BLU-EMMA-BEI-S)", hint: "La oferta…", code: "P0001" }, contexto)).toBe(frase);
  });
});

describe("una prenda bajo S/ 0 por descuento a mano más su oferta (casuística 2026-11-16)", () => {
  it("dice qué pasó y qué hacer, no el nombre del candado", () => {
    const salida = traducirError(
      { message: 'new row for relation "venta_items" violates check constraint "venta_items_descuento_no_supera_precio"', code: "23514" },
      "registrar la venta",
    );
    // `montosSinCorte` une «S/» y su cifra con un espacio que no corta.
    expect(salida.replace(/\u00a0/g, " ")).toBe("Una prenda quedaría bajo S/ 0: su descuento a mano más su parte de la oferta pasan su precio. Baja el descuento de esa prenda.");
  });
});

describe("traduce los candados de la venta con el dato que trae el detalle", () => {
  it("precio cambiado: nombra la prenda y dice qué hacer", () => {
    const salida = traducirError(
      { message: "venta_precio_cambiado", details: "Blusa Emma (BLU-EMMA-BEI-S)", code: "P0001" },
      "registrar la venta"
    );
    expect(salida).toBe("El precio de Blusa Emma (BLU-EMMA-BEI-S) cambió: quítala del ticket y vuelve a agregarla.");
  });

  it("sin precio (ADR-0384): nombra la prenda y dice qué hacer, no `venta_sin_precio` crudo", () => {
    const salida = traducirError(
      { message: "venta_sin_precio", details: "Blusa Emma (BLU-EMMA-BEI-S)", hint: "La prenda no tiene precio en el catálogo: ponle precio en su ficha antes de venderla.", code: "P0001" },
      "registrar la venta"
    );
    expect(salida).toBe("Blusa Emma (BLU-EMMA-BEI-S) no tiene precio en el catálogo: quítala del ticket y pide que le pongan precio en su ficha antes de venderla.");
  });

  it("variante restringida a otra sede en la venta: nombra la prenda, no el código crudo", () => {
    const salida = traducirError(
      { message: "venta_variante_restringida_a_otra_sede", details: "Blusa Emma (BLU-EMMA-BEI-S)", code: "P0001" },
      "registrar la venta"
    );
    expect(salida).toBe("Blusa Emma (BLU-EMMA-BEI-S) está restringida a otra sede — no se puede vender desde acá.");
  });

  it("variante restringida a otra sede en un traslado: misma frase, del lado de trasladar", () => {
    const salida = traducirError(
      { message: "traslado_variante_restringida_a_otra_sede", details: "Blusa Emma (BLU-EMMA-BEI-S)", code: "P0001" },
      "registrar el traslado"
    );
    expect(salida).toBe("Blusa Emma (BLU-EMMA-BEI-S) está restringida a otra sede — no se puede trasladar desde acá.");
  });

  it("la misma prenda dos veces en un traslado dice qué hacer, sin citar la restricción", () => {
    const salida = traducirError(
      {
        message: 'duplicate key value violates unique constraint "transferencia_items_transferencia_id_variante_id_key"',
        details: "Key (transferencia_id, variante_id)=(a, b) already exists.",
        code: "23505",
      },
      "iniciar el traslado"
    );
    expect(salida).not.toContain("transferencia_items");
    expect(salida).not.toContain("duplicate key");
    expect(salida).toContain("Esa prenda ya está en otra línea del traslado");
  });

  it("descuento sin motivo: nombra la prenda y pide elegir por qué", () => {
    const salida = traducirError(
      { message: "venta_descuento_requiere_motivo", details: "Blusa Emma (BLU-EMMA-BEI-S)", code: "P0001" },
      "registrar la venta"
    );
    expect(salida).toContain("Blusa Emma (BLU-EMMA-BEI-S)");
    expect(salida).toContain("por qué");
  });

  it('motivo "Otro" sin detalle: pide contar por qué', () => {
    const salida = traducirError(
      { message: "venta_descuento_otro_sin_detalle", details: "Blusa Emma (BLU-EMMA-BEI-S)", code: "P0001" },
      "registrar la venta"
    );
    expect(salida).toContain("Blusa Emma (BLU-EMMA-BEI-S)");
    expect(salida).toContain("Otro");
  });

  it("descuento bajo el costo: no revela ningún número", () => {
    const salida = traducirError(
      { message: "venta_descuento_bajo_costo", details: "Blusa Emma (BLU-EMMA-BEI-S)", code: "P0001" },
      "registrar la venta"
    );
    expect(salida).toContain("Blusa Emma (BLU-EMMA-BEI-S)");
    expect(salida).not.toMatch(/\d/);
  });

  it("descuento pasado el 15 % sin argumento: pide escribirlo", () => {
    const salida = traducirError(
      { message: "venta_descuento_requiere_argumento", details: "Blusa Emma (BLU-EMMA-BEI-S)", code: "P0001" },
      "registrar la venta"
    );
    expect(salida).toContain("Blusa Emma (BLU-EMMA-BEI-S)");
    expect(salida).toContain("argumento");
  });

  it("descuento por encima de 35 %: nadie puede aplicarlo, sin excepción", () => {
    const salida = traducirError(
      { message: "venta_descuento_supera_autorizacion", details: "Blusa Emma (BLU-EMMA-BEI-S)", code: "P0001" },
      "registrar la venta"
    );
    expect(salida).toContain("Blusa Emma (BLU-EMMA-BEI-S)");
    expect(salida).toContain("nadie");
  });
});

describe("descuento de campaña (paso 3 de ADR-0107)", () => {
  it.each([
    ["venta_campana_omitida", "campaña vigente"],
    ["venta_campana_no_vigente", "ya no está vigente"],
    ["venta_campana_monto_no_coincide", "cambió"],
    ["venta_campana_sin_etiqueta", "incompleto"],
    ["venta_descuento_no_supera_campana", "igual o más descuento"],
  ])("%s se lee como una frase con la prenda y sin el nombre técnico", (marca, pista) => {
    const salida = traducirError({ message: marca, details: "Blusa Emma (BLU-EMMA-BEI-S)", code: "P0001" }, "registrar la venta");
    expect(salida).toContain("Blusa Emma (BLU-EMMA-BEI-S)");
    expect(salida).toContain(pista);
    expect(salida).not.toContain(marca);
  });
});

describe("la nota del ticket", () => {
  it("el check de largo se vuelve una frase con el tope", () => {
    const salida = traducirError(
      { message: 'new row for relation "ventas" violates check constraint "ventas_nota_corta"', code: "23514" },
      "registrar la venta"
    );
    expect(salida).not.toContain("ventas_nota_corta");
    expect(salida).toContain("200");
  });
});

describe("otra persona cambió la ficha mientras se editaba (ADR-0193)", () => {
  const conflicto = {
    code: "PT409",
    message: "Otra persona cambió esta prenda mientras la editabas. Recarga para ver sus cambios.",
    details: null,
    hint: "version_cambiada",
  };

  it("se reconoce por el código PT409 y pasa el mensaje de la base tal cual", () => {
    expect(esVersionCambiada(conflicto)).toBe(true);
    expect(traducirError(conflicto, "guardar el producto")).toBe(conflicto.message);
  });

  it("un P0001 cualquiera no es un conflicto de versión", () => {
    expect(esVersionCambiada({ code: "P0001", message: "Falta la referencia del producto." })).toBe(false);
    expect(esVersionCambiada(null)).toBe(false);
  });
});

describe("esErrorPasajero / debeEncolarse — qué se reintenta solo (ADR-0210)", () => {
  it("un 5xx, un 429 o un 408 se reintentan", () => {
    expect(esErrorPasajero({ message: "Internal Server Error" }, 500)).toBe(true);
    expect(esErrorPasajero({ message: "Service Unavailable" }, 503)).toBe(true);
    expect(esErrorPasajero({ message: "Too Many Requests" }, 429)).toBe(true);
    expect(esErrorPasajero({ message: "Request Timeout" }, 408)).toBe(true);
  });

  it("un choque de transacciones, un bloqueo o un tiempo agotado de la base se reintentan", () => {
    for (const code of ["40001", "40P01", "55P03", "57014", "PGRST002"]) expect(esErrorPasajero({ message: "x", code }, 400)).toBe(true);
  });

  it("un rechazo de negocio NO: reintentarlo repetiría el mismo rechazo", () => {
    expect(esErrorPasajero({ message: "No hay una caja abierta", code: "P0001" }, 400)).toBe(false);
    expect(esErrorPasajero({ message: "duplicate key", code: "23505" }, 409)).toBe(false);
    expect(esErrorPasajero({ message: "permission denied", code: "42501" }, 403)).toBe(false);
    expect(esErrorPasajero(null)).toBe(false);
  });

  it("se encola si no hay red o si el servidor está momentáneamente mal", () => {
    expect(debeEncolarse({ message: "TypeError: Failed to fetch" })).toBe(true);
    expect(debeEncolarse({ message: "Bad Gateway" }, 502)).toBe(true);
    expect(debeEncolarse({ message: "No hay una caja abierta", code: "P0001" }, 400)).toBe(false);
  });
});

// Con marca, reenviar es seguro SOLO si no se cambió nada; por eso la pantalla congela lo enviado mientras no sabe qué
// pasó. Confundir un rechazo de la base con una respuesta perdida dejaría la pantalla congelada sin motivo, y al revés
// soltaría la cifra cuando la base quizá ya guardó.
describe("esRespuestaIncierta — ¿se sabe si la base guardó?", () => {
  it("un corte de red o un envío cortado por tiempo: no se sabe", () => {
    for (const message of ["TypeError: Failed to fetch", "TypeError: Load failed", "AbortError: signal is aborted without reason"]) {
      expect(esRespuestaIncierta({ message, code: "" })).toBe(true);
    }
  });
  it("un error sin código de Postgres (un 502 del camino): no se sabe", () => {
    expect(esRespuestaIncierta({ message: "Bad Gateway", code: "" })).toBe(true);
  });
  it("un rechazo con código de la base: se sabe (la transacción se deshizo)", () => {
    expect(esRespuestaIncierta({ message: "Stock insuficiente", code: "P0001" })).toBe(false);
    expect(esRespuestaIncierta({ message: "responsable", code: "42501", hint: "responsable_no_presente" })).toBe(false);
  });
  it("sin error: nada que dudar", () => {
    expect(esRespuestaIncierta(null)).toBe(false);
  });
});

describe("temporadas (ADR-0246): la lista cerrada y sus funciones", () => {
  const FRASE = "Esa temporada no está en la lista. Elige una del desplegable.";

  it("las tres llaves foráneas hacia la lista dicen qué hacer, no «recarga la pantalla»", () => {
    const errores = [
      { tabla: "productos", llave: "productos_temporada_fk" },
      { tabla: "categorias", llave: "categorias_temporada_fk" },
      // La del color se declaró en línea (`references`): Postgres le pone `_fkey`.
      { tabla: "producto_color_temporadas", llave: "producto_color_temporadas_temporada_fkey" },
    ];
    for (const { tabla, llave } of errores) {
      const salida = traducirError(
        {
          message: `insert or update on table "${tabla}" violates foreign key constraint "${llave}"`,
          details: 'Key (temporada)=(Verano 26) is not present in table "temporadas".',
          code: "23503",
        },
        "guardar el producto",
      );
      expect(salida).toBe(FRASE);
    }
  });

  it("otra llave foránea del color (el producto o el color que ya no existe) sigue en el genérico", () => {
    const salida = traducirError(
      { message: 'insert or update on table "producto_color_temporadas" violates foreign key constraint "producto_color_temporadas_color_codigo_fkey"', code: "23503" },
      "guardar la temporada de los colores",
    );
    expect(salida).not.toBe(FRASE);
    expect(salida).toContain("Falta un dato");
  });

  it("los rechazos de las RPC (P0001) pasan tal cual", () => {
    const casos = [
      { message: "La nueva fecha tiene que ser futura: lo que ya empezó queda fijo.", hint: "calendario_pasado" },
      { message: "Solo se ajusta el calendario de este año o del siguiente.", hint: "calendario_fuera_de_rango" },
      { message: "Esa fecha deja la estación fuera de orden: tiene que quedar entre el inicio de la anterior y el de la siguiente.", hint: "calendario_orden" },
      { message: "Una de las prendas ya no existe. No se cambió nada.", hint: "temporada_producto_inexistente" },
      { message: "Ese color no es de esta prenda.", hint: "color_no_es_de_la_prenda" },
    ];
    for (const c of casos) expect(traducirError({ ...c, code: "P0001" }, "guardar la temporada")).toBe(c.message);
  });

  it("los de permiso llegan con 42501 y también pasan tal cual (antes caían al genérico con «Código:»)", () => {
    const calendario = { message: "Solo el líder puede cambiar el calendario de temporadas.", code: "42501", hint: "calendario_sin_permiso" };
    const prendas = { message: "No tienes permiso para cambiar la temporada de las prendas.", code: "42501", hint: "temporada_sin_permiso" };
    expect(traducirError(calendario, "cambiar la fecha")).toBe(calendario.message);
    expect(traducirError(prendas, "guardar la temporada")).toBe(prendas.message);
  });

  it("los del fondo por rendir (ADR-0362 fase 6) también: dicen qué hacer, sin «Código:»", () => {
    const propio = { message: "Nadie se entrega plata a sí mismo: que lo haga otra persona con el módulo Fondos por rendir.", code: "42501", hint: "fondo_propio" };
    const ajeno = { message: "Desde tu fondo pagas tú: elige tu nombre en «Responsable».", code: "42501", hint: "fondo_ajeno" };
    expect(traducirError(propio, "entregar la plata")).toBe(propio.message);
    expect(traducirError(ajeno, "registrar el pago", { confirmarAntesDeRepetir: true })).toBe(ajeno.message);
  });

  it("los de las ofertas de una campaña («Tres preguntas»): dicen qué módulo falta, sin «Código:»", () => {
    // Desde ADR-0534 activar, cambiar y retirar ya no esperan a un líder: el único rechazo de permiso es no tener la llave de campañas.
    const modulo = { message: "Registrar una oferta necesita el módulo «Campañas», «Campañas de la tienda web» o «Insignias» en tu rol.", code: "42501", hint: "oferta_sin_modulo" };
    expect(traducirError(modulo, "guardar la oferta")).toBe(modulo.message);
  });

  it("un 42501 de otro origen no se cuela por la regla de temporadas", () => {
    const salida = traducirError({ message: "permission denied for table temporadas", code: "42501", hint: null }, "guardar la temporada");
    expect(salida).toContain("Código:");
  });

  it("las dos redes del calendario (sin hint) se dicen en palabras de tienda, no con «Código:»", () => {
    const lejos = traducirError(
      { code: "23514", message: 'new row for relation "temporada_fechas" violates check constraint "temporada_fechas_cerca_de_su_estacion"' },
      "guardar la fecha de la estación",
    );
    expect(lejos).toMatch(/demasiado lejos del inicio normal de su estación/);
    expect(lejos).not.toMatch(/\d+ días/); // sin el número: si la base cambia la holgura, la frase no miente
    const repetida = traducirError(
      { code: "23505", message: 'duplicate key value violates unique constraint "temporada_fechas_inicio_unico"' },
      "guardar la fecha de la estación",
    );
    expect(repetida).toBe("Otra estación ya empieza en ese mismo instante. Elige otra hora.");
  });
});

// ADR-0263 (20260929045000): corregir el color y la talla de una variante que ya existe. Las funciones dicen qué pasó y
// qué hacer, con el código de la variante que ya está; dos de sus rechazos llegan con 42501 (permiso) y no deben caer al
// genérico con «Código:».
describe("corregir color y talla de una variante (ADR-0263)", () => {
  it("los rechazos con hint pasan tal cual, también los de permiso (42501)", () => {
    const casos = [
      { message: "El color, la talla y el código de una variante se corrigen desde su ficha, no directo.", code: "42501", hint: "identidad_variante" },
      { message: "No tienes permiso para corregir el color o la talla de una prenda.", code: "42501", hint: "catalogo_sin_permiso" },
      {
        message: "La variante BOD-0003-S ya salió con una clienta (venta, separación en Apartados o cambio): solo un líder puede corregir su color o su talla.",
        code: "42501",
        hint: "correccion_solo_lider",
      },
      {
        message: "Ya existe Negro S en esta prenda (BOD-0003-NEG-S), pero está desactivada: reactívala en vez de corregir esta.",
        code: "P0001",
        hint: "variante_ya_existe",
      },
      {
        message: "Esta prenda quedaría con variantes «Sin color» junto a otras con color. Ponle color a las que no lo tienen o desactívalas.",
        code: "P0001",
        hint: "mezcla_sin_color",
      },
    ];
    for (const c of casos) expect(traducirError(c, "guardar el producto")).toBe(c.message);
  });

  it("el candado de identidad (nulls not distinct) dice que «Sin color» cuenta como un color, sin citar a Postgres", () => {
    const salida = traducirError(
      { message: 'duplicate key value violates unique constraint "variantes_identidad_unica"', code: "23505" },
      "guardar el producto",
    );
    expect(salida).toContain("«Sin color» cuenta como un color");
    expect(salida).not.toContain("variantes_identidad_unica");
    // La talla ya no se compara por texto («M» = «m»): es de la lista cerrada.
    expect(salida).not.toContain("Única");
  });

  it("un 42501 sin esos hints sigue sin colarse", () => {
    expect(traducirError({ message: "permission denied for table variantes", code: "42501", hint: "otra_cosa" }, "guardar el producto")).toContain("Código:");
  });
});

describe("sin el módulo (hint `<módulo>_sin_modulo`, ADR-0249 actualización 2026-09-28)", () => {
  // Lo que escribe `retail.fn_exigir_modulo('clientas')` en las 11 funciones de la ficha de clienta.
  const clientas = {
    message: "Tu rol no tiene el módulo «Clientas». Pídele al líder que lo active en Roles y accesos.",
    code: "42501",
    hint: "clientas_sin_modulo",
  };

  it("buscar o guardar una clienta sin el módulo dice qué pedir, tal cual lo dice la base, y no manda a reintentar", () => {
    const salida = traducirError(clientas, "buscar la clienta");
    expect(salida).toBe(clientas.message);
    expect(salida).not.toContain("Vuelve a intentar");
    expect(salida).not.toContain("Código:");
  });

  it("Compras simple: la base aún dice «Mi plata para compras» y la persona busca «Mis compras» (el nombre del módulo en el menú)", () => {
    const comprar = { message: "Cerrar la ronda necesita el módulo «Mi plata para compras» en tu rol", code: "42501", hint: "ordenes_compra_sin_modulo" };
    const salida = traducirError(comprar, "cerrar tu ronda");
    expect(salida).toBe("Cerrar la ronda necesita el módulo «Mis compras» en tu rol");
    expect(salida).not.toContain("Mi plata");
    expect(salida).not.toContain("Código:");
    // Una base que ya dice «Mis compras» (migraciones nuevas) no cambia.
    expect(traducirError({ ...comprar, message: "Crear una marca desde una compra necesita el módulo «Mis compras» en tu rol" }, "crear la marca")).toBe("Crear una marca desde una compra necesita el módulo «Mis compras» en tu rol");
  });

  it("vale para cualquier módulo con la misma forma de hint: el de «Ajustar stock», que llega con 42501, deja de caer al genérico", () => {
    const ajuste = { message: "Tu rol no tiene el módulo «Ajustar stock» — pídele a una líder de tu sede que lo ajuste", code: "42501", hint: "ajuste_sin_modulo" };
    expect(traducirError(ajuste, "ajustar el stock")).toBe(ajuste.message);
  });

  it("no gana sobre el responsable: un 42501 del combo sigue diciendo qué elegir", () => {
    const salida = traducirError({ message: "falta el responsable", code: "42501", hint: "responsable_requerido" }, "registrar la clienta");
    expect(salida).toContain("Responsable");
  });

  it("un 42501 sin ese hint (o con uno que solo se le parece) sigue cayendo al genérico, con su código", () => {
    expect(traducirError({ message: "permission denied for table clientas", code: "42501", hint: null }, "buscar la clienta")).toContain("Código:");
    expect(traducirError({ message: "x", code: "42501", hint: "clientas_sin_modulo_viejo" }, "buscar la clienta")).toContain("Código:");
    expect(traducirError({ message: "x", code: "42501", hint: "Clientas_sin_modulo" }, "buscar la clienta")).toContain("Código:");
  });

  it("esSinModulo: sí con el hint y un mensaje; no sin mensaje, sin hint, con otro hint, ni sin error", () => {
    expect(esSinModulo(clientas)).toBe(true);
    expect(esSinModulo({ ...clientas, message: "" })).toBe(false);
    expect(esSinModulo({ ...clientas, hint: null })).toBe(false);
    expect(esSinModulo({ ...clientas, hint: "responsable_requerido" })).toBe(false);
    expect(esSinModulo(null)).toBe(false);
  });
});

// ---- Costo atípico (2026-09-30, 20260930120000 y siguientes). La base rechaza un costo por prenda fuera de lo normal con el
// nombre estable `costo_atipico`; a quien no es líder (no ve montos) le dice `costo_atipico_sin_lider`, sin cifras. La
// segunda marca CONTIENE a la primera: si alguien reordena las huellas, el integrante lee el aviso del líder (o al revés).

describe("traduce el costo atípico", () => {
  it("un integrante lee que un líder debe confirmarlo, sin cifras", () => {
    const salida = traducirError({ message: "costo_atipico_sin_lider", details: null, code: "P0001" }, "cerrar la orden");
    expect(salida).toContain("solo un líder puede confirmarlo");
    expect(salida).not.toContain("costo_atipico");
    expect(salida).not.toMatch(/S\/|[0-9]/);
  });

  it("el orden de las huellas importa: `costo_atipico_sin_lider` NO cae en la frase de `costo_atipico`", () => {
    const sinLider = traducirError({ message: "costo_atipico_sin_lider", code: "P0001" }, "cerrar la orden");
    const lider = traducirError({ message: "costo_atipico", details: '{"motivo":"sube"}', code: "P0001" }, "cerrar la orden");
    expect(sinLider).not.toBe(lider);
    expect(lider).toContain("fuera de lo normal");
    expect(lider).not.toContain("solo un líder puede confirmarlo");
  });

  it("si el líder llega aquí (una pantalla que no armó la confirmación), no ve el JSON crudo", () => {
    const salida = traducirError({ message: "costo_atipico", details: '{"motivo":"sube","costo_unitario":70}', code: "P0001" }, "cerrar la orden");
    expect(salida).not.toContain("{");
    expect(salida).not.toContain("costo_atipico");
  });
});

// ADR-0288 (20260930160000): el documento de la clienta tiene tipo, y la venta se liga a su ficha. Dos de los rechazos no
// llegan como P0001 (22023 el formato, 23505 el documento de otra ficha): sin su hint caerían al genérico con «Código:».
describe("documento de la clienta y venta ligada a su ficha (ADR-0288)", () => {
  it("los rechazos con hint pasan tal cual, también los que no son P0001", () => {
    const casos = [
      { message: "El DNI tiene 8 dígitos.", code: "22023", hint: "documento_invalido" },
      { message: "El pasaporte tiene de 6 a 12 letras o números, sin guiones.", code: "22023", hint: "documento_invalido" },
      {
        // Desde 20261015054000 ya no se unen fichas: el mensaje dice de qué ficha es el documento.
        message:
          "Ese documento ya es de la ficha de Ana Pérez (C-0012, archivada). Un documento es de una sola persona: búscala en Clientes y corrige la que esté mal.",
        code: "23505",
        hint: "documento_de_otra_ficha",
      },
      // Un correo es de una sola persona (20261015054000): el mensaje no dice de quién es.
      { message: "Ese correo ya está registrado con los datos de otra persona.", code: "23505", hint: "correo_repetido" },
      // «Editar» de la ficha (20261015123000): el de otra ficha SÍ dice de cuál (lo ve quien edita fichas), y el mal escrito.
      {
        message: "Ese correo ya es de la ficha de Ana Pérez (C-0012). Un correo es de una sola persona: búscala en Clientes y corrige la que esté mal.",
        code: "23505",
        hint: "correo_de_otra_ficha",
      },
      {
        message: "Con ese correo entra a la tienda online la ficha de Dani Ríos. Un correo es de una sola persona: usa otro para esta ficha.",
        code: "23505",
        hint: "correo_de_otra_ficha",
      },
      { message: "Revisa el correo: parece incompleto. Si no lo tiene, déjalo vacío.", code: "22023", hint: "correo_invalido" },
      {
        message: "Esta clienta pidió borrar sus datos: la venta no se puede guardar a su nombre. Quítala del ticket y vende sin clienta.",
        code: "P0001",
        hint: "clienta_anonimizada",
      },
      { message: "Esa clienta ya no está en la libreta. Quítala del ticket y vuelve a buscarla.", code: "P0001", hint: "clienta_no_existe" },
    ];
    for (const c of casos) {
      const salida = traducirError(c, "guardar la clienta");
      expect(salida).toBe(c.message);
      expect(salida).not.toContain("Código:");
    }
  });

  it("sin mensaje de la base, cada hint tiene su frase de respaldo (nunca el genérico)", () => {
    for (const hint of ["documento_invalido", "documento_de_otra_ficha", "correo_repetido", "correo_de_otra_ficha", "correo_invalido", "clienta_anonimizada", "clienta_no_existe"]) {
      const salida = traducirError({ message: "", code: "22023", hint }, "registrar la venta");
      expect(salida, hint).not.toContain("Código:");
      expect(salida.length, hint).toBeGreaterThan(20);
      // Ya no se unen fichas (Felipe 2026-10-14): ninguna frase manda a «unir».
      expect(salida, hint).not.toMatch(/unir|[uú]nelas/i);
    }
  });

  it("el único por documento, si algún camino inserta directo, se explica sin citar el índice", () => {
    const salida = traducirError(
      { message: 'duplicate key value violates unique constraint "clientas_documento_unico"', code: "23505" },
      "registrar la clienta",
    );
    expect(salida).toContain("Ya hay un cliente con ese documento");
    expect(salida).not.toContain("clientas_documento_unico");
  });

  it("un 23505 cualquiera con otro hint no se hace pasar por documento repetido", () => {
    expect(traducirError({ message: "duplicate key value", code: "23505", hint: "otra_cosa" }, "registrar la clienta")).toContain("Código:");
  });
});

// ADR-0288 tanda 1c (20260930230200): el canje del cumpleaños en `registrar_venta`. Llegan como P0001 con su frase; si la
// frase no llega, cada hint tiene la suya (nunca el genérico con «Código:»).
// /chaos de Clientes 2026-10-15 (20261015154000, ADR-0416): la ficha vacía y el cumpleaños que no existe rebotan en castellano.
describe("la ficha de un cliente (ADR-0416)", () => {
  it("una ficha sin documento, nombre ni celular", () => {
    expect(
      traducirError({ message: 'new row for relation "clientas" violates check constraint "clientas_con_algun_dato"', code: "23514" }, "registrar la clienta"),
    ).toBe("La ficha necesita al menos el documento, el nombre o el celular.");
  });
  it("un cumpleaños que no existe", () => {
    expect(
      traducirError({ message: 'new row for relation "clientas" violates check constraint "clientas_cumple_fecha_real"', code: "23514" }, "registrar la clienta"),
    ).toBe("Ese cumpleaños no existe: revisa el día y el mes.");
  });
});

// Programa de puntos (2026-10-19): el cupón del Club en `registrar_venta` y el canje de puntos. El 10 % de cumpleaños y el vale de
// aniversario se retiraron: la base los rechaza con `beneficio_retirado`.
describe("club: el cupón y los puntos (programa de puntos)", () => {
  const HINTS = [
    "cupon_no_existe",
    "cupon_ya_usado",
    "cupon_vencido",
    "cupon_compra_minima",
    "cupon_cubre_todo",
    "cupon_sin_monto",
    "cupon_descuento_distinto",
    "club_un_cupon_por_compra",
    "beneficio_retirado",
    "puntos_insuficientes",
    "canje_menor_al_minimo",
    "canje_no_multiplo",
  ];

  it("el mensaje de la base pasa tal cual", () => {
    for (const hint of HINTS) {
      const message = `Mensaje de la base para ${hint}.`;
      expect(traducirError({ message, code: "P0001", hint }, "registrar la venta"), hint).toBe(message);
    }
  });

  it("sin mensaje de la base, cada hint tiene su frase de respaldo en castellano", () => {
    for (const hint of HINTS) {
      const salida = traducirError({ message: "", code: "P0001", hint }, "registrar la venta");
      expect(salida, hint).not.toContain("Código:");
      expect(salida, hint).toMatch(/cupón|puntos|club/);
    }
  });
});

// ADR-0288 tanda 1b (20260930200000): el club, sus dos permisos y el WhatsApp de cada tienda. Sus rechazos traen un hint
// estable; algunos llegan con 22023 o 23514 y sin él caerían al genérico con «Código:».
describe("club de clientas: socia, publicidad y WhatsApp de la tienda (ADR-0288 tanda 1b)", () => {
  const HINTS = [
    "club_sin_texto",
    "celular_invalido",
    "no_es_socia",
    "socia_sin_celular",
    "whatsapp_tienda_invalido",
    "socia_sin_documento",
    "club_texto_cambio",
    // Camino B (ADR-0288 act. c).
    "ya_tiene_publicidad",
    "celular_con_publicidad",
  ];

  it("el mensaje de la base pasa tal cual, con cualquier código", () => {
    for (const [hint, code] of [
      ["club_sin_texto", "P0001"],
      ["celular_invalido", "22023"],
      ["no_es_socia", "P0001"],
      ["socia_sin_celular", "23514"],
      ["whatsapp_tienda_invalido", "22023"],
      ["socia_sin_documento", "23514"],
      ["club_texto_cambio", "P0001"],
      ["ya_tiene_publicidad", "P0001"],
      ["celular_con_publicidad", "P0001"],
    ] as const) {
      const message = `Mensaje de la base para ${hint}.`;
      const salida = traducirError({ message, code, hint }, "unirla al club");
      expect(salida, hint).toBe(message);
      expect(salida, hint).not.toContain("Código:");
    }
  });

  it("sin mensaje de la base, cada hint tiene su frase de respaldo (nunca el genérico)", () => {
    for (const hint of HINTS) {
      const salida = traducirError({ message: "", code: "22023", hint }, "guardar el WhatsApp de la tienda");
      expect(salida, hint).not.toContain("Código:");
      expect(salida.length, hint).toBeGreaterThan(20);
    }
  });

  it("camino B: las dos frases nuevas dicen qué pasa con su publicidad", () => {
    expect(traducirError({ message: "", code: "P0001", hint: "ya_tiene_publicidad" }, "mostrar su QR")).toMatch(/Ya recibe novedades/);
    expect(traducirError({ message: "", code: "P0001", hint: "celular_con_publicidad" }, "editar la ficha")).toBe(
      "Cambió su celular: pierde la publicidad hasta que la vuelva a pedir desde el número nuevo."
    );
  });
});

describe("clasificarFalloDeSubida — ¿esto que falló al subir es un rechazo de verdad?", () => {
  it("sin red, ni llegó al servidor: «red»", () => {
    expect(clasificarFalloDeSubida({ message: "TypeError: Failed to fetch" })).toBe("red");
  });

  it("un 504 sin código de Postgres (se cortó en el camino) es pasajero, NO rechazo: la venta pudo haberse guardado", () => {
    expect(clasificarFalloDeSubida({ message: "upstream request timeout", code: "" }, 504)).toBe("pasajero");
    expect(clasificarFalloDeSubida({ message: "upstream request timeout" }, 504)).toBe("pasajero");
  });

  it("un deadlock o un choque de transacciones (con código) es pasajero", () => {
    expect(clasificarFalloDeSubida({ message: "deadlock detected", code: "40P01" }, 400)).toBe("pasajero");
    expect(clasificarFalloDeSubida({ message: "could not serialize access", code: "40001" }, 409)).toBe("pasajero");
  });

  it("un error SIN código y con estado 4xx (el servidor no dio veredicto) también se reintenta", () => {
    expect(clasificarFalloDeSubida({ message: "Bad gateway html" }, 404)).toBe("pasajero");
    expect(clasificarFalloDeSubida({ message: "excepción del cliente" }, null)).toBe("pasajero");
  });

  // Auditoría del 2026-12-29 (OF4 y CM2): estos tres dejaban una venta ya cobrada rechazada para siempre.
  it("la sesión venció y el pedido salió sin nombre (401): espera, no rechazo", () => {
    expect(clasificarFalloDeSubida({ message: "permission denied for function registrar_venta", code: "42501" }, 401)).toBe("espera");
    expect(clasificarFalloDeSubida({ message: "JWT expired", code: "PGRST301" }, 401)).toBe("espera");
  });

  it("la caja está cerrada: espera a que se abra, con el hint nuevo o con el texto de una base anterior", () => {
    expect(clasificarFalloDeSubida({ message: "otro texto", code: "P0001", hint: "sin_caja_abierta" }, 400)).toBe("espera");
    expect(clasificarFalloDeSubida({ message: "No hay una caja abierta en esta ubicación — ábrela antes de registrar una venta", code: "P0001" }, 400)).toBe("espera");
  });

  it("la API está recargando el esquema (404 con código de PostgREST): pasajero", () => {
    expect(clasificarFalloDeSubida({ message: "Could not find the function retail.registrar_venta in the schema cache", code: "PGRST202" }, 404)).toBe("pasajero");
    expect(clasificarFalloDeSubida({ message: "function does not exist", code: "42883" }, 404)).toBe("pasajero");
  });

  it("…pero en línea ese 404 se muestra: no manda a la cola lo que se está guardando ahora", () => {
    expect(debeEncolarse({ message: "Could not find the function", code: "PGRST202" }, 404)).toBe(false);
  });

  it("la base respondió con código y no es «intenta de nuevo»: rechazo definitivo", () => {
    expect(clasificarFalloDeSubida({ message: "Esta caja ya está cerrada", code: "P0001" }, 400)).toBe("definitivo");
    expect(clasificarFalloDeSubida({ message: "permission denied", code: "42501" }, 403)).toBe("definitivo");
    expect(clasificarFalloDeSubida({ message: "Stock insuficiente", code: "P0001" }, 400)).toBe("definitivo");
  });
});

// ADR-0328 (20261004204000, en producción desde el 5-oct): `regularizar_prenda` rechaza a quien vendió la prenda (salvo el líder firmando
// él mismo) con 42501 y un hint propio. Sin su huella caería al genérico con «Código: …»; y no es un rechazo del combo «Responsable».
// /chaos de Compras 2026-10-15 (ADR-0421): una factura que vence antes de emitirse rebota en castellano.
describe("las fechas de una factura de compra", () => {
  it("el vencimiento antes de la emisión", () => {
    expect(
      traducirError({ message: 'new row for relation "compras" violates check constraint "compras_vence_despues_de_emitir"', code: "23514" }, "registrar el comprobante"),
    ).toMatch(/vencimiento no puede ser anterior a la emisión/);
  });
});

describe("regularizar una prenda", () => {
  // ADR-0534: quien vendió ya puede regularizar su propia venta; lo que falta es el módulo Existencias para la cola.
  it("la cola sin el módulo Existencias dice dónde se hace, sin «líder» y sin «Código:»", () => {
    const salida = traducirError({ code: "42501", message: "cola_sin_modulo", hint: "Cerrar la cola de una tienda necesita el módulo Existencias (ADR-0534)" }, "cerrar la cola");
    expect(salida).toBe("Esto se hace desde Existencias: pide que le den ese módulo a tu rol.");
    expect(salida).not.toMatch(/líder/);
  });

  // La base nombra la sede en el mensaje; pasa tal cual (P0001), sin caer al genérico.
  it("una prenda todavía sin cargar en la sede: el mensaje de la base, con su sede", () => {
    const mensaje =
      "Esta prenda todavía no está cargada en Tienda Trujillo: primero cárgala con su stock inicial (la carga de Tienda Trujillo sigue abierta), con lo que hay hoy en la tienda sin la vendida, y vuelve a regularizarla.";
    expect(traducirError({ code: "P0001", message: mensaje, hint: "prenda_sin_cargar_en_sede" }, "regularizar la prenda")).toBe(mensaje);
  });

  // Con la carga inicial de la sede cerrada, la salida es «Encontré prendas»; también pasa tal cual.
  it("una prenda sin cargar en una sede con la carga cerrada: el mensaje de la base, con su fecha", () => {
    const mensaje =
      "La carga de Tienda Trujillo se cerró el 15-oct y esta prenda nunca se cargó ahí: regístrala con «Encontré prendas» (lo que hay hoy en la tienda, sin la vendida) y después regulariza.";
    expect(traducirError({ code: "P0001", message: mensaje, hint: "prenda_sin_cargar_carga_cerrada" }, "regularizar la prenda")).toBe(mensaje);
  });

  // «Perdió la etiqueta» ya no descuenta de Cuarentena ni de lo apartado; el mensaje lo dice.
  it("sin unidades libres para descontar: dice que las apartadas y las de Cuarentena no cuentan", () => {
    const salida = traducirError(
      { code: "P0001", message: "prenda_sin_stock_para_descontar", hint: "Esa prenda no tiene stock en esta sede. Si llegó en un lote que se contó sin ella, elige «llegó nueva»." },
      "regularizar la prenda",
    );
    expect(salida).toContain("las apartadas y las de Cuarentena no cuentan");
  });
});

// /chaos 2026-10-13: los candados de montos de Ventas y Caja (20261013204000) hablan en castellano si saltan.
describe("montos de Ventas y Caja", () => {
  it("el vuelto de más y el monto que no es número", () => {
    expect(
      traducirError({ message: 'new row for relation "venta_pagos" violates check constraint "venta_pagos_recibido_con_tope"', code: "23514" }, "registrar la venta"),
    ).toMatch(/vuelto pasa de S\/\u00a0500/);
    expect(
      traducirError({ message: 'new row for relation "cajas" violates check constraint "cajas_montos_finitos"', code: "23514" }, "abrir la caja"),
    ).toMatch(/no es un número válido/);
  });
});

// ADR-0415: un precio o un costo de más de S/ 5 000 rebota en castellano.
describe("el tope del precio de una prenda", () => {
  it("dice qué revisar", () => {
    expect(
      traducirError({ message: 'new row for relation "variantes" violates check constraint "variantes_precio_con_tope"', code: "23514" }, "guardar el producto"),
    ).toMatch(/pasa de S\/ 5000: revisa que no falte el punto/);
  });
});

// /chaos de Catálogo 2026-10-14 (20261014182000): el precio NaN y los nombres sin tope rebotan en castellano.
describe("montos y nombres de Catálogo", () => {
  it("un precio o costo que no es número", () => {
    expect(
      traducirError({ message: 'new row for relation "variantes" violates check constraint "variantes_montos_finitos"', code: "23514" }, "guardar el producto"),
    ).toMatch(/no es un número válido/);
  });
  it("un nombre demasiado largo", () => {
    expect(
      traducirError({ message: 'new row for relation "productos" violates check constraint "productos_textos_con_tope"', code: "23514" }, "guardar el producto"),
    ).toMatch(/demasiado largo/);
  });
});

// /chaos de Finanzas 2026-10-14 (20261015002000, ADR-0412): un monto de más de S/ 1 000 000 rebota en castellano.
describe("montos con tope de Finanzas", () => {
  it("un gasto o un movimiento de dinero de más de un millón", () => {
    for (const candado of ["gastos_monto_con_tope", "movimientos_dinero_monto_con_tope"]) {
      expect(
        traducirError({ message: `new row for relation "gastos" violates check constraint "${candado}"`, code: "23514" }, "registrar el gasto"),
      ).toMatch(/pasa de S\/\u00a01 000 000/);
    }
  });
  it("un gasto que cierra un fijo ya cerrado dice qué pasó en vez de «Vuelve a intentar» (que nunca funciona)", () => {
    const frase = traducirError({ message: "Ese gasto fijo ya tiene su gasto de este mes.", code: "23505" }, "registrar el gasto");
    expect(frase).toMatch(/ya tiene su gasto de este mes/);
    expect(frase).toMatch(/Fijos del mes/);
    expect(frase).not.toMatch(/Vuelve a intentar/);
  });
  it("el vuelto con tope sigue con su propia frase", () => {
    expect(
      traducirError({ message: 'new row for relation "venta_pagos" violates check constraint "venta_pagos_recibido_con_tope"', code: "23514" }, "cobrar"),
    ).toMatch(/vuelto pasa de S\/\u00a0500/);
  });
});

// Mis compras, candados de la auditoría (20261027231000): la frase de la base llega tal cual, también la de permiso (`42501`).
describe("Mis compras: candados de la auditoría", () => {
  it("confirmar la plata «Ya tenía» es del líder y la frase dice a quién pedírselo", () => {
    const mensaje = "La plata que ya tenía antes de usar el sistema la confirma un líder: no sale de ningún banco. Pídele a un líder que la confirme.";
    expect(traducirError({ message: mensaje, code: "42501", hint: "plata_ya_tenia_solo_lider" }, "confirmar la plata")).toBe(mensaje);
  });
  it("una plata confirmada no se anula aparte: la frase de la base pasa tal cual", () => {
    const mensaje = "Es plata que una compradora anotó y Compras ya confirmó: no se anula aparte.";
    expect(traducirError({ message: mensaje, code: "P0001", hint: "movimiento_de_plata_anotada" }, "anular la entrega")).toBe(mensaje);
  });
});

// Avisos, «Editar mensajes» (20261020144000): el mensaje de la base pasa tal cual (dice qué está mal); sin él, su respaldo.
describe("club: editar los mensajes de los avisos", () => {
  it("el mensaje de la base pasa tal cual y hay respaldo en castellano", () => {
    for (const hint of ["mensaje_aviso_invalido", "avisos_otra_tienda"]) {
      expect(traducirError({ message: "Falta {nombre}.", code: "22023", hint }, "guardar los mensajes"), hint).toBe("Falta {nombre}.");
      expect(traducirError({ message: "", code: "42501", hint }, "guardar los mensajes"), hint).toMatch(/mensaje/);
    }
  });
});

describe("«una tela con sus colores» (ADR-0554, revisión del 28-oct): ningún candado de la tela sale como «Vuelve a intentar»", () => {
  it("lo que la función levanta con su propio mensaje pasa tal cual (P0001), también lo que llega con otro código por su hint", () => {
    expect(traducirError({ message: "Ya existe «Milano Melange» (MM-01): ponle otro nombre a esta tela.", code: "P0001", hint: "material_ya_existe" }, "guardar los cambios de la tela")).toBe("Ya existe «Milano Melange» (MM-01): ponle otro nombre a esta tela.");
    expect(traducirError({ message: "Editar una tela es del líder.", code: "42501", hint: "editar_material_sin_lider" }, "guardar los cambios de la tela")).toBe("Editar una tela es del líder.");
    expect(traducirError({ message: "El saldo inicial, con su costo, lo anota el líder.", code: "42501", hint: "saldo_sin_lider" }, "crear la tela")).toBe("El saldo inicial, con su costo, lo anota el líder.");
    expect(traducirError({ message: "El tejido y la merma son de la tela, no de cada color: cámbialos en la tela.", code: "23514", hint: "copia_de_la_tela" }, "guardar la ficha")).toContain("cámbialos en la tela");
  });
  it("retirar un color (20261029014000): lo que la base dice de saldo, órdenes, recetas y permiso llega tal cual, también con el código de restricción", () => {
    const casos: [string, string, string][] = [
      ["Este color todavía tiene 9 m en Taller: solo se retira un color sin saldo.", "23514", "retirar_color_con_compromisos"],
      ["Este color está en la orden OP-000009, que sigue en proceso: termínala o quítalo de ella primero.", "23514", "retirar_color_con_compromisos"],
      ["Retirar un color es del líder.", "42501", "retirar_color_sin_lider"],
      ["Ese color ya no existe. Actualiza la pantalla.", "P0001", "retirar_color_no_existe"],
      ["Solo se retira el color de una tela. Este insumo no es el color de ninguna.", "23514", "retirar_color_sin_tela"],
      ["El color CAR-01-ALB está retirado: no se le ingresa tela. Si lo necesitas otra vez, avisa al líder.", "23514", "insumo_retirado"],
    ];
    for (const [message, code, hint] of casos) expect(traducirError({ message, code, hint }, "retirar el color")).toBe(message);
  });
  it("las restricciones sin mensaje propio se explican sin citar el índice", () => {
    const casos: [string, string, string][] = [
      ['new row for relation "insumos" violates check constraint "insumos_tela_en_metros"', "23514", "se lleva en metros"],
      ['duplicate key value violates unique constraint "insumos_codigo_clave_unico"', "23505", "Ya hay un insumo con ese código"],
      ['duplicate key value violates unique constraint "materiales_nombre_tipo_medida_unico"', "23505", "Ya existe una ficha con ese nombre y esa medida"],
      ['duplicate key value violates unique constraint "insumos_material_color_unico"', "23505", "Ese color ya está en la tela"],
      ['new row for relation "materiales" violates check constraint "materiales_medidas_plausibles"', "23514", "El ancho va en centímetros"],
    ];
    for (const [message, code, esperado] of casos) {
      const salida = traducirError({ message, code }, "guardar la tela");
      expect(salida, message).toContain(esperado);
      expect(salida, message).not.toContain("Vuelve a intentar");
      expect(salida, message).not.toMatch(/insumos_|materiales_/);
    }
  });
  it("con el deshacer pegado (las funciones ya no son de `authenticated`) NO dice que se cerró la sesión: dice que crear o editar telas está desactivado", () => {
    for (const [funcion, esperado] of [["crear_material", "Crear telas está desactivado"], ["agregar_colores_a_material", "Sumar colores a una tela está desactivado"], ["editar_material", "Editar telas está desactivado"]] as const) {
      const salida = traducirError({ message: `permission denied for function ${funcion}`, code: "42501" }, "guardar la tela");
      expect(salida, funcion).toContain(esperado);
      expect(salida, funcion).toContain("No se guardó nada");
      expect(salida, funcion).not.toMatch(/sesión|entrar/i);
    }
    // Y las demás funciones siguen diciendo lo de siempre.
    expect(traducirError({ message: "permission denied for function registrar_venta", code: "42501" }, "registrar la venta")).toContain("vuelve a entrar");
  });
  it("un choque de versión al editar la tela dice lo que la base dice, para ofrecer «Recargar»", () => {
    const error = { message: "Otra persona cambió esta tela mientras la editabas. Actualiza la pantalla para ver sus cambios.", code: "PT409", hint: "version_cambiada" };
    expect(esVersionCambiada(error)).toBe(true);
    expect(traducirError(error, "guardar los cambios de la tela")).toBe("Otra persona cambió esta tela mientras la editabas. Actualiza la pantalla para ver sus cambios.");
  });
});

describe("«Anotar por otra persona» (ADR-0741): sus frenos salen con la frase de la base, sin «Código:»", () => {
  it("muestra qué hacer", () => {
    for (const hint of ["solo_propietario", "por_cuenta_sin_acceso", "por_cuenta_no_permitido", "por_cuenta_requerido"]) {
      const message = "A esa persona no se le puede anotar: ya no está activa o no compra. Toca «Salir».";
      expect(traducirError({ message, code: "42501", hint }, "anotar el gasto")).toBe(message);
    }
  });
});
