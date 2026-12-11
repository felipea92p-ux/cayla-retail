# El módulo de producto de CAYLA: lo mejor que tiene y lo que le sirve a Coddvisor

Fecha: 2026-12-11. Rama leída: `main` al día (b418ee894). Coddvisor leído en `/Volumes/CAYLA-SSD/Developer/coddvisor` (8a1f792).

## 0. El tamaño real

«Todo el código» del módulo de producto son unas **33 mil líneas** de aplicación y una parte grande de las **1355 migraciones**:

| Capa | Dónde | Líneas |
|---|---|---|
| Rutas y componentes | `app/(app)/productos/**`, `components/alta-producto`, `ficha-producto`, `fusionar-productos`, `atributos` | ~19 100 |
| Reglas puras y lectura | `lib/` (alta, catálogo, colores, tallas, atributos, precio, códigos, fusión, pistola) | ~13 600 |
| Base | `supabase/migrations/` (vocabulario cerrado, códigos, identidad de variante, fusión, precio por sede, historial) | repartido en ~80 migraciones |

Copiarlo entero a Coddvisor no sirve: Coddvisor tiene otras bases (`tenant_id` en cada clave, UUID v7 que crea quien origina el
dato, importes de 4 decimales con moneda, nada de `ENUM` ni `sequence`, sin conexión primero, «nada fijo en el código»). Lo que se
lleva son **las decisiones y las funciones puras**. Abajo va cada una con su código y su ruta.

---

## 1. Lo mejor de la base

### 1.1 El código del modelo sin huecos: una tabla, no una `sequence`

`supabase/migrations/20260912235500_vocabulario_cerrado.sql:136-159`

```sql
create table retail.codigos_correlativos (
  prefijo text primary key,
  ultimo integer not null default 0 check (ultimo >= 0),
  updated_at timestamptz not null default now()
);
-- Sin policy de escritura: solo la toca fn_siguiente_correlativo (security definer).

create or replace function retail.fn_siguiente_correlativo(p_prefijo text)
returns integer language plpgsql security definer set search_path = retail, public
as $$
declare v_n integer;
begin
  insert into codigos_correlativos (prefijo, ultimo) values (p_prefijo, 1)
    on conflict (prefijo) do update set ultimo = codigos_correlativos.ultimo + 1, updated_at = now()
    returning ultimo into v_n;
  return v_n;
end $$;
```

Por qué es buena: una `sequence` quema el número si la venta o el alta se deshace, y quedan huecos (BLU-0007, BLU-0009…). La fila
toma el candado, y el número es atómico y continuo. Un trigger (`variantes_asignar_codigo`, misma migración, línea 240) lo acuña en
**todo** insert, así ningún camino nuevo se olvida de ponerlo.

**Para Coddvisor:** encaja con su BD-06, que prohíbe las `sequence`. La clave pasa a ser `(tenant_id, prefijo)`. El código es
`PREFIJO-0001` para el modelo y `PREFIJO-0001-COLOR-TALLA` para la variante (`lib/alta-producto.ts:81-88`).

### 1.2 La identidad de la variante la cuida la base

`supabase/migrations/20260929045000_corregir_siempre_color_y_talla_de_variantes.sql:232` y `:305`

```sql
create unique index variantes_identidad_unica
  on retail.variantes (producto_id, talla_id, color_codigo) nulls not distinct;

create or replace trigger variantes_identidad_solo_por_funcion
  before update of color_codigo, talla_id, codigo, producto_id on retail.variantes
  for each row execute function retail.fn_variante_identidad_solo_por_funcion();
```

- `nulls not distinct`: sin talla y sin color hay **una** variante. Sin esa cláusula, Postgres deja crear dos «sin talla» del
  mismo modelo.
- La talla, el color, el código y el modelo de una variante solo los cambia `fn_corregir_identidad_variante` (`:483`). Esa función
  conserva el id, el stock y la historia, recalcula el código **y deja sonando el código viejo** en `codigos_barras`. Una etiqueta
  ya impresa sigue funcionando en la caja.
- Un candado más (`fn_variantes_sin_mezcla_de_color`, `:320` en adelante): un modelo es «Sin color» o tiene colores, nunca las
  dos cosas a la vez. «Sin color S» junto a «Negro S» serían la misma talla vendida en dos filas.

