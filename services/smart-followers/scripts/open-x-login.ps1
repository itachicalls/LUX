# Open X login window; 10 min auto-save. Run from anywhere.
$ErrorActionPreference = "Stop"
Set-Location (Split-Path $PSScriptRoot -Parent)

$env:X_SESSION_AUTO_SECONDS = "600"
$env:X_SESSION_OVERWRITE = "1"
npx tsx src/saveXSession.ts
