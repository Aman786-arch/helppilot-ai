param([Parameter(Mandatory)][Guid]$Attempt,[Parameter(Mandatory)][switch]$Live)
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'credential-capture.ps1')
$lock=$null;$plainBytes=$null;$payload=$null;$inputText=$null
try {
    Assert-CaptureCondition ($Live -and $Attempt -ne [Guid]::Empty)
    foreach ($key in $PSBoundParameters.Keys) { Assert-CaptureCondition ($key -cin @('Attempt','Live')) }
    Assert-CaptureCondition (-not (Test-Path Env:NODE_TLS_REJECT_UNAUTHORIZED) -and -not (Test-Path Env:NODE_OPTIONS) -and -not (Test-Path Env:PGOPTIONS))
    foreach ($hive in @('HKLM:','HKCU:')) {
        foreach ($policy in @('Transcription','ModuleLogging','ScriptBlockLogging')) {
            $entry=Get-ItemProperty -LiteralPath ($hive+'\Software\Policies\Microsoft\Windows\PowerShell\'+$policy) -ErrorAction SilentlyContinue
            if ($entry) { foreach ($property in $entry.PSObject.Properties) { if ($property.Name -like 'Enable*') { Assert-CaptureCondition ($property.Value -ne 1) } } }
        }
    }
    $role='helppilot_prod_app_runtime'
    $node='C:\Program Files\nodejs\node.exe'
    $adapter=Join-Path $PSScriptRoot 'runtime-sql-operation.mjs'
    $readOnlyHelpers=Join-Path $PSScriptRoot 'deploy-owner-once.mjs'
    $captureHelper=Join-Path $PSScriptRoot 'credential-capture.ps1'
    $adapterHash=(Get-FileHash -LiteralPath $adapter -Algorithm SHA256).Hash
    $helpersHash=(Get-FileHash -LiteralPath $readOnlyHelpers -Algorithm SHA256).Hash
    $captureHash=(Get-FileHash -LiteralPath $captureHelper -Algorithm SHA256).Hash
    $root=New-CaptureDirectory (Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'HelpPilot\production-db\divine-cherry-48818402')
    $lockPath=Join-Path $root 'execution.lock'
    $lock=[IO.FileStream]::new($lockPath,[IO.FileMode]::OpenOrCreate,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)
    Assert-CaptureAcl $lockPath
    foreach ($existingRole in @('helppilot_prod_migrator','helppilot_prod_runtime')) {
        Assert-CaptureCondition (Test-Path -LiteralPath (Join-Path (Join-Path $root $existingRole) 'privileges-verified-nologin'))
    }
    $destination=New-CaptureDirectory (Join-Path $root $role)
    foreach ($name in @('operation-reserved','reserved','credential.dpapi','completed','sql-create-started.json','created-verified.json','activation-started.json','activated-verified.json')) {
        Assert-CaptureCondition (-not (Test-Path -LiteralPath (Join-Path $destination $name)))
    }
    $binding=Get-CaptureBinding $role $Attempt
    Write-CaptureNew (Join-Path $destination 'operation-reserved') ([Text.Encoding]::UTF8.GetBytes($binding))
    function StartInfo([string]$Phase) {
        Assert-CaptureCondition ($Phase -cin @('create','activate'))
        $psi=[Diagnostics.ProcessStartInfo]::new();$psi.FileName=$node
        $psi.Arguments='"'+$adapter+'" '+$Phase
        $psi.UseShellExecute=$false;$psi.CreateNoWindow=$true
        $psi.RedirectStandardInput=$true;$psi.RedirectStandardOutput=$true;$psi.RedirectStandardError=$true
        $psi.EnvironmentVariables.Clear()
        foreach ($name in @('SystemRoot','WINDIR','TEMP','TMP','USERPROFILE','APPDATA','LOCALAPPDATA','USERNAME','USERDOMAIN')) {
            $value=[Environment]::GetEnvironmentVariable($name)
            if ($value) { $psi.EnvironmentVariables[$name]=$value }
        }
        $psi.EnvironmentVariables['HELPPILOT_RUNTIME_OPERATION_ATTEMPT']=$Attempt.ToString('D')
        return $psi
    }
    # Child returns a credential only to the reviewed protected capture helper.
    $null=Invoke-ProtectedCredentialCapture -StartInfo (StartInfo 'create') -Directory $destination -Role $role -Attempt $Attempt -TimeoutMs 120000
    Assert-CaptureCondition ((Get-FileHash -LiteralPath $adapter -Algorithm SHA256).Hash -ceq $adapterHash)
    Assert-CaptureCondition ((Get-FileHash -LiteralPath $readOnlyHelpers -Algorithm SHA256).Hash -ceq $helpersHash)
    Assert-CaptureCondition ((Get-FileHash -LiteralPath $captureHelper -Algorithm SHA256).Hash -ceq $captureHash)
    Assert-CaptureAcl $destination
    foreach ($name in @('operation-reserved','reserved','credential.dpapi','completed','sql-create-started.json','created-verified.json')) {
        $location=Join-Path $destination $name
        Assert-CaptureCondition (-not ((Get-Item -Force -LiteralPath $location).Attributes -band [IO.FileAttributes]::ReparsePoint))
        Assert-CaptureAcl $location
    }
    Assert-CaptureCondition (([IO.File]::ReadAllText((Join-Path $destination 'reserved'))) -ceq $binding)
    Assert-CaptureCondition (([IO.File]::ReadAllText((Join-Path $destination 'completed'))) -ceq 'CAPTURED_NOT_PRIVILEGE_VERIFIED')
    $proof=[IO.File]::ReadAllText((Join-Path $destination 'created-verified.json')) | ConvertFrom-Json
    Assert-CaptureCondition ($proof.attempt -ceq $Attempt.ToString('D') -and $proof.role -ceq $role -and $proof.login -eq $false)
    $cipher=[IO.File]::ReadAllBytes((Join-Path $destination 'credential.dpapi'))
    $plainBytes=[Security.Cryptography.ProtectedData]::Unprotect($cipher,[Text.Encoding]::UTF8.GetBytes($binding),[Security.Cryptography.DataProtectionScope]::CurrentUser)
    $payload=[Text.Encoding]::UTF8.GetString($plainBytes) | ConvertFrom-Json
    Assert-CaptureCondition ($payload.binding -ceq $binding -and $payload.password -cmatch '^[A-Za-z0-9_-]{64}$')
    $inputText=@{binding=$binding;password=$payload.password;storageVerified=$true} | ConvertTo-Json -Compress
    $payload=$null;[Array]::Clear($plainBytes,0,$plainBytes.Length);$plainBytes=$null
    Write-Output 'PASS CREATED_AND_VERIFIED_NOLOGIN_CREDENTIAL_ENCRYPTED; ACTIVATING_NEW_ROLE_ONLY'
    $activation=Invoke-PrivateBoundedProcess -StartInfo (StartInfo 'activate') -InputText $inputText -TimeoutMs 120000
    $inputText=$null
    Assert-CaptureCondition ($activation.ExitCode -eq 0)
    $receipt=$activation.Text | ConvertFrom-Json
    Assert-CaptureCondition ($receipt.status -ceq 'PASS' -and $receipt.attempt -ceq $Attempt.ToString('D') -and $receipt.role -ceq $role -and $receipt.oldRolesUnchanged -eq $true -and $receipt.restrictedConnectionTests -eq 1 -and $receipt.restrictedConnectionPassed -eq $true)
    Assert-CaptureAcl (Join-Path $destination 'activated-verified.json')
    # Only reconstructed, allowlisted non-secret fields reach the agent terminal.
    @{status='PASS';attempt=$Attempt.ToString('D');role=$role;created=$true;privilegesVerified=$true;credentialEncryptedOutsideGit=$true;loginEnabled=$true;restrictedConnectionPassed=$true;restrictedConnectionTests=1;oldRolesUnchanged=$true;credentialDirectory=$destination} | ConvertTo-Json -Compress
} catch {
    Write-Output 'BLOCKED RECONCILIATION_REQUIRED_NO_RETRY; RAW_ERRORS_SUPPRESSED'
    exit 1
} finally {
    if ($plainBytes) { [Array]::Clear($plainBytes,0,$plainBytes.Length) }
    $payload=$null;$inputText=$null
    if ($lock) { $lock.Dispose() }
}
