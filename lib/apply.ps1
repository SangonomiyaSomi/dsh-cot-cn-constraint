# dsh-cot-cn-constraint - detached helper.
# 1. Wait for the HTTP response to reach the renderer.
# 2. Ask the DSH desktop shell to quit (WM_ENDSESSION + WM_CLOSE), then wait.
# 3. Run lib/apply.mjs (validate + replace) while DSH is not running.
# 4. Relaunch DSH with its original arguments.
#
# Kept ASCII-only so Windows PowerShell 5.1 parses it the same with or without
# a BOM. Run with: powershell.exe -NoProfile -ExecutionPolicy Bypass -File apply.ps1 <handoff.json>

param(
  [Parameter(Mandatory = $true)][string]$HandoffPath
)

$ErrorActionPreference = 'Continue'
$script:utf8 = New-Object System.Text.UTF8Encoding($false)
$script:logPath = $null
$script:resultPath = $null

function Write-Log([string]$message) {
  $line = "[{0}] {1}" -f (Get-Date).ToString('yyyy-MM-dd HH:mm:ss.fff'), $message
  try {
    if ($script:logPath) {
      [System.IO.File]::AppendAllText($script:logPath, $line + "`r`n", $script:utf8)
    }
  } catch {
  }
}

function Test-Alive([int]$processId) {
  if ($processId -le 1) { return $false }
  try {
    $p = Get-Process -Id $processId -ErrorAction SilentlyContinue
    return ($null -ne $p)
  } catch {
    return $false
  }
}

function Wait-Gone([int]$processId, [int]$timeoutMs) {
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  while ($sw.ElapsedMilliseconds -lt $timeoutMs) {
    if (-not (Test-Alive $processId)) { return $true }
    Start-Sleep -Milliseconds 200
  }
  return (-not (Test-Alive $processId))
}

