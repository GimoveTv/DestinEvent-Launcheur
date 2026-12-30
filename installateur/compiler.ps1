# Fabrique DestinEvent-Installateur.exe avec le compilateur C# de Windows.
# À relancer seulement si l'apparence, l'adresse GitHub ou le fonctionnement de l'installateur change, jamais pour une nouvelle version du launcher.
param(
    [string]$Sortie = "$PSScriptRoot\DestinEvent-Installateur.exe",
    # Pour les essais : un autre fichier de réglages, qui remplace celui écrit ici.
    [string]$Reglages = ''
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$racine = Split-Path -Parent $PSScriptRoot
$config = Get-Content "$racine\config\launcher.config.json" -Raw -Encoding UTF8 | ConvertFrom-Json
$travail = Join-Path ([IO.Path]::GetTempPath()) "destin-installateur-$PID"
New-Item -ItemType Directory -Force $travail | Out-Null
$utf8 = New-Object Text.UTF8Encoding $true
try {
    if (-not $Reglages) {
        $Reglages = "$travail\Reglages.cs"
        # Cle : identifiant que Windows donne au launcher, calculé par electron-builder depuis appId. AncienneCle : le premier « DestinEvent Launcher », installé à part.
        [IO.File]::WriteAllText($Reglages, @"
static class Reglages {
    public const string Publications = "https://github.com/$($config.miseAJour.githubProprietaire)/$($config.miseAJour.githubDepot)/releases/latest/download/", Legal = "$($config.urls.site)/legal/";
    public const string Editeur = "GimoveTv", Programme = "DestinEvent", AncienProgramme = "DestinEvent Launcher";
    public const string Cle = "98573c6d-bf74-5a7a-83b9-c7760c609fa0", AncienneCle = "3314e1c1-e936-51e3-9fec-1d302381513f";
    public static System.Action<Fenetre, string, string> Etape = null;
}
"@, $utf8)
    }
    [IO.File]::WriteAllText("$travail\Infos.cs", @'
using System.Reflection;
[assembly: AssemblyTitle("Installateur DestinEvent")]
[assembly: AssemblyProduct("DestinEvent")]
[assembly: AssemblyCompany("GimoveTv")]
[assembly: AssemblyDescription("Installe et met à jour le launcher DestinEvent")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]
'@, $utf8)
    [IO.File]::WriteAllText("$travail\app.manifest", @'
<?xml version="1.0" encoding="utf-8"?>
<assembly manifestVersion="1.0" xmlns="urn:schemas-microsoft-com:asm.v1">
  <trustInfo xmlns="urn:schemas-microsoft-com:asm.v3"><security><requestedPrivileges><requestedExecutionLevel level="asInvoker" uiAccess="false"/></requestedPrivileges></security></trustInfo>
  <compatibility xmlns="urn:schemas-microsoft-com:compatibility.v1"><application><supportedOS Id="{8e0f7a12-bfb3-4fe8-b9a5-48fd50a15a9a}"/></application></compatibility>
  <application xmlns="urn:schemas-microsoft-com:asm.v3"><windowsSettings><dpiAware xmlns="http://schemas.microsoft.com/SMI/2005/WindowsSettings">true</dpiAware></windowsSettings></application>
</assembly>
'@, $utf8)

    # Images réduites à ce que la fenêtre affiche, et icône en plusieurs tailles
    function Convert-Image([string]$source, [int]$largeur) {
        $i = [Drawing.Image]::FromFile($source); $b = New-Object Drawing.Bitmap $largeur, ([int]($largeur * $i.Height / $i.Width)); $g = [Drawing.Graphics]::FromImage($b)
        $g.InterpolationMode = 'HighQualityBicubic'; $g.PixelOffsetMode = 'HighQuality'; $g.DrawImage($i, 0, 0, $b.Width, $b.Height)
        $m = New-Object IO.MemoryStream; $b.Save($m, [Drawing.Imaging.ImageFormat]::Png); $g.Dispose(); $b.Dispose(); $i.Dispose(); , $m.ToArray()
    }
    [IO.File]::WriteAllBytes("$travail\logo.png", (Convert-Image "$racine\src\renderer\assets\logo.png" 700))
    Copy-Item "$racine\src\renderer\assets\fond.png" "$travail\fond.png"
    $tailles = 16, 24, 32, 48, 64, 256; $images = @($tailles | ForEach-Object { , (Convert-Image "$racine\build\icon.png" $_) })
    $flux = [IO.File]::Create("$travail\icone.ico"); $e = New-Object IO.BinaryWriter $flux
    $e.Write([uint16]0); $e.Write([uint16]1); $e.Write([uint16]$tailles.Count); $place = 6 + 16 * $tailles.Count
    for ($n = 0; $n -lt $tailles.Count; $n++) { $t = [byte]($tailles[$n] % 256); $e.Write($t); $e.Write($t); $e.Write([uint16]0); $e.Write([uint16]1); $e.Write([uint16]32); $e.Write([uint32]$images[$n].Length); $e.Write([uint32]$place); $place += $images[$n].Length }
    foreach ($i in $images) { $e.Write([byte[]]$i) }; $e.Close()

    & "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /utf8output /target:winexe /optimize+ /platform:anycpu "/out:$Sortie" "/win32icon:$travail\icone.ico" "/win32manifest:$travail\app.manifest" `
        "/resource:$travail\logo.png,logo.png" "/resource:$travail\fond.png,fond.png" "/resource:$PSScriptRoot\ChakraPetch-BoldItalic.ttf,titre.ttf" /r:System.dll /r:System.Core.dll /r:System.Drawing.dll /r:System.Windows.Forms.dll `
        "$PSScriptRoot\Installateur.cs" "$travail\Infos.cs" $Reglages
    if ($LASTEXITCODE) { throw 'Compilation impossible' }
    "Installateur prêt : $Sortie ($([math]::Round((Get-Item $Sortie).Length / 1KB)) Ko)"
} finally { Remove-Item -Recurse -Force $travail }
