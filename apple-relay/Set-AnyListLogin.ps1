# Saves your AnyList email and password as encrypted secrets on the Family Hub relay (Cloudflare).
# You type them here; they go straight to Cloudflare. A temporary file is used for a moment and deleted.
# Run:  powershell -ExecutionPolicy Bypass -File C:\Projects\family-hub\apple-relay\Set-AnyListLogin.ps1
Set-Location $PSScriptRoot
Write-Host 'Checking the Cloudflare sign-in...'
npx --yes wrangler whoami
if ($LASTEXITCODE -ne 0) { Write-Host 'Cloudflare sign-in needed: a browser window may open; click Authorize, then run this again.' -ForegroundColor Yellow; npx --yes wrangler login; exit }

$email = (Read-Host 'AnyList email').Trim()
$secure = Read-Host 'AnyList password' -AsSecureString
$pw = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
$tmp = Join-Path $env:TEMP ('al-' + [guid]::NewGuid() + '.json')
try {
  [IO.File]::WriteAllText($tmp, (@{ ANYLIST_EMAIL = $email; ANYLIST_PASSWORD = $pw } | ConvertTo-Json -Compress), (New-Object Text.UTF8Encoding $false))
  npx --yes wrangler secret bulk $tmp
  $ok = ($LASTEXITCODE -eq 0)
} finally {
  Remove-Item $tmp -Force -ErrorAction SilentlyContinue
  $pw = $null
}
if (-not $ok) { Write-Host 'Saving to Cloudflare did not work (see the message above).' -ForegroundColor Red; Read-Host 'Press Enter to close'; exit }

Write-Host ''
Write-Host 'Saved. Checking with AnyList...' -ForegroundColor Green
Start-Sleep 5
$key = (Get-Content (Join-Path $PSScriptRoot '.relay-key') -Raw).Trim()
try {
  $r = Invoke-RestMethod -Method Post -Uri 'https://family-hub-apple-relay.apple-relay.workers.dev/anylist' -Headers @{ 'x-relay-key' = $key } -ContentType 'application/json' -Body '{}'
  Write-Host ('Connected. Your AnyList lists: ' + ($r.lists -join ', ')) -ForegroundColor Green
} catch {
  Write-Host ('AnyList problem: ' + $_.ErrorDetails.Message) -ForegroundColor Red
}
Read-Host 'Press Enter to close'
