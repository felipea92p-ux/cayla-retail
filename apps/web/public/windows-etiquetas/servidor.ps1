# CAYLA-AYUDANTE-ETIQUETAS-WINDOWS
# Ayudante de impresion de etiquetas CAYLA para Windows (ADR-0750; el de Mac es el ADR-0304, con el mismo contrato).
#
# Por que existe: la computadora del almacen imprimia con window.print() de Chrome lanzado con --kiosk-printing, y Chrome
# deja ese print() en espera cuando la pestana del ERP no se ve. Este ayudante recibe la hoja de etiquetas como HTML por
# HTTP local, la pasa a PDF con Chrome (o Edge) sin ventana y la manda a la Brother sin ningun cuadro, solo con lo que ya
# trae Windows: el lector de PDF de Windows (Windows.Data.Pdf) dibuja cada pagina a 300 ppp y System.Drawing.Printing
# las imprime en UN trabajo, en la cola de la Brother y con su papel por defecto (el calibrado de 62 x 40,1 mm).
#
# Como corre: un acceso directo en la carpeta Inicio del usuario lo arranca oculto al iniciar sesion (instalar.ps1).
# Escucha SOLO en 127.0.0.1:9631 y atiende una conexion a la vez: asi las impresiones salen en fila. No pide
# administrador ni instala nada aparte: Windows PowerShell 5.1 y Chrome o Edge. Si el puerto ya esta tomado (otra
# instancia), sale sin ruido.
#
# Seguridad (la misma que el de Mac): solo imprime un POST cuyo Origin es el ERP y a nombre de localhost (Host, contra el
# rebinding de DNS); el HTML se pasa a PDF con JavaScript apagado (una CSP justo detras del prefijo) y con un perfil de
# Chrome desechable, y pesa 2 MB como maximo. El log nunca guarda el contenido del documento.
#
# Lo primero en la computadora del almacen: una etiqueta de muestra por el mismo camino.
#   powershell -NoProfile -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\CAYLA\ayudante\servidor.ps1" -Prueba
#
# En su carpeta: ayudante.log (lo que paso, hasta ~1 MB), impresora.txt (opcional: el nombre de la cola si no la
# encuentra sola) y origenes.txt (opcional: un origen permitido mas por linea).
#
# Variables solo para pruebas: CAYLA_AYUDANTE_PUERTO (otro puerto), CAYLA_AYUDANTE_CHROME (otro Chrome),
# CAYLA_AYUDANTE_DIR (otra carpeta para el log, impresora.txt y origenes.txt) y CAYLA_AYUDANTE_SALIDA (la impresora
# falsa: copia el PDF a esa carpeta en vez de imprimir; en Windows deja ademas cada pagina dibujada como PNG, para
# revisar el lector de PDF sin gastar rollo).
#
# Escrito para Windows PowerShell 5.1 y solo en ASCII: 5.1 lee un archivo sin BOM como ANSI y los tildes se rompen.

param([switch]$Prueba)

$ErrorActionPreference = 'Stop'

# 1 (2026-12-21): primera version. Imprime etiquetas (y cualquier hoja) en la Brother; no imprime boletas.
$VERSION = 1
$PREFIJO = '<!doctype html><html><head>'
$CSP = '<meta http-equiv="Content-Security-Policy" content="script-src ''none''; object-src ''none''">'
$MAX_BYTES = 2097152
$PPP = 300
# La etiqueta de precio: el ancho del rollo DK-22205 por el largo de cada corte, en mm (ADR-0180). Lo que no mide esto
# (en cualquiera de los dos sentidos, con 2 mm de holgura) no se manda a la Brother: saldria en otro papel y la Brother lo
# rechaza, o gastaria rollo en blanco.
$ETIQUETA_ANCHO_MM = 62.0
$ETIQUETA_ALTO_MM = 40.1
$HOLGURA_MM = 2.0
$ESPERA_PDF_S = 40
$LOG_MAX = 1048576
$ORIGENES = @('https://cayla-retail.vercel.app', 'https://retail.cayla.pe', 'http://localhost:3000', 'http://localhost:3010', 'http://127.0.0.1:3000')
$ES_WINDOWS = ($env:OS -eq 'Windows_NT')
$LATIN1 = [System.Text.Encoding]::GetEncoding(28591)

$PUERTO = 9631
if ($env:CAYLA_AYUDANTE_PUERTO) {
    $pedido = 0
    if ([int]::TryParse($env:CAYLA_AYUDANTE_PUERTO, [ref]$pedido) -and $pedido -gt 0 -and $pedido -lt 65536) { $PUERTO = $pedido }
}
$CARPETA = $PSScriptRoot
if ($env:CAYLA_AYUDANTE_DIR) { $CARPETA = $env:CAYLA_AYUDANTE_DIR }
$SALIDA = $env:CAYLA_AYUDANTE_SALIDA
$LOG = Join-Path $CARPETA 'ayudante.log'
$LOG_ANTERIOR = Join-Path $CARPETA 'ayudante.anterior.log'

$script:porLeer = 0
$script:winrtListo = $false
$script:cola = $null
$script:colaVista = $null

# ---- log y textos -----------------------------------------------------------------------------------------------------

function Escribir-Log([string]$texto) {
    try {
        if (-not [System.IO.Directory]::Exists($CARPETA)) { [void][System.IO.Directory]::CreateDirectory($CARPETA) }
        if ([System.IO.File]::Exists($LOG) -and (New-Object System.IO.FileInfo $LOG).Length -gt $LOG_MAX) {
            Move-Item -LiteralPath $LOG -Destination $LOG_ANTERIOR -Force
        }
        [System.IO.File]::AppendAllText($LOG, (Get-Date).ToString('yyyy-MM-dd HH:mm:ss') + ' ' + $texto + "`r`n")
    } catch {
        # Si el log no se puede escribir (disco lleno, carpeta bloqueada), el ayudante sigue imprimiendo igual.
    }
}

# El mensaje mas de adentro de una falla: el de afuera suele ser "Exception calling Wait..." y no dice nada.
function Mensaje-De($falla) {
    $ex = $falla
    if ($ex -is [System.Management.Automation.ErrorRecord]) { $ex = $ex.Exception }
    while ($ex.InnerException) { $ex = $ex.InnerException }
    return [string]$ex.Message
}

