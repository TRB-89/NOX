<#
.SYNOPSIS
    Starts the NØX local stack (FastAPI backend on 127.0.0.1:8000 + Vite frontend on 127.0.0.1:5173+).
.PARAMETER NoBrowser
    Skip opening the default browser automatically.
#>
param(
    [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8
$Brand = "N$([char]0x00D8)X"

$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$PythonExe = Join-Path $RootDir ".venv\Scripts\python.exe"
$FrontendDir = Join-Path $RootDir "frontend"
$LogsDir = Join-Path $RootDir "backend\logs"
$BackendUrl = "http://127.0.0.1:8000"
$PreferredFrontendPort = 5173

if (-not (Test-Path $PythonExe)) {
    Write-Error "[$Brand] Python virtual environment not found at $PythonExe. Create .venv and install requirements.txt first."
    exit 1
}
if (-not (Test-Path (Join-Path $FrontendDir "node_modules"))) {
    Write-Error "[$Brand] Frontend dependencies not found. Run 'npm install' inside '$FrontendDir' first."
    exit 1
}

New-Item -ItemType Directory -Force -Path $LogsDir | Out-Null
$BackendOutLog = Join-Path $LogsDir "nox_startup_backend.out.log"
$BackendErrLog = Join-Path $LogsDir "nox_startup_backend.err.log"
$FrontendOutLog = Join-Path $LogsDir "nox_startup_frontend.out.log"
$FrontendErrLog = Join-Path $LogsDir "nox_startup_frontend.err.log"

function Test-PortListening([int]$Port) {
    $conn = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue
    return ($null -ne $conn)
}

function Test-NoxFrontend([int]$Port) {
    try {
        $resp = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/" -UseBasicParsing -TimeoutSec 2
        return ($resp.StatusCode -eq 200 -and $resp.Content -match "Neural Network Intrusion Detection")
    } catch {
        return $false
    }
}

$BackendProc = $null
$FrontendProc = $null
$FrontendPort = $PreferredFrontendPort

try {
    # 1. Check or start FastAPI backend (127.0.0.1:8000)
    if (Test-PortListening 8000) {
        try {
            $health = Invoke-RestMethod -Uri "$BackendUrl/api/health" -TimeoutSec 3
            if ($health.status -eq "ready" -and $health.model_loaded -eq $true) {
                Write-Host "[$Brand] Backend already running and ready on $BackendUrl (reusing existing instance)." -ForegroundColor Yellow
            } else {
                Write-Error "[$Brand] Port 8000 is occupied by an unready or non-$Brand service. Free port 8000 and retry."
                exit 1
            }
        } catch {
            Write-Error "[$Brand] Port 8000 is already in use by another process. Stop it and retry."
            exit 1
        }
    } else {
        Write-Host "[$Brand] Starting FastAPI backend on $BackendUrl..." -ForegroundColor Cyan
        $BackendProc = Start-Process -FilePath $PythonExe `
            -ArgumentList "-m", "uvicorn", "backend.api.main:app", "--host", "127.0.0.1", "--port", "8000" `
            -WorkingDirectory $RootDir `
            -RedirectStandardOutput $BackendOutLog `
            -RedirectStandardError $BackendErrLog `
            -PassThru -WindowStyle Hidden

        $ready = $false
        for ($i = 0; $i -lt 30; $i++) {
            if ($BackendProc.HasExited) {
                $errTail = if (Test-Path $BackendErrLog) { (Get-Content $BackendErrLog -Tail 20) -join "`n" } else { "" }
                Write-Error "[$Brand] Backend exited prematurely (code $($BackendProc.ExitCode)).`n$errTail"
                exit 1
            }
            try {
                $h = Invoke-RestMethod -Uri "$BackendUrl/api/health" -TimeoutSec 2
                if ($h.status -eq "ready" -and $h.model_loaded -eq $true) {
                    $ready = $true
                    break
                }
            } catch {
                Start-Sleep -Seconds 1
            }
        }

        if (-not $ready) {
            Write-Error "[$Brand] Timed out waiting for backend health readiness at $BackendUrl/api/health."
            exit 1
        }
        Write-Host "[$Brand] Backend READY (N$([char]0x00D8)X-MLP-v1 loaded)." -ForegroundColor Green
    }

    # 2. Check or start Vite frontend (127.0.0.1:5173 or next available port)
    $ReuseFrontend = $false
    if (Test-PortListening $PreferredFrontendPort) {
        if (Test-NoxFrontend $PreferredFrontendPort) {
            $ReuseFrontend = $true
            $FrontendPort = $PreferredFrontendPort
            Write-Host "[$Brand] Frontend already running on http://127.0.0.1:$FrontendPort (reusing existing instance)." -ForegroundColor Yellow
        } else {
            Write-Host "[$Brand] Port $PreferredFrontendPort is occupied by an unrelated application. Searching for next available port..." -ForegroundColor Yellow
            $foundPort = $false
            for ($p = $PreferredFrontendPort + 1; $p -le 5190; $p++) {
                if (-not (Test-PortListening $p)) {
                    $FrontendPort = $p
                    $foundPort = $true
                    break
                }
            }
            if (-not $foundPort) {
                Write-Error "[$Brand] No available frontend port found between $PreferredFrontendPort and 5190."
                exit 1
            }
            Write-Host "[$Brand] Selected fallback frontend port: $FrontendPort" -ForegroundColor Cyan
        }
    }

    $FrontendUrl = "http://127.0.0.1:$FrontendPort"

    if (-not $ReuseFrontend) {
        Write-Host "[$Brand] Starting Vite frontend on $FrontendUrl..." -ForegroundColor Cyan
        $NpmCmd = (Get-Command npm.cmd -ErrorAction Stop).Source
        $FrontendProc = Start-Process -FilePath $NpmCmd `
            -ArgumentList "run", "dev", "--", "--host", "127.0.0.1", "--port", "$FrontendPort", "--strictPort" `
            -WorkingDirectory $FrontendDir `
            -RedirectStandardOutput $FrontendOutLog `
            -RedirectStandardError $FrontendErrLog `
            -PassThru -WindowStyle Hidden

        $feReady = $false
        for ($i = 0; $i -lt 20; $i++) {
            if ($FrontendProc.HasExited) {
                $errTail = if (Test-Path $FrontendErrLog) { (Get-Content $FrontendErrLog -Tail 20) -join "`n" } else { "" }
                Write-Error "[$Brand] Frontend exited prematurely (code $($FrontendProc.ExitCode)).`n$errTail"
                exit 1
            }
            if (Test-NoxFrontend $FrontendPort) {
                $feReady = $true
                break
            }
            Start-Sleep -Seconds 1
        }

        if (-not $feReady) {
            Write-Error "[$Brand] Timed out waiting for Vite frontend at $FrontendUrl."
            exit 1
        }
    }

    Write-Host "[$Brand] Dashboard READY at $FrontendUrl" -ForegroundColor Green
    if (-not $NoBrowser) {
        Start-Process $FrontendUrl
    }

    if ($null -eq $BackendProc -and $null -eq $FrontendProc) {
        Write-Host "[$Brand] Both services were already running; exiting launcher without modifying existing processes." -ForegroundColor DarkGray
        exit 0
    }

    Write-Host "[$Brand] Press Ctrl+C to stop spawned $Brand services cleanly..." -ForegroundColor DarkGray
    while ($true) {
        if ($BackendProc -and $BackendProc.HasExited) {
            Write-Warning "[$Brand] Spawned backend process exited unexpectedly (code $($BackendProc.ExitCode))."
            break
        }
        if ($FrontendProc -and $FrontendProc.HasExited) {
            Write-Warning "[$Brand] Spawned frontend process exited unexpectedly (code $($FrontendProc.ExitCode))."
            break
        }
        Start-Sleep -Seconds 2
    }
}
finally {
    if ($null -ne $FrontendProc -or $null -ne $BackendProc) {
        Write-Host "`n[$Brand] Shutting down spawned local services..." -ForegroundColor Yellow
        if ($FrontendProc -and -not $FrontendProc.HasExited) {
            taskkill /PID $FrontendProc.Id /T /F 2>$null | Out-Null
        }
        if ($BackendProc -and -not $BackendProc.HasExited) {
            taskkill /PID $BackendProc.Id /T /F 2>$null | Out-Null
        }
        Write-Host "[$Brand] Clean shutdown complete (reused processes preserved)." -ForegroundColor Green
    }
}
