[CmdletBinding()]
param([switch]$Fixture,[string]$NodePath='',[switch]$Foreground)
$ErrorActionPreference='Stop'
$project=Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$name=if($Fixture){'eysnter_waline_fixture'}else{'eysnter_waline'}
$port=if($Fixture){18391}else{18390}
$local=Join-Path $project '.local'
$cfgPath=Join-Path $local ("waline-" + $name + ".json")
if(!(Test-Path -LiteralPath $cfgPath)){throw 'Run setup-local.ps1 first.'}
if(!$NodePath){$NodePath=(Get-Command node.exe -ErrorAction Stop).Source}
$version=& $NodePath --version
if($version -notmatch '^v26\.'){throw 'Waline is pinned to Node.js 26. Set -NodePath to a Node 26 executable.'}
if(!(Test-Path -LiteralPath (Join-Path $PSScriptRoot 'node_modules/@waline/vercel/package.json'))){throw 'Run npm ci --ignore-scripts first.'}
# Child-process-only configuration. Fixture explicitly disables bridge and
# never reads the real bridge DPAPI file, even if it exists.
. (Join-Path $project 'scripts/local-passport-bridge.ps1')
if(!$Foreground -and (Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue)){throw "Port $port already occupied; no process stopped."}
$bridgeEnv=$null
try{
  $bridgeEnv=Get-LocalPassportBridgeEnvironment -Path (Join-Path $local 'passport-bridge-private/bridge.dpapi.xml') -Fixture:$Fixture
  $bridgeEnv['WALINE_CONFIG_FILE']=$cfgPath
  if($Foreground){
    $proc=Start-Process -FilePath $NodePath -ArgumentList @('server.cjs') -WorkingDirectory $PSScriptRoot -NoNewWindow -PassThru -Environment $bridgeEnv
  } else {
    $proc=Start-Process -FilePath $NodePath -ArgumentList @('server.cjs') -WorkingDirectory $PSScriptRoot -RedirectStandardOutput (Join-Path $local "waline-$port.out.log") -RedirectStandardError (Join-Path $local "waline-$port.err.log") -PassThru -WindowStyle Hidden -Environment $bridgeEnv
  }
} finally {
  if($null -ne $bridgeEnv){$bridgeEnv.Clear()}
}
if($Foreground){$proc.WaitForExit();exit $proc.ExitCode}
Set-Content -LiteralPath (Join-Path $local "waline-$port.pid") -Value $proc.Id
Write-Output "Waline loopback http://127.0.0.1:$port PID=$($proc.Id)."
