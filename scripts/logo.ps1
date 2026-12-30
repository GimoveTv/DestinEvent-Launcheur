# Prépare le logo du launcher et son icône à partir de build/logo-source.png (PNG transparent).
# Pour changer de logo : remplace ce fichier, puis lance  npm run logo
Add-Type -AssemblyName System.Drawing
$racine = Split-Path -Parent $PSScriptRoot
$source = [Drawing.Bitmap]::new("$racine\build\logo-source.png")

# Bords transparents retirés : on cherche le cadre du dessin.
$zone = [Drawing.Rectangle]::new(0, 0, $source.Width, $source.Height)
$verrou = $source.LockBits($zone, 'ReadOnly', 'Format32bppArgb')
$octets = [byte[]]::new($verrou.Stride * $source.Height)
[Runtime.InteropServices.Marshal]::Copy($verrou.Scan0, $octets, 0, $octets.Length)
$source.UnlockBits($verrou)
$g = $source.Width; $d = 0; $h = $source.Height; $b = 0
for ($y = 0; $y -lt $source.Height; $y += 2) { for ($x = 0; $x -lt $source.Width; $x += 2) {
    if ($octets[$y * $verrou.Stride + $x * 4 + 3] -gt 12) { if ($x -lt $g) { $g = $x }; if ($x -gt $d) { $d = $x }; if ($y -lt $h) { $h = $y }; if ($y -gt $b) { $b = $y } }
} }
$cadre = [Drawing.Rectangle]::FromLTRB([Math]::Max(0, $g - 4), [Math]::Max(0, $h - 4), [Math]::Min($source.Width, $d + 6), [Math]::Min($source.Height, $b + 6))

function New-Toile([int]$largeur, [int]$hauteur) {
    $image = [Drawing.Bitmap]::new($largeur, $hauteur, 'Format32bppArgb'); $dessin = [Drawing.Graphics]::FromImage($image)
    $dessin.InterpolationMode = 'HighQualityBicubic'; $dessin.SmoothingMode = 'AntiAlias'; $dessin.PixelOffsetMode = 'HighQuality'
    $image, $dessin
}

$l = 1000; $image, $dessin = New-Toile $l ([int]($l * $cadre.Height / $cadre.Width))
$dessin.DrawImage($source, [Drawing.Rectangle]::new(0, 0, $image.Width, $image.Height), $cadre, 'Pixel')
$image.Save("$racine\src\renderer\assets\logo.png", 'Png'); $dessin.Dispose(); $image.Dispose()

# Icône : le logo sur une tuile sombre, pour rester lisible sur toutes les barres des tâches.
$image, $dessin = New-Toile 512 512
$forme = [Drawing.Drawing2D.GraphicsPath]::new(); $r = 150
foreach ($c in @(0, 0, 180), @((512 - $r), 0, 270), @((512 - $r), (512 - $r), 0), @(0, (512 - $r), 90)) { $forme.AddArc($c[0], $c[1], $r, $r, $c[2], 90) }
$forme.CloseFigure()
$dessin.FillPath([Drawing.Drawing2D.LinearGradientBrush]::new([Drawing.Point]::new(0, 0), [Drawing.Point]::new(0, 512), [Drawing.Color]::FromArgb(48, 14, 40), [Drawing.Color]::FromArgb(15, 8, 18)), $forme)
$large = 492; $haut = [int]($large * $cadre.Height / $cadre.Width)
$dessin.DrawImage($source, [Drawing.Rectangle]::new((512 - $large) / 2, (512 - $haut) / 2, $large, $haut), $cadre, 'Pixel')
$image.Save("$racine\build\icon.png", 'Png'); $dessin.Dispose(); $image.Dispose(); $source.Dispose()
"Logo et icône prêts ($($cadre.Width) x $($cadre.Height) dans la source)"
