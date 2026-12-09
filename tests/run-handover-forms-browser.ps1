$ErrorActionPreference = "Stop"
$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $repoRoot

# HARD SAFETY BOUNDARY: the browser walkthrough runs only against the synthetic
# presentation emulator project. Production project identifiers are never used.
$projectId = "demo-shiftchange-v2"
$temurin = "C:\Users\Jonah\.qoder\bin\jre21\jdk-21.0.12.1+1-jre"
$javaRuntime = if ($env:JAVA_HOME -and (Test-Path -LiteralPath (Join-Path $env:JAVA_HOME "bin\java.exe"))) {
    $env:JAVA_HOME
} elseif (Test-Path -LiteralPath (Join-Path $temurin "bin\java.exe")) {
    $temurin
} else {
    $javaCommand = Get-Command java.exe -ErrorAction SilentlyContinue
    if ($javaCommand) { Split-Path -Parent (Split-Path -Parent $javaCommand.Source) } else { "C:\Program Files\Android\Android Studio\jbr" }
}
if (-not (Test-Path -LiteralPath (Join-Path $javaRuntime "bin\java.exe"))) {
    throw "Java was not found. Set JAVA_HOME or add java.exe to PATH."
}
$env:JAVA_HOME = $javaRuntime

$nodeDir = "C:\Users\Jonah\.qoder\bin\node-v24.22.1-win-x64"
if (Test-Path -LiteralPath (Join-Path $nodeDir "node.exe")) {
    $env:PATH = "$nodeDir;$(Join-Path $javaRuntime 'bin');$env:PATH"
} else {
    $env:PATH = "$(Join-Path $javaRuntime 'bin');$env:PATH"
}

$env:FIREBASE_PROJECT_ID = $projectId
$env:NEXT_PUBLIC_FIREBASE_PROJECT_ID = $projectId
$env:GCLOUD_PROJECT = $projectId
$env:GOOGLE_CLOUD_PROJECT = $projectId
$env:FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099"
$env:FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080"
$env:NEXT_PUBLIC_USE_FIREBASE_EMULATORS = "true"
$env:NEXT_PUBLIC_FIREBASE_API_KEY = "demo-presentation-key"
$env:NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN = "$projectId.firebaseapp.com"
$env:NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET = "$projectId.appspot.com"
$env:NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID = "000000000000"
$env:NEXT_PUBLIC_FIREBASE_APP_ID = "1:000000000000:web:demo-presentation"

$port = if ($env:HHF_BROWSER_PORT) { $env:HHF_BROWSER_PORT } else { "3103" }
$env:HHF_BROWSER_PORT = $port
# The v2 routes compare the Origin header with APP_ORIGIN, so the browser must
# use the same host as the configured origin.
$env:APP_ORIGIN = "http://localhost:$port"

# The equal-technician handover report is a development-gated surface; enable it
# only inside this isolated emulator run.
$env:HANDOVER_V2_DEV = "true"

Write-Host ""
Write-Host "=== HANDOVER FORMS + PASSWORD GATE BROWSER SAFETY BOUNDARY ===" -ForegroundColor Cyan
Write-Host "Project: $projectId"
Write-Host "Auth emulator: 127.0.0.1:9099   Firestore emulator: 127.0.0.1:8080"
Write-Host "Application origin: $env:APP_ORIGIN"
Write-Host "v2 handover gate: $env:HANDOVER_V2_DEV (isolated run only)"
Write-Host "Java: $(Join-Path $javaRuntime 'bin\java.exe')"
Write-Host "Fresh emulator database; production and shared presentation data are NOT used." -ForegroundColor Green

& node --import tsx --conditions=react-server scripts/verify-handover-forms-browser.mjs
if ($LASTEXITCODE -ne 0) {
    throw "Handover form walkthrough failed with exit code $LASTEXITCODE."
}

Write-Host ""
Write-Host "HANDOVER FORMS + PASSWORD GATE BROWSER VERIFICATION PASSED" -ForegroundColor Green