**Para Coddvisor:** es la forma correcta de RF-CAT-01 (los cuatro niveles: sin variantes, talla, color, talla y color) y de su
caso «pasar un modelo por color a talla y color». La lección: **corregir la identidad es una función con nombre, nunca un
`update`**.

### 1.3 El stock es un libro y un resumen que nadie escribe a mano

- `movimientos` solo se anexa: el trigger `movimientos_inmutables` rechaza update y delete (`20260914165703:73`), y
  `movimientos_sin_truncate` impide vaciarla (`20260916200001:47`).
- `stock` solo tiene policy de lectura. La escribe `fn_aplicar_movimiento`, que la API no puede ejecutar
  (`20260920160000_apartar_stock.sql:101`, revoke en `:230`). Sus checks: `cantidad >= 0` y `apartada <= cantidad`.
- Un vigía diario compara el resumen con el libro (INV-01 `stock_igual_a_movimientos`,
  `20261109152000_vigia_de_invariantes.sql:294`).

**Para Coddvisor:** es RF-CAT-07 y RF-CAT-08 tal cual. Lo que Coddvisor agrega y CAYLA no tiene: el **dueño** de la unidad
(consignación) como tercer dato. CAYLA tiene «dónde» y «apartada», pero no «de quién»; la consignación de CLAURE se resolvió por
fuera (ADR-0558).

### 1.4 Dos personas editan la misma ficha: versión que sube sola

`20260924160000_edicion_simultanea_con_version.sql:20-30, 81, 154`. Un trigger hace `version = old.version + 1` en cada escritura,
venga de donde venga. `catalogo_actualizar_producto` recibe `p_version_esperada`, toma `for update` filtrando por esa versión y, si
no la encuentra, responde `PT409`. La pantalla dice «otra persona cambió esta ficha».

**Para Coddvisor:** su BD-09 ya pide `version` en los sellos. Falta usarla así en la puerta que edita.

### 1.5 Alta idempotente: el mismo modelo no nace dos veces

`crear_producto_con_variantes` (`20260918231100_alta_y_edicion_exigen_marca_y_proveedor.sql:68`):

1. Busca primero el `p_token` que manda el navegador. Si ya existe, devuelve el modelo creado y no crea otro: así sale bien el
   doble toque o el reintento sin red (`lib/useColaProductos.ts:26` encola el alta).
2. Frena un nombre idéntico. Si el nombre difiere en una letra, pide `p_confirmo_distinto`.
3. Valida que las tallas y los colores estén activos y habilitados para la categoría, rechaza celdas repetidas y pone las
   etiquetas, todo en la misma transacción.

**Para Coddvisor:** el `p_token` es su `op_id` (principio 7). Lo que conviene **no** copiar: CAYLA tiene cuatro funciones
hermanas (`_con_stock_inicial`, `_con_empresa`, `_con_llegada`) y la pantalla elige con un ternario
(`NuevoProductoForm.tsx:755-758`). En Coddvisor, una sola puerta con un parámetro de «cómo entra el stock».

### 1.6 Unir dos fichas duplicadas sin tocar el libro

`20261112210000_fusionar_productos.sql:94` (ADR-0650):

- Exige permiso de catálogo y toma `for update` sobre todas las fichas **en orden de id**, para no trabarse con otra fusión.
- Recalcula el plan con la **misma** función que la vista previa (`fn_fusion_productos_plan`): lo que vio la persona es lo que se
  hace.
- Guarda la ficha completa del duplicado antes de tocarlo (`producto_fusiones`).
- Las variantes se mudan de modelo. Si dos tienen la misma talla y color, las unidades pasan con una salida y una entrada de motivo
  `fusion_producto`, que no cuenta como pérdida. El libro no se edita.
- Una prueba falla si nace una tabla con FK a `productos` o `variantes` sin su regla de fusión.

**Para Coddvisor:** cuando la carga por hoja (RF-CAT-03) cree el mismo modelo dos veces, esto lo arregla. Es ola 3 o 4, pero el
diseño (fichas con `fusionado_en_id` y su check de coherencia) conviene dejarlo previsto desde la ola 0.