# Un texto que viaja dentro de un JSON: sin comillas, barras ni saltos de linea, y corto (como el de Mac).
function Texto-Limpio([string]$texto) {
    $limpio = ($texto -replace '["\\]', '') -replace '[\x00-\x1f]+', ' '
    $limpio = $limpio.Trim()
    if ($limpio.Length -gt 160) { $limpio = $limpio.Substring(0, 160) }
    return $limpio
}

function Json-Bool($valor) {
    if ($valor) { return 'true' }
    return 'false'
}

function Json-Error([string]$motivo) {
    return '{"ok":false,"error":"' + (Texto-Limpio $motivo) + '"}'
}

# Las lineas utiles de un archivo de texto de la carpeta (Bloc de notas guarda con CRLF y a veces con BOM).
function Leer-Lineas([string]$nombre) {
    $ruta = Join-Path $CARPETA $nombre
    $lineas = New-Object System.Collections.ArrayList
    if (-not [System.IO.File]::Exists($ruta)) { return ,$lineas }
    foreach ($linea in [System.IO.File]::ReadAllLines($ruta)) {
        $l = $linea.Trim().TrimStart([char]0xFEFF).Trim()
        if ($l -and -not $l.StartsWith('#')) { [void]$lineas.Add($l) }
    }
    return ,$lineas
}

# ---- quien puede pedir --------------------------------------------------------------------------------------------------

function Origen-Permitido([string]$origen) {
    if (-not $origen) { return $false }
    if ($ORIGENES -ccontains $origen) { return $true }
    return ((Leer-Lineas 'origenes.txt') -ccontains $origen)
}

# Solo a nombre de esta computadora y de este puerto: una pagina con un dominio que apunta a 127.0.0.1 (rebinding de
# DNS) manda su propio Host y no pasa.
function Host-Permitido([string]$hostPedido) {
    if (-not $hostPedido) { return $false }
    $h = $hostPedido.Trim().ToLowerInvariant()
    return ($h -ceq "127.0.0.1:$PUERTO" -or $h -ceq "localhost:$PUERTO")
}

# ---- Chrome y la cola ---------------------------------------------------------------------------------------------------

# Chrome en sus rutas de siempre (para todos, solo para este usuario, o donde lo registro su instalador) y, si no esta,
# Microsoft Edge, que trae Windows 10/11 y entiende las mismas opciones. CAYLA_AYUDANTE_CHROME manda (pruebas).
function Buscar-Chrome {
    $candidatos = New-Object System.Collections.ArrayList
    if ($env:CAYLA_AYUDANTE_CHROME) { [void]$candidatos.Add($env:CAYLA_AYUDANTE_CHROME) }
    if ($ES_WINDOWS) {
        $programas = @($env:ProgramFiles, ${env:ProgramFiles(x86)}, $env:LOCALAPPDATA)
        foreach ($base in $programas) {
            if ($base) { [void]$candidatos.Add((Join-Path $base 'Google\Chrome\Application\chrome.exe')) }
        }
        foreach ($exe in @('chrome.exe', 'msedge.exe')) {
            foreach ($raiz in @('HKCU:', 'HKLM:')) {
                $registrado = Get-ItemProperty -LiteralPath "$raiz\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\$exe" -ErrorAction SilentlyContinue
                if ($registrado -and $registrado.'(default)') { [void]$candidatos.Add(([string]$registrado.'(default)').Trim('"')) }
            }
            if ($exe -eq 'chrome.exe') {
                foreach ($base in @(${env:ProgramFiles(x86)}, $env:ProgramFiles)) {
                    if ($base) { [void]$candidatos.Add((Join-Path $base 'Microsoft\Edge\Application\msedge.exe')) }
                }
            }
        }
    }
    foreach ($c in $candidatos) {
        if ($c -and (Test-Path -LiteralPath $c -PathType Leaf)) { return [string]$c }
    }
    return $null
}

# Las colas de impresion que conoce Windows (vacio fuera de Windows: alli System.Drawing no imprime).
function Listar-Impresoras {
    $nombres = New-Object System.Collections.ArrayList
    if (-not $ES_WINDOWS) { return ,$nombres }
    try {
        Add-Type -AssemblyName System.Drawing
        foreach ($n in [System.Drawing.Printing.PrinterSettings]::InstalledPrinters) { [void]$nombres.Add([string]$n) }
    } catch {
        Escribir-Log ('no pude leer las impresoras de Windows: ' + (Mensaje-De $_))
    }
    return ,$nombres
}

# La cola de la Brother: la que dice impresora.txt (si existe en Windows) o, si no hay archivo, la primera cuyo nombre
# contenga "Brother QL". Con la impresora falsa no hace falta ninguna. Se recuerda 30 s: la pantalla pregunta /estado
# con 2,5 s de paciencia, y Windows puede tardar en listar una impresora de red apagada.
function Buscar-Cola {
    if ($script:colaVista -and ((Get-Date) - $script:colaVista).TotalSeconds -lt 30) { return $script:cola }
    $script:cola = Buscar-ColaAhora
    $script:colaVista = Get-Date
    return $script:cola
}

function Buscar-ColaAhora {
    $instaladas = Listar-Impresoras
    $pedida = Leer-Lineas 'impresora.txt'
    if ($pedida.Count -gt 0) {
        foreach ($n in $instaladas) {
            if ([string]::Equals($n, [string]$pedida[0], [System.StringComparison]::OrdinalIgnoreCase)) { return $n }
        }
        return $null
    }
    # Puede haber mas de una cola de la misma Brother (Windows crea "Brother QL-1110NWB (Copiar 1)" al reinstalarla), cada
    # una con su papel por defecto. Gana la que ya tiene el papel de la etiqueta (la calibrada); despues, la que al menos
    # lo conoce; despues, la de nombre mas corto (la original, sin "(Copiar 1)"). En Tienda TRU (2026-12-21) se tomo la
    # copia, con papel de 103 x 164 mm, y la Brother rechazo el trabajo.
    $mejor = $null
    $mejorPuntos = -1
    foreach ($n in $instaladas) {
        if ($n -notlike '*Brother QL*') { continue }
        $puntos = Puntos-DeLaCola $n
        if ($puntos -gt $mejorPuntos -or ($puntos -eq $mejorPuntos -and $n.Length -lt $mejor.Length)) {
            $mejor = $n
            $mejorPuntos = $puntos
        }
    }
    return $mejor
}

