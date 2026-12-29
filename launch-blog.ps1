param(
    [switch]$NoBrowser,
    [switch]$FrontendOnly,
    [switch]$AdminOnly
)

# Windows .bat invokes Windows PowerShell 5.1; the service launchers need 7.4+.
if ($PSVersionTable.PSVersion -lt [version]'7.4') {
    $script = $MyInvocation.MyCommand.Path
    $hint = Join-Path (Split-Path -Parent $script) '.local/powershell-path.txt'
    $candidates = @((Get-Command pwsh.exe -ErrorAction SilentlyContinue).Source, (Join-Path $env:ProgramFiles 'PowerShell/7/pwsh.exe'))
    if (Test-Path -LiteralPath $hint) { $candidates += (Get-Content -LiteralPath $hint -Raw).Trim() }
    if (Get-Command Get-AppxPackage -ErrorAction SilentlyContinue) {
        $candidates += @(Get-AppxPackage -Name 'OpenAI.CodexPrimaryRuntime*' -ErrorAction SilentlyContinue | ForEach-Object { Join-Path $_.InstallLocation 'dependencies/native/powershell/pwsh.exe' })
    }
    foreach ($candidate in ($candidates | Where-Object { $_ } | Select-Object -Unique)) {
        if (!(Test-Path -LiteralPath $candidate -PathType Leaf)) { continue }
        try { $version = [version](& $candidate -NoProfile -Command '$PSVersionTable.PSVersion.ToString()' | Select-Object -First 1) } catch { continue }
        if ($version -lt [version]'7.4') { continue }
        $switches = @()
        if ($NoBrowser) { $switches += '-NoBrowser' }
        if ($FrontendOnly) { $switches += '-FrontendOnly' }
        if ($AdminOnly) { $switches += '-AdminOnly' }
        & $candidate -NoProfile -ExecutionPolicy Bypass -File $script @switches
        exit $LASTEXITCODE
    }
    Write-Error 'PowerShell 7.4 or newer is required. Install PowerShell 7 or update .local/powershell-path.txt.'
    exit 1
}
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

Write-Host ""
Write-Host "================================================" -ForegroundColor Cyan
Write-Host "   Eysnter Blog 一键启动器（前台 + 后台 + 后端）" -ForegroundColor Cyan
Write-Host "================================================" -ForegroundColor Cyan
Write-Host ""

# 1. 缺少 SSR 产物或前台源码已更新时重建，避免启动旧页面。
$ssrEntry = Join-Path $root 'web\dist\server\entry.mjs'
$buildStamp = Join-Path $root '.local/web-build.ok'
$needsBuild = !(Test-Path -LiteralPath $ssrEntry) -or !(Test-Path -LiteralPath (Join-Path $root 'web/dist/.blog-local-assets'))
if (!$needsBuild) {
    $lastBuild = (Get-Item -LiteralPath $ssrEntry).LastWriteTimeUtc
    if ((Test-Path -LiteralPath $buildStamp) -and ((Get-Item -LiteralPath $buildStamp).LastWriteTimeUtc -gt $lastBuild)) { $lastBuild = (Get-Item -LiteralPath $buildStamp).LastWriteTimeUtc }
    $sourceInputs = @('web/src', 'web/public', 'web/astro.config.mjs', 'web/scripts/release-assets.mjs', 'web/package.json', 'web/pnpm-lock.yaml') | ForEach-Object { Join-Path $root $_ } | Where-Object { Test-Path -LiteralPath $_ }
    $changed = Get-ChildItem -LiteralPath $sourceInputs -File -Recurse | Where-Object { $_.LastWriteTimeUtc -gt $lastBuild } | Select-Object -First 1
    $needsBuild = $null -ne $changed
}
if ($needsBuild -and (Get-NetTCPConnection -LocalAddress 127.0.0.1 -LocalPort 13471 -State Listen -ErrorAction SilentlyContinue)) {
    Write-Warning '前台仍在运行，已保留当前服务。请先一键停止，再启动以应用最新源码。'
    $needsBuild = $false
}
if ($needsBuild) {
    Write-Host "[1/3] 前台未构建或源码已更新，正在构建 Astro SSR..." -ForegroundColor Yellow
    $node26 = 'C:\Users\ArixXue\AppData\Local\npm-cache\_npx\6c8cee3e279ffbe5\node_modules\node\bin\node.exe'
    $nodeExe = if (Test-Path $node26) { $node26 } else { 'node.exe' }
    $env:ASTRO_TELEMETRY_DISABLED = '1'
    $previousLocalAssets = $env:BLOG_LOCAL_ASSETS
    $env:BLOG_LOCAL_ASSETS = '1'
    Push-Location (Join-Path $root 'web')
    try {
        & $nodeExe './node_modules/astro/bin/astro.mjs' build
        if ($LASTEXITCODE -ne 0) { throw "前台 Astro 构建失败，退出码：$LASTEXITCODE" }
        Set-Content -LiteralPath $buildStamp -Value (Get-Date -Format o) -Encoding utf8
    } finally {
        $env:BLOG_LOCAL_ASSETS = $previousLocalAssets
        Pop-Location
    }
}

