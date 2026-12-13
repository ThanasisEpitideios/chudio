# Downloads the dependencies (deps): cmake in a venv, ChucK source, JUCE, Monaco editor,
# and the WebView2 NuGet package (static loader, needed by JUCE's WebView2 backend).
# Idempotent: anything already there is skipped.
#   powershell -ExecutionPolicy Bypass -File scripts\setup.ps1
. "$PSScriptRoot\common.ps1"
$ChuckTag   = if ($env:CHUCK_TAG)      { $env:CHUCK_TAG }      else { 'chuck-1.5.5.9' }
$JuceTag    = if ($env:JUCE_TAG)       { $env:JUCE_TAG }       else { '9.0.6' }
$Monaco     = if ($env:MONACO_VERSION) { $env:MONACO_VERSION } else { '0.52.2' }
# the version JUCE's FindWebView2.cmake suggests
$WebView2   = if ($env:WEBVIEW2_VERSION) { $env:WEBVIEW2_VERSION } else { '1.0.3485.44' }
New-Item -ItemType Directory -Force "$Root\deps" | Out-Null
$ProgressPreference = 'SilentlyContinue'   # Invoke-WebRequest is very slow with the progress bar

if (-not (Test-Path $VenvCmake)) {
    $py = if (Get-Command py -ErrorAction SilentlyContinue) { 'py' } else { 'python' }
    & $py -3 -m venv "$Root\.venv"
    & "$Root\.venv\Scripts\pip.exe" install -q cmake
}

function Clone($url, $tag, $dir) {
    if (-not (Test-Path "$dir\.git")) {
        Write-Host "clone $url ($tag)"
        git -c advice.detachedHead=false clone -q --depth 1 --branch $tag $url $dir
        if ($LASTEXITCODE -ne 0) { throw "git clone $url" }
    }
}
Clone https://github.com/ccrma/chuck.git $ChuckTag "$Root\deps\chuck"
Clone https://github.com/juce-framework/JUCE.git $JuceTag "$Root\deps\JUCE"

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
