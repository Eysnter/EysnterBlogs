$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'local-chat-ses.ps1')
function Assert($condition,$label){if(!$condition){throw "Failed: $label"}}
$root=Join-Path ([IO.Path]::GetTempPath()) ('chat-ses-test-'+[guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $root | Out-Null
try {
    $path=Join-Path $root 'synthetic.dpapi.xml'
    Assert ($null -eq (Get-LocalChatSesEnvironment -Path $path)) 'missing is off'
    $cfg=[pscustomobject]@{
        Enabled=$false; SecretId=ConvertTo-SecureString 'AKID_SYNTHETIC_ONLY' -AsPlainText -Force
        SecretKey=ConvertTo-SecureString 'synthetic-secret-123456' -AsPlainText -Force
        EmailKey=ConvertTo-SecureString 'synthetic-key-0123456789012345678901' -AsPlainText -Force
        Region='ap-guangzhou'; From='fixture@example.test'; TemplateId=123456; DailyLimit=50; TotalLimit=900
    }
    $cfg|Export-Clixml -LiteralPath $path
    Assert ($null -eq (Get-LocalChatSesEnvironment -Path $path)) 'disabled is off'
    $cfg.Enabled=$true
    $cfg|Export-Clixml -LiteralPath $path
    $before=[Environment]::GetEnvironmentVariable('CHAT_GUEST_SES_SECRET_KEY','Process')
    $vars=Get-LocalChatSesEnvironment -Path $path
    Assert ($vars.CHAT_GUEST_EMAIL_PROVIDER -eq 'tencent_ses' -and $vars.CHAT_GUEST_EMAIL_REQUIRED -eq 'false') 'safe mode'
    Assert ($vars.CHAT_GUEST_SES_SECRET_KEY -eq 'synthetic-secret-123456') 'DPAPI fixture'
    Assert ($vars.CHAT_GUEST_MAIL_DAILY_LIMIT -eq '50' -and $vars.CHAT_GUEST_MAIL_TOTAL_LIMIT -eq '900') 'limits'
    $fixture='if($env:CHAT_GUEST_EMAIL_PROVIDER -ceq "tencent_ses" -and $env:CHAT_GUEST_SES_SECRET_KEY -ceq "synthetic-secret-123456" -and $env:CHAT_GUEST_EMAIL_REQUIRED -ceq "false"){exit 0};exit 9'
    $encoded=[Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($fixture))
    $p=Start-Process -FilePath (Get-Command pwsh).Source -ArgumentList "-NoProfile -EncodedCommand $encoded" -Environment $vars -WindowStyle Hidden -Wait -PassThru
    Assert ($p.ExitCode -eq 0) 'child got config'
    $vars.Clear()
    Assert ([Environment]::GetEnvironmentVariable('CHAT_GUEST_SES_SECRET_KEY','Process') -ceq $before) 'parent untouched'
    $fixture='if($env:CHAT_GUEST_SES_SECRET_KEY -ceq "synthetic-secret-123456"){exit 9};exit 0'
    $encoded=[Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($fixture))
    $p=Start-Process -FilePath (Get-Command pwsh).Source -ArgumentList "-NoProfile -EncodedCommand $encoded" -WindowStyle Hidden -Wait -PassThru
    Assert ($p.ExitCode -eq 0) 'next child does not inherit'
    $cfg.DailyLimit=101
    $cfg|Export-Clixml -LiteralPath $path
    try {Get-LocalChatSesEnvironment -Path $path | Out-Null; throw 'accepted invalid limit'} catch {Assert ($_.Exception.Message -eq 'Local chat SES configuration is invalid or unavailable.') 'invalid error redacted'}
    Write-Output 'PASS: disabled/missing, DPAPI child only, parent untouched, next child isolated, hard cap'
} finally {
    Remove-Item -LiteralPath $path -Force -ErrorAction SilentlyContinue; Remove-Item -LiteralPath $root -Force
}
