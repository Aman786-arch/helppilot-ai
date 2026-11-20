# Credential capture only. No Neon/API/SQL invocation, retry, rotation, or deletion.
Set-StrictMode -Version Latest
Add-Type -AssemblyName System.Security


if (-not ('HelpPilotBoundedStreams' -as [type])) {
    Add-Type -TypeDefinition @"
using System;
using System.IO;
using System.Threading.Tasks;
public static class HelpPilotBoundedStreams {
    public static async Task<byte[]> Read(Stream stream, int limit) {
        using (var memory = new MemoryStream()) {
            var buffer = new byte[2048];
            while (true) {
                int count = await stream.ReadAsync(buffer, 0, Math.Min(buffer.Length, limit + 1 - (int)memory.Length));
                if (count == 0) return memory.ToArray();
                if (memory.Length + count > limit) throw new InvalidDataException("CAPTURE_LIMIT");
                memory.Write(buffer, 0, count);
            }
        }
    }
}
"@
}

function Invoke-PrivateBoundedProcess {
    param([System.Diagnostics.ProcessStartInfo]$StartInfo,[string]$InputText='', [int]$TimeoutMs=30000)
    $process=$null
    try {
        Assert-CaptureCondition (-not $StartInfo.UseShellExecute -and $StartInfo.RedirectStandardOutput -and $StartInfo.RedirectStandardError -and $StartInfo.RedirectStandardInput -and $StartInfo.CreateNoWindow)
        Assert-CaptureCondition ([Text.Encoding]::UTF8.GetByteCount($InputText) -le 8192)
        $process=[Diagnostics.Process]::new();$process.StartInfo=$StartInfo
        Assert-CaptureCondition ($process.Start())
        $outTask=[HelpPilotBoundedStreams]::Read($process.StandardOutput.BaseStream,65536)
        $errTask=[HelpPilotBoundedStreams]::Read($process.StandardError.BaseStream,65536)
        $writeTask=$process.StandardInput.WriteAsync($InputText)
        $clock=[Diagnostics.Stopwatch]::StartNew();$closed=$false
        while ($true) {
            Assert-CaptureCondition (-not $outTask.IsFaulted -and -not $errTask.IsFaulted -and -not $writeTask.IsFaulted)
            if ($writeTask.IsCompleted -and -not $closed) { $process.StandardInput.Close();$closed=$true }
            if ($process.HasExited -and $outTask.IsCompleted -and $errTask.IsCompleted) { break }
            Assert-CaptureCondition ($clock.ElapsedMilliseconds -lt $TimeoutMs)
            [Threading.Thread]::Sleep(10)
        }
        $strictUtf8=[Text.UTF8Encoding]::new($false,$true)
        $text=$strictUtf8.GetString($outTask.GetAwaiter().GetResult())
        $null=$errTask.GetAwaiter().GetResult()
        return @{ ExitCode=$process.ExitCode; Text=$text }
    } catch { throw 'CAPTURE_REJECTED_RECONCILIATION_REQUIRED' }
    finally {
        if ($process) {
            try { if (-not $process.HasExited) { $process.Kill() } } catch { }
            $process.Dispose()
        }
    }
}
function Assert-CaptureCondition([bool]$Condition) {
    if (-not $Condition) { throw 'CAPTURE_REJECTED_RECONCILIATION_REQUIRED' }
}

function Get-CaptureBinding([string]$Role, [Guid]$Attempt) {
    Assert-CaptureCondition ($Attempt -ne [Guid]::Empty)
    Assert-CaptureCondition ($Role -cin @('helppilot_prod_migrator','helppilot_prod_runtime','helppilot_prod_app_runtime'))
    return "divine-cherry-48818402|br-holy-shape-bcf1dcdl|ep-tiny-frog-bcpo274z|helppilot_prod|$Role|$($Attempt.ToString('D'))"
}

function Assert-CaptureAcl([string]$Path) {
    $sid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $acl = Get-Acl -LiteralPath $Path
    Assert-CaptureCondition ($acl.GetOwner([System.Security.Principal.SecurityIdentifier]).Value -eq $sid)
    $rules = @($acl.GetAccessRules($true,$true,[System.Security.Principal.SecurityIdentifier]))
    Assert-CaptureCondition ($rules.Count -eq 2)
    foreach ($rule in $rules) {
        Assert-CaptureCondition ($rule.IdentityReference.Value -in @($sid,'S-1-5-18'))
        Assert-CaptureCondition ($rule.AccessControlType -eq [System.Security.AccessControl.AccessControlType]::Allow)
        Assert-CaptureCondition ($rule.FileSystemRights -eq [System.Security.AccessControl.FileSystemRights]::FullControl)
    }
}

