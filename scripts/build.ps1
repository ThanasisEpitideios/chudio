# cmake build with Visual Studio 2022 (or the Build Tools, "Desktop development with C++").
# Without targets, builds the app and engine_test.
#   powershell -ExecutionPolicy Bypass -File scripts\build.ps1
#   powershell -ExecutionPolicy Bypass -File scripts\build.ps1 engine_test
#   ... -Arch ARM64   for a native ARM64 build (chugins such as ChuGL must match the app's architecture)
[CmdletBinding(PositionalBinding = $false)]
param([Parameter(Position = 0, ValueFromRemainingArguments)] [string[]]$Targets,
      [string]$Arch = 'x64', [string]$Config = 'Release')
. "$PSScriptRoot\common.ps1"
if (-not (Test-Path "$Root\deps\JUCE\CMakeLists.txt") -or -not (Test-Path "$Root\deps\chuck\src\core") -or -not (Test-Path "$Root\deps\webview2")) { & "$PSScriptRoot\setup.ps1" }
$cmake = Get-Cmake
$build = Get-BuildDir $Arch
if (-not $Targets) { $Targets = @('Chudio', 'chudio_web', 'engine_test') }

& $cmake -S $Root -B $build -G 'Visual Studio 17 2022' -A $Arch
if ($LASTEXITCODE -ne 0) { throw 'cmake configure' }
& $cmake --build $build --config $Config --target $Targets -- /m /nologo /v:minimal
if ($LASTEXITCODE -ne 0) { throw 'cmake build' }
$exe = "$build\Chudio_artefacts\$Config\Chudio.exe"
if (Test-Path $exe) { Write-Host "app: $exe" }
