# 16 · Recuperar la base y las fotos

> Para el día en que se borró algo, la base quedó mal o el proyecto de Supabase ya no está. Y para el **ensayo** que dice si de verdad se puede.
> Decisión: ADR-0783. Lo escribió y ensayó en local Claude el 2026-12-29; **con un respaldo real de producción todavía no se probó** (tabla del final).

Los pasos que tocan el panel, crean un proyecto o cambian llaves los hace Felipe. Ninguno restaura encima de producción.

## 0. ¿Qué pasó? Elige una fila antes de tocar nada

| Lo que ves | Qué se hace | ¿Paran las tiendas? |
|---|---|---|
| El ERP muestra «sin base», pero nadie borró nada | **No restaures.** Mira `status.supabase.com` y espera: las ventas quedan guardadas en cada equipo y suben solas (ADR-0780) | Siguen vendiendo |
| Faltan **fotos** y la base está bien | Solo la sección 5 (`pnpm fotos:devolver`), hacia producción | No |
| Se borró o se dañó **algo puntual** (unas filas, una tabla) | Pasos 1 a 4 en un proyecto nuevo; de ahí se copia de vuelta solo lo perdido | No |
| **Toda** la base quedó mal | Todos los pasos: el ERP se muda al proyecto nuevo | Sí, desde que lo decides hasta el paso 8 |
| El proyecto de Supabase **ya no existe** | El respaldo se fue con él. Solo sirve lo que esté fuera de Supabase: la copia de fotos y, si se sacó, el volcado del anexo | Sí |

**Lo que hay que saber antes:**

- **El respaldo diario pierde hasta un día.** Lo vendido entre esa copia y el problema no vuelve solo (paso 9). Bajarlo a minutos es PITR, un
  adicional de Supabase de ~US$ 100 al mes por 7 días.
- **Retail y Dynamic viven en la misma base.** Volver atrás una vuelve atrás la otra: avisa a quien lleva personal antes de empezar.
- **Las cuentas de los clientes de la tienda en línea viven en otro proyecto** (ADR-0408), con su propio respaldo: nada de esto las toca.
- **«Restore» en el mismo proyecto pisa lo que hay y no deja marcha atrás.** Por eso aquí siempre se restaura en uno **nuevo**.

## 1. Avisar y anotar

1. Escribe la hora en que se vio el problema y la última hora en que todo estaba bien.
2. Si es para mudar el ERP: avisa a las sedes y a quien lleva Dynamic, y pide **cerrar el ERP en todos los equipos** (también el celular). Un equipo
   abierto sigue escribiendo en la base que vas a dejar.
3. Si las fotos todavía están en el proyecto viejo, sácales una última copia: `pnpm fotos:copiar` (sección 5).

## 2. Restaurar en un proyecto nuevo (Felipe, en el panel)

Panel de Supabase ▸ `cayla-dynamic` ▸ **Database ▸ Backups ▸ Restore to a new project**. Elige la copia **anterior** al problema.

- Antes de confirmar, el panel muestra el costo. El proyecto nuevo copia el tamaño de la máquina: la de producción es Medium, US$ 0,0822 por hora
  (tabla de Supabase del 2026-12-29). Un ensayo de 4 horas son unos **US$ 0,33**; olvidado un mes, unos US$ 60. **Bórralo al terminar.**
- Lo que está programado dentro de la base arranca solo en la copia. Hoy son 4 trabajos de Dynamic y ninguno llama hacia afuera (visto el
  2026-12-29): no le mandan nada a nadie.
- La copia tiene datos reales de clientes y del personal. No compartas sus llaves ni la dejes viva «por si acaso».

## 3. Lo que NO viaja con el respaldo (Felipe, en el panel del proyecto nuevo)

| Qué | Dónde | Si se olvida |
|---|---|---|
| Exponer `retail` | Integrations ▸ Data API ▸ Settings ▸ **Exposed schemas**: agregar `retail`, y copiar del proyecto viejo el *extra search path* | Ninguna pantalla abre: «Invalid schema: retail» (ensayado) |
| Clave de `tienda_web_prod` | SQL Editor: `alter role tienda_web_prod with password '…'` | La tienda en línea no entra a la base |
| Ajustes de Auth (dirección del sitio, correos, proveedores) | Authentication, copiándolos del proyecto viejo | Fallan los correos de acceso; entrar con clave sí funciona (ensayado) |
| Llaves del proyecto | Settings ▸ API Keys: son otras | Nada se conecta hasta el paso 8 |
| **Los archivos** (fotos, y los documentos de Dynamic) | Sección 5 | La lista dice que están y no se abre ninguno (ensayado) |