function New-CaptureDirectory([string]$Path) {
    Assert-CaptureCondition ([System.IO.Path]::IsPathRooted($Path))
    $absolute = [System.IO.Path]::GetFullPath($Path)
    $ancestor = $absolute
    while ($ancestor) {
        if (Test-Path -LiteralPath $ancestor) {
            Assert-CaptureCondition (-not ((Get-Item -Force -LiteralPath $ancestor).Attributes -band [System.IO.FileAttributes]::ReparsePoint))
        }
        $ancestor = [System.IO.Path]::GetDirectoryName($ancestor)
    }
    if (-not (Test-Path -LiteralPath $absolute)) {
        $sid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User
        $acl = [System.Security.AccessControl.DirectorySecurity]::new()
        $acl.SetOwner($sid)
        $acl.SetAccessRuleProtection($true,$false)
        foreach ($identity in @($sid,[System.Security.Principal.SecurityIdentifier]::new('S-1-5-18'))) {
            $rule = [System.Security.AccessControl.FileSystemAccessRule]::new($identity,'FullControl','ContainerInherit, ObjectInherit','None','Allow')
            $acl.AddAccessRule($rule)
        }
        $null = [System.IO.Directory]::CreateDirectory($absolute,$acl)
    }
    Assert-CaptureAcl $absolute
    Assert-CaptureCondition ((Get-Acl -LiteralPath $absolute).AreAccessRulesProtected)
    return $absolute
}

function Write-CaptureNew([string]$Path,[byte[]]$Bytes) {
    $stream = [System.IO.FileStream]::new($Path,[System.IO.FileMode]::CreateNew,[System.IO.FileAccess]::Write,[System.IO.FileShare]::None)
    try { $stream.Write($Bytes,0,$Bytes.Length); $stream.Flush($true) } finally { $stream.Dispose() }
    Assert-CaptureAcl $Path
}

function Read-CaptureReceipt([string]$Text,[string]$Role,[switch]$NoPassword) {
    Assert-CaptureCondition ($Text.Length -gt 0 -and $Text.Length -le 65536)
    # Only flat JSON string/boolean/null properties are accepted. Detect duplicates
    # after decoding names; ConvertFrom-Json alone silently accepts duplicate keys.
    $string = '"(?:[^"\\\x00-\x1f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"'
    $property = $string + '\s*:\s*(?:' + $string + '|true|false|null)'
    Assert-CaptureCondition ([regex]::IsMatch($Text,'\A\s*\{\s*'+$property+'(?:\s*,\s*'+$property+')*\s*\}\s*\z'))
    $seen = [System.Collections.Generic.HashSet[string]]::new([System.StringComparer]::OrdinalIgnoreCase)
    foreach ($match in [regex]::Matches($Text,'(?<key>'+$string+')\s*:')) {
        $decoded = ('{"key":'+$match.Groups['key'].Value+'}') | ConvertFrom-Json -ErrorAction Stop
        Assert-CaptureCondition ($seen.Add($decoded.key))
        Assert-CaptureCondition ($decoded.key -cin @('name','password','branch_id','protected','created_at','updated_at','authentication_method'))
    }
    $receipt = $Text | ConvertFrom-Json -ErrorAction Stop
    Assert-CaptureCondition ($seen.Contains('name') -and $seen.Contains('branch_id'))
    if ($NoPassword) { Assert-CaptureCondition (-not $seen.Contains('password')) } else { Assert-CaptureCondition ($seen.Contains('password')) }
    Assert-CaptureCondition ($receipt.name -ceq $Role -and $receipt.branch_id -ceq 'br-holy-shape-bcf1dcdl')
    if ($NoPassword) { return 'ROLE_CREATED_NOLOGIN_NO_PASSWORD' }
    Assert-CaptureCondition ($receipt.password -is [string] -and $receipt.password.Length -ge 1 -and $receipt.password.Length -le 4096)
    Assert-CaptureCondition ($receipt.password.Trim() -ceq $receipt.password -and -not [regex]::IsMatch($receipt.password,'[\x00-\x20\x7f-\uffff]'))
    return $receipt.password
}