### 1.7 El precio por tienda: excepciones que se heredan

`fn_precios_en_sedes` (`20261031161000:79,124`, ADR-0370). La caja cobra lo primero que encuentra:

1. el obsequio en S/ 0;
2. la excepción de esa talla y color en esa tienda (`precios_sede_variante`);
3. el precio del modelo en esa tienda (`precios_sede_prenda`);
4. el precio de lista de la variante.

No son tantas filas como sedes por variante: una talla nueva hereda sola y nada se desfasa. Cada excepción lleva motivo (3
caracteres o más), hay un solo precio vigente por sede, y lo viejo se archiva, nunca se borra.

**Para Coddvisor:** sirve para el «precio por mayor» (ola 3) y para una segunda sede. Es la misma forma: lista + capas.

### 1.8 La campaña no se guarda en el precio

`lib/precio-de-hoy.ts:1-16`: el descuento de una campaña **no** se escribe en `variantes.precio`. Se calcula al cobrar
(`fn_descuento_campana`). Una campaña que termina devuelve sola el precio y nunca se descuenta dos veces. La caja calcula y la base
verifica, sin reescribir (ADR-0108).

---

## 2. Lo mejor de la aplicación: funciones puras que se llevan casi tal cual

Todas tienen su prueba al lado (`lib/x.ts` con `lib/x.test.ts`).

### 2.1 La matriz talla × color

`lib/alta-producto.ts:72`

```ts
/** Sin tallas ni colores elegidos = una sola variante (una correa, un gorro). */
export function construirCeldas(tallaIds: string[], colores: string[]): CeldaAlta[] {
  const tallas: (string | null)[] = tallaIds.length > 0 ? tallaIds : [null];
  const cods: (string | null)[] = colores.length > 0 ? colores : [null];
  const out: CeldaAlta[] = [];
  for (const color of cods) for (const tallaId of tallas) out.push({ tallaId, color, clave: claveCelda(tallaId, color) });
  return out;
}
```

Los cuatro niveles de RF-CAT-01 salen de una sola regla, sin un `if` por nivel. El caso «polo Básico S, M, L en negro y blanco →
6 variantes» es esta función.

### 2.2 Ordenar una curva de tallas mezclada

`lib/tallas.ts:8-41`. Primero las letras (XXS…4XL), después los números (36, 38…), después lo desconocido en orden alfabético y al
final Única o Estándar. El grupo y el orden salen del mismo `rango()`, así que «qué tipo de talla es» y «en qué orden va» nunca se
contradicen.

**Para Coddvisor:** la lista `LETRAS` es un dato del rubro (calzado ordena 35–44, niños 2–16). Va en la plantilla del rubro, no en
el código (su regla 03).

### 2.3 «Existe también»: no crear «Verde Olivo» si ya existe «Verde oliva»

`lib/atributo-parecido.ts:39-130`

```ts
export function plegarPalabra(palabra: string): string {
  if (palabra.length <= 3 || /^\d+$/.test(palabra)) return palabra;
  let p = palabra;
  if (p.endsWith("s")) p = p.slice(0, -1);
  if (p.length > 3 && /[aeo]$/.test(p)) p = p.slice(0, -1);
  return p;
}

const NIVEL: Record<MotivoVisto, NivelDeCoincidencia> = {
  "mismo-nombre": "frena",   // la base lo rechaza
  "otro-nombre": "pregunta", // es un sinónimo: «plomo» → Gris
  "casi-igual": "pregunta",  // olivo/oliva, rayas/raya
  tono: "avisa",             // solo se ve parecido
};
```

Tres niveles: **frena** (el mismo nombre), **pregunta** («Guardar» espera un «No, es otro») y **avisa**. Plural y género son el mismo
nombre; los números cuentan («Talla 38» no es «Talla 40»); lo contenido no avisa («Azul» y «Azul rey» son dos colores); la errata
de una letra solo cuenta desde 8 letras. Y una regla de oro: **la base solo pone candado al nombre exacto**, porque Blanco y Crudo
son dos colores distintos.

**Para Coddvisor:** vale para cualquier vocabulario de cualquier rubro (marcas de una ferretería, sabores de una bodega). Es la
pieza que más evita basura en la carga por hoja.