# Este papel mide lo de la etiqueta, en cualquiera de los dos sentidos? Ancho y alto en mm.
function Calza-ConLaEtiqueta([double]$anchoMm, [double]$altoMm) {
    $derecho = ([Math]::Abs($anchoMm - $ETIQUETA_ANCHO_MM) -le $HOLGURA_MM) -and ([Math]::Abs($altoMm - $ETIQUETA_ALTO_MM) -le $HOLGURA_MM)
    $girado = ([Math]::Abs($anchoMm - $ETIQUETA_ALTO_MM) -le $HOLGURA_MM) -and ([Math]::Abs($altoMm - $ETIQUETA_ANCHO_MM) -le $HOLGURA_MM)
    return ($derecho -or $girado)
}

function Calza-ElPapel($papel) {
    return (Calza-ConLaEtiqueta ($papel.Width * 0.254) ($papel.Height * 0.254))
}

# 2: su papel por defecto es el de la etiqueta. 1: conoce un papel de esa medida. 0: ninguno de los dos.
function Puntos-DeLaCola([string]$cola) {
    try {
        Add-Type -AssemblyName System.Drawing
        $ajustes = New-Object System.Drawing.Printing.PrinterSettings
        $ajustes.PrinterName = $cola
        if (-not $ajustes.IsValid) { return 0 }
        if (Calza-ElPapel $ajustes.DefaultPageSettings.PaperSize) { return 2 }
        foreach ($papel in $ajustes.PaperSizes) {
            if (Calza-ElPapel $papel) { return 1 }
        }
    } catch {
        Escribir-Log ('no pude leer el papel de ' + $cola + ': ' + (Mensaje-De $_))
    }
    return 0
}

# El papel de la cola para la etiqueta: el de por defecto si ya calza (es el calibrado); si no, el primero que calce, con
# el mismo sentido primero. $null si la cola no conoce ninguno.
function Papel-ParaLaEtiqueta($ajustesDeLaCola, $papelPorDefecto) {
    if (Calza-ElPapel $papelPorDefecto) { return $papelPorDefecto }
    $otroSentido = $null
    foreach ($papel in $ajustesDeLaCola.PaperSizes) {
        if (-not (Calza-ElPapel $papel)) { continue }
        if ($papel.Width -gt $papel.Height) { return $papel }
        if (-not $otroSentido) { $otroSentido = $papel }
    }
    return $otroSentido
}

function Impresora-Lista {
    if ($SALIDA) { return $true }
    return [bool](Buscar-Cola)
}

# ---- HTML -> PDF con Chrome sin ventana ---------------------------------------------------------------------------------

function Entre-Comillas([string]$texto) {
    return '"' + $texto + '"'
}

function Termina-ConEof([string]$ruta) {
    try {
        $fs = New-Object System.IO.FileStream -ArgumentList @($ruta, [System.IO.FileMode]::Open, [System.IO.FileAccess]::Read, [System.IO.FileShare]::ReadWrite)
        try {
            $largo = [int][Math]::Min(1024, $fs.Length)
            if ($largo -le 0) { return $false }
            [void]$fs.Seek(-$largo, [System.IO.SeekOrigin]::End)
            $final = New-Object byte[] $largo
            $leidos = 0
            while ($leidos -lt $largo) {
                $n = $fs.Read($final, $leidos, $largo - $leidos)
                if ($n -le 0) { break }
                $leidos += $n
            }
            return ($LATIN1.GetString($final, 0, $leidos).Contains('%%EOF'))
        } finally { $fs.Dispose() }
    } catch {
        return $false
    }
}

# Corre un programa de Windows (o de la Mac de pruebas) sin ventana y sin que su texto llegue a la consola. Se usa
# Process y no "& programa 2>&1": en PowerShell 5.1 con ErrorActionPreference = Stop, una linea en stderr corta el script.
function Correr-Callado([string]$programa, [string]$argumentos) {
    try {
        $inicio = New-Object System.Diagnostics.ProcessStartInfo
        $inicio.FileName = $programa
        $inicio.Arguments = $argumentos
        $inicio.UseShellExecute = $false
        $inicio.CreateNoWindow = $true
        $inicio.RedirectStandardOutput = $true
        $inicio.RedirectStandardError = $true
        $proceso = [System.Diagnostics.Process]::Start($inicio)
        [void]$proceso.WaitForExit(5000)
    } catch {
        # Cerrar lo que quedo es un extra: si no se pudo, el proceso muere solo o lo limpia el siguiente arranque.
    }
}

# Cierra Chrome y todo lo que abrio: Chrome escribe el PDF pero a veces no se cierra solo (el de Mac lo mide desde 2026-10).
function Cerrar-Chrome($proceso, [string]$perfil) {
    if ($ES_WINDOWS) {
        Correr-Callado "$env:SystemRoot\System32\taskkill.exe" ('/PID ' + $proceso.Id + ' /T /F')
    } else {
        try { $proceso.Kill() } catch { }
        Correr-Callado 'pkill' ('-9 -f ' + (Entre-Comillas $perfil))
    }
    try { [void]$proceso.WaitForExit(5000) } catch { }
}

# Mismo Chrome, mismas reglas de @page que el cuadro de Chrome: la hoja de 62 x 40,1 mm sale tal cual en el PDF.
function Pasar-APdf([string]$chrome, [string]$html, [string]$pdf, [string]$perfil) {
    # UriKind.Absolute: con "[Uri]ruta" a secas una ruta que empieza con "/" (la Mac de pruebas) queda relativa.
    $url = (New-Object System.Uri -ArgumentList @($html, [System.UriKind]::Absolute)).AbsoluteUri
    $opciones = @(
        '--headless', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
        '--disable-background-networking', '--disable-component-update', '--disable-extensions', '--disable-sync',
        (Entre-Comillas ('--user-data-dir=' + $perfil)), '--no-pdf-header-footer', '--print-to-pdf-no-header',
        (Entre-Comillas ('--print-to-pdf=' + $pdf))
    )
    if (-not $ES_WINDOWS) { $opciones += '--use-mock-keychain' }
    $opciones += (Entre-Comillas $url)

    $inicio = New-Object System.Diagnostics.ProcessStartInfo
    $inicio.FileName = $chrome
    $inicio.Arguments = ($opciones -join ' ')
    if ($ES_WINDOWS) {
        # Por el shell de Windows: asi Chrome no hereda el puerto del ayudante (en .NET Framework un proceso hijo hereda los
        # sockets), y un Chrome que quedara vivo no dejaria el 9631 tomado para el siguiente arranque.
        $inicio.UseShellExecute = $true
        $inicio.WindowStyle = [System.Diagnostics.ProcessWindowStyle]::Hidden
    } else {
        $inicio.UseShellExecute = $false
        $inicio.CreateNoWindow = $true
    }
    $proceso = [System.Diagnostics.Process]::Start($inicio)
    try {
        # Listo cuando el PDF existe, termina en %%EOF y dejo de crecer. Tope: 40 s.
        $limite = (Get-Date).AddSeconds($ESPERA_PDF_S)
        $tamAnterior = -1
        while ((Get-Date) -lt $limite) {
            Start-Sleep -Milliseconds 100
            $termino = $proceso.HasExited
            if ([System.IO.File]::Exists($pdf)) {
                $tam = (New-Object System.IO.FileInfo $pdf).Length
                if ($tam -gt 0 -and ($tam -eq $tamAnterior -or $termino) -and (Termina-ConEof $pdf)) { return }
                $tamAnterior = $tam
            } elseif ($termino) {
                break
            }
        }
        throw 'Chrome no pudo preparar las etiquetas'
    } finally {
        Cerrar-Chrome $proceso $perfil
    }
}

