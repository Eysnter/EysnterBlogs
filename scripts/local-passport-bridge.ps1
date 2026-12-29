# Local-only shared bridge. Import Windows DPAPI SecureString only in launchers
# for the intended child processes. Never export it into the parent environment.
function Get-LocalPassportBridgeEnvironment {
    param([Parameter(Mandatory)][string]$Path,[switch]$Fixture)
    $result=@{WALINE_PASSPORT_BRIDGE_ENABLED='false';WALINE_PASSPORT_REQUIRED='false';WALINE_PASSPORT_BRIDGE_SECRET=$null}
    if($Fixture -or !(Test-Path -LiteralPath $Path -PathType Leaf)){return $result}
    try {
        $cfg=Import-Clixml -LiteralPath $Path
        if($cfg.Enabled -isnot [bool]){throw 'invalid'}
        if(!$cfg.Enabled){return $result}
        if($cfg.Secret -isnot [Security.SecureString]){throw 'invalid'}
        $ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($cfg.Secret)
        try{
            $plain=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
            if([string]::IsNullOrWhiteSpace($plain) -or [Text.Encoding]::UTF8.GetByteCount($plain) -lt 32 -or $plain -match '[\x00-\x1f\x7f]'){throw 'invalid'}
            $result['WALINE_PASSPORT_BRIDGE_SECRET']=$plain
            $result['WALINE_PASSPORT_BRIDGE_ENABLED']='true'
        } finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr);$plain=$null}
        return $result
    } catch {
        $result.Clear()
        throw 'Local passport bridge configuration is invalid or unavailable.'
    }
}
