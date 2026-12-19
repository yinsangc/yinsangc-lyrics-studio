param(
    [string]$OutPath = (Join-Path $PSScriptRoot 'app.ico')
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

function New-IconPngBytes([int]$size) {
    $bmp = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
    $g.Clear([System.Drawing.Color]::Transparent)

    $pad = [Math]::Max(1, [int]([Math]::Round($size * 0.05)))
    $w = $size - $pad * 2
    $rad = [Math]::Max(3, [int]([Math]::Round($w * 0.24)))

    # Rounded square path
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $d = $rad * 2
    $path.AddArc($pad, $pad, $d, $d, 180, 90)
    $path.AddArc($pad + $w - $d, $pad, $d, $d, 270, 90)
    $path.AddArc($pad + $w - $d, $pad + $w - $d, $d, $d, 0, 90)
    $path.AddArc($pad, $pad + $w - $d, $d, $d, 90, 90)
    $path.CloseFigure()

    # Magenta -> Purple -> Cyan vibrant diagonal gradient matching topbar brand logo
    $rect = New-Object System.Drawing.Rectangle($pad, $pad, $w, $w)
    $brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
        $rect,
        [System.Drawing.Color]::FromArgb(255, 255, 61, 119),
        [System.Drawing.Color]::FromArgb(255, 34, 211, 238),
        40.0
    )
    $g.FillPath($brush, $path)

    # Subtle dark inner bevel
    $pen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(75, 255, 255, 255), [Math]::Max(1.0, $size * 0.024))
    $g.DrawPath($pen, $path)

    # Crisp bold "YL" monogram
    $fontSize = [float]($size * 0.43)
    $font = New-Object System.Drawing.Font('Segoe UI', $fontSize, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
    $sf = New-Object System.Drawing.StringFormat
    $sf.Alignment = [System.Drawing.StringAlignment]::Center
    $sf.LineAlignment = [System.Drawing.StringAlignment]::Center

    # Soft drop shadow behind letters
    $shRect = New-Object System.Drawing.RectangleF(0, [float]($size * 0.045), [float]$size, [float]$size)
    $shBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(95, 10, 10, 18))
    $g.DrawString('YL', $font, $shBrush, $shRect, $sf)

    $txtRect = New-Object System.Drawing.RectangleF(0, [float]($size * 0.015), [float]$size, [float]$size)
    $txtBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::White)
    $g.DrawString('YL', $font, $txtBrush, $txtRect, $sf)

    $ms = New-Object System.IO.MemoryStream
    $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
    $bytes = $ms.ToArray()

    $ms.Dispose(); $txtBrush.Dispose(); $shBrush.Dispose(); $sf.Dispose()
    $font.Dispose(); $pen.Dispose(); $brush.Dispose(); $path.Dispose(); $g.Dispose(); $bmp.Dispose()
    return ,$bytes
}

$sizes = @(16, 32, 48, 64, 256)
$images = @()
foreach ($s in $sizes) {
    $images += ,@($s, (New-IconPngBytes $s))
}

$outStream = [System.IO.File]::Create($OutPath)
$bw = New-Object System.IO.BinaryWriter($outStream)
# ICONDIR header
$bw.Write([UInt16]0)
$bw.Write([UInt16]1)
$bw.Write([UInt16]$images.Count)

$offset = 6 + 16 * $images.Count
foreach ($img in $images) {
    $s = [int]$img[0]
    $data = [byte[]]$img[1]
    $bSz = [byte]0
    if ($s -lt 256) { $bSz = [byte]$s }
    $bw.Write($bSz)
    $bw.Write($bSz)
    $bw.Write([byte]0)
    $bw.Write([byte]0)
    $bw.Write([UInt16]1)
    $bw.Write([UInt16]32)
    $bw.Write([UInt32]$data.Length)
    $bw.Write([UInt32]$offset)
    $offset += $data.Length
}
foreach ($img in $images) {
    $bw.Write([byte[]]$img[1])
}
$bw.Flush()
$bw.Dispose()
$outStream.Dispose()
Write-Output "Generated icon: $OutPath"
