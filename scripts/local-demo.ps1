# Reads only the separately reviewed local setup; no .env file is changed.
$ErrorActionPreference='Stop'
& 'C:\Dev\helppilot-pg-test\operations\invoke-local-demo.ps1'
exit $LASTEXITCODE