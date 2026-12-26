# ChronoPlan V6: launch the loopback-only durable worker and optional tunnel.
# Run on Windows as a normal user, never as Administrator. No database secrets
# or commands for firewall/port forwarding are required.
param([switch]$Configure)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Unseal([Security.SecureString]$Secret) {
    return [System.Net.NetworkCredential]::new('', $Secret).Password
}

function Check-Callback([string]$Url, [string]$Key) {
    $target = $null
    if (-not [uri]::TryCreate($Url, [UriKind]::Absolute, [ref]$target) -or
        $target.Scheme -ne 'https' -or $target.Host -notmatch '^[a-z0-9-]+\.supabase\.co$' -or
        -not $target.IsDefaultPort -or $target.UserInfo -or $target.Query -or $target.Fragment -or
        $target.AbsolutePath -ne '/functions/v1/scheduler-proxy') {
        throw 'Enter the HTTPS scheduler-proxy callback URL for your Supabase project.'
    }
    if ($Key -match '^sb_publishable_.{11,}$') { return }
    # Legacy anon JWT: reject all other key types (especially service_role).
    try {
        $parts = $Key.Split('.')
        if ($parts.Length -ne 3) { throw 'Invalid callback key' }
        $encoded = $parts[1].Replace('-', '+').Replace('_', '/')
        while ($encoded.Length % 4) { $encoded += '=' }
        $json = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($encoded)) | ConvertFrom-Json
        if ($json.role -ne 'anon') { throw 'Invalid callback key' }
        $ref = $json.PSObject.Properties['ref']
        if ($ref -and $ref.Value -and $ref.Value -ne $target.Host.Split('.')[0]) { throw 'Invalid callback key' }
    } catch { throw 'Use only this project''s public anon or publishable callback key, never a service-role key.' }
}

function Read-Configuration {
    Write-Host 'Use the existing server-to-server scheduler token configured in Supabase Edge secrets.'
    $url = (Read-Host 'Supabase callback HTTPS URL ending /functions/v1/scheduler-proxy').Trim()
    $public = Read-Host 'Public anon/publishable callback key' -AsSecureString
    $private = Read-Host 'Existing private scheduler internal token' -AsSecureString
    $mode = (Read-Host 'Tunnel mode: quick (temporary test), named (existing locally managed tunnel), external (already running); default quick').Trim().ToLowerInvariant()
    if (-not $mode) { $mode = 'quick' }
    $name = ''
    if ($mode -eq 'named') { $name = (Read-Host 'Existing locally-managed tunnel name or UUID').Trim() }
    $value = [PSCustomObject]@{
        version = 1; callbackUrl = $url; publicKey = $public; token = $private;
        tunnelMode = $mode; tunnelName = $name
    }
    Check-Configuration $value
    return $value
}

function Check-Configuration($Cfg) {
    if ($Cfg.version -ne 1) { throw 'Unknown configuration version. Run the launcher with -Configure.' }
    Check-Callback $Cfg.callbackUrl (Unseal $Cfg.publicKey)
    if ((Unseal $Cfg.token).Length -lt 32) { throw 'Scheduler token must be at least 32 characters and match the Edge gateway.' }
    if ($Cfg.tunnelMode -notin @('quick','named','external')) { throw 'Choose quick, named or external tunnel mode.' }
    if ($Cfg.tunnelMode -eq 'named' -and $Cfg.tunnelName -notmatch '^[A-Za-z0-9_-]{1,100}$') { throw 'Enter a valid existing tunnel name or UUID.' }
}

