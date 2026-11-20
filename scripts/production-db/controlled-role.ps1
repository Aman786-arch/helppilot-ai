param(
    [Parameter(Mandatory)][ValidateSet('helppilot_prod_migrator','helppilot_prod_runtime')][string]$Role,
    [Parameter(Mandatory)][Guid]$Attempt,
    [switch]$Live,
    [string]$Approval='',
    [string]$SyntheticRoot='',
    [ValidateSet('success','wrong-project','wrong-branch','wrong-endpoint','wrong-database','wrong-owner','bad-tls','replica','wrong-version','wrong-transaction','nonempty','ledger','role-exists','bad-defaults','narrow-fails','admin-membership','excess-privilege','bad-platform-defaults','cli-fails','malformed','overflow-out','overflow-err','timeout','stale-proof','wrong-attempt','unexpected-password','login-enabled')][string]$Scenario='success'
)
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'credential-capture.ps1')
$lock=$null
try {
    foreach ($key in $PSBoundParameters.Keys) { Assert-CaptureCondition ($key -cin @('Role','Attempt','Live','Approval','SyntheticRoot','Scenario')) }
    $null=Get-CaptureBinding $Role $Attempt
    $node='C:\Program Files\nodejs\node.exe'
    $cli='C:\Users\amana\AppData\Roaming\npm\node_modules\neon\dist\cli.js'
    $package='C:\Users\amana\AppData\Roaming\npm\node_modules\neon\package.json'
    $adapter=Join-Path $PSScriptRoot 'role-operation.mjs'
    Assert-CaptureCondition (Test-Path -LiteralPath $node)
    if ($Live) {
        Assert-CaptureCondition ($Approval -ceq ('CREATE_NOLOGIN_AND_NARROW_'+$Role))
        Assert-CaptureCondition (-not $PSBoundParameters.ContainsKey('SyntheticRoot') -and -not $PSBoundParameters.ContainsKey('Scenario'))
        Assert-CaptureCondition (-not (Test-Path Env:NODE_TLS_REJECT_UNAUTHORIZED))
        foreach ($hive in @('HKLM:','HKCU:')) {
            foreach ($policy in @('Transcription','ModuleLogging','ScriptBlockLogging')) {
                $entry=Get-ItemProperty -LiteralPath ($hive+'\Software\Policies\Microsoft\Windows\PowerShell\'+$policy) -ErrorAction SilentlyContinue
                if ($entry) {
                    foreach ($property in $entry.PSObject.Properties) {
                        if ($property.Name -like 'Enable*') { Assert-CaptureCondition ($property.Value -ne 1) }
                    }
                }
            }
        }
        Assert-CaptureCondition ((Get-Content -Raw -LiteralPath $package | ConvertFrom-Json).version -ceq '9.7.2')
        $root=Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'HelpPilot\production-db\divine-cherry-48818402'
        $mode='live';$argument=$Approval
        $timeout=120000
    } else {
        Assert-CaptureCondition ($Approval -ceq '')
        Assert-CaptureCondition (-not [string]::IsNullOrWhiteSpace($SyntheticRoot))
        $full=[IO.Path]::GetFullPath($SyntheticRoot)
        $temp=[IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\')+'\'
        Assert-CaptureCondition ($full.StartsWith($temp,[StringComparison]::OrdinalIgnoreCase))
        Assert-CaptureCondition ((Split-Path $full -Leaf).StartsWith('helppilot-wrapper-synthetic-'))
        $root=$full;$mode='synthetic';$argument=$Scenario;$timeout=10000
    }
    function StartInfo([string[]]$Arguments) {
        $psi=[Diagnostics.ProcessStartInfo]::new();$psi.FileName=$node
        foreach ($value in $Arguments) { Assert-CaptureCondition ($value -notmatch '["\r\n]' -and -not $value.EndsWith('\')) }
        $psi.Arguments=($Arguments | ForEach-Object {'"'+$_+'"'}) -join ' '
        $psi.UseShellExecute=$false;$psi.CreateNoWindow=$true
        $psi.RedirectStandardOutput=$true;$psi.RedirectStandardError=$true;$psi.RedirectStandardInput=$true
        $psi.EnvironmentVariables.Clear()
        foreach ($name in @('SystemRoot','WINDIR','TEMP','TMP','USERPROFILE','APPDATA','LOCALAPPDATA','USERNAME','USERDOMAIN')) {
            $value=[Environment]::GetEnvironmentVariable($name)
            if ($value) { $psi.EnvironmentVariables[$name]=$value }
        }
        return $psi
    }
    function Receipt([string]$Phase) {
        $info=StartInfo @($adapter,$mode,$Phase,$Role,$argument)
        $info.EnvironmentVariables['HELPPILOT_ROLE_OPERATION_ATTEMPT']=$Attempt.ToString('D')
        $private=Invoke-PrivateBoundedProcess -StartInfo $info -TimeoutMs $timeout
        Assert-CaptureCondition ($private.ExitCode -eq 0)
        $safe=$private.Text | ConvertFrom-Json -ErrorAction Stop
        Assert-CaptureCondition ($safe.status -ceq 'PASS' -and $safe.phase -ceq $Phase -and $safe.role -ceq $Role)
        Assert-CaptureCondition ($safe.target.project -ceq 'divine-cherry-48818402' -and $safe.target.branch -ceq 'br-holy-shape-bcf1dcdl' -and $safe.target.endpoint -ceq 'ep-tiny-frog-bcpo274z' -and $safe.target.database -ceq 'helppilot_prod' -and $safe.target.owner -ceq 'helppilot_prod_owner')
        Assert-CaptureCondition ($safe.attempt -ceq $Attempt.ToString('D'))
        return $safe
    }
    $root=New-CaptureDirectory $root
    $lockPath=Join-Path $root 'execution.lock'
    # OpenOrCreate is used only for the reusable exclusion handle, never evidence.
    $lock=[IO.FileStream]::new($lockPath,[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)
    Assert-CaptureAcl $lockPath
    foreach ($existingRole in @('helppilot_prod_migrator','helppilot_prod_runtime')) {
        $existing=Join-Path $root $existingRole
        if (Test-Path -LiteralPath $existing) {
            Assert-CaptureCondition (Test-Path -LiteralPath (Join-Path $existing 'privileges-verified-nologin'))
        }
    }
    $destination=New-CaptureDirectory (Join-Path $root $Role)
    foreach ($name in @('operation-reserved','reserved','credential.dpapi','completed','role-created-nologin','privileges-verified-nologin')) {
        Assert-CaptureCondition (-not (Test-Path -LiteralPath (Join-Path $destination $name)))
    }
    Write-CaptureNew (Join-Path $destination 'operation-reserved') ([Text.Encoding]::UTF8.GetBytes((Get-CaptureBinding $Role $Attempt)))
    if ($Live) {
        $cliHash=(Get-FileHash -LiteralPath $cli -Algorithm SHA256).Hash
        $adapterHash=(Get-FileHash -LiteralPath $adapter -Algorithm SHA256).Hash
    }
    $createArguments=@(Get-NoLoginCreateArguments $Role)
    Assert-NoLoginCreateArguments $createArguments $Role
    $proof=Receipt 'preflight'
    Assert-CaptureCondition ([Math]::Abs([DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()-[long]$proof.at) -lt 10000)
    if ($Live) {
        Assert-CaptureCondition ((Get-FileHash -LiteralPath $cli -Algorithm SHA256).Hash -ceq $cliHash)
        Assert-CaptureCondition ((Get-FileHash -LiteralPath $adapter -Algorithm SHA256).Hash -ceq $adapterHash)
        Assert-CaptureCondition ((Get-Content -Raw -LiteralPath $package | ConvertFrom-Json).version -ceq '9.7.2')
        $preload='data:text/javascript,'+[Uri]::EscapeDataString("const f=globalThis.fetch;globalThis.fetch=(input,init={})=>f(input,{...init,redirect:'error'});")
        $create=StartInfo (@('--import',$preload,$cli)+$createArguments)
        $captureTimeout=120000
    } else {
        $create=StartInfo @($adapter,'synthetic','create',$Role,$Scenario,'--no-login')
        $captureTimeout=if ($Scenario -ceq 'timeout') {500} else {10000}
    }
    $null=Invoke-ProtectedNoLoginCreation -StartInfo $create -CreateArguments $createArguments -Directory $destination -Role $Role -Attempt $Attempt -TimeoutMs $captureTimeout
    if ($Live) {
        Assert-CaptureCondition ((Get-FileHash -LiteralPath $cli -Algorithm SHA256).Hash -ceq $cliHash)
        Assert-CaptureCondition ((Get-FileHash -LiteralPath $adapter -Algorithm SHA256).Hash -ceq $adapterHash)
    }
    $null=Receipt 'narrow'
    Write-CaptureNew (Join-Path $destination 'privileges-verified-nologin') ([Text.Encoding]::UTF8.GetBytes('VERIFIED_NOLOGIN_NOT_ACTIVATED'))
    Write-Output 'PASS ROLE_CREATED_AND_PRIVILEGE_VERIFIED_NOLOGIN_NO_PASSWORD'
} catch {
    Write-Output 'BLOCKED RECONCILIATION_REQUIRED_NO_RETRY'
    exit 1
} finally { if ($lock) { $lock.Dispose() } }