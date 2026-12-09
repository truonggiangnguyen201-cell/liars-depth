param(
  [string]$Source = 'C:\Users\XGame Global\Downloads\Liar Depth',
  [string]$Out = "$PSScriptRoot\..\apps\client\public\art"
)
$ErrorActionPreference = 'Stop'
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
public static class Art {
  static byte[] Read(Bitmap b) {
    var d = b.LockBits(new Rectangle(0,0,b.Width,b.Height), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
    var a = new byte[d.Stride*b.Height]; Marshal.Copy(d.Scan0,a,0,a.Length); b.UnlockBits(d); return a;
  }
  static void Write(Bitmap b, byte[] a) {
    var d = b.LockBits(new Rectangle(0,0,b.Width,b.Height), ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
    Marshal.Copy(a,0,d.Scan0,a.Length); b.UnlockBits(d);
  }
  public static Bitmap Crop(string path, int x, int y, int w, int h) {
    using (var src = new Bitmap(path)) {
      var b = new Bitmap(w,h,PixelFormat.Format32bppArgb);
      using (var g = Graphics.FromImage(b)) g.DrawImage(src,new Rectangle(0,0,w,h),new Rectangle(x,y,w,h),GraphicsUnit.Pixel);
      return b;
    }
  }
  // White background to alpha. The fill starts at the border, so white fur, eyes and cards inside the outline stay opaque.
  // With glow, the fill also crosses soft teal light, and removes only its white part.
  public static void Cut(Bitmap b, bool glow, bool holes, params int[] seeds) {
    int w=b.Width,h=b.Height; var a=Read(b); var seen=new bool[w*h]; var q=new Queue<int>();
    Action<int> push = i => { if(!seen[i]){ seen[i]=true; q.Enqueue(i);} };
    for(int x=0;x<w;x++){push(x);push((h-1)*w+x);} for(int y=0;y<h;y++){push(y*w);push(y*w+w-1);}
    for(int i=0;i+1<seeds.Length;i+=2) push(seeds[i+1]*w+seeds[i]);
    if(holes) for(int i=0;i<w*h;i++) if(a[i*4]>=249&&a[i*4+1]>=249&&a[i*4+2]>=249) push(i);
    while(q.Count>0){
      int i=q.Dequeue(),p=i*4; int bl=a[p],gr=a[p+1],re=a[p+2];
      int min=Math.Min(bl,Math.Min(gr,re));
      bool bg = glow ? (min>=228 || (re>=110 && gr>=205 && bl>=200 && gr-re>=8)) : min>=236;
      if(!bg){ seen[i]=false; a[p+3]=(byte)(a[p+3]==0?1:a[p+3]); continue; }
      int al=255-min; if(al<6) al=0;
      if(al>0){ a[p]=(byte)Math.Max(0,(bl-(255-al))*255/al); a[p+1]=(byte)Math.Max(0,(gr-(255-al))*255/al); a[p+2]=(byte)Math.Max(0,(re-(255-al))*255/al); }
      a[p+3]=(byte)al;
      int X=i%w,Y=i/w; if(X>0)push(i-1); if(X<w-1)push(i+1); if(Y>0)push(i-w); if(Y<h-1)push(i+w);
    }
    // Antialiased rim: pixels that touch the cleared area lose their white share.
    var src=(byte[])a.Clone();
    for(int pass=0;pass<2;pass++){
      src=(byte[])a.Clone();
      for(int y=1;y<h-1;y++)for(int x=1;x<w-1;x++){
        int p=(y*w+x)*4; if(src[p+3]<200) continue;
        if(src[p+3-4]>90&&src[p+3+4]>90&&src[p+3-w*4]>90&&src[p+3+w*4]>90) continue;
        int min=Math.Min(src[p],Math.Min(src[p+1],src[p+2])); if(min<90) continue;
        int al=255-(min-90)*255/165; if(al<0)al=0; if(al>255)al=255;
        for(int c=0;c<3;c++) a[p+c]=(byte)(src[p+c]*al/255);
        a[p+3]=(byte)al;
      }
    }
    Write(b,a);
  }
  public static void HardEdge(Bitmap b, int min) {
    var a=Read(b); for(int i=3;i<a.Length;i+=4) if(a[i]<min) a[i]=0; Write(b,a);
  }
  public static void KeepLargest(Bitmap b, int minArea) {
    int w=b.Width,h=b.Height; var a=Read(b); var id=new int[w*h]; var areas=new List<int>{0}; var st=new Stack<int>();
    for(int i=0;i<w*h;i++){ if(id[i]!=0||a[i*4+3]<24) continue; int n=areas.Count,c=0; st.Push(i); id[i]=n;
      while(st.Count>0){int j=st.Pop();c++;int X=j%w,Y=j/w; foreach(var k in new[]{X>0?j-1:-1,X<w-1?j+1:-1,Y>0?j-w:-1,Y<h-1?j+w:-1}) if(k>=0&&id[k]==0&&a[k*4+3]>=24){id[k]=n;st.Push(k);} }
      areas.Add(c); }
    for(int i=0;i<w*h;i++) if(areas[id[i]]<minArea) a[i*4+3]=0;
    Write(b,a);
  }
  public static Rectangle Bounds(Bitmap b) {
    var a=Read(b); int w=b.Width,h=b.Height,x0=w,y0=h,x1=-1,y1=-1;
    for(int y=0;y<h;y++)for(int x=0;x<w;x++) if(a[(y*w+x)*4+3]>16){ if(x<x0)x0=x; if(x>x1)x1=x; if(y<y0)y0=y; if(y>y1)y1=y; }
    return x1<0 ? new Rectangle(0,0,w,h) : new Rectangle(x0,y0,x1-x0+1,y1-y0+1);
  }
  public static void Ghost(Bitmap b) {
    int w=b.Width,h=b.Height; var a=Read(b); var halo=new float[w*h]; var tmp=new float[w*h]; const int R=10;
    for(int i=0;i<w*h;i++) halo[i]=a[i*4+3]/255f;
    for(int pass=0;pass<2;pass++){
      for(int y=0;y<h;y++){ float s=0; for(int x=-R;x<w;x++){ if(x+R<w) s+=halo[y*w+x+R]; if(x-R-1>=0) s-=halo[y*w+x-R-1]; if(x>=0) tmp[y*w+x]=s/(2*R+1);} }
      for(int x=0;x<w;x++){ float s=0; for(int y=-R;y<h;y++){ if(y+R<h) s+=tmp[(y+R)*w+x]; if(y-R-1>=0) s-=tmp[(y-R-1)*w+x]; if(y>=0) halo[y*w+x]=s/(2*R+1);} }
    }
    for(int i=0;i<w*h;i++){
      int p=i*4; float al=a[p+3]/255f, l=(0.3f*a[p+2]+0.59f*a[p+1]+0.11f*a[p])/255f;
      float fr=30+l*110, fg=120+l*130, fb=120+l*125, fa=al*0.78f, ga=Math.Min(1f,halo[i]*0.55f)*(1-fa);
      float outA=fa+ga; if(outA<=0){ a[p+3]=0; continue; }
      a[p+2]=(byte)Math.Min(255,(fr*fa+60*ga)/outA); a[p+1]=(byte)Math.Min(255,(fg*fa+230*ga)/outA); a[p]=(byte)Math.Min(255,(fb*fa+215*ga)/outA); a[p+3]=(byte)(outA*255);
    }
    Write(b,a);
  }
  public static Bitmap Fit(Bitmap b, Rectangle r, int tw, int th, bool bottom) {
    double k=Math.Min((double)tw/r.Width,(double)th/r.Height); int w=(int)(r.Width*k),h=(int)(r.Height*k);
    var o=new Bitmap(tw,th,PixelFormat.Format32bppArgb);
    using(var g=Graphics.FromImage(o)){ g.InterpolationMode=InterpolationMode.HighQualityBicubic; g.PixelOffsetMode=PixelOffsetMode.HighQuality;
      g.DrawImage(b,new Rectangle((tw-w)/2,bottom?th-h:(th-h)/2,w,h),r,GraphicsUnit.Pixel); }
    return o;
  }
}
'@
New-Item -ItemType Directory -Force $Out | Out-Null
$Out = (Resolve-Path $Out).Path
$jpeg = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
function Get-Art($code) { (Get-ChildItem -LiteralPath $Source -Filter "*_$code.png").FullName }
function Save-Png($bmp, $name) { $bmp.Save("$Out\$name.png"); $bmp.Dispose() }
function Save-Jpg($bmp, $name, $q) {
  $p = New-Object System.Drawing.Imaging.EncoderParameters 1
  $p.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), ([long]$q)
  $flat = New-Object System.Drawing.Bitmap $bmp.Width, $bmp.Height, ([System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
  $g = [System.Drawing.Graphics]::FromImage($flat); $g.DrawImage($bmp, 0, 0, $bmp.Width, $bmp.Height); $g.Dispose()
  $flat.Save("$Out\$name.jpg", $jpeg, $p); $flat.Dispose(); $bmp.Dispose()
}

$sheets = [ordered]@{ dredge = 'wkdhlhwkdhlhwkdh'; inka = 'vb41ylvb41ylvb41'; pops = 'jcf17ljcf17ljcf1'; shank = 'tpq1pbtpq1pbtpq1'; belle = '7tmg997tmg997tmg'; hermie = 'r23nzzr23nzzr23n' }
$rowTop = @{ dredge = 905; inka = 925; pops = 815; shank = 915; belle = 930; hermie = 845 }
$ghosts = @{ dredge = 'rtjl1ortjl1ortjl'; inka = '5a4f0k5a4f0k5a4f'; pops = 'x8q3vax8q3vax8q3'; shank = 'evf343evf343evf3'; belle = 'ywgra5ywgra5ywgr'; hermie = '6861vx6861vx6861' }
$left = @{ dredge = 0; inka = 0; pops = 0.04; shank = 0.04; belle = 0.095; hermie = 0.03 }
$step = @{ dredge = 0.25; inka = 0.25; pops = 0.23; shank = 0.23; belle = 0.212; hermie = 0.235 }
$moods = 'calm', 'wary', 'panic', 'laugh'
foreach ($c in $sheets.Keys) {
  $file = Get-Art $sheets[$c]
  $img = [System.Drawing.Image]::FromFile($file); $w = $img.Width; $h = $img.Height; $img.Dispose()
  $row = [Art]::Crop($file, 0, $rowTop[$c], $w, $h - $rowTop[$c])
  [Art]::Cut($row, ($c -eq 'dredge'), $false); [Art]::KeepLargest($row, 260)
  for ($i = 0; $i -lt 4; $i++) {
    $cell = $row.Clone((New-Object System.Drawing.Rectangle ([int]($w * ($left[$c] + $i * $step[$c]))), 0, ([int]($w * $step[$c])), $row.Height), $row.PixelFormat)
    Save-Png ([Art]::Fit($cell, [Art]::Bounds($cell), 560, 560, $true)) "char_${c}_$($moods[$i])"
    $cell.Dispose()
  }
  $row.Dispose()
  $g = [Art]::Crop((Get-Art $ghosts[$c]), 0, 0, $w, $h)
  [Art]::Cut($g, $true, $false)
  Save-Png ([Art]::Fit($g, [Art]::Bounds($g), 460, 520, $true)) "char_${c}_ghost"
  $g.Dispose()
  "character $c"
}
# Sheets added 2026-12-04 have no ghost art, so the ghost is the front pose in teal.
$extra = [ordered]@{ vesper = @('1hlf2y1hlf2y1hlf', 885, 860, 1350); knuckles = @('bb3jkxbb3jkxbb3j', 790, 760, 1328); fig = @('bkms2abkms2abkms', 790, 750, 1342); inkwell = @('hdd2qihdd2qihdd2', 790, 760, 1335)
  astra = @('lpxbjdlpxbjdlpxb', 830, 800, 1350); ledger = @('py6qkzpy6qkzpy6q', 815, 790, 1322); brick = @('shwk0jshwk0jshwk', 820, 800, 1322); book = @('usv8wfusv8wfusv8', 800, 780, 1328) }
foreach ($c in $extra.Keys) {
  $file = Get-Art $extra[$c][0]; $top = $extra[$c][1]; $w = 2816; $h = 1536
  $row = [Art]::Crop($file, 0, $top, $w, $extra[$c][3] - $top)
  [Art]::Cut($row, $false, $false); [Art]::KeepLargest($row, 1500)
  for ($i = 0; $i -lt 4; $i++) {
    $cell = $row.Clone((New-Object System.Drawing.Rectangle ([int]($w * (0.04 + $i * 0.23))), 0, ([int]($w * 0.23)), $row.Height), $row.PixelFormat)
    Save-Png ([Art]::Fit($cell, [Art]::Bounds($cell), 560, 560, $true)) "char_${c}_$($moods[$i])"
    $cell.Dispose()
  }
  $row.Dispose()
  $g = [Art]::Crop($file, [int]($w * 0.03), 0, [int]($w * 0.22), $extra[$c][2])
  [Art]::Cut($g, $false, $false); [Art]::KeepLargest($g, 1500); [Art]::Ghost($g)
  Save-Png ([Art]::Fit($g, [Art]::Bounds($g), 460, 520, $true)) "char_${c}_ghost"
  $g.Dispose()
  "character $c"
}

$b = [Art]::Crop((Get-Art 'igrix6igrix6igri'), 0, 0, 2752, 1536); Save-Jpg ([Art]::Fit($b, (New-Object System.Drawing.Rectangle 0, 0, 2752, 1536), 1920, 1072, $false)) 'table' 84; $b.Dispose()
$b = [Art]::Crop((Get-Art 'tin9ontin9ontin9'), 0, 0, 2752, 1536); Save-Jpg ([Art]::Fit($b, (New-Object System.Drawing.Rectangle 0, 0, 2752, 1536), 1920, 1072, $false)) 'bg_title' 84; $b.Dispose()
$b = [Art]::Crop((Get-Art '22v6z722v6z722v6'), 0, 0, 1536, 2752); Save-Jpg ([Art]::Fit($b, (New-Object System.Drawing.Rectangle 0, 0, 1536, 2752), 900, 1612, $false)) 'poster' 84; $b.Dispose()
$b = [Art]::Crop((Get-Art 'rk9kn1rk9kn1rk9k'), 0, 0, 1728, 2432); Save-Jpg ([Art]::Fit($b, (New-Object System.Drawing.Rectangle 232, 330, 1264, 1798), 540, 768, $false)) 'card_back' 88; $b.Dispose()

$b = [Art]::Crop((Get-Art 'kxpep1kxpep1kxpe'), 0, 0, 2752, 340); Save-Jpg ([Art]::Fit($b, (New-Object System.Drawing.Rectangle 0, 0, 2752, 340), 2200, 272, $false)) 'god_whale' 86; $b.Dispose()
$b = [Art]::Crop((Get-Art 'f3myljf3myljf3my'), 430, 240, 1940, 1000); Save-Jpg ([Art]::Fit($b, (New-Object System.Drawing.Rectangle 0, 0, 1940, 1000), 1164, 600, $false)) 'god_logo' 88; $b.Dispose()
$b = [Art]::Crop((Get-Art 'efutn1efutn1efut'), 0, 0, 2048, 2048); Save-Jpg $b 'god_bubble' 84

$x = 88, 750, 1398, 2034; $wd = 632, 612, 608, 634; $names = 'J', 'Q', 'K', 'A'
for ($i = 0; $i -lt 4; $i++) {
  $b = [Art]::Crop((Get-Art 'xceyrdxceyrdxcey'), $x[$i], 122, $wd[$i], 1190); Save-Jpg ([Art]::Fit($b, (New-Object System.Drawing.Rectangle 0, 0, $wd[$i], 1190), 540, 1035, $false)) "face_$($names[$i])" 88; $b.Dispose()
  $b = [Art]::Crop((Get-Art 'tw7l4btw7l4btw7l'), $x[$i], 120, $wd[$i], 1196); Save-Jpg ([Art]::Fit($b, (New-Object System.Drawing.Rectangle 0, 0, $wd[$i], 1196), 540, 1035, $false)) "black_$($names[$i])" 88; $b.Dispose()
}
$b = [Art]::Crop((Get-Art '94n11u94n11u94n1'), 1010, 250, 770, 1080); Save-Jpg ([Art]::Fit($b, (New-Object System.Drawing.Rectangle 0, 0, 770, 1080), 684, 960, $false)) 'joker' 88; $b.Dispose()

$icons = 'liar', 'wheel', 'gauge', 'timer', 'bubble', 'crack', 'gear', 'sound', 'emote_wary', 'emote_smug', 'emote_scared', 'emote_dead'
$file = Get-Art '6h3jty6h3jty6h3j'
for ($i = 0; $i -lt 12; $i++) {
  $cell = [Art]::Crop($file, (70 + ($i % 4) * 672), (40 + [Math]::Floor($i / 4) * 495), 660, 480)
  [Art]::Cut($cell, $false, ($icons[$i] -in 'wheel', 'timer', 'gear'))
  $size = if ($icons[$i] -eq 'wheel') { 420 } else { 192 }
  Save-Png ([Art]::Fit($cell, [Art]::Bounds($cell), $size, $size, $false)) "icon_$($icons[$i])"; $cell.Dispose()
}


$src = [Art]::Crop((Get-Art '6mj3lq6mj3lq6mj3'), 320, 280, 2200, 960); [Art]::Cut($src, $true, $false, 252, 685, 965, 220, 1346, 158); [Art]::HardEdge($src, 200)
$logo = New-Object System.Drawing.Bitmap 2020, 1180, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$g = [System.Drawing.Graphics]::FromImage($logo); $g.InterpolationMode = 'HighQualityBicubic'; $g.PixelOffsetMode = 'HighQuality'
function Put($sx, $sy, $sw, $sh, $dx, $dy, $dw, $dh) {
  $g.DrawImage($src, (New-Object System.Drawing.Rectangle $dx, $dy, $dw, $dh), (New-Object System.Drawing.Rectangle $sx, $sy, $sw, $sh), 'Pixel')
}
$ring = New-Object System.Drawing.Drawing2D.GraphicsPath; $ring.AddEllipse(805, 4, 400, 400)
$g.SetClip($ring); Put 827 424 522 522 805 4 400 400; $g.ResetClip()
Put 312 15 1573 413 215 300 1573 413
Put 32 447 428 455 10 712 428 455
Put 459 447 356 455 440 712 356 455
Put 616 19 172 406 806 712 193 455
$g.SetClip((New-Object System.Drawing.Rectangle 940, 700, 90, 297)); $g.Clear([System.Drawing.Color]::Transparent); $g.ResetClip()
Put 154 447 306 455 940 712 245 285
Put 1332 447 381 178 1165 712 381 178
Put 1422 625 291 277 1255 890 291 277
Put 1719 420 449 482 1548 685 449 482
$g.Dispose(); $src.Dispose()
Save-Png ([Art]::Fit($logo, [Art]::Bounds($logo), 1000, 640, $false)) 'logo'; $logo.Dispose()
Get-ChildItem $Out | Measure-Object Length -Sum | ForEach-Object { "$($_.Count) files, $([Math]::Round($_.Sum / 1MB, 1)) MB" }
