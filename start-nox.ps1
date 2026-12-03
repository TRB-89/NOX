<#
.SYNOPSIS
    Starts the NØX local stack (FastAPI backend on 127.0.0.1:8000 + Vite frontend on 127.0.0.1:5173).
.PARAMETER NoBrowser
    Skip opening the default browser automatically.
#>
param(
    [switch]$NoBrowser
)

$ErrorActionPreference = "Stop"
$RootDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$PythonExe = Join-Path $RootDir ".venv\Scripts\python.exe"
$FrontendDir = Join-Path $RootDir "frontend"
$LogsDir = Join-Path $RootDir "backend\logs"
$BackendUrl = "http://127.0.0.1:8000"
$FrontendUrl = "http://127.0.0.1:5173"

if (-not (Test-Path $PythonExe)) {
    Write-Error "Python virtual environment not found at $PythonExe. Create .venv and install requirements.txt first."
    exit 1
}
if (-not (Test-Path (Join-Path $FrontendDir "node_modules"))) {
    Write-Error "Frontend dependencies not found. Run 'npm install' inside '$FrontendDir' first."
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

$BackendProc = $null
$FrontendProc = $null

try {
    # 1. Check or start FastAPI backend (127.0.0.1:8000)
    if (Test-PortListening 8000) {
        try {
            $health = Invoke-RestMethod -Uri "$BackendUrl/api/health" -TimeoutSec 3
            if ($health.status -eq "ready" -and $health.model_loaded -eq $true) {
                Write-Host "[NØX] Backend already running and ready on $BackendUrl (reusing existing instance)." -ForegroundColor Yellow
            } else {
                Write-Error "Port 8000 is occupied by an unready or non-NØX service. Free port 8000 and retry."
                exit 1
            }
        } catch {
            Write-Error "Port 8000 is already in use by another process. Stop it and retry."
            exit 1
        }
    } else {
        Write-Host "[NØX] Starting FastAPI backend on $BackendUrl..." -ForegroundColor Cyan
        $BackendProc = Start-Process -FilePath $PythonExe `
            -ArgumentList "-m", "uvicorn", "backend.api.main:app", "--host", "127.0.0.1", "--port", "8000" `
            -WorkingDirectory $RootDir `
            -RedirectStandardOutput $BackendOutLog `
            -RedirectStandardError $BackendErrLog `
            -PassThru -WindowStyle Hidden

        # Wait for backend readiness
        $ready = $false
        for ($i = 0; $i -lt 30; $i++) {
            if ($BackendProc.HasExited) {
                $errTail = if (Test-Path $BackendErrLog) { (Get-Content $BackendErrLog -Tail 20) -join "`n" } else { "" }
                Write-Error "Backend exited prematurely (code $($BackendProc.ExitCode)).`n$errTail"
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
            Write-Error "Timed out waiting for backend health readiness at $BackendUrl/api/health."
            exit 1
        }
        Write-Host "[NØX] Backend READY (NØX-MLP-v1 loaded)." -ForegroundColor Green
    }

    # 2. Check or start Vite frontend (127.0.0.1:5173)
    if (Test-PortListening 5173) {
        Write-Error "Port 5173 is already in use. Stop the process using port 5173 and retry."
        exit 1
    }

    Write-Host "[NØX] Starting Vite frontend on $FrontendUrl..." -ForegroundColor Cyan
    $NpmCmd = (Get-Command npm.cmd -ErrorAction Stop).Source
    $FrontendProc = Start-Process -FilePath $NpmCmd `
        -ArgumentList "run", "dev", "--", "--host", "127.0.0.1", "--port", "5173" `
        -WorkingDirectory $FrontendDir `
        -RedirectStandardOutput $FrontendOutLog `
        -RedirectStandardError $FrontendErrLog `
        -PassThru -WindowStyle Hidden

    $feReady = $false
    for ($i = 0; $i -lt 20; $i++) {
        if ($FrontendProc.HasExited) {
            $errTail = if (Test-Path $FrontendErrLog) { (Get-Content $FrontendErrLog -Tail 20) -join "`n" } else { "" }
            Write-Error "Frontend exited prematurely (code $($FrontendProc.ExitCode)).`n$errTail"
            exit 1
        }
        try {
            $resp = Invoke-WebRequest -Uri $FrontendUrl -UseBasicParsing -TimeoutSec 2
            if ($resp.StatusCode -eq 200) {
                $feReady = $true
                break
            }
        } catch {
            Start-Sleep -Seconds 1
        }
    }

    if (-not $feReady) {
        Write-Error "Timed out waiting for Vite frontend at $FrontendUrl."
        exit 1
    }

    Write-Host "[NØX] Dashboard READY at $FrontendUrl" -ForegroundColor Green
    if (-not $NoBrowser) {
        Start-Process $FrontendUrl
    }

    Write-Host "[NØX] Press Ctrl+C to stop NØX services cleanly..." -ForegroundColor DarkGray
    while ($true) {
        if ($BackendProc -and $BackendProc.HasExited) {
            Write-Warning "Backend process exited unexpectedly (code $($BackendProc.ExitCode))."
            break
        }
        if ($FrontendProc -and $FrontendProc.HasExited) {
            Write-Warning "Frontend process exited unexpectedly (code $($FrontendProc.ExitCode))."
            break
        }
        Start-Sleep -Seconds 2
    }
}
finally {
    Write-Host "`n[NØX] Shutting down local services..." -ForegroundColor Yellow
    if ($FrontendProc -and -not $FrontendProc.HasExited) {
        taskkill /PID $FrontendProc.Id /T /F 2>$null | Out-Null
    }
    if ($BackendProc -and -not $BackendProc.HasExited) {
        taskkill /PID $BackendProc.Id /T /F 2>$null | Out-Null
    }
    Write-Host "[NØX] Clean shutdown complete." -ForegroundColor Green
}
