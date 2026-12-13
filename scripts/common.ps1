# Shared by the Windows scripts (loaded with: . "$PSScriptRoot\common.ps1")
$ErrorActionPreference = 'Stop'
$Root = (Resolve-Path "$PSScriptRoot\..").Path
$VenvCmake = Join-Path $Root '.venv\Scripts\cmake.exe'
function Get-Cmake { if (Test-Path $VenvCmake) { $VenvCmake } else { 'cmake' } }
function Get-BuildDir([string]$Arch) { Join-Path $Root "build-win-$Arch" }