### 2.4 Colores que se parecen a la vista

`lib/color-parecido.ts:43, 115`: distancia ΔE2000 en espacio Lab, con trato aparte para los neutros extremos y los metálicos.
`lib/colores-de-la-foto.ts:139` (`leerColores`): saca los colores de una foto y los cruza con la carta, en el navegador, en menos de
un segundo y **sin IA**.

### 2.5 Pistola de código de barras sin configurar nada

`lib/lectura-pistola.ts:45-60`. Distingue la lectura de una pistola USB de lo que escribe una persona **por el ritmo de las
teclas**: 50 ms o menos entre teclas, con un tropiezo de 110 ms perdonado. Devuelve solo la ráfaga, sin el texto que ya había en
el campo. Con lectura sin espacios y de largo mínimo.

**Para Coddvisor:** es el segundo caso de RF-CAT-04 («se lee con un lector USB»), sin un campo especial ni una tecla de
configuración.

### 2.6 La cuenta del precio en céntimos enteros

`lib/cuenta-de-precio.ts:24-60`

```ts
/** El primer monto terminado en .90 que no baja de `centimos` (85,20 → 85,90; 85,95 → 86,90). */
export function aNoventaCts(centimos: number): number {
  const resto = ((centimos % 100) + 100) % 100;
  return resto <= 90 ? centimos - resto + 90 : centimos - resto + 190;
}

/** El precio rebajado `pct` %, hacia abajo al S/ 0.10, en céntimos. */
export function conRebajaCts(precioCts: number, pct: number): number {
  return Math.floor((precioCts * (100 - pct)) / 1000) * 10;
}
```

Y `cuentaDelPrecio(costo, precio)`: «te quedan» = precio ÷ 1.18 − costo. Una sola cuenta para todas las pantallas (ADR-0668).

**Para Coddvisor:** la idea sí, el código no. Aquí el IGV es `export const IGV = 1.18` y el redondeo al S/ 0.10 está escrito en la
función: las dos cosas, en Coddvisor, son `nucleo.parametro_legal` (con fecha) y una regla del negocio. La cuenta va sobre el
`Dinero` de `@coddvisor/nucleo`, no sobre `number`.

### 2.7 El resumen de lo que cambió en la ficha

`lib/producto-cambios-reglas.ts:300` (`resumenDeCambios`): antes de guardar, dice en frases qué cambia («El precio de M negro pasa
de S/ 79.90 a S/ 89.90») y, en el historial, lo mismo en pasado. `lib/precio-de-hoy.ts:184` (`cambianEnCajaAlGuardar`) agrega qué
cambia **en la caja** al guardar.

### 2.8 La guía de foco y los ejemplos que siguen a la categoría

- `lib/alta-producto-guia.ts:55` (`camposDelAlta`): un solo cálculo marca cada campo como hecho, sigue aquí, falta u opcional, y sale
  de los mismos datos que la validación (`problemasAlta`). Su prueba (`alta-producto-guia.test.ts:194`) exige que los dos digan lo
  mismo.
- `lib/sugerencias-alta-producto.ts:110`: el ejemplo del nombre sigue a la categoría elegida (con «Casacas», nunca «Blusa Aurora»).

**Para Coddvisor:** su principio 1 («entendible para cualquiera») y RF-CAT-03 («el error en palabras de tienda»). La guía de foco es
lo que deja cargar un catálogo sin capacitación.

---

## 3. Ideas para Coddvisor, por ola

