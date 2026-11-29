# Installs the two Samsung add-ons Tizen Studio needs for TV apps.
# Windows asks for administrator approval (click Yes). Output goes to tv-app\addons.log.
$log = Join-Path $PSScriptRoot 'addons.log'
$pm = 'C:\tizen-studio\package-manager\package-manager-cli.exe'
$cmd = "& '$pm' install --accept-license TV-SAMSUNG-Public cert-add-on *> '$log'; & '$pm' show-pkgs *>> '$log'"
Start-Process powershell -Verb RunAs -Wait -ArgumentList '-NoProfile', '-Command', $cmd
Get-Content $log -Tail 40