# ---- PDF -> imagenes con el lector de PDF de Windows (solo en Windows) --------------------------------------------------

function Cargar-WinRT {
    if ($script:winrtListo) { return }
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    Add-Type -AssemblyName System.Drawing
    $null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
    $null = [Windows.Data.Pdf.PdfDocument, Windows.Data.Pdf, ContentType = WindowsRuntime]
    $null = [Windows.Data.Pdf.PdfPageRenderOptions, Windows.Data.Pdf, ContentType = WindowsRuntime]
    $null = [Windows.Storage.Streams.InMemoryRandomAccessStream, Windows.Storage.Streams, ContentType = WindowsRuntime]
    # AsTask convierte una operacion de WinRT en una tarea de .NET que se puede esperar desde PowerShell.
    $metodos = [System.WindowsRuntimeSystemExtensions].GetMethods()
    $script:asTaskOperacion = $metodos | Where-Object {
        $_.Name -eq 'AsTask' -and $_.IsGenericMethodDefinition -and $_.GetParameters().Count -eq 1 -and
        $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
    } | Select-Object -First 1
    $script:asTaskAccion = $metodos | Where-Object {
        $_.Name -eq 'AsTask' -and -not $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and
        $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction'
    } | Select-Object -First 1
    if (-not $script:asTaskOperacion -or -not $script:asTaskAccion) { throw 'este Windows no trae el puente de WinRT para PowerShell' }
    $script:winrtListo = $true
}

function Esperar-Operacion($operacion, [Type]$tipo) {
    $tarea = $script:asTaskOperacion.MakeGenericMethod($tipo).Invoke($null, @($operacion))
    if (-not $tarea.Wait(30000)) { throw 'el lector de PDF de Windows no respondio a tiempo' }
    return $tarea.Result
}

function Esperar-Accion($accion) {
    $tarea = $script:asTaskAccion.Invoke($null, @($accion))
    if (-not $tarea.Wait(30000)) { throw 'el lector de PDF de Windows no respondio a tiempo' }
}

# Cada pagina del PDF como imagen a 300 ppp (62 mm = 732 px de ancho), en memoria. Devuelve una lista de
# @{ Imagen; Flujo; AnchoMm; AltoMm }: quien la usa libera Imagen y Flujo.
function Dibujar-Paginas([string]$pdf) {
    Cargar-WinRT
    $archivo = Esperar-Operacion ([Windows.Storage.StorageFile]::GetFileFromPathAsync($pdf)) ([Windows.Storage.StorageFile])
    $documento = Esperar-Operacion ([Windows.Data.Pdf.PdfDocument]::LoadFromFileAsync($archivo)) ([Windows.Data.Pdf.PdfDocument])
    $paginas = New-Object System.Collections.ArrayList
    for ($i = 0; $i -lt [int]$documento.PageCount; $i++) {
        $pagina = $documento.GetPage([uint32]$i)
        $flujoWinRT = $null
        try {
            # El tamano de la pagina viene en DIP (1/96 de pulgada).
            $anchoDip = [double]$pagina.Size.Width
            $altoDip = [double]$pagina.Size.Height
            $opciones = New-Object Windows.Data.Pdf.PdfPageRenderOptions
            $opciones.DestinationWidth = [uint32][Math]::Round($anchoDip / 96.0 * $PPP)
            $opciones.DestinationHeight = [uint32][Math]::Round($altoDip / 96.0 * $PPP)
            # Con el contraste alto de Windows encendido, el lector cambiaria los colores de la etiqueta.
            $opciones.IsIgnoringHighContrast = $true
            $flujoWinRT = New-Object Windows.Storage.Streams.InMemoryRandomAccessStream
            Esperar-Accion ($pagina.RenderToStreamAsync($flujoWinRT, $opciones))
            $flujoWinRT.Seek(0)
            $lector = [System.IO.WindowsRuntimeStreamExtensions]::AsStreamForRead($flujoWinRT)
            $memoria = New-Object System.IO.MemoryStream
            $lector.CopyTo($memoria)
            $lector.Dispose()
            if ($memoria.Length -le 0) { throw "la pagina $($i + 1) salio vacia" }
            $memoria.Position = 0
            $imagen = [System.Drawing.Image]::FromStream($memoria)
            [void]$paginas.Add(@{
                Imagen = $imagen; Flujo = $memoria
                AnchoMm = $anchoDip / 96.0 * 25.4; AltoMm = $altoDip / 96.0 * 25.4
            })
        } finally {
            if ($flujoWinRT) { try { $flujoWinRT.Dispose() } catch { } }
            try { $pagina.Dispose() } catch { }
        }
    }
    if ($paginas.Count -eq 0) { throw 'el PDF no trae paginas' }
    return ,$paginas
}

function Liberar-Paginas($paginas) {
    foreach ($p in $paginas) {
        try { $p.Imagen.Dispose() } catch { }
        try { $p.Flujo.Dispose() } catch { }
    }
}

function Mm([double]$centesimasDePulgada) {
    return ('{0:0.0}' -f ($centesimasDePulgada * 0.254)).Replace(',', '.')
}

# ---- imagenes -> la Brother, sin cuadro ---------------------------------------------------------------------------------

