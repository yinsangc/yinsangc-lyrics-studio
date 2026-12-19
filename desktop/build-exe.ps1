param(
    [switch]$FrameworkDependent
)

$ErrorActionPreference = 'Stop'
$DesktopDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RootDir = Split-Path -Parent $DesktopDir
$ServerPs1 = Join-Path $RootDir 'server.ps1'
$GenCs = Join-Path $DesktopDir 'GeneratedBridgeServer.cs'
$IconPath = Join-Path $DesktopDir 'app.ico'
$Csproj = Join-Path $DesktopDir 'YinsangcLyricsStudio.csproj'
$PublishDir = Join-Path $DesktopDir 'publish'
$TargetExe = Join-Path $RootDir 'YinsangcLyricsStudio.exe'

Write-Host "[1/4] Checking desktop icon..." -ForegroundColor Cyan
if (-not (Test-Path $IconPath) -or ((Get-Item $IconPath).Length -lt 512)) {
    & (Join-Path $DesktopDir 'make-icon.ps1') -OutPath $IconPath
}

Write-Host "[2/4] Extracting LocalBridgeServer C# from server.ps1 (single source of truth)..." -ForegroundColor Cyan
$psText = [System.IO.File]::ReadAllText($ServerPs1, [System.Text.Encoding]::UTF8)
$m = [System.Text.RegularExpressions.Regex]::Match($psText, '(?s)\$csharp\s*=\s*@''\r?\n(.*?)\r?\n''@')
if (-not $m.Success) {
    throw "Could not locate `$csharp here-string in $ServerPs1"
}
$csBody = $m.Groups[1].Value

# Swap .NET Framework JavaScriptSerializer namespace for our .NET 8 System.Text.Json drop-in
$csBody = $csBody -replace 'using System\.Web\.Script\.Serialization;\r?\n', ''

# Inject NativeWindowHandler hook so MainForm handles window resizing/docking directly without EnumWindows
$hookDecl = @"
        public static Func<bool, bool, bool, bool> NativeWindowHandler;

        public static bool SetStudioWindowTopMost(bool topMost, bool dockRight, bool expand)
        {
            if (NativeWindowHandler != null) return NativeWindowHandler(topMost, dockRight, expand);
"@
$csBody = $csBody.Replace("        public static bool SetStudioWindowTopMost(bool topMost, bool dockRight, bool expand)`r`n        {", $hookDecl)
if ($csBody.IndexOf("NativeWindowHandler") -lt 0) {
    $csBody = $csBody.Replace("        public static bool SetStudioWindowTopMost(bool topMost, bool dockRight, bool expand)`n        {", $hookDecl)
}

$header = "// AUTO-GENERATED from ../server.ps1 by desktop/build-exe.ps1 — DO NOT EDIT DIRECTLY`r`n"
[System.IO.File]::WriteAllText($GenCs, $header + $csBody, (New-Object System.Text.UTF8Encoding($false)))

Write-Host "[3/4] Compiling self-contained single-file Windows .exe (.NET 8 + WebView2)..." -ForegroundColor Cyan
if (Test-Path $PublishDir) { Remove-Item $PublishDir -Recurse -Force }
$scFlag = if ($FrameworkDependent) { 'false' } else { 'true' }
& dotnet publish $Csproj `
    -c Release `
    -r win-x64 `
    --self-contained $scFlag `
    -p:PublishSingleFile=true `
    -p:IncludeNativeLibrariesForSelfExtract=true `
    -p:EnableCompressionInSingleFile=true `
    -o $PublishDir

if ($LASTEXITCODE -ne 0) {
    throw "dotnet publish failed with exit code $LASTEXITCODE"
}

$builtExe = Join-Path $PublishDir 'YinsangcLyricsStudio.exe'
if (-not (Test-Path $builtExe)) {
    throw "Expected compiled exe not found at $builtExe"
}

Write-Host "[4/4] Deploying YinsangcLyricsStudio.exe to $RootDir ..." -ForegroundColor Cyan
Copy-Item -Path $builtExe -Destination $TargetExe -Force
$mb = [Math]::Round((Get-Item $TargetExe).Length / 1MB, 1)
Write-Host ""
Write-Host "BUILD SUCCESS: $TargetExe ($mb MB)" -ForegroundColor Green
Write-Host "Tip: Updating web/ layouts, effects, or NLE adapters requires ZERO rebuild — just press F5 inside the app!" -ForegroundColor DarkGray
