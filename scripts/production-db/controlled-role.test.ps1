$ErrorActionPreference='Stop'
$wrapper=Join-Path $PSScriptRoot 'controlled-role.ps1'
$role='helppilot_prod_migrator'
$base=Join-Path ([IO.Path]::GetTempPath()) ('helppilot-wrapper-synthetic-'+[Guid]::NewGuid().ToString('N'))
$count=0
function Check([bool]$ok){if(-not $ok){throw ('WRAPPER_OFFLINE_TEST_FAILED_ASSERTION_'+$script:count)};$script:count++}
function Invoke-Wrapper([string]$root,[string]$scenario='success',[string]$selectedRole=$role,[string[]]$extras=@()){
 $psi=[Diagnostics.ProcessStartInfo]::new();$psi.FileName=Join-Path $PSHOME 'powershell.exe'
 $psi.Arguments='-NoProfile -NonInteractive -File "'+$wrapper+'" -Role '+$selectedRole+' -Attempt '+[Guid]::NewGuid().ToString('D')+' -SyntheticRoot "'+$root+'" -Scenario '+$scenario+' '+($extras -join ' ')
 $psi.UseShellExecute=$false;$psi.CreateNoWindow=$true;$psi.RedirectStandardOutput=$true;$psi.RedirectStandardError=$true
 $p=[Diagnostics.Process]::new();$p.StartInfo=$psi;$null=$p.Start()
 return @{p=$p;out=$p.StandardOutput.ReadToEndAsync();err=$p.StandardError.ReadToEndAsync()}
}
function Result($worker){Check ($worker.p.WaitForExit(30000));$text=$worker.out.GetAwaiter().GetResult().Trim();$errorText=$worker.err.GetAwaiter().GetResult();$code=$worker.p.ExitCode;$worker.p.Dispose();Check ([string]::IsNullOrWhiteSpace($errorText));Check ($text -cin @('PASS ROLE_CREATED_AND_PRIVILEGE_VERIFIED_NOLOGIN_NO_PASSWORD','BLOCKED RECONCILIATION_REQUIRED_NO_RETRY'));return @{code=$code;text=$text}}
$success=Result (Invoke-Wrapper $base)
Check ($success.code -eq 0)
Check (Test-Path (Join-Path $base "$role\privileges-verified-nologin"))
Check (-not (Test-Path (Join-Path $base "$role\credential.dpapi")))
Check (-not (Test-Path (Join-Path $base "$role\completed")))
$replay=Result (Invoke-Wrapper $base);Check ($replay.code -ne 0)
$runtime=Result (Invoke-Wrapper $base 'success' 'helppilot_prod_runtime');Check ($runtime.code -eq 0)
$scenarios=@('wrong-project','wrong-branch','wrong-endpoint','wrong-database','wrong-owner','bad-tls','replica','wrong-version','wrong-transaction','nonempty','ledger','role-exists','bad-defaults','narrow-fails','admin-membership','excess-privilege','bad-platform-defaults','cli-fails','malformed','overflow-out','overflow-err','timeout','stale-proof','wrong-attempt','unexpected-password','login-enabled')
foreach($scenario in $scenarios){
 $root=$base+'-'+$scenario
 $result=Result (Invoke-Wrapper $root $scenario);Check ($result.code -ne 0)
 Check (-not (Test-Path (Join-Path $root "$role\privileges-verified-nologin")))
 Check (-not (Test-Path (Join-Path $root "$role\credential.dpapi")))
 Check (Test-Path (Join-Path $root "$role\operation-reserved"))
 if($scenario -cin @('wrong-project','wrong-branch','wrong-endpoint','wrong-database','wrong-owner','bad-tls','replica','wrong-version','wrong-transaction','nonempty','ledger','role-exists','bad-defaults','stale-proof','wrong-attempt')){Check (-not (Test-Path (Join-Path $root "$role\reserved")))}
 else {Check (Test-Path (Join-Path $root "$role\reserved"))}
 if($scenario -ceq 'narrow-fails'){
  Check (Test-Path (Join-Path $root "$role\role-created-nologin"))
  Check ((Result (Invoke-Wrapper $root 'success' 'helppilot_prod_runtime')).code -ne 0)
 }
}
$concurrent=$base+'-concurrent'
$a=Invoke-Wrapper $concurrent;$b=Invoke-Wrapper $concurrent
$ra=Result $a;$rb=Result $b
Check (@($ra,$rb | Where-Object {$_.code -eq 0}).Count -eq 1)
Check (@($ra,$rb | Where-Object {$_.code -ne 0}).Count -eq 1)
$badApproval=$base+'-bad-approval'
Check ((Result (Invoke-Wrapper $badApproval 'success' $role @('-Approval','INVALID'))).code -ne 0)
Check (-not (Test-Path $badApproval))
# The live adapter cannot be reached with a synthetic destination/scenario.
$liveRejected=$base+'-live-rejected'
Check ((Result (Invoke-Wrapper $liveRejected 'success' $role @('-Live','-Approval',('CREATE_NOLOGIN_AND_NARROW_'+$role)))).code -ne 0)
Check (-not (Test-Path $liveRejected))
. (Join-Path $PSScriptRoot 'credential-capture.ps1')
$lockedRoot=New-CaptureDirectory ($base+'-held-global-lock')
$held=[IO.FileStream]::new((Join-Path $lockedRoot 'execution.lock'),[IO.FileMode]::CreateNew,[IO.FileAccess]::ReadWrite,[IO.FileShare]::None)
try { Check ((Result (Invoke-Wrapper $lockedRoot 'success' 'helppilot_prod_runtime')).code -ne 0);Check (-not (Test-Path (Join-Path $lockedRoot 'helppilot_prod_runtime'))) } finally { $held.Dispose() }
foreach ($selectedRole in @('helppilot_prod_migrator','helppilot_prod_runtime')) {
    $argsValid=@(Get-NoLoginCreateArguments $selectedRole)
    Assert-NoLoginCreateArguments $argsValid $selectedRole; $count++
    foreach ($bad in @(
        @{a=@($argsValid | Where-Object {$_ -cne '--no-login'})},
        @{a=@($argsValid)+@('--login')},
        @{a=@($argsValid)+@('--no-login=false')},
        @{a=@($argsValid)+@('--password','synthetic')}
    )) {
        try { Assert-NoLoginCreateArguments $bad.a $selectedRole; throw 'TEST_NOT_REJECTED' }
        catch { Check ($_.Exception.Message -ceq 'CAPTURE_REJECTED_RECONCILIATION_REQUIRED') }
    }
}
$receipt=@{name=$role;branch_id='br-holy-shape-bcf1dcdl'} | ConvertTo-Json -Compress
Check ((Read-CaptureReceipt -Text $receipt -Role $role -NoPassword) -ceq 'ROLE_CREATED_NOLOGIN_NO_PASSWORD')
foreach ($extraField in @('"password":"synthetic"','"password":null','"password":""','"pass\u0077ord":"synthetic"','"token":"synthetic"')) {
    $badReceipt=$receipt.TrimEnd('}')+','+$extraField+'}'
    try { $null=Read-CaptureReceipt -Text $badReceipt -Role $role -NoPassword;throw 'TEST_NOT_REJECTED' }
    catch { Check ($_.Exception.Message -ceq 'CAPTURE_REJECTED_RECONCILIATION_REQUIRED') }
}
# Even valid declared flags cannot mask a subprocess missing the actual flag.
$badStart=[Diagnostics.ProcessStartInfo]::new()
$badStart.FileName='C:\Program Files\nodejs\node.exe';$badStart.Arguments='--version'
$neverStarted=$base+'-missing-actual-nologin'
try {
    $null=Invoke-ProtectedNoLoginCreation -StartInfo $badStart -CreateArguments @(Get-NoLoginCreateArguments $role) -Directory $neverStarted -Role $role -Attempt ([Guid]::NewGuid())
    throw 'TEST_NOT_REJECTED'
} catch { Check ($_.Exception.Message -ceq 'CAPTURE_REJECTED_RECONCILIATION_REQUIRED') }
Check (-not (Test-Path $neverStarted))
Write-Output "PASS $count controlled-wrapper assertions; synthetic processes only; no Neon/SQL calls."