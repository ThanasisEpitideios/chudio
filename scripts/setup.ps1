# Downloads the dependencies: cmake in a venv, the git submodules deps/chuck and deps/JUCE, the Monaco editor,
# and the WebView2 NuGet package (static loader, needed by JUCE's WebView2 backend).
# Idempotent: anything already there is skipped.
#   powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
. "$PSScriptRoot\common.ps1"
$Monaco     = if ($env:MONACO_VERSION) { $env:MONACO_VERSION } else { '0.52.2' }
# the version JUCE's FindWebView2.cmake suggests
$WebView2   = if ($env:WEBVIEW2_VERSION) { $env:WEBVIEW2_VERSION } else { '1.0.3485.44' }
$ProgressPreference = 'SilentlyContinue'   # Invoke-WebRequest is very slow with the progress bar

if (-not (Test-Path $VenvCmake)) {
    $py = if (Get-Command py -ErrorAction SilentlyContinue) { 'py' } else { 'python' }
    & $py -3 -m venv "$Root\.venv"
    & "$Root\.venv\Scripts\pip.exe" install -q cmake
}

if (-not (Test-Path "$Root\.git")) {
    throw 'not a git clone (the GitHub ZIP does not contain the submodules): use git clone'
}
# The pinned commits are recorded in the repo
git -C $Root submodule update --init --depth 1 --jobs 2 deps/chuck deps/JUCE
if ($LASTEXITCODE -ne 0) { throw 'git submodule update' }

# Monaco editor (VS Code's editor): only the min/vs folder, no npm. tar.exe ships with Windows 10+.
$monacoDir = "$Root\web\vendor\monaco"
if (-not (Test-Path "$monacoDir\vs\loader.js")) {
    Write-Host "downloading monaco-editor $Monaco"
    $tmp = Join-Path ([IO.Path]::GetTempPath()) "chudio-monaco-$PID"
    New-Item -ItemType Directory -Force $tmp | Out-Null
    Invoke-WebRequest "https://registry.npmjs.org/monaco-editor/-/monaco-editor-$Monaco.tgz" -OutFile "$tmp\monaco.tgz"
    tar -xzf "$tmp\monaco.tgz" -C $tmp package/min/vs package/LICENSE
    if ($LASTEXITCODE -ne 0) { throw 'tar monaco' }
    New-Item -ItemType Directory -Force $monacoDir | Out-Null
    if (Test-Path "$monacoDir\vs") { Remove-Item -Recurse -Force "$monacoDir\vs" }
    Move-Item "$tmp\package\min\vs" "$monacoDir\vs"
    Move-Item -Force "$tmp\package\LICENSE" "$monacoDir\LICENSE"
    Remove-Item -Recurse -Force $tmp
}

# WebView2 SDK: a .nupkg is a zip. CMakeLists.txt points JUCE to deps\webview2.
$wvDir = "$Root\deps\webview2\Microsoft.Web.WebView2.$WebView2"
if (-not (Test-Path "$wvDir\build\native\include\WebView2.h")) {
    Write-Host "downloading Microsoft.Web.WebView2 $WebView2"
    $zip = Join-Path ([IO.Path]::GetTempPath()) "webview2-$WebView2.zip"
    Invoke-WebRequest "https://www.nuget.org/api/v2/package/Microsoft.Web.WebView2/$WebView2" -OutFile $zip
    if (Test-Path $wvDir) { Remove-Item -Recurse -Force $wvDir }
    Expand-Archive $zip -DestinationPath $wvDir
    Remove-Item $zip
}
Write-Host 'setup ok'