# 2. 调用项目内置 start.ps1 拉起（或复用已运行的）全栈 5 项服务
Write-Host "[1/3] 正在启动本地全栈服务（MySQL / 存储 / API / 后台 / 前台）..." -ForegroundColor Green
& (Join-Path $root 'start.ps1')

# 3. 等待前后台 HTTP 真正就绪
function Wait-HttpReady {
    param(
        [string]$Name,
        [string]$Url,
        [int]$TimeoutSeconds = 30
    )
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        try {
            $resp = Invoke-WebRequest -Uri $Url -UseBasicParsing -NoProxy -TimeoutSec 3
            if ($resp.StatusCode -ge 200 -and $resp.StatusCode -lt 400) {
                Write-Host ("  [OK] {0,-10} -> {1} (HTTP {2})" -f $Name, $Url, $resp.StatusCode) -ForegroundColor Green
                return $true
            }
        } catch {
            Start-Sleep -Milliseconds 400
        }
    }
    Write-Host ("  [!!] {0,-10} -> {1} 响应超时" -f $Name, $Url) -ForegroundColor Red
    return $false
}

Write-Host "[2/3] 正在检查服务就绪状态..." -ForegroundColor Green
$apiOk   = Wait-HttpReady -Name '后端 API' -Url 'http://127.0.0.1:18001/public/dashboard'
$adminOk = Wait-HttpReady -Name '管理后台' -Url 'http://127.0.0.1:15173/'
$webOk   = Wait-HttpReady -Name '博客前台' -Url 'http://127.0.0.1:13471/'

Write-Host ""
Write-Host "------------------------------------------------" -ForegroundColor DarkGray
Write-Host "  博客前台：http://127.0.0.1:13471/" -ForegroundColor White
Write-Host "  站点统计：http://127.0.0.1:13471/dashboard/" -ForegroundColor White
Write-Host "  管理后台：http://127.0.0.1:15173/" -ForegroundColor White
Write-Host "  后端接口：http://127.0.0.1:18001/" -ForegroundColor DarkGray
Write-Host "------------------------------------------------" -ForegroundColor DarkGray

# 4. 自动跳转到默认浏览器
if (!$NoBrowser) {
    Write-Host "[3/3] 正在打开浏览器..." -ForegroundColor Cyan
    if (!$AdminOnly -and $webOk) {
        Start-Process 'http://127.0.0.1:13471/'
    }
    if (!$FrontendOnly -and $adminOk) {
        Start-Sleep -Milliseconds 300
        Start-Process 'http://127.0.0.1:15173/'
    }
} else {
    Write-Host "[3/3] 已跳过浏览器打开（-NoBrowser）" -ForegroundColor Yellow
}

if (-not ($apiOk -and $adminOk -and $webOk)) {
    Write-Host ""
    Write-Host "部分服务未就绪，请检查 .local\*.err 日志。" -ForegroundColor Red
    exit 1
}

Write-Host ""
Write-Host "全部服务已启动完成！" -ForegroundColor Green