# Cada pagina llena la hoja entera (PageBounds), sin deformarse. Con OriginAtMargins = $false el (0,0) del dibujo es la
# esquina del area imprimible, asi que la hoja empieza en (-HardMarginX, -HardMarginY): lo que cae en el margen duro
# del driver se recorta, igual que cuando imprimia el cuadro de Chrome con margenes en cero.
$script:alDibujarPagina = {
    param($emisor, $e)
    $t = $script:trabajo
    $pagina = $t.Paginas[$t.Indice]
    $imagen = $pagina.Imagen
    $g = $e.Graphics
    $hoja = $e.PageBounds
    $mx = [double]$e.PageSettings.HardMarginX
    $my = [double]$e.PageSettings.HardMarginY
    # Las medidas del dibujo van en centesimas de pulgada (la unidad de la impresora en .NET).
    $escala = [Math]::Min($hoja.Width / [double]$imagen.Width, $hoja.Height / [double]$imagen.Height)
    $ancho = $imagen.Width * $escala
    $alto = $imagen.Height * $escala
    # Si llenar la hoja deja la imagen a menos de un 2 % de su tamano en puntos de la impresora (300 ppp sobre 300 ppp),
    # se copia punto por punto, sin reescalar: un codigo de barras suavizado sale borroso en papel termico. Si no, se
    # escala con cuidado.
    if ([Math]::Abs(($ancho / 100.0 * $g.DpiX) / $imagen.Width - 1.0) -lt 0.02) {
        $ancho = $imagen.Width / [double]$g.DpiX * 100.0
        $alto = $imagen.Height / [double]$g.DpiY * 100.0
        $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
        $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half
    } else {
        $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    }
    $x = -$mx + ($hoja.Width - $ancho) / 2.0
    $y = -$my + ($hoja.Height - $alto) / 2.0
    $g.DrawImage($imagen, (New-Object System.Drawing.RectangleF -ArgumentList @([single]$x, [single]$y, [single]$ancho, [single]$alto)))
    if ($t.Indice -eq 0) {
        $t.Detalle = 'hoja ' + (Mm $hoja.Width) + ' x ' + (Mm $hoja.Height) + ' mm, margen duro ' + (Mm $mx) + ' x ' + (Mm $my) +
            ' mm, impresora ' + [int]$g.DpiX + 'x' + [int]$g.DpiY + ' ppp, etiqueta dibujada de ' + (Mm $ancho) + ' x ' + (Mm $alto) + ' mm'
    }
    $t.Indice = $t.Indice + 1
    $e.HasMorePages = ($t.Indice -lt $t.Paginas.Count)
}

# UN trabajo de N paginas en la cola, con el papel de la cola que mide lo de la etiqueta (el calibrado, si es el de por
# defecto). Devuelve el papel que uso.
function Mandar-ALaCola([string]$cola, $paginas) {
    Add-Type -AssemblyName System.Drawing
    $documento = New-Object System.Drawing.Printing.PrintDocument
    try {
        $documento.PrinterSettings.PrinterName = $cola
        if (-not $documento.PrinterSettings.IsValid) { throw "Windows no reconoce la cola $cola" }
        $documento.DocumentName = 'Etiquetas CAYLA'
        $documento.PrintController = New-Object System.Drawing.Printing.StandardPrintController
        $documento.OriginAtMargins = $false
        $ajustes = $documento.DefaultPageSettings
        $porDefecto = $ajustes.PaperSize
        $papel = Papel-ParaLaEtiqueta $documento.PrinterSettings $porDefecto
        if (-not $papel) {
            throw ('la cola ' + $cola + ' no tiene el papel de 62 x 40,1 mm (su papel es "' + $porDefecto.PaperName + '"): elige ese papel en sus Preferencias de impresion')
        }
        $ajustes.PaperSize = $papel
        # La hoja del PDF manda la orientacion: si la etiqueta es apaisada (62 x 40,1) y el driver describe su papel al
        # reves (40,1 x 62), se pide horizontal y Windows la gira; asi siempre llena el papel.
        $primera = $paginas[0]
        $etiquetaApaisada = ($primera.AnchoMm -gt $primera.AltoMm)
        $papelApaisado = ($papel.Width -gt $papel.Height)
        $ajustes.Landscape = ($etiquetaApaisada -ne $papelApaisado)
        $descripcion = 'papel "' + $papel.PaperName + '" ' + (Mm $papel.Width) + ' x ' + (Mm $papel.Height) + ' mm' +
            ' (por defecto "' + $porDefecto.PaperName + '")' +
            ', horizontal=' + $ajustes.Landscape + ', etiqueta ' + ('{0:0.0}' -f $primera.AnchoMm).Replace(',', '.') + ' x ' +
            ('{0:0.0}' -f $primera.AltoMm).Replace(',', '.') + ' mm'
        $script:trabajo = @{ Paginas = $paginas; Indice = 0; Detalle = '' }
        $documento.add_PrintPage($script:alDibujarPagina)
        $documento.Print()
        return ($descripcion + '; ' + $script:trabajo.Detalle)
    } finally {
        $documento.Dispose()
    }
}

# ---- el camino completo: documento -> PDF -> Brother --------------------------------------------------------------------

function Empieza-ConPrefijo([byte[]]$cuerpo) {
    if ($cuerpo.Length -lt $PREFIJO.Length) { return $false }
    return ($LATIN1.GetString($cuerpo, 0, $PREFIJO.Length) -ceq $PREFIJO)
}

# La CSP va justo detras del prefijo: ningun <script> del documento corre al pasarlo a PDF.
function Guardar-ConCsp([byte[]]$cuerpo, [string]$ruta) {
    $prefijo = [System.Text.Encoding]::ASCII.GetBytes($PREFIJO)
    $csp = [System.Text.Encoding]::ASCII.GetBytes($CSP)
    $fs = [System.IO.File]::Create($ruta)
    try {
        $fs.Write($prefijo, 0, $prefijo.Length)
        $fs.Write($csp, 0, $csp.Length)
        $fs.Write($cuerpo, $prefijo.Length, $cuerpo.Length - $prefijo.Length)
    } finally { $fs.Dispose() }
}

function Borrar-Carpeta([string]$ruta) {
    for ($intento = 0; $intento -lt 5; $intento++) {
        try {
            if (-not [System.IO.Directory]::Exists($ruta)) { return }
            Remove-Item -LiteralPath $ruta -Recurse -Force
            return
        } catch {
            # Chrome a veces suelta su perfil un instante despues de cerrarse.
            Start-Sleep -Milliseconds 300
        }
    }
}

