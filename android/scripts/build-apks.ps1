param([ValidateSet('restricted','unrestricted','both')][string]$Variant='both')
$ErrorActionPreference='Stop'
$mobileProjectRoot=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$mobileTools=Join-Path $env:LOCALAPPDATA 'TurboSaveBuildTools'
$mobileVersionLine=Select-String -LiteralPath (Join-Path $mobileProjectRoot 'pubspec.yaml') -Pattern '^version:\s+(\d+\.\d+\.\d+)\+\d+\s*$'
if (!$mobileVersionLine) { throw 'Check the Android version in pubspec.yaml.' }
$mobileVersion=$mobileVersionLine.Matches[0].Groups[1].Value
if (!$env:JAVA_HOME -and !(Get-Command java.exe -ErrorAction SilentlyContinue)) {
    $env:JAVA_HOME=Join-Path $env:ProgramFiles 'Android\Android Studio\jbr'
}
if (!$env:ANDROID_HOME) {
    $env:ANDROID_HOME=if ($env:ANDROID_SDK_ROOT) { $env:ANDROID_SDK_ROOT } else { Join-Path $mobileTools 'android-sdk' }
}
if (!$env:ANDROID_SDK_ROOT) { $env:ANDROID_SDK_ROOT=$env:ANDROID_HOME }
if ((Resolve-Path -LiteralPath $env:ANDROID_HOME).Path -ne (Resolve-Path -LiteralPath $env:ANDROID_SDK_ROOT).Path) {
    throw 'ANDROID_HOME and ANDROID_SDK_ROOT must point to the same Android SDK.'
}
if (!$env:TURBOSAVE_BUILD_PYTHON) { $env:TURBOSAVE_BUILD_PYTHON=Join-Path $mobileTools 'python311\python.exe' }
if (!$env:TURBOSAVE_SIGNING_PROPERTIES) { $env:TURBOSAVE_SIGNING_PROPERTIES=Join-Path $env:LOCALAPPDATA 'TurboSaveAndroidSigning\release.properties' }
if (-not (Test-Path -LiteralPath $env:TURBOSAVE_SIGNING_PROPERTIES)) { throw 'Configure the private local signing file before building a release APK.' }
$mobileBuildTools=Join-Path $env:ANDROID_HOME 'build-tools'
$mobilePreferredTools=Join-Path $mobileBuildTools '36.0.0'
function Test-ApkTools([string]$Directory) {
    (Test-Path -LiteralPath (Join-Path $Directory 'apksigner.bat') -PathType Leaf) -and
    (Test-Path -LiteralPath (Join-Path $Directory 'zipalign.exe') -PathType Leaf)
}
if (!(Test-ApkTools $mobilePreferredTools)) {
    $mobilePreferredTools=Get-ChildItem -LiteralPath $mobileBuildTools -Directory |
        Where-Object { $_.Name -match '^\d+\.\d+\.\d+$' -and (Test-ApkTools $_.FullName) } |
        Sort-Object { [version]$_.Name } -Descending | Select-Object -First 1 -ExpandProperty FullName
    if (!$mobilePreferredTools) { throw 'Install Android SDK build-tools with apksigner and zipalign.' }
}
Push-Location -LiteralPath $mobileProjectRoot
try {
    New-Item -ItemType Directory -Path 'artifacts\apks' -Force | Out-Null
    $mobileVariants=if ($Variant -eq 'both') {@('restricted','unrestricted')} else {@($Variant)}
    foreach ($mobileVariant in $mobileVariants) {
        flutter build apk --release --no-pub --flavor $mobileVariant --target-platform 'android-arm,android-arm64' --split-debug-info="artifacts/symbols/$mobileVariant"
        if ($LASTEXITCODE -ne 0) { throw ('Android build failed for '+$mobileVariant) }
        $mobileBuiltApk=Join-Path $mobileProjectRoot "build\app\outputs\flutter-apk\app-$mobileVariant-release.apk"
        $mobileLabel=if ($mobileVariant -eq 'restricted') {'Restricted'} else {'Open'}
        $mobileReleaseApk=Join-Path $mobileProjectRoot "artifacts\apks\TurboSave-$mobileLabel-$mobileVersion.apk"
        Copy-Item -LiteralPath $mobileBuiltApk -Destination $mobileReleaseApk -Force
        & (Join-Path $mobilePreferredTools 'apksigner.bat') verify --verbose $mobileReleaseApk
        if ($LASTEXITCODE -ne 0) { throw ('APK signature check failed for '+$mobileVariant) }
        & (Join-Path $mobilePreferredTools 'zipalign.exe') -c -P 16 4 $mobileReleaseApk
        if ($LASTEXITCODE -ne 0) { throw ('APK alignment check failed for '+$mobileVariant) }
        Get-FileHash -LiteralPath $mobileReleaseApk -Algorithm SHA256
    }
} finally { Pop-Location }