| Requerimiento de Coddvisor | Qué tomar de CAYLA | Qué hacer distinto |
|---|---|---|
| RF-CAT-01 Modelo con ejes | `construirCeldas`, índice único `nulls not distinct`, «sin color o con colores, no los dos», corregir identidad solo por función | Los ejes como **dato** (`eje`, `valor_de_eje`): en CAYLA talla y color son columnas fijas, y el «tejido» y el «patrón» se añadieron como vocabularios de categoría. Coddvisor pide «el largo de un pantalón» sin tocar el programa |
| RF-CAT-02 Catálogo por empresa | Vocabulario cerrado por categoría (`categoria_tallas`) | `tenant_id` en cada clave, incluido el correlativo |
| RF-CAT-03 Carga por hoja | «Existe también» sobre toda la hoja antes de guardar; alta idempotente por token; costo «por completar» | CAYLA cargó su stock inicial con una «carga inicial» por sede (`20261004000000_carga_inicial_al_piso_sin_existencias.sql` y siguientes), no con una plantilla de hoja que valida fila por fila. Coddvisor la necesita de primera: validar las 400 filas en el navegador con las mismas funciones puras, y guardar todo o nada |
| RF-CAT-04 Encontrar la prenda | `lecturaDePistola`, código viejo que sigue sonando | Búsqueda sin internet: en el catálogo de CAYLA solo el alta tiene cola sin conexión (`useColaProductos`); el buscador consulta a la base |
| RF-CAT-05 Código de fábrica | Tabla `codigos_barras` con código único que lleva a una sola variante | Único **por empresa**, no global |
| RF-CAT-07 Stock con tres datos | Libro inmutable + resumen escrito por una sola función + vigía diario | Sumar «de quién es» desde el inicio |
| RF-CAT-08 Todo es un movimiento | Motivo estructurado; la fusión pasa unidades con movimientos | — |
| RF-CAT-09 Ingreso con costo | `costo_historial`, costo que solo se fija hasta la primera compra | El reparto del lote con `repartir` del núcleo (CAYLA reparte en céntimos con `number`) |
| Ola 3: promociones y por mayor | Campaña calculada al cobrar, nunca guardada; precio por sede con herencia | El % y el redondeo, como reglas del negocio |

---

## 4. Lo que CAYLA hizo mal y Coddvisor no debe repetir

1. **La API puede escribir el catálogo directo.** Las policies `productos_write_lider` y `variantes_write_lider` son `FOR ALL`, y el
   rol `authenticated` conserva el permiso de UPDATE (`supabase/migrations/0005_grants.sql:18`). Quien edita el catálogo puede hacer
   `update variantes set precio = 0` sin pasar por la función que lo frena. El precio cero se controla en cinco funciones, no en un
   trigger (`20261012190000:24-27`). En Coddvisor: el precio y la identidad de la variante se escriben solo por una puerta de su
   módulo.
2. **Cuatro funciones para crear un modelo**, cada una parchada por reemplazo anclado. Una sola puerta con parámetros.
3. **Componentes gigantes:** `ProductoForm.tsx` tiene 2280 líneas y 44 `useState`; `NuevoProductoForm.tsx` tiene 1651 líneas y 42. Las
   reglas puras quedaron bien separadas; el estado de la pantalla, no. En Coddvisor: un componente del catálogo por paso.
4. **`lib/catalogo-v2.ts` (852 líneas) mezcla consultas con lectura de la URL**, y la lectura no se puede probar sin la base.
5. **El costo y el precio en `number`, con el IGV fijo.** Funcionó porque es un solo país y una sola tasa. Coddvisor ya lo resolvió
   mejor con el `Dinero` y `parametro_legal`.
6. **Carrera entre retirar una talla y recibir prendas de ella** (`20260929030000:20-23`): la verificación «¿la variante se puede
   operar?» sigue pendiente (`docs/BACKLOG.md:44`). En Coddvisor, toda puerta que mueve stock pregunta lo mismo, con su candado.
7. **La fusión no tiene vuelta atrás** (ADR-0650, decisión 14). Si se diseña desde el inicio, la ficha guardada en
   `producto_fusiones` ya permite deshacer.

---

## 5. Por dónde empezar en Coddvisor

Lo primero que necesita la ola 0, en este orden:

1. Tablas `modelo`, `eje`, `valor_de_eje`, `variante`, con la identidad única `(tenant_id, modelo_id, valores) nulls not distinct`
   y una puerta que crea el modelo con su matriz (idempotente por `op_id`).
2. El correlativo por `(tenant_id, prefijo)` y el código de fábrica único por empresa.
3. Las funciones puras portadas a `paquetes/` (sin React): `construirCeldas`, `compararTallas` con su lista como dato,
   `atributosParecidos` y `plegarPalabra`, `deltaE2000` y `coloresParecidos`, `lecturaDePistola`.
4. La carga por hoja que corre esas funciones sobre cada fila antes de guardar.

Lo que va después: precio por sede, campañas, fusión, fotos con IA.