function Test-PortListening([int]$port) {
  if ($port -le 0) { return $false }
  try {
    $listeners = [System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners()
    foreach ($ep in $listeners) {
      if ($ep.Port -eq $port) { return $true }
    }
    return $false
  } catch {
    return $false
  }
}

function Wait-PortFree([int]$port, [int]$timeoutMs) {
  if ($port -le 0) { return $true }
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  while ($sw.ElapsedMilliseconds -lt $timeoutMs) {
    if (-not (Test-PortListening $port)) { return $true }
    Start-Sleep -Milliseconds 300
  }
  return (-not (Test-PortListening $port))
}

# Split a Windows command line close enough to CommandLineToArgvW for replaying
# the original launch arguments.
function Split-WinCommandLine([string]$line) {
  $result = New-Object System.Collections.Generic.List[string]
  $i = 0
  $n = $line.Length
  while ($i -lt $n) {
    while ($i -lt $n -and $line[$i] -eq ' ') { $i++ }
    if ($i -ge $n) { break }
    $sb = New-Object System.Text.StringBuilder
    $quoted = $false
    while ($i -lt $n) {
      $ch = $line[$i]
      if (-not $quoted -and ($ch -eq ' ' -or $ch -eq "`t")) { break }
      if ($ch -eq '"' -and $quoted -and ($i + 1 -lt $n) -and $line[$i + 1] -eq '"') {
        [void]$sb.Append('"'); $i += 2; continue
      }
      if ($ch -eq '"') { $quoted = -not $quoted; $i++; continue }
      if ($ch -eq '\' -and ($i + 1 -lt $n) -and $line[$i + 1] -eq '"') {
        [void]$sb.Append('"'); $i += 2; continue
      }
      [void]$sb.Append($ch); $i++
    }
    $result.Add($sb.ToString())
  }
  return $result.ToArray()
}

$mainPid = 0
$hostPid = 0
$exe = ''
$port = 0
$group = ''
$target = ''
$operation = 'set'
$fileLocation = ''
$filePath = ''
$category = ''
$excludeCategory = ''
$skipChanged = $false
$disableAuto = $false
$resourcesDir = ''
$dataDir = ''
$profileDir = ''
$stateDir = ''
$backupRoot = ''

try {
  $handoff = Get-Content -LiteralPath $HandoffPath -Raw -Encoding UTF8 | ConvertFrom-Json
  $script:logPath = [string]$handoff.logPath
  $script:resultPath = [string]$handoff.resultPath
  $mainPid = [int]$handoff.mainPid
  $hostPid = [int]$handoff.hostPid
  $exe = [string]$handoff.exe
  if ($null -ne $handoff.port) { $port = [int]$handoff.port }
  $group = [string]$handoff.group
  $target = [string]$handoff.target
  if ($null -ne $handoff.operation -and [string]$handoff.operation) { $operation = [string]$handoff.operation }
  if ($null -ne $handoff.fileLocation) { $fileLocation = [string]$handoff.fileLocation }
  if ($null -ne $handoff.filePath) { $filePath = [string]$handoff.filePath }
  if ($null -ne $handoff.category) { $category = [string]$handoff.category }
  if ($null -ne $handoff.excludeCategory) { $excludeCategory = [string]$handoff.excludeCategory }
  if ($handoff.skipChanged -eq $true) { $skipChanged = $true }
  if ($handoff.disableAuto -eq $true) { $disableAuto = $true }
  if ($null -ne $handoff.resourcesDir) { $resourcesDir = [string]$handoff.resourcesDir }
  if ($null -ne $handoff.dataDir) { $dataDir = [string]$handoff.dataDir }
  if ($null -ne $handoff.profileDir) { $profileDir = [string]$handoff.profileDir }
  if ($null -ne $handoff.stateDir) { $stateDir = [string]$handoff.stateDir }
  if ($null -ne $handoff.backupRoot) { $backupRoot = [string]$handoff.backupRoot }
  $delayMs = 1500
  if ($null -ne $handoff.delayMs) { $delayMs = [int]$handoff.delayMs }
} catch {
  exit 1
}

Write-Log "helper started: main=$mainPid host=$hostPid port=$port operation=$operation group=$group target=$target exe=$exe"

# The renderer needs time to receive the 202 response and show the overlay.
Start-Sleep -Milliseconds $delayMs

# Capture the original command line BEFORE the process exits.
$launchArgs = New-Object System.Collections.Generic.List[string]
try {
  $proc = Get-CimInstance Win32_Process -Filter "ProcessId = $mainPid" -ErrorAction SilentlyContinue
  if ($null -ne $proc -and $proc.CommandLine) {
    $parts = @(Split-WinCommandLine ([string]$proc.CommandLine))
    if ($parts.Count -gt 1) {
      $head = [System.IO.Path]::GetFileName($parts[0]).ToLowerInvariant()
      $exeBase = [System.IO.Path]::GetFileName($exe).ToLowerInvariant()
      if ($head -eq $exeBase) {
        for ($k = 1; $k -lt $parts.Count; $k++) { $launchArgs.Add($parts[$k]) }
      } else {
        Write-Log "launch arguments ignored: command line starts with $($parts[0])"
      }
    }
  }
} catch {
  Write-Log ("capture command line failed: " + $_.Exception.Message)
}
Write-Log ("launch arguments captured: " + $launchArgs.Count)

# --- graceful quit through WM_ENDSESSION + WM_CLOSE -------------------------
# Electron on Windows turns WM_ENDSESSION into the window event 'session-end';
# the packaged shell then runs its full teardown chain (finishQuit ->
# stopOperationReports -> backend.close() -> host shutdown). taskkill is only
# the fallback.
$csharp = @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public class DshCotCnWinMsg {
  private delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);
  [DllImport("user32.dll")] private static extern bool EnumWindows(EnumProc callback, IntPtr lParam);
  [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassNameW(IntPtr hWnd, StringBuilder text, int count);
  [DllImport("user32.dll")] private static extern bool PostMessage(IntPtr hWnd, uint msg, IntPtr wParam, IntPtr lParam);
  public static string Send(uint targetPid) {
    IntPtr found = IntPtr.Zero;
    EnumWindows(delegate(IntPtr hWnd, IntPtr lParam) {
      uint owner = 0;
      GetWindowThreadProcessId(hWnd, out owner);
      if (owner != targetPid) return true;
      StringBuilder text = new StringBuilder(128);
      GetClassNameW(hWnd, text, 128);
      if (text.ToString() == "Chrome_WidgetWin_1") { found = hWnd; return false; }
      return true;
    }, IntPtr.Zero);
    if (found == IntPtr.Zero) return "none";
    bool ended = PostMessage(found, 0x0016, (IntPtr)1, IntPtr.Zero);
    System.Threading.Thread.Sleep(300);
    bool closed = PostMessage(found, 0x0010, IntPtr.Zero, IntPtr.Zero);
    return "ended:" + (ended ? 1 : 0) + " close:" + (closed ? 1 : 0) + " hwnd:0x" + found.ToInt64().ToString("X");
  }
}
'@

$gracefulOk = $false
try {
  Add-Type -TypeDefinition $csharp
  $msg = [DshCotCnWinMsg]::Send([uint32]$mainPid)
  Write-Log "graceful window message: $msg"
  if ($msg.StartsWith('ended:1')) { $gracefulOk = $true }
} catch {
  Write-Log ("graceful window message failed: " + $_.Exception.Message)
}

$mainGone = $false
if ($gracefulOk) {
  $mainGone = Wait-Gone $mainPid 15000
  if ($mainGone) {
    Write-Log "main exited gracefully"
  } else {
    Write-Log "main still alive after 15s; falling back to taskkill"
  }
} else {
  $mainGone = -not (Test-Alive $mainPid)
}

if (-not $mainGone) {
  try { & taskkill.exe /PID $mainPid /F 2>&1 | Out-Null } catch { }
  $mainGone = Wait-Gone $mainPid 15000
  Write-Log "taskkill main: gone=$mainGone"
}

# Wait for the Host process (and its port) to go away.
$hostGone = Wait-Gone $hostPid 25000
if (-not $hostGone) {
  Write-Log "host still alive after 25s; ending it"
  try { & taskkill.exe /PID $hostPid /F 2>&1 | Out-Null } catch { }
  $hostGone = Wait-Gone $hostPid 5000
  Write-Log "taskkill host: gone=$hostGone"
}

if ($port -gt 0) {
  $portFree = Wait-PortFree $port 30000
  Write-Log "port ${port} free=$portFree"
  if (-not $portFree -and $exe) {
    Write-Log "port still held; sweeping processes of $exe"
    try {
      Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Path -ieq $exe } | ForEach-Object {
        try { & taskkill.exe /PID $_.Id /F 2>&1 | Out-Null } catch { }
      }
    } catch { }
    $portFree = Wait-PortFree $port 8000
    Write-Log "port ${port} free after sweep=$portFree"
  }
}

