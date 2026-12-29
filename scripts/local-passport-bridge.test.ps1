$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'local-passport-bridge.ps1')
function Assert($condition,$label){if(!$condition){throw "Failed: $label"}}
$root=Join-Path ([IO.Path]::GetTempPath()) ('passport-bridge-test-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $root | Out-Null
$path=Join-Path $root 'synthetic.dpapi.xml'
try{
    $off=Get-LocalPassportBridgeEnvironment -Path $path
    Assert ($off.WALINE_PASSPORT_BRIDGE_ENABLED -eq 'false' -and $off.WALINE_PASSPORT_REQUIRED -eq 'false' -and $null -eq $off.WALINE_PASSPORT_BRIDGE_SECRET) 'missing disabled'
    $cfg=[pscustomobject]@{Enabled=$false;Secret=ConvertTo-SecureString 'synthetic-bridge-0123456789ABCDEFG' -AsPlainText -Force}
    $cfg|Export-Clixml -LiteralPath $path
    Assert ((Get-LocalPassportBridgeEnvironment -Path $path).WALINE_PASSPORT_BRIDGE_ENABLED -eq 'false') 'explicit disabled'
    $cfg.Enabled=$true; $cfg|Export-Clixml -LiteralPath $path
    $before=[Environment]::GetEnvironmentVariable('WALINE_PASSPORT_BRIDGE_SECRET','Process')
    $api=Get-LocalPassportBridgeEnvironment -Path $path
    $waline=Get-LocalPassportBridgeEnvironment -Path $path
    $api['CHAT_GUEST_EMAIL_PROVIDER']='synthetic-ses'
    Assert ($api.WALINE_PASSPORT_BRIDGE_SECRET -ceq $waline.WALINE_PASSPORT_BRIDGE_SECRET -and $api.WALINE_PASSPORT_REQUIRED -eq 'false') 'same bridge and strict off'
    $common='$env:WALINE_PASSPORT_BRIDGE_SECRET -ceq "synthetic-bridge-0123456789ABCDEFG" -and $env:WALINE_PASSPORT_BRIDGE_ENABLED -eq "true" -and $env:WALINE_PASSPORT_REQUIRED -eq "false"'
    foreach($pair in @(@($api,("if($common -and "+'$env:CHAT_GUEST_EMAIL_PROVIDER -eq "synthetic-ses"'+'){exit 0};exit 9')),@($waline,"if($common){exit 0};exit 9"))){
        $encoded=[Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes([string]$pair[1]))
        $p=Start-Process -FilePath (Get-Command pwsh).Source -ArgumentList "-NoProfile -EncodedCommand $encoded" -Environment $pair[0] -WindowStyle Hidden -Wait -PassThru
        Assert ($p.ExitCode -eq 0) 'target child receives bridge'
    }
    $api.Clear();$waline.Clear()
    Assert ([Environment]::GetEnvironmentVariable('WALINE_PASSPORT_BRIDGE_SECRET','Process') -ceq $before) 'parent unchanged'
    # Deliberately invalid private file: fixture must not read it.
    Set-Content -LiteralPath $path -Value 'not an XML config'
    $fixture=Get-LocalPassportBridgeEnvironment -Path $path -Fixture
    Assert ($fixture.WALINE_PASSPORT_BRIDGE_ENABLED -eq 'false' -and $null -eq $fixture.WALINE_PASSPORT_BRIDGE_SECRET) 'fixture bypass'
    $check='if($env:WALINE_PASSPORT_BRIDGE_SECRET -ceq "synthetic-bridge-0123456789ABCDEFG" -or $env:WALINE_PASSPORT_BRIDGE_ENABLED -eq "true"){exit 9};exit 0'
    $encoded=[Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($check))
    foreach($map in @($fixture,@{})){
        $p=Start-Process -FilePath (Get-Command pwsh).Source -ArgumentList "-NoProfile -EncodedCommand $encoded" -Environment $map -WindowStyle Hidden -Wait -PassThru
        Assert ($p.ExitCode -eq 0) 'unrelated child isolated'
    }
    $cfg.Secret=ConvertTo-SecureString 'short' -AsPlainText -Force
    $cfg|Export-Clixml -LiteralPath $path
    try{Get-LocalPassportBridgeEnvironment -Path $path|Out-Null;throw 'accepted bad secret'}catch{Assert ($_.Exception.Message -eq 'Local passport bridge configuration is invalid or unavailable.') 'secret validation redacted'}
    'PASS: bridge off/missing/fixture isolation, DPAPI two separate target processes, SES merged, parent unchanged, strict off'
}finally{Remove-Item -LiteralPath $path -Force -ErrorAction SilentlyContinue;Remove-Item -LiteralPath $root -Force}
