# ADR-0783 — Las fotos se copian fuera de Supabase, y la recuperación está escrita y ensayada

- **Fecha:** 2026-12-29 · **Estado:** ACEPTADO el alcance por Felipe («Prepara ambas: el paso a paso y la copia de fotos; no creo ningún proyecto
  pagado»). Construido y ensayado en local en la rama `claude/recuperacion-y-copia-de-fotos`. **Falta** la primera copia real y el ensayo con un
  respaldo de producción: los dos necesitan a Felipe. Número reservado con `pnpm reservar adr`.
- **Nació de:** la auditoría técnica del 2026-12-29 (recuperación). **Contesta** la pregunta que D-29 dejó abierta (`docs/datos/08-OPERACION.md` §4).

## El problema

1. **Las fotos no tenían copia.** Supabase respalda la base cada día, y ese respaldo trae la lista de archivos, no los archivos. Eran 4 900 en los
   almacenes `retail-…` (4,5 GB, +1,3 GB en 30 días). Una foto borrada no volvía.
2. **Nadie había restaurado nunca.** Ni estaba escrito cómo. Y el orden importa: con las series sin adelantar, la primera venta queda con la boleta
   de otra (reproducido en la auditoría).

## La decisión

```
DECIDÍ (técnico): UNA CARPETA, SIN SERVICIOS NUEVOS. `scripts/respaldo/fotos.mjs`: `copiar`, `verificar`, `devolver`. Node solo, sin dependencias.
                  Mismas rutas que en Supabase más un `manifiesto.json`: si el repo desaparece, la carpeta se entiende y se sube con otra
                  herramienta. Cada archivo se comprueba contra la huella (md5) que da Supabase; las 4 900 la traen.
                  NUNCA BORRA. Lo que desaparece de Supabase se queda y se anota; lo que cambia guarda la versión anterior. Si de un almacén
                  faltan de golpe 10 o más y pasan del 5 %, termina en rojo.
                  DEVOLVER ABRE CADA FOTO en vez de creerle a la lista, y nunca pisa una con otro contenido.
                  SOLO `retail-…`. Los almacenes de Dynamic traen documentos del personal: copiarlos es otra decisión.
                  LA LLAVE vive en el Llavero de la Mac, una por proyecto y solo para esto. No va como argumento ni se imprime.
                  EL PASO A PASO es `docs/datos/16-RECUPERACION.md`. Siempre se restaura en un proyecto NUEVO.
                  Sus tres consultas son archivos y `pnpm pruebas:recuperacion-consultas` las corre en el CI: se usan una vez cada mucho, y una
                  columna renombrada las rompería sin que nadie lo note.
DESCARTÉ:         · Cloudflare R2 con un trabajo nocturno. Correría solo, que es lo que a esto le falta, pero necesita una cuenta de Felipe y una
                    llave de producción en GitHub. Gratis hasta 10 GB: al ritmo de hoy, unos 4 meses; después, US$ 0,015 por GB al mes. Es
                    el paso siguiente si la copia a mano se olvida; el script no cambia, solo a dónde escribe.
                  · Guardar las fotos por su huella y no por su ruta. Resuelve solo los nombres raros y las versiones, pero sin el manifiesto
                    la carpeta sería ilegible.
                  · Un artefacto de GitHub Actions: el repo es público y hay papeles privados. Por lo mismo, `copiar` se niega a escribir
                    dentro de un repositorio.
```

## Lo que enseñó el ensayo (2026-12-29, dos Supabase locales y aislados)

Base de ejemplo con 397 tablas y 1 256 fotos inventadas: volcada, levantada en un proyecto vacío y con sus fotos devueltas. Las tablas quedaron
idénticas, los permisos y las funciones también, las 29 invariantes limpias, y se pudo entrar con la clave de siempre. Lo que no se veía sin hacerlo:

- **La lista miente.** El proyecto restaurado dijo tener las 1 256 fotos, no abrió ninguna y rechazó subirlas «porque ya existen».
- **La vuelta esperaba de más.** El primer intento reintentaba cada foto ausente 2,5 s: con las 4 900 reales, más de media hora. Ahora pregunta una vez.
- **`retail` no queda expuesto** en la API del proyecto nuevo: ninguna pantalla abriría.
- **Las 2 358 fotos de prendas guardan la dirección entera**, con el proyecto adentro: en uno nuevo apuntan al viejo.
- **El volcado de la CLI deja fuera las reglas de acceso de los archivos** y, sin `--keep-comments`, los comentarios de las funciones.

## Lo que no resuelve

- **No corre sola.** Si nadie la lanza, envejece en silencio. Es el riesgo principal que queda.
- **La base sigue sin copia fuera de Supabase:** borrar el proyecto borra sus respaldos. El anexo del capítulo 16 dice cómo sacarla.
- El respaldo diario pierde hasta un día de ventas, y no está decidido cómo se registran las de ese hueco.
- No se probó contra el Storage de producción ni con un respaldo suyo: los tiempos reales no se conocen.
