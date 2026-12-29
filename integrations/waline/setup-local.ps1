[CmdletBinding()]
param([switch]$Fixture)
$ErrorActionPreference='Stop'
$project=Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$local=Join-Path $project '.local'
$name=if($Fixture){'eysnter_waline_fixture'}else{'eysnter_waline'}
$account=if($Fixture){'eysnter_waline_test'}else{'eysnter_waline'}
$port=if($Fixture){18391}else{18390}
$publicUrl=if($Fixture){'http://127.0.0.1:18391'}else{'http://127.0.0.1:13471/waline'}
$cfgPath=Join-Path $local ("waline-" + $name + ".json")
function New-Secret { $bytes=New-Object byte[] 32; $rng=[Security.Cryptography.RandomNumberGenerator]::Create();try{$rng.GetBytes($bytes)}finally{$rng.Dispose()}; ([BitConverter]::ToString($bytes)).Replace('-','').ToLowerInvariant() }
$mysql=(Get-Command mysql.exe -ErrorAction Stop).Source
$identityPath=Join-Path $local 'mysql.txt'
if(!(Test-Path -LiteralPath $identityPath)){throw 'Local MySQL credentials are missing. Start the existing blog MySQL service first.'}
$env:MYSQL_PWD=(Get-Content -LiteralPath $identityPath -Raw).Trim()
function Run-Sql([string]$sql, [string]$database=''){
  $args=@('-h','127.0.0.1','-P','15316','-u','root','--connect-timeout=5','--default-character-set=utf8mb4','--batch','--skip-column-names')
  if($database){$args+=@('--database',$database)}
  $result=$sql | & $mysql @args
  if($LASTEXITCODE -ne 0){throw 'MySQL operation failed.'}
  return $result
}
try {
  $existing=Run-Sql "SELECT COUNT(*) FROM information_schema.SCHEMATA WHERE SCHEMA_NAME='$name';"
  if($existing -eq '1'){
    if(!(Test-Path -LiteralPath $cfgPath)){throw 'Refusing to modify an existing schema without its matching local configuration.'}
    $tables=Run-Sql "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='$name';"
    if($tables -ne '3'){throw 'Existing Waline schema has unexpected tables; manual review required.'}
    Write-Output "Existing Waline schema $name preserved, 3 tables."
  } else {
    $existingUser=Run-Sql "SELECT COUNT(*) FROM mysql.user WHERE user='$account';"
    if($existingUser -ne '0' -or (Test-Path -LiteralPath $cfgPath)){throw 'Unexpected existing account or config; refusing to reset credentials.'}
    $dbPassword=New-Secret
    $jwt=New-Secret
    # Only a newly created schema receives upstream SQL (it contains DROP TABLE).
    Run-Sql "CREATE DATABASE $name CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci; CREATE USER '$account'@'127.0.0.1' IDENTIFIED WITH caching_sha2_password BY '$dbPassword'; GRANT SELECT, INSERT, UPDATE, DELETE ON $name.* TO '$account'@'127.0.0.1';" | Out-Null
    Run-Sql (Get-Content -LiteralPath (Join-Path $PSScriptRoot 'waline.sql') -Raw) $name | Out-Null
    $cfg=@{MYSQL_HOST='127.0.0.1'; MYSQL_PORT='15316'; MYSQL_DB=$name; MYSQL_USER=$account; MYSQL_PASSWORD=$dbPassword; JWT_TOKEN=$jwt; WALINE_PORT="$port"; WALINE_PUBLIC_URL=$publicUrl; WALINE_SITE_URL='http://127.0.0.1:13471'; WALINE_AI_HOOK_SECRET=(New-Secret); WALINE_OAUTH_IDENTITY_SECRET=(New-Secret); WALINE_AI_BACKEND_ORIGIN=if($Fixture){''}else{'http://127.0.0.1:18001'}}
    [IO.File]::WriteAllText($cfgPath,($cfg | ConvertTo-Json),[Text.UTF8Encoding]::new($false))
    Write-Output "Created isolated Waline schema $name with SELECT/INSERT/UPDATE/DELETE restricted account."
  }
  Run-Sql "SELECT TABLE_NAME FROM information_schema.tables WHERE table_schema='$name' ORDER BY TABLE_NAME; SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='phase3';"
} finally {
  Remove-Item Env:MYSQL_PWD -ErrorAction SilentlyContinue
}