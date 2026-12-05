param([string]$Python = 'python', [switch]$Transcription, [string]$DownloadModelTo)
$ErrorActionPreference = 'Stop'
$Python = $Python.Trim().Trim('"').Trim("'")
$taskRoot = if (Test-Path -LiteralPath (Join-Path $PSScriptRoot 'worker')) { $PSScriptRoot } else { Split-Path $PSScriptRoot -Parent }
$taskVenv = Join-Path $taskRoot '.venv'
$taskPython = Join-Path $taskVenv 'Scripts\python.exe'
if (-not (Test-Path -LiteralPath $taskPython)) {
  & $Python -m venv $taskVenv
  if ($LASTEXITCODE -ne 0) { throw 'Python virtual environment creation failed' }
}
& $taskPython -m pip --version
if ($LASTEXITCODE -ne 0) {
  & $taskPython -m ensurepip --upgrade --default-pip
  if ($LASTEXITCODE -ne 0) { throw 'Worker pip setup failed; rerun setup.ps1 after resolving Python permissions' }
}
& $taskPython -m pip install -r (Join-Path $taskRoot 'worker\requirements.txt')
if ($LASTEXITCODE -ne 0) { throw 'Core dependency installation failed' }
if ($Transcription -or $DownloadModelTo) {
  & $taskPython -m pip install -r (Join-Path $taskRoot 'worker\requirements-transcription.txt')
  if ($LASTEXITCODE -ne 0) { throw 'Transcription dependency installation failed' }
}
if ($DownloadModelTo) {
  & $taskPython -c 'import sys; from faster_whisper.utils import download_model; download_model("small", output_dir=sys.argv[1])' $DownloadModelTo
  if ($LASTEXITCODE -ne 0) { throw 'Explicit model download failed' }
}
Write-Output "Configure Artifact Import Python executable: $taskPython"
