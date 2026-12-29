[CmdletBinding()]
param(
    [string]$ProjectUrl,
    [string]$PublishableKey,
    [string]$DeviceToken,
    [string]$PrinterName = "Brother DCP-T226"
)

$ErrorActionPreference = "Stop"
$root = Join-Path $env:LOCALAPPDATA "BabaCyberCafe\PrintAgent"
New-Item -ItemType Directory -Path $root -Force | Out-Null

if (-not $ProjectUrl) { $ProjectUrl = Read-Host "Supabase project URL (https://<project-ref>.supabase.co)" }
if (-not $PublishableKey) { $PublishableKey = Read-Host "Supabase public anon/publishable key" }
if (-not $DeviceToken) { $DeviceToken = Read-Host "One-time print-agent device token" }

$ProjectUrl = $ProjectUrl.Trim().TrimEnd("/")
$uri = [Uri]$ProjectUrl
if ($uri.Scheme -ne "https" -or -not $uri.Host.EndsWith(".supabase.co")) { throw "Use your HTTPS Supabase project URL." }
if ($PublishableKey.Length -lt 20) { throw "The public project key looks incomplete." }
if ($DeviceToken -notmatch "^[a-f0-9]{64}$") { throw "The device token must be the 64-character token generated in the owner portal." }

$secureToken = ConvertTo-SecureString $DeviceToken -AsPlainText -Force
$secureToken | Export-Clixml -Path (Join-Path $root "device-token.xml")
$config = @{
    ProjectUrl = $ProjectUrl
    PublishableKey = $PublishableKey
    PrinterName = $PrinterName
    SumatraPath = @(
        (Join-Path $env:LOCALAPPDATA "SumatraPDF\SumatraPDF.exe"),
        (Join-Path $env:ProgramFiles "SumatraPDF\SumatraPDF.exe"),
        (Join-Path ([Environment]::GetFolderPath("ProgramFilesX86")) "SumatraPDF\SumatraPDF.exe")
    ) | Where-Object { Test-Path $_ } | Select-Object -First 1
}
$config | ConvertTo-Json | Set-Content -Path (Join-Path $root "config.json") -Encoding UTF8
Write-Host "BABA'S CYBER CAFE print agent configured for $PrinterName." -ForegroundColor Green
Write-Host "Configuration folder: $root"
Write-Host "The device token is encrypted for this Windows user using DPAPI."
Write-Host "Run .\Start-Agent.ps1 from this folder to start the print worker."
