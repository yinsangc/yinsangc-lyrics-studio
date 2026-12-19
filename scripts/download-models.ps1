param(
    [switch]$UseHfMirror,
    [switch]$SkipVocalSep,
    [switch]$Force
)

$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RootDir = Split-Path -Parent $ScriptDir
$ModelsDir = Join-Path $RootDir 'models'
$SenseVoiceDir = Join-Path $ModelsDir 'sensevoice'

New-Item -ItemType Directory -Path $SenseVoiceDir -Force | Out-Null

$hfHost = if ($UseHfMirror) { 'https://hf-mirror.com' } else { 'https://huggingface.co' }

function Download-File {
    param([string]$Url, [string]$Dest, [string]$Label)
    if ((Test-Path $Dest) -and -not $Force) {
        $mb = [Math]::Round((Get-Item $Dest).Length / 1MB, 2)
        Write-Host "[SKIP] $Label already exists ($mb MB): $Dest" -ForegroundColor DarkGray
        return
    }
    Write-Host "[GET]  $Label" -ForegroundColor Cyan
    Write-Host "       $Url" -ForegroundColor DarkGray
    $tmp = "$Dest.download"
    if (Test-Path $tmp) { Remove-Item $tmp -Force }
    if (Get-Command curl.exe -ErrorAction SilentlyContinue) {
        & curl.exe -L --fail --retry 3 --progress-bar -o $tmp $Url
        if ($LASTEXITCODE -ne 0) { throw "curl.exe failed ($LASTEXITCODE) downloading $Url" }
    } else {
        Invoke-WebRequest -Uri $Url -OutFile $tmp -UseBasicParsing
    }
    Move-Item -Path $tmp -Destination $Dest -Force
    $mb = [Math]::Round((Get-Item $Dest).Length / 1MB, 2)
    Write-Host "[OK]   Saved $Label ($mb MB)" -ForegroundColor Green
}

Write-Host ""
Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host "  Yinsangc Lyrics Studio — AI Vocal Alignment Models Downloader" -ForegroundColor White
Write-Host "  Host: $hfHost" -ForegroundColor DarkGray
Write-Host "=================================================================" -ForegroundColor Cyan
Write-Host ""

# 1. SenseVoiceSmall INT8 ONNX (~228 MB) + tokens.txt (for CTC forced word-level alignment)
$svBase = "$hfHost/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17/resolve/main"
Download-File -Url "$svBase/model.int8.onnx" -Dest (Join-Path $SenseVoiceDir 'model.int8.onnx') -Label 'SenseVoiceSmall INT8 ONNX (model.int8.onnx)'
Download-File -Url "$svBase/tokens.txt"      -Dest (Join-Path $SenseVoiceDir 'tokens.txt')      -Label 'SenseVoiceSmall Tokens (tokens.txt)'

# 2. Optional UVR5 MDX-Net Kim_Vocal_2.onnx (~64 MB) (for cleaner acapella separation before alignment)
if (-not $SkipVocalSep) {
    $kimUrl = "$hfHost/seanghay/uvr_models/resolve/main/Kim_Vocal_2.onnx"
    Download-File -Url $kimUrl -Dest (Join-Path $ModelsDir 'Kim_Vocal_2.onnx') -Label 'UVR5 MDX-Net Kim_Vocal_2 Vocal Separator (Kim_Vocal_2.onnx)'
}

Write-Host ""
$alignerExe = Join-Path (Join-Path $ModelsDir 'aligner') 'YinsangcVocalAligner.exe'
if (-not (Test-Path $alignerExe)) {
    Write-Host "[NOTE] models\aligner\YinsangcVocalAligner.exe not built yet." -ForegroundColor Yellow
    Write-Host "       Build it with .NET 8 SDK:" -ForegroundColor Yellow
    Write-Host "       powershell -ExecutionPolicy Bypass -File aligner-src\build-aligner.ps1" -ForegroundColor White
} else {
    Write-Host "[READY] All AI vocal alignment models + aligner binary are in place!" -ForegroundColor Green
}
Write-Host ""
