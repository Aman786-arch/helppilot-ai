param([switch]$Worker,[string]$SharedDirectory,[string]$AttemptId)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'credential-capture.ps1')
$node = (Get-Command node.exe -ErrorAction Stop).Source
$root = Join-Path ([System.IO.Path]::GetTempPath()) ('helppilot-capture-synthetic-'+[Guid]::NewGuid().ToString('N'))
$role = 'helppilot_prod_runtime'; $attempt = [Guid]::NewGuid(); $count=0
function Check([bool]$Condition) { if (-not $Condition) { throw 'OFFLINE_CAPTURE_TEST_FAILED' }; $script:count++ }
function Producer {
    $psi = [System.Diagnostics.ProcessStartInfo]::new()
    $psi.FileName=$node; $psi.Arguments='-'; $psi.UseShellExecute=$false
    $psi.RedirectStandardOutput=$true; $psi.RedirectStandardError=$true; $psi.RedirectStandardInput=$true; $psi.CreateNoWindow=$true
    $psi.EnvironmentVariables.Clear()
    foreach ($name in @('SystemRoot','WINDIR','TEMP','TMP')) { $value=[Environment]::GetEnvironmentVariable($name); if ($value) { $psi.EnvironmentVariables[$name]=$value } }
    return $psi
}
function Receipt([string]$name=$role) { return (@{name=$name;branch_id='br-holy-shape-bcf1dcdl';password='synthetic-opaque!credential-only'} | ConvertTo-Json -Compress) }
function Source([string]$receipt,[int]$exitCode=0) {
    $literal=ConvertTo-Json -Compress -InputObject $receipt
    return "process.stderr.write('synthetic-secret-must-not-escape');process.stdout.write($literal);process.exitCode=$exitCode;"
}
function Run([string]$name,[string]$inputText,[int]$timeout=5000) {
    return Invoke-ProtectedCredentialCapture -StartInfo (Producer) -Directory (Join-Path $root $name) -Role $role -Attempt $attempt -InputText $inputText -TimeoutMs $timeout
}
function Rejected([scriptblock]$Work) {
    try { $null = & $Work; return $false } catch { Check ($_.Exception.Message -eq 'CAPTURE_REJECTED_RECONCILIATION_REQUIRED'); return $true }
}
if ($Worker) {
    $script:attempt=[Guid]::Parse($AttemptId)
    try {
        $null=Invoke-ProtectedCredentialCapture -StartInfo (Producer) -Directory $SharedDirectory -Role $role -Attempt $script:attempt -InputText (Source (Receipt)) -TimeoutMs 10000
        Write-Output 'CAPTURED'
    } catch { Write-Output 'REJECTED' }
    exit 0
}
$valid=Receipt
$result=Run 'success' (Source $valid)
Check ($result -ceq 'CAPTURED_NOT_PRIVILEGE_VERIFIED')
Check (-not $result.Contains('synthetic'))
$folder=Join-Path $root 'success'
Assert-CaptureAcl $folder
Assert-CaptureAcl (Join-Path $folder 'credential.dpapi'); $count+=2
$binding=Get-CaptureBinding $role $attempt
$cipher=[System.IO.File]::ReadAllBytes((Join-Path $folder 'credential.dpapi'))
$bytes=[System.Security.Cryptography.ProtectedData]::Unprotect($cipher,[System.Text.Encoding]::UTF8.GetBytes($binding),[System.Security.Cryptography.DataProtectionScope]::CurrentUser)
$decoded=[System.Text.Encoding]::UTF8.GetString($bytes) | ConvertFrom-Json
Check ($decoded.binding -ceq $binding -and $decoded.password -ceq 'synthetic-opaque!credential-only')
[Array]::Clear($bytes,0,$bytes.Length);$decoded=$null
Check (-not [System.Text.Encoding]::UTF8.GetString($cipher).Contains('synthetic-opaque'))
try { $null=[System.Security.Cryptography.ProtectedData]::Unprotect($cipher,[System.Text.Encoding]::UTF8.GetBytes((Get-CaptureBinding 'helppilot_prod_migrator' $attempt)),[System.Security.Cryptography.DataProtectionScope]::CurrentUser); throw 'TEST_FAILED' } catch { Check ($_.Exception.Message -ne 'TEST_FAILED') }
$before=[Convert]::ToBase64String($cipher)
Check (Rejected { Run 'success' (Source $valid) })
Check ([Convert]::ToBase64String([System.IO.File]::ReadAllBytes((Join-Path $folder 'credential.dpapi'))) -ceq $before)
$cases=@(
    @{name='exit';source=(Source $valid 1)},
    @{name='malformed';source=(Source 'not JSON synthetic-secret')},
    @{name='wrong-role';source=(Source (Receipt 'wrong_role'))},
    @{name='wrong-branch';source=(Source ($valid.Replace('br-holy-shape-bcf1dcdl','wrong-branch')))},
    @{name='duplicate';source=(Source '{"name":"helppilot_prod_runtime","name":"helppilot_prod_runtime","password":"synthetic","branch_id":"br-holy-shape-bcf1dcdl"}')},
    @{name='escaped-duplicate';source=(Source '{"name":"helppilot_prod_runtime","na\u006de":"helppilot_prod_runtime","password":"synthetic","branch_id":"br-holy-shape-bcf1dcdl"}')},
    @{name='extra-data';source=(Source ($valid+"`n"+$valid))},
    @{name='blank';source=(Source ($valid.Replace('synthetic-opaque!credential-only',' ')))},
    @{name='interrupted';source='process.exit(7);'},
    @{name='timeout';source='setInterval(()=>{},1000);'}
)
foreach ($case in $cases) {
    $limit=if ($case.name -eq 'timeout') {300} else {5000}
    Check (Rejected { Run $case.name $case.source $limit })
    Check (Test-Path -LiteralPath (Join-Path (Join-Path $root $case.name) 'reserved'))
    Check (-not (Test-Path -LiteralPath (Join-Path (Join-Path $root $case.name) 'credential.dpapi')))
    Check (Rejected { Run $case.name (Source $valid) })
}
$uncertain=New-CaptureDirectory (Join-Path $root 'uncertain')
Write-CaptureNew (Join-Path $uncertain 'reserved') ([System.Text.Encoding]::UTF8.GetBytes($binding))
Check (Rejected { Run 'uncertain' (Source $valid) })
$orphan=New-CaptureDirectory (Join-Path $root 'orphan-ciphertext')
Write-CaptureNew (Join-Path $orphan 'credential.dpapi') $cipher
Check (Rejected { Run 'orphan-ciphertext' (Source $valid) })
Check ([Convert]::ToBase64String([System.IO.File]::ReadAllBytes((Join-Path $orphan 'credential.dpapi'))) -ceq $before)
foreach ($part in @('divine-cherry-48818402','br-holy-shape-bcf1dcdl','ep-tiny-frog-bcpo274z','helppilot_prod',$attempt.ToString('D'))) {
    $wrong=$binding.Replace($part,'wrong-binding')
    try { $null=[System.Security.Cryptography.ProtectedData]::Unprotect($cipher,[System.Text.Encoding]::UTF8.GetBytes($wrong),[System.Security.Cryptography.DataProtectionScope]::CurrentUser); throw 'TEST_FAILED' } catch { Check ($_.Exception.Message -ne 'TEST_FAILED') }
}
Check (Rejected { Get-CaptureBinding $role ([Guid]::Empty) })
Check (Rejected { Run 'raw-secret-error' (Source 'error password=synthetic-fake-secret https://fake:synthetic@invalid.example/private') })
Check (Rejected { Run 'multiline-error' (Source "synthetic-secret`nprovider failure`nhttps://fake:synthetic@invalid.example") })
$shared=Join-Path $root 'concurrent'
$workers=@()
for ($i=0;$i -lt 2;$i++) {
    $psi=[System.Diagnostics.ProcessStartInfo]::new()
    $psi.FileName=Join-Path $PSHOME 'powershell.exe'
    $psi.Arguments='-NoProfile -NonInteractive -File "'+$PSCommandPath+'" -Worker -SharedDirectory "'+$shared+'" -AttemptId '+$attempt.ToString('D')
    $psi.UseShellExecute=$false;$psi.RedirectStandardOutput=$true;$psi.RedirectStandardError=$true;$psi.CreateNoWindow=$true
    $process=[System.Diagnostics.Process]::new();$process.StartInfo=$psi;$null=$process.Start()
    $workers+=@{process=$process;stdout=$process.StandardOutput.ReadToEndAsync();stderr=$process.StandardError.ReadToEndAsync()}
}
$outcomes=@()
foreach ($workerState in $workers) {
    Check ($workerState.process.WaitForExit(20000))
    $outcomes+=$workerState.stdout.GetAwaiter().GetResult().Trim()
    Check ([string]::IsNullOrWhiteSpace($workerState.stderr.GetAwaiter().GetResult()))
    $workerState.process.Dispose()
}
Check (@($outcomes | Where-Object {$_ -ceq 'CAPTURED'}).Count -eq 1)
Check (@($outcomes | Where-Object {$_ -ceq 'REJECTED'}).Count -eq 1)
# The distinctly named future runtime credential uses the same protected capture.
$newRole='helppilot_prod_app_runtime'
$newAttempt=[Guid]::NewGuid()
$newFolder=Join-Path $root 'new-runtime-candidate'
$newResult=Invoke-ProtectedCredentialCapture -StartInfo (Producer) -Directory $newFolder -Role $newRole -Attempt $newAttempt -InputText (Source (Receipt $newRole)) -TimeoutMs 5000
Check ($newResult -ceq 'CAPTURED_NOT_PRIVILEGE_VERIFIED')
$newBinding=Get-CaptureBinding $newRole $newAttempt
$newCipher=[IO.File]::ReadAllBytes((Join-Path $newFolder 'credential.dpapi'))
$newBytes=[Security.Cryptography.ProtectedData]::Unprotect($newCipher,[Text.Encoding]::UTF8.GetBytes($newBinding),[Security.Cryptography.DataProtectionScope]::CurrentUser)
$newDecoded=[Text.Encoding]::UTF8.GetString($newBytes) | ConvertFrom-Json
Check ($newDecoded.binding -ceq $newBinding -and $newDecoded.password -ceq 'synthetic-opaque!credential-only')
[Array]::Clear($newBytes,0,$newBytes.Length);$newDecoded=$null
Assert-CaptureAcl $newFolder;Assert-CaptureAcl (Join-Path $newFolder 'credential.dpapi');$count+=2
Check (Rejected { Get-NoLoginCreateArguments $newRole })
Check (Rejected { Invoke-ProtectedCredentialCapture -StartInfo (Producer) -Directory $newFolder -Role $newRole -Attempt $newAttempt -InputText (Source (Receipt $newRole)) })
Check (Rejected { Get-CaptureBinding 'helppilot_prod_app_runtime_other' $newAttempt })
# No cleanup code: only synthetic encrypted files remain in this unique TEMP tree.
Write-Output "PASS $count offline capture assertions; zero provider/SQL calls; synthetic evidence retained in TEMP."