⚠️ La ayuda de Supabase propone correr un bloque de `GRANT ALL … TO anon` junto con *Exposed schemas*. **No lo corras:** los permisos ya vinieron con el
respaldo, y ese bloque le abriría las tablas a cualquiera.

## 4. ¿Volvió todo?

1. En el SQL Editor del proyecto nuevo pega [`consultas/recuperacion-1-comprobar.sql`](consultas/recuperacion-1-comprobar.sql). Es de solo lectura.
   Mira la última venta (¿es la hora que esperabas?), que los candados de movimientos sean **2** y que haya reglas de acceso.
   En un ensayo, pégala también en producción y compara.
2. Después, `select retail.fn_correr_invariantes();`: son las mismas comprobaciones de cada madrugada (stock contra movimientos, ventas contra
   pagos, cajas). Tiene que decir `"nuevas_graves": 0` y `"errores": 0`.

Si algo puntual se había perdido y ya lo encontraste aquí, **para**: se copia de vuelta solo eso, con una corrección escrita y revisada
(`docs/datos/correcciones/`), nunca un `insert` a mano en `movimientos`.

## 5. Las fotos

### Preparar la llave (una vez por proyecto)

1. Panel ▸ Settings ▸ **API Keys** ▸ nueva llave secreta llamada `copia-fotos`. Es solo para esto: se puede borrar sin afectar al ERP.
2. En la Terminal de la Mac. Te la pide sin mostrarla y la guarda en el Llavero:

```bash
security add-generic-password -U -s cayla-copia-fotos -a vovjyyiafkxteijimpuy.supabase.co -w
```

Para otro proyecto, cambia lo que va después de `-a`.

### Copiar (cada semana, y siempre antes de mudar)

```bash
pnpm fotos:copiar --destino /Volumes/NOMBRE-DEL-DISCO/copia-fotos-cayla
```

La primera baja todo (4,5 GB el 2026-12-29); las siguientes, solo lo nuevo. Nunca borra de la copia, y termina en rojo si algo llegó dañado o si
faltan muchas fotos de golpe. `pnpm fotos:verificar --destino …` vuelve a leer cada archivo. Usa un **disco externo**: ese día la Mac tenía 15 GB
libres, y una copia en la misma Mac se pierde con ella.

### Devolver

Sin `--si` solo dice qué haría. Nunca pisa una foto que hoy tenga otro contenido.

```bash
pnpm fotos:devolver --destino /Volumes/NOMBRE-DEL-DISCO/copia-fotos-cayla --hacia https://PROYECTO.supabase.co
```

- Una sola carpeta o foto: `--solo retail-productos-fotos/fotos/…`. Las que ya se habían borrado antes de copiar: `--incluir-borradas`.
- **Los documentos de Dynamic no están en esta copia** (contratos, boletas y expedientes, ~87 MB). Mientras el proyecto viejo viva, se pasan
  desde ahí; si no vive, no hay copia.

## 6. Las fotos apuntan al proyecto viejo

Cada foto guarda su dirección completa: el 2026-12-29 eran 2 358 de 2 358. Pega
[`consultas/recuperacion-2-fotos.sql`](consultas/recuperacion-2-fotos.sql) en el proyecto nuevo, con las dos direcciones cambiadas arriba. La última
tabla que muestra tiene que salir vacía. Abre 20 fotos del catálogo.

## 7. Adelantar las series ANTES de abrir una caja

La base restaurada no sabe de las boletas que salieron después del respaldo. Si se abre así, la próxima venta pide un número que SUNAT ya tiene:
queda sin boleta o, si el monto coincide, **con la boleta de otra venta**.

1. En Lucode, anota el último número usado de **cada** serie: boletas, facturas, notas de crédito y guías. La consulta del paso 4 lista las series.
2. Escríbelos en [`consultas/recuperacion-3-series.sql`](consultas/recuperacion-3-series.sql) y pégala en el proyecto nuevo. Solo adelanta, nunca
   retrocede, y dice si una serie está mal escrita.

No sigas mientras falte una serie.

## 8. Mudar el ERP (solo si toda la base quedó mal)

Todo esto apunta al proyecto y hay que cambiarlo en la misma pasada:

