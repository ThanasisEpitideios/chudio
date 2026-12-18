# Tests of the engine (ChucK VM, globals, ChuGL keeper) without an audio device, and of the examples;
# then the tests of web/mapping.js, if node is installed.
#   powershell -ExecutionPolicy Bypass -File scripts\test.ps1
param([string]$Arch = 'x64', [string]$Config = 'Release')
. "$PSScriptRoot\common.ps1"
& "$PSScriptRoot\build.ps1" -Arch $Arch -Config $Config engine_test | Out-Null
$exe = "$(Get-BuildDir $Arch)\$Config\engine_test.exe"
& $exe "$Root\examples"
$code = $LASTEXITCODE
if (Get-Command node -ErrorAction SilentlyContinue) {
  $out = & node "$Root\tests\mapping_test.js" "$Root\web\mapping.js"
  $out | ForEach-Object { Write-Host $_ }
  if (-not ($out -contains 'failures: 0')) { $code = 1 }
} else { Write-Host 'mapping_test: skipped (no node)' }
exit $code
