[CmdletBinding()]
param([int]$PollSeconds = 8)

$ErrorActionPreference = "Stop"
$root = Join-Path $env:LOCALAPPDATA "BabaCyberCafe\PrintAgent"
$configPath = Join-Path $root "config.json"
$tokenPath = Join-Path $root "device-token.xml"
if (-not (Test-Path $configPath) -or -not (Test-Path $tokenPath)) {
    throw "Agent is not configured. Run .\Configure-Agent.ps1 first."
}
$config = Get-Content $configPath -Raw | ConvertFrom-Json
if (-not $config.SumatraPath -or -not (Test-Path $config.SumatraPath)) {
    throw "SumatraPDF is not installed. Install it from https://www.sumatrapdfreader.org/download-free-pdf-viewer and rerun Configure-Agent.ps1."
}
$printer = Get-Printer -Name $config.PrinterName -ErrorAction SilentlyContinue
if (-not $printer) { throw "Windows printer '$($config.PrinterName)' was not found. Check Settings > Bluetooth & devices > Printers & scanners." }

$secure = Import-Clixml -Path $tokenPath
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try { $deviceToken = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) }
finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }

$endpoint = $config.ProjectUrl.TrimEnd("/") + "/functions/v1/print-agent"
$headers = @{ apikey = $config.PublishableKey; Authorization = "Bearer $deviceToken" }
$logPath = Join-Path $root "agent.log"

function Write-AgentLog([string]$Message) {
    $line = (Get-Date).ToString("s") + " " + $Message
    Add-Content -Path $logPath -Value $line -Encoding UTF8
    Write-Host $line
}
function Invoke-Agent([hashtable]$Payload) {
    $json = $Payload | ConvertTo-Json -Depth 5 -Compress
    Invoke-RestMethod -Uri $endpoint -Method Post -Headers $headers -ContentType "application/json" -Body $json -TimeoutSec 35
}

Write-AgentLog "Agent started. Printer: $($config.PrinterName). Poll interval: $PollSeconds seconds."
while ($true) {
    $pdfPath = $null
    $job = $null
    $spoolerAccepted = $false
    try {
        $response = Invoke-Agent @{ action = "claim" }
        if (-not $response.job) {
            Start-Sleep -Seconds $PollSeconds
            continue
        }

        $job = $response.job
        $downloadUri = [Uri]$job.downloadUrl
        if ($downloadUri.Scheme -ne "https" -or $downloadUri.Host -ne ([Uri]$config.ProjectUrl).Host) {
            throw "The print server returned an unexpected download host."
        }
        $pdfPath = Join-Path $env:TEMP ("baba-print-" + $job.id + ".pdf")
        Invoke-WebRequest -Uri $job.downloadUrl -OutFile $pdfPath -TimeoutSec 90
        $bytes = [System.IO.File]::ReadAllBytes($pdfPath)
        if ($bytes.Length -lt 5 -or [System.Text.Encoding]::ASCII.GetString($bytes, 0, 5) -ne "%PDF-") {
            throw "The downloaded document is not a valid PDF."
        }

        $settings = @("paper=A4", "fit", "ignore-pdf-print-settings")
        if ($job.colorMode -eq "bw") { $settings += "monochrome" } else { $settings += "color" }
        $copies = [Math]::Max(1, [Math]::Min(100, [int]$job.copies))
        if ($copies -gt 1) { $settings += ($copies.ToString() + "x") }
        $settingsValue = $settings -join ","

        Write-AgentLog "Submitting $($job.jobNumber) to $($config.PrinterName) ($copies copies, $($job.colorMode))."
        & $config.SumatraPath "-print-to" $config.PrinterName "-print-settings" $settingsValue "-silent" $pdfPath
        $exitCode = $LASTEXITCODE
        if ($exitCode -ne 0) {
            $message = "SumatraPDF returned exit code $exitCode."
            try { Invoke-Agent @{ action = "fail"; jobId = $job.id; message = $message } | Out-Null } catch {}
            Write-AgentLog "FAILED $($job.jobNumber): $message"
        } else {
            $spoolerAccepted = $true
            Invoke-Agent @{ action = "complete"; jobId = $job.id } | Out-Null
            Write-AgentLog "SUBMITTED $($job.jobNumber) to the Windows spooler. Staff must verify paper output and collection."
        }
    } catch {
        $message = $_.Exception.Message
        if ($job -and $job.id -and -not $spoolerAccepted) {
            try { Invoke-Agent @{ action = "fail"; jobId = $job.id; message = $message } | Out-Null } catch {}
        }
        Write-AgentLog "ERROR: $message"
        Start-Sleep -Seconds 5
    } finally {
        if ($pdfPath -and (Test-Path $pdfPath)) {
            Remove-Item -LiteralPath $pdfPath -Force -ErrorAction SilentlyContinue
        }
    }
    Start-Sleep -Seconds $PollSeconds
}
