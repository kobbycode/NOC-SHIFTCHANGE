param([ValidateSet("emulators", "app", "prepare", "fresh", "validate", "inspect")][string]$Service = "app", [ValidateSet("current", "ready", "completed")][string]$Checkpoint = "current", [string]$Scenario = ".demo/presentation.json")
$ErrorActionPreference = "Stop"
Set-Location (Split-Path -Parent $PSScriptRoot)
if ($Scenario -notmatch '^\.demo/[a-zA-Z0-9_-]+\.json$') { throw "Scenario must be a JSON file directly inside .demo/." }
$env:DEMO_PRESENTATION_SCENARIO = $Scenario
$env:FIREBASE_PROJECT_ID = "demo-shiftchange-v2"
$env:NEXT_PUBLIC_FIREBASE_PROJECT_ID = "demo-shiftchange-v2"
$env:GCLOUD_PROJECT = "demo-shiftchange-v2"
$env:GOOGLE_CLOUD_PROJECT = "demo-shiftchange-v2"
$env:FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099"
$env:FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080"
$env:NEXT_PUBLIC_USE_FIREBASE_EMULATORS = "true"
$env:NEXT_PUBLIC_FIREBASE_API_KEY = "demo-presentation-key"
$env:NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN = "demo-shiftchange-v2.firebaseapp.com"
$env:NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET = "demo-shiftchange-v2.appspot.com"
$env:NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID = "000000000000"
$env:NEXT_PUBLIC_FIREBASE_APP_ID = "1:000000000000:web:demo-presentation"
$env:APP_ORIGIN = "http://localhost:3100"
if ($Service -eq "emulators") {
  $env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
  $env:PATH = "$env:JAVA_HOME\bin;$env:PATH"
  # The globally installed firebase-tools can stall for minutes on this
  # machine. Prefer a local or Qoder-side install when one is present.
  $firebaseCli = @(
    "node_modules/firebase-tools/lib/bin/firebase.js",
    "C:/Users/Jonah/.qoder/bin/firebase-tools/node_modules/firebase-tools/lib/bin/firebase.js"
  ) | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
  $options = @("emulators:start", "--config", "firebase.presentation.json", "--project", "demo-shiftchange-v2", "--only", "auth,firestore", "--export-on-exit=.demo/emulator-data", "--log-verbosity=QUIET")
  if ($Checkpoint -eq "ready") {
    $importDirectory = '.demo/ready-export'
    if (-not (Test-Path -LiteralPath "$importDirectory/firebase-export-metadata.json")) { throw "Requested ready checkpoint does not exist." }
  } elseif ($Checkpoint -eq "completed") {
    $importDirectory = '.demo/completed-export'
    if (-not (Test-Path -LiteralPath "$importDirectory/firebase-export-metadata.json")) { throw "Requested completed checkpoint does not exist." }
  } elseif (Test-Path -LiteralPath '.demo/emulator-data/firebase-export-metadata.json') {
    $importDirectory = '.demo/emulator-data'
  } elseif (Test-Path -LiteralPath '.demo/ready-export/firebase-export-metadata.json') {
    $importDirectory = '.demo/ready-export'
  } else {
    $importDirectory = $null
  }
  if ($importDirectory) { $options += "--import=$importDirectory" }
  if ($firebaseCli) { & node $firebaseCli @options } else { & firebase @options }
} elseif ($Service -eq "prepare") {
  & node scripts/prepare-presentation.mjs
} elseif ($Service -eq "fresh") {
  & node scripts/fresh-presentation.mjs
} elseif ($Service -eq "validate") {
  & node scripts/validate-presentation.mjs
} elseif ($Service -eq "inspect") {
  & node scripts/inspect-presentation.mjs
} else {
  & npm run dev -- --webpack --hostname 127.0.0.1 --port 3100
}
exit $LASTEXITCODE
