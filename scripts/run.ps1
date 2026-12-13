# Opens the app. With -Dev it loads the web\ files from the project folder
# (HTML/CSS/JS changes without a rebuild; just reopen the app).
#   powershell -ExecutionPolicy Bypass -File scripts\run.ps1 [-Dev]
param([switch]$Dev, [string]$Arch = 'x64', [string]$Config = 'Release')
. "$PSScriptRoot\common.ps1"
$exe = "$(Get-BuildDir $Arch)\Chudio_artefacts\$Config\Chudio.exe"
if (-not (Test-Path $exe)) { & "$PSScriptRoot\build.ps1" -Arch $Arch -Config $Config }
if ($Dev) {
    $env:CHUDIO_WEB = "$Root\web"
    $env:CHUDIO_DEBUG = '1'
    & $exe
} else {
    Start-Process $exe
}
