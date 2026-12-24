# Sonda (solo pruebas): abre Capri recién instalada en un runner de Windows y cuenta cómo es su ventana.
# Uso: sonda-ventana.ps1 <capri.exe> <carpeta de salida> [forzar]
param([string]$Exe, [string]$Out, [string]$Forzar = '')
$ErrorActionPreference = 'Continue'
New-Item -ItemType Directory -Force -Path $Out | Out-Null
Add-Type -TypeDefinition @"
using System; using System.Text; using System.Runtime.InteropServices;
public static class W {
  public delegate bool EP(IntPtr h, IntPtr l);
  [DllImport("user32")] public static extern bool EnumWindows(EP p, IntPtr l);
  [DllImport("user32")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32")] public static extern int GetWindowLong(IntPtr h, int i);
  [DllImport("user32")] public static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32")] public static extern bool GetClientRect(IntPtr h, out R r);
  [DllImport("user32")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32")] public static extern bool IsHungAppWindow(IntPtr h);
  [DllImport("user32")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32")] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32")] public static extern IntPtr WindowFromPoint(POINT p);
  [DllImport("user32")] public static extern bool SetProcessDPIAware();
  [DllImport("user32")] public static extern bool ShowWindow(IntPtr h, int c);
  [StructLayout(LayoutKind.Sequential)] public struct R { public int l, t, r, b; }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int x, y; }
  public static IntPtr[] Of(uint pid) {
    IntPtr[] L = new IntPtr[0];
    EnumWindows((h, _) => { uint p; GetWindowThreadProcessId(h, out p); if (p == pid) { Array.Resize(ref L, L.Length + 1); L[L.Length - 1] = h; } return true; }, IntPtr.Zero);
    return L;
  }
}
"@ -ReferencedAssemblies System.Drawing
[W]::SetProcessDPIAware() | Out-Null
function Dump($pid_, $tag) {
  Write-Host "=== $tag ==="
  foreach ($h in [W]::Of($pid_)) {
    $t = New-Object Text.StringBuilder 100; $c = New-Object Text.StringBuilder 100
    [void][W]::GetWindowText($h, $t, 100); [void][W]::GetClassName($h, $c, 100)
    $s = [W]::GetWindowLong($h, -16); $e = [W]::GetWindowLong($h, -20)
    $w = New-Object W+R; $k = New-Object W+R
    [void][W]::GetWindowRect($h, [ref]$w); [void][W]::GetClientRect($h, [ref]$k)
    if (-not [W]::IsWindowVisible($h)) { continue }
    '{0} clase={1} titulo="{2}" WS_CAPTION={3} WS_SYSMENU={4} WS_POPUP={5} EX_LAYERED={6} EX_TRANSPARENT={7} EX_TOPMOST={8} EX_APPWINDOW={9} ventana={10}x{11} contenido={12}x{13} colgada={14}' -f $h, $c, $t,
      (($s -band 0xC00000) -eq 0xC00000), (($s -band 0x80000) -ne 0), (($s -band 0x80000000) -ne 0), (($e -band 0x80000) -ne 0), (($e -band 0x20) -ne 0), (($e -band 8) -ne 0), (($e -band 0x40000) -ne 0),
      ($w.r-$w.l), ($w.b-$w.t), ($k.r-$k.l), ($k.b-$k.t), [W]::IsHungAppWindow($h) | Write-Host
  }
}
function Shot($name) {
  Add-Type -AssemblyName System.Drawing, System.Windows.Forms
  $b = [Windows.Forms.SystemInformation]::VirtualScreen
  $bmp = New-Object Drawing.Bitmap $b.Width, $b.Height
  $g = [Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($b.Location, [Drawing.Point]::Empty, $b.Size)
  $bmp.Save((Join-Path $Out $name), [Drawing.Imaging.ImageFormat]::Png)
  Write-Host "captura $name $($b.Width)x$($b.Height)"
  return $bmp
}
# cuántas de 400 muestras de la zona de arriba a la izquierda (lejos de Capri) cambiaron: 0 = la ventana es transparente de verdad
function Diff($a, $b) {
  $n = 0
  for ($x = 10; $x -lt 400; $x += 20) { for ($y = 10; $y -lt 400; $y += 20) {
    $p = $a.GetPixel($x, $y); $q = $b.GetPixel($x, $y)
    if ([Math]::Abs($p.R-$q.R) + [Math]::Abs($p.G-$q.G) + [Math]::Abs($p.B-$q.B) -gt 12) { $n++ } } }
  return $n
}
$logf = Join-Path $env:APPDATA 'Capri\capri.log'
function Lines($pat) { if (Test-Path $logf) { Get-Content $logf -Encoding UTF8 | Where-Object { $_ -match $pat } | Select-Object -Last 25 | ForEach-Object { Write-Host "  log: $_" } } }
Write-Host "Windows: $([Environment]::OSVersion.VersionString)"
$antes = Shot 'antes.png'
function Pasada($forzar) {
  $tag = if ($forzar) { 'FORZANDO el marco' } else { 'estado normal' }
  Write-Host "################ $tag ################"
  Remove-Item (Join-Path $env:APPDATA 'Capri') -Recurse -Force -ErrorAction SilentlyContinue   # como recién instalada
  if ($forzar) { $env:CAPRI_SONDA_MARCO = '1' } else { Remove-Item Env:CAPRI_SONDA_MARCO -ErrorAction SilentlyContinue }
  $p = Start-Process -FilePath $Exe -PassThru
  Start-Sleep -Seconds 30
  $s1 = Shot "primera-vez-$forzar.png"
  Dump $p.Id 'a los 30 s de abrir por primera vez'
  Write-Host "zona libre: $(Diff $antes $s1) de 400 muestras cambiaron respecto al escritorio sin Capri (0 = transparente)"
  $pt = New-Object W+POINT; $pt.x = 300; $pt.y = 300
  $hit = [W]::WindowFromPoint($pt); $hp = 0; [void][W]::GetWindowThreadProcessId($hit, [ref]$hp)
  Write-Host "WindowFromPoint(300,300) es de Capri: $($hp -eq $p.Id)  (False = los clics la atraviesan)"
  # ocultar y mostrar su ventana de arriba (la grande, con EX_LAYERED)
  foreach ($h in [W]::Of($p.Id)) { $e = [W]::GetWindowLong($h, -20); if (($e -band 0x80000) -ne 0 -and ($e -band 8) -ne 0 -and [W]::IsWindowVisible($h)) { $ov = $h } }
  if ($ov) { [void][W]::ShowWindow($ov, 0); Start-Sleep -Seconds 4; [void][W]::ShowWindow($ov, 4); Write-Host 'ocultada 4 s y vuelta a mostrar' }
  Start-Sleep -Seconds 60
  Dump $p.Id 'a los 100 s'
  $s2 = Shot "despues-$forzar.png"
  Write-Host "zona libre: $(Diff $antes $s2) de 400 muestras cambiaron"
  $pt2 = New-Object W+POINT; $pt2.x = 300; $pt2.y = 300; $hit = [W]::WindowFromPoint($pt2); $hp = 0; [void][W]::GetWindowThreadProcessId($hit, [ref]$hp)
  Write-Host "WindowFromPoint(300,300) es de Capri: $($hp -eq $p.Id)"
  Write-Host '--- registro (solo líneas de ventana) ---'
  Lines 'marco|colgada|creando su ventana|hilo principal|su página'
  Stop-Process -Id $p.Id -Force
  Start-Sleep -Seconds 5
}
Pasada $false
Pasada $true
