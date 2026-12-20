param(
  [Parameter(ValueFromRemainingArguments = $true)]
  [string[]] $Files
)

$pfx = $env:WINDOWS_CERTIFICATE_PATH
if (-not $pfx -or -not (Test-Path -LiteralPath $pfx)) {
  # No code-signing certificate configured: leave the artifact unsigned.
  exit 0
}

$signtool = Get-ChildItem "${env:ProgramFiles(x86)}\Windows Kits\10\bin" -Recurse -Filter 'signtool.exe' -ErrorAction SilentlyContinue |
  Where-Object { $_.FullName -match '\\x64\\' } |
  Sort-Object FullName -Descending |
  Select-Object -First 1

if (-not $signtool) {
  Write-Error 'signtool.exe not found'
  exit 1
}

$timestamp = if ($env:WINDOWS_TIMESTAMP_URL) { $env:WINDOWS_TIMESTAMP_URL } else { 'http://timestamp.digicert.com' }

foreach ($file in $Files) {
  if (-not $file) { continue }
  & $signtool.FullName sign /fd sha256 /f $pfx /p $env:WINDOWS_CERTIFICATE_PASSWORD /tr $timestamp /td sha256 $file
  if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
  }
}