Start-Sleep -Milliseconds 600

# --- run lib/apply.mjs -------------------------------------------------------
$applyOut = @()
$exitCode = 1
$applyScript = [string]$handoff.applyScript
$applyArgs = @($applyScript)
# Use the paths resolved by the scheduling Host; older handoffs without these fields keep the default behavior.
if ($resourcesDir) { $applyArgs += @('--resources', $resourcesDir) }
if ($dataDir) { $applyArgs += @('--data', $dataDir) }
if ($profileDir) { $applyArgs += @('--profile', $profileDir) }
if ($stateDir) { $applyArgs += @('--state-dir', $stateDir) }
if ($backupRoot) { $applyArgs += @('--backup-root', $backupRoot) }
if ($operation -eq 'set-one') {
  $applyArgs += @('--mode', 'set-one', '--target', $target, '--location', $fileLocation, '--path', $filePath, '--json')
} elseif ($operation -eq 'batch') {
  $applyArgs += @('--mode', 'batch', '--plan-file', $HandoffPath, '--json')
} elseif ($operation -eq 'auto-apply') {
  $applyArgs += @('--mode', 'auto-apply', '--json')
} elseif ($operation -eq 'auto-restore') {
  $applyArgs += @('--mode', 'auto-restore', '--json')
} else {
  $applyArgs += @('--mode', 'set', '--group', $group, '--target', $target, '--json')
  if ($skipChanged) { $applyArgs += '--skip-changed' }
  if ($disableAuto) { $applyArgs += '--disable-auto' }
  if ($category) { $applyArgs += @('--category', $category) }
  if ($excludeCategory) { $applyArgs += @('--exclude-category', $excludeCategory) }
}
try {
  $node = $null
  $nodeCmd = Get-Command node.exe -ErrorAction SilentlyContinue
  if ($null -ne $nodeCmd) { $node = $nodeCmd.Source }
  if (-not $node -and (Test-Path -LiteralPath 'C:\Program Files\nodejs\node.exe')) {
    $node = 'C:\Program Files\nodejs\node.exe'
  }
  if ($node) {
    Write-Log "running apply.mjs operation=$operation with $node"
    $applyOut = & $node @applyArgs 2>&1
    $exitCode = $LASTEXITCODE
  } else {
    $env:ELECTRON_RUN_AS_NODE = '1'
    Write-Log "running apply.mjs operation=$operation with Electron node mode: $exe"
    $applyOut = & $exe @applyArgs 2>&1
    $exitCode = $LASTEXITCODE
    Remove-Item -Path Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
  }
} catch {
  $applyOut = @($_.Exception.Message)
  $exitCode = 1
}
$applyText = ''
if ($applyOut.Count -gt 0) { $applyText = (($applyOut | ForEach-Object { "$_" }) -join "`n").Trim() }
Write-Log "apply.mjs exit=$exitCode output=$applyText"

