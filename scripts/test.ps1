# Tests of the engine (ChucK VM, globals, ChuGL keeper) without an audio device, and of the examples.
#   powershell -ExecutionPolicy Bypass -File scripts\test.ps1
param([string]$Arch = 'x64', [string]$Config = 'Release')
. "$PSScriptRoot\common.ps1"
& "$PSScriptRoot\build.ps1" -Arch $Arch -Config $Config engine_test | Out-Null
$exe = "$(Get-BuildDir $Arch)\$Config\engine_test.exe"
& $exe "$Root\examples"
exit $LASTEXITCODE
