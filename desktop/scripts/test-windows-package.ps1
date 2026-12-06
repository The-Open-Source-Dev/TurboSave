param([switch]$IncludeInstaller, [string]$OfflineToolFolder, [string]$PackageDirectory = 'artifacts/windows-self-test')
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
$version = (Get-Content -Raw package.json | ConvertFrom-Json).version
$release = (Resolve-Path -LiteralPath $PackageDirectory).Path
$selfTestAsar = Join-Path $release 'win-unpacked/resources/app.asar'
node -e 'const meta=JSON.parse(require("@electron/asar").extractFile(process.argv[1],"package.json"));if(meta.name!=="turbosave-desktop-self-test"||meta.turbosavePackagedSelfTests!==true)process.exit(1)' $selfTestAsar
if ($LASTEXITCODE -ne 0) { throw 'Run npm run build:self-test and select its output directory.' }

function Invoke-Checked([string]$Path, [string]$Arguments, [int]$TimeoutSeconds) {
    $child = Start-Process -FilePath $Path -ArgumentList $Arguments -PassThru -WindowStyle Hidden
    if (-not $child.WaitForExit(1000 * $TimeoutSeconds)) {
        Stop-Process -Id $child.Id -Force
        throw "Timed out: $Path $Arguments"
    }
    if ($child.ExitCode -ne 0) { throw "$Path exited with code $($child.ExitCode)" }
}

function Test-PackagedApp([string]$Executable, [string]$Label) {
    $env:TURBOSAVE_SETUP_TEST_PROFILE = "turbosave-setup-test-$([guid]::NewGuid())"
    $profile = Join-Path ([IO.Path]::GetTempPath()) $env:TURBOSAVE_SETUP_TEST_PROFILE
    $setupReport = Join-Path $profile 'setup-report.json'
    Invoke-Checked $Executable '--setup-self-test --noerrdialogs' 1000
    $setup = Get-Content -Raw -LiteralPath $setupReport | ConvertFrom-Json
    if (!$setup.ok -or !$setup.packaged -or !$setup.neededSetup -or $setup.version -ne $version) {
        throw "$Label clean setup failed: $($setup.error)"
    }
    Write-Host "$Label clean setup and interrupted transfer recovery passed"
    Invoke-Checked $Executable '--setup-self-test --noerrdialogs' 120
    $setup = Get-Content -Raw -LiteralPath $setupReport | ConvertFrom-Json
    if (!$setup.ok -or $setup.neededSetup) { throw "$Label did not reuse verified engines" }
    $env:TURBOSAVE_IPC_REPORT = Join-Path $profile 'ipc-report.json'
    Invoke-Checked $Executable '--ipc-self-test --noerrdialogs' 120
    $ipc = Get-Content -Raw -LiteralPath $env:TURBOSAVE_IPC_REPORT | ConvertFrom-Json
    if (!$ipc.ok -or !$ipc.packaged -or $ipc.version -ne $version -or $ipc.tests.Count -ne 3) {
        throw "$Label renderer/preload IPC check failed: $($ipc.error)"
    }
    Write-Host "$Label setup reuse and renderer/preload IPC passed"
}

if ($OfflineToolFolder) {
    $env:TURBOSAVE_SETUP_TEST_OFFLINE = (Resolve-Path -LiteralPath $OfflineToolFolder).Path
}
Test-PackagedApp (Join-Path $release "TurboSave-Desktop-$version-portable.exe") 'Portable'
if ($IncludeInstaller) {
    Remove-Item Env:TURBOSAVE_SETUP_TEST_OFFLINE -ErrorAction SilentlyContinue
    $installation = Join-Path ([IO.Path]::GetTempPath()) "turbosave-self-test-install-$([guid]::NewGuid())"
    Invoke-Checked (Join-Path $release "TurboSave-Desktop-$version-setup.exe") "/S /D=$installation" 120
    Test-PackagedApp (Join-Path $installation 'TurboSave Desktop.exe') 'Installed'
}