- **Vercel, el ERP:** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
- **Vercel, la tienda en línea:** `TIENDA_DB_URL` y `TIENDA_FOTOS_ORIGEN`.
- **Dynamic:** sus propias variables, en su proyecto de Vercel.
- **El repo:** la dirección fija en `apps/tienda/next.config.ts` y en `scripts/respaldo/fotos.mjs`.
- **GitHub:** la variable `SUPABASE_REF` y el secreto `SUPABASE_LLAVE_METRICAS` (el vigía de capacidad).

Publica de nuevo los dos proyectos de Vercel. Luego, **una sola caja primero**: abre el ERP, recárgalo, entra con tu clave (todos tienen que volver a
entrar), haz una venta de verdad y espera a que su boleta diga «Aceptada» con el número siguiente al de Lucode. Recién ahí avisa a las demás sedes.
Las ventas que quedaron guardadas en un equipo suben solas al recargar.

## 9. Lo que se vendió entre el respaldo y el problema

No vuelve solo, y nadie puede adivinarlo. Lo que sí quedó fuera de la base: las boletas (en Lucode, con sus prendas y su monto), los comprobantes del
POS, los movimientos de Yape y Plin, y la libreta de cada caja. Con eso se arma la lista. **Cómo se registran esas ventas** sin emitir otra boleta es
una decisión de Felipe con su contadora: no está tomada.

## 10. Anotar y limpiar

- Llena la tabla de abajo: es la única forma de saber cuánto se tarda.
- Si fue un ensayo, **borra el proyecto nuevo** (Settings ▸ General) y su llave del Llavero:
  `security delete-generic-password -s cayla-copia-fotos -a PROYECTO.supabase.co`.
- Si fue de verdad, no borres el proyecto viejo hasta tener una semana de cierres de caja cuadrados.

## El ensayo

Son los pasos **2, 3, 4, 5, 6 y 7**, en una mañana tranquila. **Nunca el 8:** producción no se toca. Trimestral, según `07-GOBIERNO.md` §7.

| Fecha | Quién | Qué se restauró | Hora de la copia usada | Empezó | Base arriba | Fotos y series listas | ¿Cuadró? |
|---|---|---|---|---|---|---|---|
| 2026-12-29 | Claude, en local | Una base de ejemplo (397 tablas) y 1 256 fotos inventadas, por el camino del anexo. **No** un respaldo de Supabase | — | — | 2 s | 20 s | Sí: tablas idénticas, 29 invariantes limpias, 0 graves |
| _(pendiente)_ | Felipe | El respaldo diario de producción | | | | | |

Los tiempos de la primera fila son de una base de ejemplo en la misma Mac: no dicen cuánto tarda la real.

## Anexo. Sacar la base de Supabase (lo único que sirve si el proyecto desaparece)

Hoy **no hay** ninguna copia de la base fuera de Supabase, y borrar el proyecto borra también sus respaldos. Este camino es gratis y se ensayó el
2026-12-29 entre dos bases locales (falta probarlo contra producción). El volcado lleva **todo**: clientes, personal y claves cifradas. Va a un disco guardado, nunca al repo, a Drive ni a un chat.

Con Docker abierto, en una carpeta del disco externo. `CONEXION` es la de Panel ▸ Connect (*session pooler*), con la clave de la base; la escribe
Felipe en su Terminal:

```bash
npx supabase@2.118.0 db dump --db-url "$CONEXION" -f roles.sql --role-only
```

```bash
npx supabase@2.118.0 db dump --db-url "$CONEXION" -f esquema.sql --keep-comments
```

```bash
npx supabase@2.118.0 db dump --db-url "$CONEXION" -f datos.sql --use-copy --data-only -x storage.buckets_vectors -x storage.vector_indexes -x storage.buckets_analytics
```

```bash
npx supabase@2.118.0 db dump --db-url "$CONEXION" -f archivos.sql --schema auth,storage
```

Para levantarla en un proyecto vacío, en este orden: `roles.sql`, `esquema.sql`, `SET session_replication_role = replica` y `datos.sql`, en una sola
transacción ([guía de Supabase](https://supabase.com/docs/guides/self-hosting/restore-from-platform)). Lo que el ensayo encontró:

- **`archivos.sql` no se corre entero.** De ahí solo se sacan las reglas de acceso (`CREATE POLICY …` de `storage`), con el `awk` de esa guía. Sin
  ellas nadie sube una foto y ninguna orden avisa que faltan.
- Expón `retail` **después** de restaurar. Antes, el esquema no existe y la API no arranca.
- No vuelven los trabajos programados (`cron.job`), los secretos de Vault ni el historial de migraciones: hay que rehacerlos.
- Sin `--keep-comments`, las funciones pierden los comentarios que explican por qué son así.

Después, sigue desde el paso 3.
