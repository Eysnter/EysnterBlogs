# Optional local-only mail provider. Never write plaintext credentials to disk or
# set the launching process environment. PowerShell 7.4+ Start-Process has
# per-process -Environment overrides.
function Get-LocalChatSesEnvironment {
    param([Parameter(Mandatory)][string]$Path)
    if(!(Test-Path -LiteralPath $Path -PathType Leaf)){return $null}
    $result=@{}
    try {
        $cfg=Import-Clixml -LiteralPath $Path
        if($cfg.Enabled -isnot [bool]){throw 'invalid'}
        if(!$cfg.Enabled){return $null}
        foreach($name in @('SecretId','SecretKey','EmailKey')){
            if($cfg.$name -isnot [Security.SecureString]){throw 'invalid'}
            $ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($cfg.$name)
            try {
                $plain=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
                if([string]::IsNullOrWhiteSpace($plain) -or $plain -match '[\x00-\x1f\x7f]'){throw 'invalid'}
                if($name -eq 'EmailKey' -and [Text.Encoding]::UTF8.GetByteCount($plain) -lt 32){throw 'invalid'}
                $envName=switch($name){ 'SecretId'{'CHAT_GUEST_SES_SECRET_ID'} 'SecretKey'{'CHAT_GUEST_SES_SECRET_KEY'} 'EmailKey'{'CHAT_GUEST_EMAIL_KEY'} }
                $result[$envName]=$plain
            } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr); $plain=$null }
        }
        $region=[string]$cfg.Region; $sender=[string]$cfg.From; $template=[string]$cfg.TemplateId
        $daily=[string]$cfg.DailyLimit; $total=[string]$cfg.TotalLimit
        if($region -cnotin @('ap-guangzhou','ap-hongkong') -or $sender -notmatch '^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$' -or $template -notmatch '^[1-9][0-9]{0,14}$'){throw 'invalid'}
        if($daily -notmatch '^[1-9][0-9]{0,2}$' -or $total -notmatch '^[1-9][0-9]{0,3}$' -or [int]$daily -gt 100 -or [int]$total -gt 1000){throw 'invalid'}
        $result['CHAT_GUEST_EMAIL_PROVIDER']='tencent_ses'
        $result['CHAT_GUEST_EMAIL_REQUIRED']='false' # Keep temporary visitors until approved real-mail test.
        $result['CHAT_GUEST_SES_REGION']=$region
        $result['CHAT_GUEST_SES_FROM']=$sender
        $result['CHAT_GUEST_SES_TEMPLATE_ID']=$template
        $result['CHAT_GUEST_MAIL_DAILY_LIMIT']=$daily
        $result['CHAT_GUEST_MAIL_TOTAL_LIMIT']=$total
        $result['CHAT_GUEST_SES_TOKEN']=$null # This local schema uses a dedicated permanent CAM credential.
        return $result
    } catch {
        $result.Clear()
        throw 'Local chat SES configuration is invalid or unavailable.'
    }
}
