# Ficha al milímetro: «Anotar por otra persona» (2026-12-13, ADR-0741)

Propósito: que un Propietario sepa **por quién** está anotando antes de guardar, y pueda volver a lo suyo en un toque.

Pieza del repo: las tres partes usan piezas ya decididas («Una función, una pieza», ADR-0358). No se dibuja ninguna nueva y ninguna
trae hex, letra ni movimiento propios.

| Parte | Pieza | Rama del árbol |
|---|---|---|
| Elegir la persona, en la cabecera de «Mis compras» | `ComboBuscable` (`components/ui/ComboBuscable.tsx`) en `acciones` de `<EncabezadoPagina>` | decidida (`combo`, `titulo-pagina`) |
| Aviso fijo arriba de la pantalla | `Aviso tono="atencion"` (`components/ui/Aviso.tsx`) con `<Boton peso="fantasma">` | decidida (`aviso`) |
| En cada hoja que guarda | el subtítulo de la propia hoja; en «Me dieron plata», además el botón nombra a la persona | sin pieza nueva |
| Lista de Propietarios, en Colaboradores ▸ Roles y accesos | `AvatarPersona`, `Boton peso="peligro"` para quitar, `ComboBuscable` para agregar | decididas (`avatar`, `accion.eliminar`, `combo`) |

## Espacio, tipografía, color y movimiento

Se heredan de cada pieza: no se cambia ninguna medida, token ni curva. Lo único nuevo es **dónde** se pone cada una:

- El aviso va entre la cabecera y la primera tarjeta, a todo el ancho, con la separación de la página (`gap-6`).
- En una hoja no se repite el aviso: el subtítulo dice por quién queda. «Me dieron plata» además la nombra en el botón, porque esa plata
  queda confirmada y no se anula.
- El aviso no se fija al hacer scroll.

## Estados

Heredados de cada pieza. Lo que sí define esta ficha:

| Estado | Selector | Aviso | Lista de Propietarios |
|---|---|---|---|
| default | marcador «Ver las de otra persona» | no existe | nombres y «Quitar» |
| selected | el nombre elegido | «Anotando por {primer nombre}» | no aplica |
| loading | cambiar de persona refresca la pantalla (la persona viaja en una cookie de 2 h) | «Salir» dice «Saliendo…» | «Quitando…», «Agregando…» |
| error | si la persona elegida ya no está en la lista, se muestra lo propio | la base rechaza y la hoja lo dice con `<Aviso tono="error">` | igual |
| vacío | sin nadie que compre, el selector no se dibuja | no aplica | «Solo tú» no se puede quitar: el motivo a la vista |
| disabled | no aplica | no aplica | «Quitar» del último Propietario, con su motivo |
| quieto | el de la pieza | el de la pieza | el de la pieza |

## Texto

| Dónde | Texto |
|---|---|
| marcador del selector | «Ver las de otra persona» |
| aviso de arriba, título | «Anotando por {primer nombre}» |
| aviso de arriba, cuerpo | «Entra en su plata, con tu nombre.» |
| botón del aviso | «Salir» |
| subtítulo de cada hoja | «Queda como de {primer nombre}, anotado por ti.» |
| botón de «Me dieron plata» | «Anotar S/ {monto} a {primer nombre}» |
| marca en un registro | «Lo anotó {primer nombre}» |
| sección de Roles | «Propietarios» |
| su ayuda (el «?») | «Pueden anotar compras, gastos y plata por cualquier persona. Todo queda con su nombre.» |

## Accesibilidad

- El aviso es `role="status"` (lo trae `Aviso`): quien usa lector de pantalla oye por quién está.
- El selector lleva `etiquetaAccesible="Ver las compras de otra persona"`.
- A 375 px el selector baja debajo del título (lo hace `EncabezadoPagina`) y el aviso ocupa todo el ancho.

## Lo que no se midió

Nada en el navegador todavía: se mide con `/milimetro auditar /compras/mi-plata` al terminar.
