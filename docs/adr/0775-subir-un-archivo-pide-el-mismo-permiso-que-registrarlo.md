# ADR-0775 · Subir un archivo pide el mismo permiso que registrarlo, y una prueba lo vigila en todos los buckets de Retail

- **Fecha:** 2026-12-24 · **Estado:** construido, y su única migración, `20261224192000`, **en producción desde el 2026-12-24**.
- **Pidió:** Felipe, al cierre de ADR-0770: arreglar lo que esa revisión dejó anotado.
- **Sigue a:** ADR-0770 (la puerta de cada función), ADR-0564 (la foto del daño), ADR-0195 (las políticas, solas) y `20261015222000` (las
  subidas preguntan si la cuenta es del equipo).

## El problema

Un archivo se guarda en dos pasos: la pantalla lo sube al bucket y después llama a una función que escribe su fila. ADR-0770 vigila la función,
pero la subida no pasa por ninguna: quién sube lo decide la política de `storage.objects`. Si la política y la función no piden lo mismo, queda
un archivo suelto que ninguna pantalla ve y nadie limpia. Y nada avisaba si una política nueva olvidaba la pregunta.

## Qué decidí

1. **La foto del daño pide lo mismo en los dos pasos.** `retail_danadas_fotos_insert` pregunta lo que exige `registrar_foto_danada`: la cuenta ve
   Existencias y opera la sede de esa dañada. La carpeta del archivo ya era el id de la dañada; ahora la base la lee.
2. **Una ruta que no empieza con un id se rechaza como falta de permiso.** La forma se mira antes de convertirla, dentro de un `case`: en un
   `and` Postgres no promete el orden, y la conversión fallaría con un error de base.
3. **En una política de `storage.objects`, solo funciones.** Postgres revisa en cada subida el permiso de las tablas que nombra cualquier
   política de esa tabla: una tabla de Retail ahí ataría las subidas de los demás buckets, también los de Dynamic, a ese permiso.
4. **La prueba de ADR-0770 mira también las subidas.** Toda política que deja escribir en un bucket `retail-…` llama a una función que llega a una
   puerta del equipo, y además se intenta de verdad: subir, cambiar y borrar en cada bucket, con las cuatro cuentas sin acceso y sin sesión. Un
   bucket que solo usa el servidor se declara con su motivo.

## Qué descarté

- **Pedir solo «es del equipo»,** como las cuatro subidas de `20261015222000` (fotos de prendas, muestras de color, papeles de compras y gastos de
  viaje): dejaría el archivo suelto de quien opera otra sede. Queda como vuelta atrás. Esas cuatro no se tocan aquí.
- **Leer la tabla `prendas_danadas` en la política:** funciona, pero es el punto 3. Se usa `fn_puede_ver_danada`, la de la lectura.
- **Revisar solo el texto de las políticas.** No ve una que nombra la función y no la obedece, ni un bucket sin política propia.
- **Otra suite.** La base propia, las cuatro cuentas y la lista de puertas ya estaban en la de ADR-0770: cuesta unos segundos más ahí.

## Cómo se comprobó

- **Con el código de la pantalla** (`subirFotoDanada`) contra la API de Storage local: el líder sube y registra en las dos tiendas; la integrante
  y la terminal, en la suya; la de otra sede, una cuenta de Dynamic y sin sesión, no. Antes y después, quien podía reportar con foto puede igual.
- **En la base** (`pnpm pruebas:danadas-reportar-arreglar`, caso D13): las mismas cuentas, la que no ve Existencias y once rutas que no son de
  ninguna dañada; la migración se pega dos veces.
- **La prueba avisa.** Quitando la pregunta a propósito sale roja, con el nombre de la política y del bucket. También con una política de otro
  nombre, una que vale para todos los buckets, un bucket nuevo y una política en el bucket del servidor. Trae su control: tres buckets hechos
  para eso.
- **Si no consigue el candado,** falla a los 3 s y la política queda como estaba.
- **En producción, después de pegarla:** la condición quedó igual que en local y las otras 77 políticas de esa tabla, sin cambios. Evaluada con 48
  cuentas (solo lectura), sube quien puede registrar y nadie más.

## Se rompe si

- la pantalla cambia la carpeta del archivo (`rutaDeFotoDanada`): la subida se rechaza. Lo fija `apps/web/lib/danadas-foto.test.ts`;
- `registrar_foto_danada` cambia a quién deja y la política no: D13 compara las dos con cada cuenta;
- alguien vuelve a pegar `20261029045000`: repone la política anterior. Se pega otra vez `20261224192000`.
