$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
$expected = $env:TURBOSAVE_SIGNER_THUMBPRINT
if ($expected -notmatch '\A[0-9a-fA-F]{40}\z') { throw 'Set the expected certificate thumbprint.' }
$version = (Get-Content -Raw -LiteralPath 'package.json' | ConvertFrom-Json).version
$setup = "TurboSave-Desktop-$version-setup.exe"
$portable = "TurboSave-Desktop-$version-portable.exe"
foreach ($file in @("release/$setup", "release/$portable", 'release/win-unpacked/TurboSave Desktop.exe')) {
    $signature = Get-AuthenticodeSignature -LiteralPath $file
    if ($signature.Status -ne 'Valid' -or !$signature.TimeStamperCertificate -or $signature.SignerCertificate.Thumbprint -ne $expected) {
        throw "Trusted publisher or timestamp verification failed for $file. Authenticode status: $($signature.Status)"
    }
    Write-Host "Verified Authenticode publisher and timestamp: $file"
}
$sums = foreach ($file in @($setup, $portable)) {
    $hash = (Get-FileHash -LiteralPath "release/$file" -Algorithm SHA256).Hash.ToLowerInvariant()
    "$hash  $file"
}
$sums | Set-Content -LiteralPath 'release/SHA256SUMS-signed.txt' -Encoding ascii