$worker = $null
$tunnel = $null
try {
    Set-Location $PSScriptRoot
    $settingsDir = Join-Path $env:LOCALAPPDATA 'ChronoPlan\Scheduler'
    $settingsFile = Join-Path $settingsDir 'launcher.xml'
    $cfg = $null
    if (-not $Configure -and (Test-Path -LiteralPath $settingsFile)) {
        try {
            $cfg = Import-Clixml -LiteralPath $settingsFile
            Check-Configuration $cfg
            Write-Host 'Loaded this Windows account''s encrypted scheduler configuration.'
        } catch {
            Write-Host 'Saved configuration could not be opened. Re-enter settings using this Windows account.'
            $cfg = $null
        }
    }
    if (-not $cfg) {
        $cfg = Read-Configuration
        if ((Read-Host 'Remember configuration encrypted for this Windows account? [y/N]') -match '^y(es)?$') {
            # On Windows, Export-Clixml protects SecureString values with DPAPI.
            # The configuration is intentionally outside the checkout.
            New-Item -ItemType Directory -Path $settingsDir -Force | Out-Null
            $cfg | Export-Clixml -LiteralPath $settingsFile
        }
    }
    Check-Configuration $cfg
    if ($cfg.tunnelMode -ne 'external' -and -not (Get-Command cloudflared.exe -ErrorAction SilentlyContinue)) {
        throw 'Install cloudflared for Windows and reopen this window; alternatively use an already running named tunnel in external mode.'
    }
    $python = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
    if (-not (Test-Path -LiteralPath $python)) {
        & py -3.12 -m venv .venv
        if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $python)) { throw 'Install 64-bit Python 3.12 with the Python launcher, then try again.' }
    }
    $hash = (Get-FileHash -LiteralPath (Join-Path $PSScriptRoot 'requirements.txt') -Algorithm SHA256).Hash
    $stamp = Join-Path $PSScriptRoot '.venv\requirements.sha256'
    if (-not (Test-Path -LiteralPath $stamp) -or (Get-Content -LiteralPath $stamp -Raw).Trim() -ne $hash) {
        & $python -m pip install -r requirements.txt
        if ($LASTEXITCODE -ne 0) { throw 'Could not install scheduler dependencies.' }
        Set-Content -LiteralPath $stamp -Value $hash -Encoding ASCII
    }

    # Do not accidentally tunnel another process already listening on this port.
    $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 8080)
    try { $listener.Start() } catch { throw 'Port 8080 is already occupied or unavailable. Stop only your previous scheduler, then retry.' } finally { $listener.Stop() }

    $env:SCHEDULER_MODE = 'durable'
    $env:SCHEDULER_WORKERS = '1'
    $env:SCHEDULER_MAX_QUEUE = '4'
    $env:SCHEDULER_MAX_TIME_SECONDS = '30'
    $env:SCHEDULER_MAX_PAYLOAD_BYTES = '1000000'
    $env:SCHEDULER_MAX_OCCURRENCES = '3000'
    $env:SCHEDULER_MAX_CHOICES = '18000'
    $env:SCHEDULER_CALLBACK_URL = $cfg.callbackUrl
    $env:SCHEDULER_CALLBACK_API_KEY = Unseal $cfg.publicKey
    $env:SCHEDULER_INTERNAL_TOKEN = Unseal $cfg.token
    try {
        $worker = Start-Process -FilePath $python -NoNewWindow -PassThru -ArgumentList @('-m','uvicorn','app.main:app','--host','127.0.0.1','--port','8080','--workers','1','--no-access-log')
    } finally {
        # The worker inherits these values; cloudflared does not need them.
        Remove-Item Env:SCHEDULER_INTERNAL_TOKEN,Env:SCHEDULER_CALLBACK_API_KEY -ErrorAction SilentlyContinue
    }
    $ready = $false
    for ($i = 0; $i -lt 30; $i++) {
        if ($worker.HasExited) { throw 'Scheduler exited. Check the terminal output or whether port 8080 is already occupied.' }
        try {
            $health = Invoke-RestMethod -Uri 'http://127.0.0.1:8080/health' -Method Get -TimeoutSec 2
            if ($health.status -eq 'ok' -and $health.engine -eq 'OR-Tools CP-SAT' -and $health.mode -eq 'durable' -and $health.durableConfigured -eq $true) { $ready = $true; break }
        } catch { }
        Start-Sleep -Seconds 1
    }
    if (-not $ready) { throw 'Worker did not become durably configured. Check the entered callback and token; do not share secrets.' }
    Write-Host 'Local durable scheduler ready at http://127.0.0.1:8080/health.'
    if ($cfg.tunnelMode -eq 'quick') {
        Write-Host 'Temporary testing tunnel: use the printed HTTPS hostname in the server-managed fallback configuration.'
        $tunnel = Start-Process cloudflared.exe -NoNewWindow -PassThru -ArgumentList @('tunnel','--url','http://127.0.0.1:8080')
    } elseif ($cfg.tunnelMode -eq 'named') {
        $tunnel = Start-Process cloudflared.exe -NoNewWindow -PassThru -ArgumentList @('tunnel','run',$cfg.tunnelName)
    } else { Write-Host 'Using your separately configured tunnel. Verify its HTTPS health endpoint yourself.' }
    Write-Host 'Check the Scheduler connection section in ChronoPlan Settings and run a fictional draft test. Readiness is not a completed job.'
    Write-Host 'Keep this PC awake, connected, and this window open until all jobs finish. Press Ctrl+C to stop.'
    while (-not $worker.HasExited -and ($null -eq $tunnel -or -not $tunnel.HasExited)) { Start-Sleep -Seconds 1 }
    throw 'Worker or tunnel stopped. Check the terminal and gateway status; restart when ready.'
} catch {
    # Never print exceptions including credentials or raw config values.
    Write-Host ('Launcher stopped: ' + $_.Exception.Message) -ForegroundColor Yellow
    exit 1
} finally {
    # Stop only children started by this launcher (never unrelated processes).
    foreach ($process in @($tunnel,$worker)) {
        if ($null -ne $process -and -not $process.HasExited) { Stop-Process -Id $process.Id -ErrorAction SilentlyContinue }
    }
    Remove-Item Env:SCHEDULER_INTERNAL_TOKEN,Env:SCHEDULER_CALLBACK_API_KEY -ErrorAction SilentlyContinue
}