# Las carpetas temporales que quedaron de un corte de luz o de un Chrome que no solto su perfil.
function Limpiar-Temporales {
    try {
        $limite = (Get-Date).AddHours(-2)
        Get-ChildItem -LiteralPath ([System.IO.Path]::GetTempPath()) -Directory -Filter 'cayla-etq-*' -ErrorAction SilentlyContinue |
            Where-Object { $_.LastWriteTime -lt $limite } |
            ForEach-Object { Borrar-Carpeta $_.FullName }
    } catch {
        # Limpiar es un extra: si falla, solo queda basura en la carpeta temporal.
    }
}

# Cada pagina del PDF tiene que medir lo de la etiqueta. Una hoja de otro tamano (una pagina carta en blanco porque la hoja
# llego escondida, como el 2026-12-21 en Tienda TRU) no se imprime: se dice. Lee el MediaBox de cada pagina (puntos de 1/72 in).
function Exigir-TamanoDeEtiqueta([string]$pdf) {
    $texto = $LATIN1.GetString([System.IO.File]::ReadAllBytes($pdf))
    $cajas = [regex]::Matches($texto, '/MediaBox\s*\[\s*([-0-9.]+)\s+([-0-9.]+)\s+([-0-9.]+)\s+([-0-9.]+)\s*\]')
    if ($cajas.Count -eq 0) { throw 'Chrome no pudo preparar las etiquetas' }
    foreach ($caja in $cajas) {
        $c = [System.Globalization.CultureInfo]::InvariantCulture
        $anchoMm = ([double]::Parse($caja.Groups[3].Value, $c) - [double]::Parse($caja.Groups[1].Value, $c)) / 72.0 * 25.4
        $altoMm = ([double]::Parse($caja.Groups[4].Value, $c) - [double]::Parse($caja.Groups[2].Value, $c)) / 72.0 * 25.4
        if (-not (Calza-ConLaEtiqueta $anchoMm $altoMm)) {
            throw ('la hoja llego de ' + ('{0:0.0}' -f $anchoMm).Replace(',', '.') + ' x ' + ('{0:0.0}' -f $altoMm).Replace(',', '.') +
                ' mm y no de 62 x 40,1: no se imprimio nada')
        }
    }
}

# Devuelve lo que paso, en una linea para el log; si falla, lanza el motivo que vera la pantalla.
function Imprimir-Documento([byte[]]$cuerpo, [string]$chrome, [string]$cola) {
    $tmp = Join-Path ([System.IO.Path]::GetTempPath()) ('cayla-etq-' + [guid]::NewGuid().ToString('N').Substring(0, 12))
    [void][System.IO.Directory]::CreateDirectory($tmp)
    try {
        $html = Join-Path $tmp 'etiquetas.html'
        $pdf = Join-Path $tmp 'etiquetas.pdf'
        Guardar-ConCsp $cuerpo $html
        $reloj = [System.Diagnostics.Stopwatch]::StartNew()
        Pasar-APdf $chrome $html $pdf (Join-Path $tmp 'perfil')
        $resumen = 'PDF de ' + (New-Object System.IO.FileInfo $pdf).Length + ' bytes en ' + $reloj.ElapsedMilliseconds + ' ms'
        Exigir-TamanoDeEtiqueta $pdf

        if ($SALIDA) {
            # La impresora falsa: el PDF (y en Windows cada pagina dibujada) a la carpeta de salida.
            [void][System.IO.Directory]::CreateDirectory($SALIDA)
            $nombre = 'etiquetas-' + (Get-Date).ToString('yyyyMMdd-HHmmss-fff')
            [System.IO.File]::Copy($pdf, (Join-Path $SALIDA ($nombre + '.pdf')), $true)
            if ($ES_WINDOWS) {
                $paginas = Dibujar-Paginas $pdf
                try {
                    for ($i = 0; $i -lt $paginas.Count; $i++) {
                        $paginas[$i].Imagen.Save((Join-Path $SALIDA ($nombre + '-' + ($i + 1) + '.png')), [System.Drawing.Imaging.ImageFormat]::Png)
                    }
                    $resumen += ', ' + $paginas.Count + ' paginas dibujadas'
                } finally { Liberar-Paginas $paginas }
            }
            return ($resumen + '; impresora falsa: ' + $nombre)
        }

        try {
            $paginas = Dibujar-Paginas $pdf
        } catch {
            throw ('Windows no pudo leer las etiquetas: ' + (Mensaje-De $_))
        }
        try {
            $papel = Mandar-ALaCola $cola $paginas
        } catch {
            throw ('la impresora no recibio el trabajo: ' + (Mensaje-De $_))
        } finally {
            Liberar-Paginas $paginas
        }
        return ($resumen + '; ' + $paginas.Count + ' paginas a "' + $cola + '"; ' + $papel)
    } finally {
        Borrar-Carpeta $tmp
    }
}

# ---- HTTP minimo ----------------------------------------------------------------------------------------------------------

# Lee la linea de pedido y las cabeceras (16 KB como mucho). Devuelve $null si la conexion no trae un pedido.
function Leer-Peticion($flujo) {
    $acumulado = New-Object System.IO.MemoryStream
    $buffer = New-Object byte[] 8192
    $fin = -1
    $texto = ''
    while ($fin -lt 0) {
        $n = $flujo.Read($buffer, 0, $buffer.Length)
        if ($n -le 0) { return $null }
        $acumulado.Write($buffer, 0, $n)
        $texto = $LATIN1.GetString($acumulado.GetBuffer(), 0, [int]$acumulado.Length)
        $fin = $texto.IndexOf("`r`n`r`n")
        if ($fin -lt 0 -and $acumulado.Length -gt 16384) { return $null }
    }
    $lineas = $texto.Substring(0, $fin) -split "`r`n"
    $partes = $lineas[0] -split ' '
    if ($partes.Count -lt 3) { return $null }
    $destino = $partes[1]
    $ruta = $destino
    $consulta = ''
    $pregunta = $destino.IndexOf('?')
    if ($pregunta -ge 0) {
        $ruta = $destino.Substring(0, $pregunta)
        $consulta = $destino.Substring($pregunta + 1)
    }
    $cabeceras = @{}
    for ($i = 1; $i -lt $lineas.Count; $i++) {
        $dos = $lineas[$i].IndexOf(':')
        if ($dos -le 0) { continue }
        $nombre = $lineas[$i].Substring(0, $dos).Trim().ToLowerInvariant()
        if (-not $cabeceras.ContainsKey($nombre)) { $cabeceras[$nombre] = $lineas[$i].Substring($dos + 1).Trim() }
    }
    $largo = [long]0
    if ($cabeceras.ContainsKey('content-length')) {
        if (-not [long]::TryParse([string]$cabeceras['content-length'], [ref]$largo) -or $largo -lt 0) { $largo = 0 }
    }
    $inicioCuerpo = $fin + 4
    $sobrante = New-Object byte[] ([int]$acumulado.Length - $inicioCuerpo)
    if ($sobrante.Length -gt 0) { [System.Array]::Copy($acumulado.GetBuffer(), $inicioCuerpo, $sobrante, 0, $sobrante.Length) }
    return @{
        Metodo = $partes[0]; Ruta = $ruta; Consulta = $consulta; Cabeceras = $cabeceras
        Largo = $largo; Sobrante = $sobrante
    }
}

