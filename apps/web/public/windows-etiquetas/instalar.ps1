# Instala (o quita) el ayudante de etiquetas CAYLA en esta computadora con Windows (ADR-0750). Una vez por computadora,
# sin administrador. Se pega en PowerShell:
#
#   irm https://cayla-retail.vercel.app/windows-etiquetas/instalar.ps1 | iex
#   & ([scriptblock]::Create((irm https://cayla-retail.vercel.app/windows-etiquetas/instalar.ps1))) quitar
#
# Que hace: baja servidor.ps1 a "%LOCALAPPDATA%\CAYLA\ayudante", deja en la carpeta Inicio del usuario el acceso directo
# "CAYLA ayudante de etiquetas" (lo arranca oculto al iniciar sesion), detiene el que estuviera corriendo, arranca el
# nuevo y pregunta si responde. No toca la impresora, Chrome ni la configuracion de Windows.
#
# Todo va dentro de un bloque: con "irm | iex" el texto corre en la misma ventana de quien lo pega, y un "exit" la
# cerraria; asi tampoco quedan variables sueltas en su consola.
#
# CAYLA_AYUDANTE_ORIGEN (solo pruebas): de donde se baja servidor.ps1; por defecto, el ERP publicado.
# Escrito para Windows PowerShell 5.1 y solo en ASCII, como servidor.ps1.

& {
    param([string]$Accion)

    $ErrorActionPreference = 'Stop'
    # La barra de avance de Invoke-WebRequest hace muy lenta la descarga en PowerShell 5.1.
    $ProgressPreference = 'SilentlyContinue'

    if ($env:OS -ne 'Windows_NT') {
        if ($Accion -eq 'quitar') { Write-Host 'Nada que quitar: esto es solo para Windows.' }
        else { Write-Host 'Esto es solo para Windows. En una Mac se usa el ayudante de Mac (mac-etiquetas/instalar.sh).' }
        return
    }

    $origen = 'https://cayla-retail.vercel.app'
    if ($env:CAYLA_AYUDANTE_ORIGEN) { $origen = $env:CAYLA_AYUDANTE_ORIGEN.TrimEnd('/') }
    $puerto = 9631
    $carpeta = Join-Path $env:LOCALAPPDATA 'CAYLA\ayudante'
    $servidor = Join-Path $carpeta 'servidor.ps1'
    $acceso = Join-Path ([Environment]::GetFolderPath('Startup')) 'CAYLA ayudante de etiquetas.lnk'
    $powershell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $argumentos = '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + $servidor + '"'

    # Detiene el ayudante que este corriendo: el proceso de PowerShell cuya linea de comandos nombra servidor.ps1.
    function Detener-Ayudante {
        $ruta = $servidor.ToLowerInvariant()
        $procesos = @()
        try {
            $procesos = @(Get-CimInstance -ClassName Win32_Process -Filter "Name = 'powershell.exe' OR Name = 'pwsh.exe'" |
                Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -and $_.CommandLine.ToLowerInvariant().Contains($ruta) })
        } catch {
            Write-Host 'AVISO: no pude revisar si el ayudante ya estaba corriendo; si quedo uno viejo, reinicia la computadora.'
        }
        foreach ($p in $procesos) {
            Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
            Wait-Process -Id $p.ProcessId -Timeout 5 -ErrorAction SilentlyContinue
        }
    }

    if ($Accion -eq 'quitar') {
        Detener-Ayudante
        if (Test-Path -LiteralPath $acceso) { Remove-Item -LiteralPath $acceso -Force }
        if (Test-Path -LiteralPath $carpeta) { Remove-Item -LiteralPath $carpeta -Recurse -Force }
        Write-Host 'Listo: el ayudante de etiquetas se quito de esta computadora.'
        return
    }
    if ($Accion) {
        Write-Host ('No conozco "' + $Accion + '". Para quitar el ayudante se escribe: quitar')
        return
    }

    Write-Host 'Instalando el ayudante de etiquetas CAYLA...'
    # Windows PowerShell 5.1 en un Windows viejo no ofrece TLS 1.2 por su cuenta, y sin el no baja nada del ERP.
    try {
        [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    } catch {
        # Un Windows que ya no tiene la opcion vieja usa TLS 1.2 por defecto.
    }

    [void][System.IO.Directory]::CreateDirectory($carpeta)
    $nuevo = $servidor + '.nuevo'
    try {
        Invoke-WebRequest -UseBasicParsing -Uri ($origen + '/windows-etiquetas/servidor.ps1') -OutFile $nuevo
    } catch {
        Write-Host ('No pude bajar el ayudante de ' + $origen + '. Revisa que la computadora tenga internet y vuelve a intentar.')
        return
    }
    # Un Wi-Fi con portal o la pantalla de ingreso del ERP devuelven una pagina, no el ayudante.
    $primera = [System.IO.File]::ReadAllLines($nuevo) | Select-Object -First 1
    if ($primera -ne '# CAYLA-AYUDANTE-ETIQUETAS-WINDOWS') {
        Remove-Item -LiteralPath $nuevo -Force
        Write-Host 'Lo que baje no es el ayudante (un Wi-Fi con portal?). No instale nada.'
        return
    }

    Detener-Ayudante
    Move-Item -LiteralPath $nuevo -Destination $servidor -Force

    # El acceso directo de la carpeta Inicio: arranca el ayudante oculto cada vez que se inicia sesion.
    $shell = New-Object -ComObject WScript.Shell
    $atajo = $shell.CreateShortcut($acceso)
    $atajo.TargetPath = $powershell
    $atajo.Arguments = $argumentos
    $atajo.WorkingDirectory = $carpeta
    $atajo.WindowStyle = 7
    $atajo.Description = 'CAYLA ayudante de etiquetas: imprime en la Brother sin el cuadro de Chrome'
    $atajo.Save()

    Start-Process -FilePath $powershell -ArgumentList $argumentos -WindowStyle Hidden

    # Pregunta /estado sin pasar por el proxy de Windows (127.0.0.1 es esta misma computadora).
    $estado = $null
    $cliente = New-Object System.Net.WebClient
    $cliente.Proxy = $null
    for ($intento = 0; $intento -lt 20 -and $null -eq $estado; $intento++) {
        Start-Sleep -Seconds 1
        try {
            $estado = $cliente.DownloadString('http://127.0.0.1:' + $puerto + '/estado') | ConvertFrom-Json
        } catch {
            $estado = $null
        }
    }

    if ($null -eq $estado -or $estado.ok -ne $true) {
        Write-Host ('Quedo instalado, pero no responde. Mira ' + (Join-Path $carpeta 'ayudante.log') + ' y avisale a Felipe.')
        return
    }
    if ($estado.chrome -ne $true) {
        Write-Host 'Instalado, pero FALTA Google Chrome (o Microsoft Edge): sin uno de ellos no se pueden preparar las etiquetas.'
    } elseif ($estado.impresora -ne $true) {
        Write-Host 'Instalado, pero FALTA la Brother: agregala en Configuracion > Impresoras y escaneres,'
        Write-Host ('o escribe el nombre exacto de su cola en ' + (Join-Path $carpeta 'impresora.txt') + ' y vuelve a correr esta linea.')
    } else {
        Write-Host 'Listo: el ayudante responde y arranca solo al iniciar sesion. Las etiquetas salen directo en la Brother.'
    }
    Write-Host 'Etiqueta de prueba (una sola):'
    Write-Host ('  powershell -NoProfile -ExecutionPolicy Bypass -File "' + $servidor + '" -Prueba')
    Write-Host 'Si Chrome pregunta por acceso a la red local, elige Permitir.'
} @args