function Invoke-ProtectedCredentialCapture {
    param(
        [Parameter(Mandatory)][System.Diagnostics.ProcessStartInfo]$StartInfo,
        [Parameter(Mandatory)][string]$Directory,
        [Parameter(Mandatory)][string]$Role,
        [Parameter(Mandatory)][Guid]$Attempt,
        [string]$InputText = '',
        [ValidateRange(100,120000)][int]$TimeoutMs = 30000
    )
    $process = $null; $plainBytes = $null; $receiptText = $null; $password = $null
    try {
        $binding = Get-CaptureBinding $Role $Attempt
        Assert-CaptureCondition (-not $StartInfo.UseShellExecute -and $StartInfo.RedirectStandardOutput -and $StartInfo.RedirectStandardError -and $StartInfo.RedirectStandardInput -and $StartInfo.CreateNoWindow)
        $absolute = New-CaptureDirectory $Directory
        $reservation = [System.Text.Encoding]::UTF8.GetBytes($binding)
        # Immutable reservation precedes subprocess start; any replay is rejected.
        Write-CaptureNew (Join-Path $absolute 'reserved') $reservation
        Assert-CaptureCondition (-not (Test-Path -LiteralPath (Join-Path $absolute 'credential.dpapi')))
        Assert-CaptureCondition (-not (Test-Path -LiteralPath (Join-Path $absolute 'completed')))
        $result=Invoke-PrivateBoundedProcess -StartInfo $StartInfo -InputText $InputText -TimeoutMs $TimeoutMs
        Assert-CaptureCondition ($result.ExitCode -eq 0)
        $receiptText=$result.Text
        $password = Read-CaptureReceipt $receiptText $Role
        $payload = @{ binding=$binding; password=$password } | ConvertTo-Json -Compress
        $plainBytes = [System.Text.Encoding]::UTF8.GetBytes($payload)
        $entropy = [System.Text.Encoding]::UTF8.GetBytes($binding)
        $encrypted = [System.Security.Cryptography.ProtectedData]::Protect($plainBytes,$entropy,[System.Security.Cryptography.DataProtectionScope]::CurrentUser)
        Write-CaptureNew (Join-Path $absolute 'credential.dpapi') $encrypted
        Write-CaptureNew (Join-Path $absolute 'completed') ([System.Text.Encoding]::UTF8.GetBytes('CAPTURED_NOT_PRIVILEGE_VERIFIED'))
        return 'CAPTURED_NOT_PRIVILEGE_VERIFIED'
    } catch {
        # Neither exception text nor subprocess output is returned. Keep all evidence.
        throw 'CAPTURE_REJECTED_RECONCILIATION_REQUIRED'
    } finally {
        if ($plainBytes) { [Array]::Clear($plainBytes,0,$plainBytes.Length) }
        $password=$null; $receiptText=$null; $payload=$null
        if ($process) { $process.Dispose() }
    }
}
function Get-NoLoginCreateArguments([string]$Role) {
    # The new credential-bearing runtime candidate is not an old NOLOGIN operation.
    Assert-CaptureCondition ($Role -cin @('helppilot_prod_migrator','helppilot_prod_runtime'))
    $null=Get-CaptureBinding $Role ([Guid]::NewGuid())
    return @('roles','create','--project-id','divine-cherry-48818402','--branch','br-holy-shape-bcf1dcdl','--database','helppilot_prod','--schema','public','--access','read_only','--name',$Role,'--no-login','--output','json','--no-analytics','--no-color')
}

function Assert-NoLoginCreateArguments([string[]]$Arguments,[string]$Role) {
    $expected=@(Get-NoLoginCreateArguments $Role)
    Assert-CaptureCondition ($Arguments.Count -eq $expected.Count)
    for ($i=0;$i -lt $expected.Count;$i++) { Assert-CaptureCondition ($Arguments[$i] -ceq $expected[$i]) }
}

function Invoke-ProtectedNoLoginCreation {
    param(
        [Parameter(Mandatory)][System.Diagnostics.ProcessStartInfo]$StartInfo,
        [Parameter(Mandatory)][string[]]$CreateArguments,
        [Parameter(Mandatory)][string]$Directory,
        [Parameter(Mandatory)][string]$Role,
        [Parameter(Mandatory)][Guid]$Attempt,
        [int]$TimeoutMs=30000
    )
    try {
        Assert-NoLoginCreateArguments $CreateArguments $Role
        Assert-CaptureCondition ([regex]::IsMatch($StartInfo.Arguments,'(?:^|\s)"?--no-login"?(?:\s|$)'))
        $binding=Get-CaptureBinding $Role $Attempt
        $absolute=New-CaptureDirectory $Directory
        foreach ($name in @('credential.dpapi','completed','role-created-nologin')) {
            Assert-CaptureCondition (-not (Test-Path -LiteralPath (Join-Path $absolute $name)))
        }
        Write-CaptureNew (Join-Path $absolute 'reserved') ([Text.Encoding]::UTF8.GetBytes($binding))
        $result=Invoke-PrivateBoundedProcess -StartInfo $StartInfo -TimeoutMs $TimeoutMs
        Assert-CaptureCondition ($result.ExitCode -eq 0)
        $null=Read-CaptureReceipt -Text $result.Text -Role $Role -NoPassword
        # Persist only a locally constructed identity binding, never provider output.
        Write-CaptureNew (Join-Path $absolute 'role-created-nologin') ([Text.Encoding]::UTF8.GetBytes($binding))
        return 'ROLE_CREATED_NOLOGIN_NO_PASSWORD'
    } catch { throw 'CAPTURE_REJECTED_RECONCILIATION_REQUIRED' }
}