# El cuerpo completo (Content-Length bytes) o $null si no llego entero.
function Leer-Cuerpo($flujo, $peticion) {
    $largo = [int]$peticion.Largo
    $cuerpo = New-Object byte[] $largo
    $ya = [Math]::Min($peticion.Sobrante.Length, $largo)
    if ($ya -gt 0) { [System.Array]::Copy($peticion.Sobrante, 0, $cuerpo, 0, $ya) }
    $flujo.ReadTimeout = 15000
    try {
        while ($ya -lt $largo) {
            $n = $flujo.Read($cuerpo, $ya, $largo - $ya)
            if ($n -le 0) { return $null }
            $ya += $n
        }
    } catch {
        return $null
    } finally {
        $script:porLeer = 0
    }
    return ,$cuerpo
}

# Lo que el navegador todavia esta mandando se lee y se tira antes de cerrar: cerrar con datos sin leer corta la
# conexion de golpe y el navegador no llega a leer la respuesta (un 413, un 403).
function Descartar-Resto($flujo, [long]$cuanto) {
    $cuanto = [Math]::Min($cuanto, 8388608)
    $flujo.ReadTimeout = 2000
    $buffer = New-Object byte[] 65536
    try {
        while ($cuanto -gt 0) {
            $n = $flujo.Read($buffer, 0, [int][Math]::Min($buffer.Length, $cuanto))
            if ($n -le 0) { break }
            $cuanto -= $n
        }
    } catch {
        # El navegador ya corto o tardo demasiado: no hay nada mas que leer.
    }
}

function Responder($flujo, [int]$codigo, [string]$json, [string]$origen) {
    $razones = @{ 200 = 'OK'; 204 = 'No Content'; 400 = 'Bad Request'; 403 = 'Forbidden'; 404 = 'Not Found'; 413 = 'Payload Too Large'; 500 = 'Internal Server Error' }
    $cuerpo = [System.Text.Encoding]::UTF8.GetBytes($json)
    $sb = New-Object System.Text.StringBuilder
    [void]$sb.Append('HTTP/1.1 ' + $codigo + ' ' + $razones[$codigo] + "`r`n")
    if (Origen-Permitido $origen) {
        [void]$sb.Append('Access-Control-Allow-Origin: ' + $origen + "`r`n")
        [void]$sb.Append("Access-Control-Allow-Private-Network: true`r`n")
        [void]$sb.Append("Access-Control-Allow-Methods: GET, POST, OPTIONS`r`n")
        [void]$sb.Append("Access-Control-Allow-Headers: content-type`r`n")
        [void]$sb.Append("Access-Control-Max-Age: 600`r`n")
        [void]$sb.Append("Vary: Origin`r`n")
    }
    [void]$sb.Append("Content-Type: application/json; charset=utf-8`r`nCache-Control: no-store`r`n")
    [void]$sb.Append('Content-Length: ' + $cuerpo.Length + "`r`nConnection: close`r`n`r`n")
    $cabecera = [System.Text.Encoding]::ASCII.GetBytes($sb.ToString())
    $flujo.Write($cabecera, 0, $cabecera.Length)
    if ($cuerpo.Length -gt 0) { $flujo.Write($cuerpo, 0, $cuerpo.Length) }
    $flujo.Flush()
    $script:codigo = $codigo
}

function Atender-Impresion($flujo, $peticion, [string]$origen) {
    if (-not (Origen-Permitido $origen)) { Responder $flujo 403 (Json-Error 'origen no permitido') $origen; return }
    # Este ayudante no imprime boletas ni otras medidas: imprime en el papel de la cola, y nada mas.
    if ($peticion.Consulta) { Responder $flujo 400 (Json-Error 'la pantalla pidio algo que el ayudante no conoce') $origen; return }
    if ($peticion.Largo -le 0 -or $peticion.Largo -gt $MAX_BYTES) { Responder $flujo 413 (Json-Error 'las etiquetas no llegaron completas') $origen; return }
    $chrome = Buscar-Chrome
    if (-not $chrome) { Responder $flujo 500 (Json-Error 'no hay Chrome ni Edge en esta computadora') $origen; return }
    $cola = $null
    if (-not $SALIDA) {
        $cola = Buscar-Cola
        if (-not $cola) { Responder $flujo 500 (Json-Error 'esta computadora no tiene la Brother instalada') $origen; return }
    }
    $cuerpo = Leer-Cuerpo $flujo $peticion
    if ($null -eq $cuerpo) { Responder $flujo 413 (Json-Error 'las etiquetas no llegaron completas') $origen; return }
    if (-not (Empieza-ConPrefijo $cuerpo)) { Responder $flujo 400 (Json-Error 'las etiquetas no llegaron en el formato esperado') $origen; return }
    try {
        $script:detalle = Imprimir-Documento $cuerpo $chrome $cola
    } catch {
        $script:detalle = Mensaje-De $_
        Responder $flujo 500 (Json-Error $script:detalle) $origen
        return
    }
    Responder $flujo 200 '{"ok":true}' $origen
}

