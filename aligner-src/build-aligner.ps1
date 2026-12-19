param(
    [switch]$FrameworkDependent
)

$ErrorActionPreference = 'Stop'
$AlignerDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RootDir = Split-Path -Parent $AlignerDir
$Csproj = Join-Path $AlignerDir 'YinsangcVocalAligner.csproj'
$OutDir = Join-Path (Join-Path $RootDir 'models') 'aligner'

Write-Host "[1/2] Publishing YinsangcVocalAligner (.NET 8 + ONNX Runtime DirectML)..." -ForegroundColor Cyan
if (Test-Path $OutDir) { Remove-Item $OutDir -Recurse -Force }
New-Item -ItemType Directory -Path $OutDir -Force | Out-Null

$scFlag = if ($FrameworkDependent) { 'false' } else { 'true' }
& dotnet publish $Csproj `
    -c Release `
    -r win-x64 `
    --self-contained $scFlag `
    -p:PublishSingleFile=false `
    -o $OutDir

if ($LASTEXITCODE -ne 0) {
    throw "dotnet publish failed with exit code $LASTEXITCODE"
}

$exe = Join-Path $OutDir 'YinsangcVocalAligner.exe'
if (-not (Test-Path $exe)) {
    throw "Expected aligner binary not found at $exe"
}

Write-Host "[2/2] Running built-in STFT-7680 self-test..." -ForegroundColor Cyan
& $exe --self-test
if ($LASTEXITCODE -ne 0) {
    throw "YinsangcVocalAligner self-test failed with exit code $LASTEXITCODE"
}

Write-Host ""
Write-Host "BUILD SUCCESS: $exe" -ForegroundColor Green
Write-Host "Next: run scripts\download-models.ps1 to download SenseVoiceSmall + Kim_Vocal_2 ONNX models into models\." -ForegroundColor DarkGray
