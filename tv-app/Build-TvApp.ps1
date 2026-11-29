<#
  Builds the Family Hub app for a Samsung TV and (optionally) installs it.

  Needs: Samsung Tizen Studio (with "TV Extensions" and "Samsung Certificate Extension")
         and a Samsung certificate profile made in Tizen Studio's Certificate Manager.
  Your private hub link goes in tv-app\hub-url.txt (one line). That file is never committed.

  Build only:            .\Build-TvApp.ps1
  Build and install:     .\Build-TvApp.ps1 -TvIp 192.168.1.50
  Use a named profile:   .\Build-TvApp.ps1 -Profile MyTV
#>
param(
  [string]$TvIp = '',
  [string]$Profile = '',
  [string]$TizenHome = ''
)
$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot

# --- Find Tizen Studio ---
$candidates = @($TizenHome, $env:TIZEN_HOME, 'C:\tizen-studio', "$env:USERPROFILE\tizen-studio") | Where-Object { $_ }
$tz = $candidates | Where-Object { Test-Path (Join-Path $_ 'tools\ide\bin\tizen.bat') } | Select-Object -First 1
if (-not $tz) { throw "Can't find Samsung Tizen Studio. Install it to C:\tizen-studio (see README, 'Samsung TV app')." }
$tizen = Join-Path $tz 'tools\ide\bin\tizen.bat'
$sdb = Join-Path $tz 'tools\sdb.exe'

# --- The private hub link ---
$urlFile = Join-Path $here 'hub-url.txt'
if (-not (Test-Path $urlFile)) { throw "Put your hub link (from showLinks) in $urlFile and run this again." }
$url = (Get-Content $urlFile -Raw).Trim()
if ($url -notmatch '^https://script\.google\.com/.+/exec\?k=[0-9a-f]{20,}$') {
  throw "hub-url.txt doesn't look like a hub link. It should look like https://script.google.com/macros/s/.../exec?k=..."
}

# --- Copy the app into a clean build folder ---
$build = Join-Path $here 'build\FamilyHub'
if (Test-Path (Join-Path $here 'build')) { Remove-Item -Recurse -Force (Join-Path $here 'build') }
New-Item -ItemType Directory -Force $build | Out-Null
'config.xml', 'tv-shim.js', 'icon.png' | ForEach-Object { Copy-Item (Join-Path $here $_) $build }
$js = 'window.HUB_URL = ' + ($url | ConvertTo-Json) + ';'
[IO.File]::WriteAllText((Join-Path $build 'hub-url.js'), $js, (New-Object Text.UTF8Encoding $false))
# The hub's own screen, drawn by the TV itself (no Google page or bar around it)
& node (Join-Path $here 'make-tv-page.js') $url (Join-Path $build 'index.html')
if ($LASTEXITCODE -ne 0) { throw 'Could not build the TV page from Index.html.' }

# --- Sign and package ---
$pkgArgs = @('package', '-t', 'wgt')
if ($Profile) { $pkgArgs += @('-s', $Profile) }
$pkgArgs += @('--', $build)
& $tizen @pkgArgs
if ($LASTEXITCODE -ne 0) { throw 'Packaging failed. Is a Samsung certificate profile set up and active in Certificate Manager?' }
$wgt = Get-ChildItem $build -Filter *.wgt | Select-Object -First 1
$out = Join-Path $here 'FamilyHub.wgt'
Copy-Item $wgt.FullName $out -Force
Write-Host "Built: $out" -ForegroundColor Green

# --- Install on the TV ---
if ($TvIp) {
  & $sdb connect $TvIp
  $target = "${TvIp}:26101"
  & $tizen install -n $out -s $target
  if ($LASTEXITCODE -ne 0) { throw "Install failed. Check the TV is in Developer Mode with this computer's IP, and that the certificate was made for this TV." }
  & $tizen run -p 'FamHubTV01.FamilyHub' -s $target
  Write-Host 'Installed and started on the TV.' -ForegroundColor Green
}