$resultObj = [ordered]@{
  at = (Get-Date).ToString('o')
  operation = $operation
  group = $group
  target = $target
  exitCode = $exitCode
  output = $applyText
  relaunched = $false
  relaunchError = ''
}

# --- relaunch DSH ------------------------------------------------------------
$doRelaunch = $true
if ($null -ne $handoff.relaunch) { $doRelaunch = [bool]$handoff.relaunch }
if ($doRelaunch) {
  Start-Sleep -Milliseconds 700
  if ($exe -and (Test-Path -LiteralPath $exe -PathType Leaf)) {
    for ($k = 0; $k -lt $launchArgs.Count; $k++) {
      Write-Log ("  arg[{0}] = {1}" -f $k, $launchArgs[$k])
    }
    $quotedParts = @()
    foreach ($a in $launchArgs) {
      if ($a -match '[\s"]') {
        $quotedParts += ('"' + ($a -replace '"', '\"') + '"')
      } else {
        $quotedParts += $a
      }
    }
    $argString = ($quotedParts -join ' ')
    # Inherited variables from the old host must not leak into the new app.
    foreach ($k in @('ELECTRON_RUN_AS_NODE', 'DSH_DESKTOP_NODE_EXECUTABLE', 'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'NO_PROXY', 'NODE_USE_ENV_PROXY')) {
      Remove-Item -Path ("Env:" + $k) -ErrorAction SilentlyContinue
    }
    try {
      $wd = [System.IO.Path]::GetDirectoryName($exe)
      if ($argString -ne '') {
        Start-Process -FilePath $exe -ArgumentList $argString -WorkingDirectory $wd | Out-Null
      } else {
        Start-Process -FilePath $exe -WorkingDirectory $wd | Out-Null
      }
      $resultObj.relaunched = $true
      Write-Log "relaunched: $exe [$argString]"
    } catch {
      $resultObj.relaunchError = $_.Exception.Message
      Write-Log ("relaunch failed: " + $_.Exception.Message)
    }
  } else {
    $resultObj.relaunchError = "executable not found: $exe"
    Write-Log $resultObj.relaunchError
  }
}

try {
  if ($script:resultPath) {
    $json = $resultObj | ConvertTo-Json -Depth 6
    [System.IO.File]::WriteAllText($script:resultPath, $json, $script:utf8)
  }
} catch {
  Write-Log ("write result failed: " + $_.Exception.Message)
}
Write-Log "helper done exitCode=$exitCode relaunched=$($resultObj.relaunched) relaunchError=$($resultObj.relaunchError)"
exit 0