function Atender($cliente) {
    $reloj = [System.Diagnostics.Stopwatch]::StartNew()
    $flujo = $cliente.GetStream()
    # 5 s para las cabeceras: una conexion que no dice nada no deja en espera a las que vienen detras.
    $flujo.ReadTimeout = 5000
    $flujo.WriteTimeout = 10000
    $peticion = Leer-Peticion $flujo
    if ($null -eq $peticion) { return }
    $origen = [string]$peticion.Cabeceras['origin']
    $script:porLeer = $peticion.Largo - $peticion.Sobrante.Length
    $script:codigo = 0
    $script:detalle = ''
    try {
        if (-not (Host-Permitido ([string]$peticion.Cabeceras['host']))) {
            Responder $flujo 403 (Json-Error 'host no permitido') $origen
        } elseif ($peticion.Metodo -ceq 'OPTIONS') {
            if (Origen-Permitido $origen) { Responder $flujo 204 '' $origen } else { Responder $flujo 403 (Json-Error 'origen no permitido') $origen }
        } elseif ($peticion.Metodo -ceq 'GET' -and $peticion.Ruta -ceq '/estado') {
            $json = '{"ok":true,"version":' + $VERSION + ',"sistema":"windows","chrome":' + (Json-Bool (Buscar-Chrome)) +
                ',"impresora":' + (Json-Bool (Impresora-Lista)) + ',"ticketera":false}'
            Responder $flujo 200 $json $origen
        } elseif ($peticion.Metodo -ceq 'GET' -and $peticion.Ruta -ceq '/calentar') {
            # En Windows no hace falta despertar a Chrome antes: responde para que la pantalla no espere.
            Responder $flujo 200 '{"ok":true,"calentado":false}' $origen
        } elseif ($peticion.Metodo -ceq 'POST' -and $peticion.Ruta -ceq '/imprimir') {
            Atender-Impresion $flujo $peticion $origen
        } else {
            Responder $flujo 404 (Json-Error 'no existe') $origen
        }
    } finally {
        $linea = $peticion.Metodo + ' ' + $peticion.Ruta + ' ' + $script:codigo + ' en ' + $reloj.ElapsedMilliseconds + ' ms'
        if ($origen) { $linea += ' desde ' + $origen }
        if ($script:detalle) { $linea += ': ' + $script:detalle }
        Escribir-Log $linea
        if ($script:porLeer -gt 0) { Descartar-Resto $flujo $script:porLeer }
    }
}

function Escuchar {
    $oyente = New-Object System.Net.Sockets.TcpListener -ArgumentList @([System.Net.IPAddress]::Loopback, [int]$PUERTO)
    if ($ES_WINDOWS) {
        # Que otro programa no pueda tomar el mismo puerto encima de este.
        try { $oyente.ExclusiveAddressUse = $true } catch { }
    }
    try {
        $oyente.Start()
    } catch {
        Escribir-Log ('el puerto ' + $PUERTO + ' ya esta tomado (otra instancia del ayudante): esta sale sin hacer nada')
        exit 0
    }
    Escribir-Log ('arranca la version ' + $VERSION + ' en 127.0.0.1:' + $PUERTO + ' (PowerShell ' + $PSVersionTable.PSVersion +
        '); navegador: ' + (Buscar-Chrome) + '; cola: ' + (Buscar-Cola))
    Limpiar-Temporales
    while ($true) {
        $espera = $oyente.AcceptTcpClientAsync()
        while (-not $espera.Wait(1000)) { }
        $cliente = $espera.Result
        try {
            Atender $cliente
        } catch {
            Escribir-Log ('fallo al atender: ' + (Mensaje-De $_))
        } finally {
            try { $cliente.Close() } catch { }
        }
    }
}

# ---- -Prueba: una etiqueta de muestra por el mismo camino ---------------------------------------------------------------

function Documento-DePrueba {
    $fecha = (Get-Date).ToString('yyyy-MM-dd HH:mm')
    return $PREFIJO + '<meta charset="utf-8"><style>' +
        '@page { size: 62mm 40.1mm; margin: 0 } html, body { margin: 0 } ' +
        '.hoja { width: 62mm; height: 40.1mm; box-sizing: border-box; padding: 2mm; overflow: hidden } ' +
        '.marco { box-sizing: border-box; width: 100%; height: 100%; border: 0.5mm solid black; border-radius: 2mm; ' +
        'display: flex; flex-direction: column; align-items: center; justify-content: center; font-family: Arial, sans-serif } ' +
        'b { font-size: 16pt } span { font-size: 9pt; margin-top: 1.5mm }' +
        '</style></head><body><div class="hoja"><div class="marco"><b>CAYLA prueba</b><span>' + $fecha + '</span></div></div></body></html>'
}

function Correr-Prueba {
    Write-Host 'Prueba del ayudante de etiquetas CAYLA'
    Write-Host ('  carpeta: ' + $CARPETA)
    $chrome = Buscar-Chrome
    if (-not $chrome) {
        Write-Host 'FALTA: no encuentro Google Chrome ni Microsoft Edge. Instala Chrome y vuelve a probar.'
        Escribir-Log 'prueba: sin Chrome ni Edge'
        return 1
    }
    Write-Host ('  navegador: ' + $chrome)
    $cola = $null
    if ($SALIDA) {
        Write-Host ('  impresora falsa: el PDF va a ' + $SALIDA)
    } else {
        $todas = Listar-Impresoras
        Write-Host ('  impresoras de Windows: ' + ($todas -join ', '))
        $cola = Buscar-Cola
        if (-not $cola) {
            Write-Host 'FALTA: no encuentro la Brother entre las impresoras de Windows (debe llamarse "Brother QL...").'
            Write-Host ('       Si tiene otro nombre, escribelo tal cual en ' + (Join-Path $CARPETA 'impresora.txt'))
            Escribir-Log 'prueba: sin la cola de la Brother'
            return 1
        }
        Write-Host ('  cola: ' + $cola)
    }
    try {
        $resumen = Imprimir-Documento ([System.Text.Encoding]::UTF8.GetBytes((Documento-DePrueba))) $chrome $cola
    } catch {
        $motivo = Mensaje-De $_
        Escribir-Log ('prueba: no salio: ' + $motivo)
        Write-Host ('NO SALIO: ' + $motivo)
        Write-Host ('Detalle en ' + $LOG)
        return 1
    }
    Escribir-Log ('prueba: ' + $resumen)
    Write-Host ('  ' + $resumen)
    if ($SALIDA) {
        Write-Host 'Listo: la etiqueta de prueba quedo en la carpeta de salida.'
    } else {
        Write-Host 'Listo: la etiqueta de prueba se mando a la Brother. Debe salir una etiqueta de 62 x 40,1 mm con el marco completo.'
    }
    return 0
}

# ---- arranque -------------------------------------------------------------------------------------------------------------

if ($Prueba) {
    $resultado = Correr-Prueba
    exit $resultado
}
Escuchar
