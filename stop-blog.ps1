$ErrorActionPreference = 'Continue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$local = Join-Path $root '.local'

Write-Host ""
Write-Host "================================================" -ForegroundColor Yellow
Write-Host "   停止 Eysnter Blog 本地服务" -ForegroundColor Yellow
Write-Host "================================================" -ForegroundColor Yellow
Write-Host ""

# Only stop the optional service when the saved PID owns its exact local port.
$walinePidFile=Join-Path $local 'waline-18390.pid'
if(Test-Path -LiteralPath $walinePidFile){
    $walinePidText=(Get-Content -LiteralPath $walinePidFile -ErrorAction SilentlyContinue|Select-Object -First 1)
    if($walinePidText -match '^\d+$'){
        $walinePid=[int]$walinePidText
        $walineProcess=Get-CimInstance Win32_Process -Filter "ProcessId=$walinePid" -ErrorAction SilentlyContinue
        $walineListener=netstat.exe -ano -p TCP | Select-String ("^\s*TCP\s+127\.0\.0\.1:18390\s+0\.0\.0\.0:0\s+LISTENING\s+"+$walinePid+"\s*$")
        if($walineProcess -and $walineProcess.Name -eq 'node.exe' -and $walineProcess.CommandLine -match 'server\.cjs' -and $walineListener){
            Stop-Process -Id $walinePid -ErrorAction Stop
            Write-Host "  [已停止] Waline (PID $walinePid)" -ForegroundColor Yellow
        }
    }
}
foreach ($name in 'web', 'admin', 'api', 'storage', 'db') {
    $pf = Join-Path $local "$name.pid"
    if (Test-Path $pf) {
        $p = (Get-Content $pf -ErrorAction SilentlyContinue | Select-Object -First 1)
        if ($p) { $p = $p.Trim() }
        if ($p -and (Get-Process -Id $p -ErrorAction SilentlyContinue)) {
            Stop-Process -Id $p -Force -ErrorAction SilentlyContinue
            Write-Host "  [已停止] $name (PID $p)" -ForegroundColor Yellow
        } else {
            Write-Host "  [未运行] $name" -ForegroundColor DarkGray
        }
    } else {
        Write-Host "  [未运行] $name" -ForegroundColor DarkGray
    }
}

Write-Host ""
Write-Host "全部本地博客服务已安全停止。" -ForegroundColor Green
