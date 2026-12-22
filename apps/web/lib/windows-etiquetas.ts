/**
 * El ayudante de etiquetas en Windows (ADR-0750): las líneas que se pegan en PowerShell y los nombres que la guía repite.
 *
 * EL PROBLEMA. La computadora del almacén de Trujillo (Windows) imprimía las etiquetas y los rótulos con `window.print()` de Chrome
 * abierto con `--kiosk-printing`. Chrome deja en espera el `print()` de una pestaña que no se ve y le congela el JavaScript: el
 * 2026-12-21 una tanda pedida desde el celular quedó «tomada» y sin salir en la pestaña de atrás (ADR-0670, «Se rompe si» 6). Que
 * solo imprima la pestaña que se ve lo evitó, pero dejó otra regla que nadie recuerda: el ERP a la vista y nunca minimizado.
 *
 * LA SALIDA. El mismo ayudante de la Mac (ADR-0304), con el MISMO contrato (`URL_AYUDANTE`, `GET /estado`, `POST /imprimir` con la
 * hoja en HTML que arma `documentoParaAyudante`, todo en `lib/mac-etiquetas.ts`), escrito en PowerShell 5.1, que viene con Windows:
 * `public/windows-etiquetas/servidor.ps1` pasa la hoja a PDF con el Chrome de la PC (o Edge) sin ventana y la manda a la Brother con
 * el papel calibrado del driver (62 × 40,1 mm), sin cuadro y sin que importe qué pestaña se ve. Se instala sin administrador con
 * una línea: `instalar.ps1` lo copia a `%LOCALAPPDATA%\CAYLA\ayudante\`, deja un acceso directo en la carpeta Inicio (arranca al
 * iniciar sesión) y lo arranca. Las boletas de Windows siguen por `--kiosk-printing` (ADR-0670): este ayudante no las imprime.
 *
 * Si cambia el puerto, el prefijo del documento, el dominio o los orígenes permitidos, cambian también en los scripts: lo vigila
 * `windows-etiquetas.test.ts`, contra `servidor.sh` de la Mac.
 */

/** La línea que se pega en PowerShell, una vez por computadora (sin abrirlo como administrador). Pegarla de nuevo lo actualiza. */
export const COMANDO_INSTALAR_WINDOWS = "irm https://cayla-retail.vercel.app/windows-etiquetas/instalar.ps1 | iex";

/**
 * @internal La línea que lo quita. Vive en la documentación (`docs/OPERACION-IMPRESORA-TERMICA.md`, ADR-0750), no en una pantalla:
 * la prueba vigila que apunte al mismo instalador. `irm … | iex` no deja pasarle un argumento al script; por eso se arma un bloque.
 */
export const COMANDO_QUITAR_WINDOWS = "& ([scriptblock]::Create((irm https://cayla-retail.vercel.app/windows-etiquetas/instalar.ps1))) quitar";

/** El nombre del acceso directo que el instalador deja en la carpeta Inicio de Windows: así se busca si hay que arrancarlo a mano. */
export const ACCESO_DIRECTO_WINDOWS = "CAYLA ayudante de etiquetas";
