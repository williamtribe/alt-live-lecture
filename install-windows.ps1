$ErrorActionPreference = "Stop"

$RepoUrl = $env:ALT_LECTURE_REPO_URL
if (-not $RepoUrl) { $RepoUrl = "https://github.com/williamtribe/alt-live-lecture.git" }

$InstallDir = $env:ALT_LECTURE_INSTALL_DIR
if (-not $InstallDir) { $InstallDir = Join-Path $env:LOCALAPPDATA "alt-live-lecture-src" }

$BinDir = Join-Path $HOME ".local\bin"
$WhisperBinDir = Join-Path $HOME ".local\share\whisper-cpp\bin"
$ModelDir = Join-Path $HOME ".local\share\whisper-cpp\models"
$ModelFile = Join-Path $ModelDir "ggml-large-v3-turbo.bin"
$ModelUrl = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo.bin"
$WhisperZipUrl = "https://github.com/ggml-org/whisper.cpp/releases/download/v1.8.6/whisper-bin-x64.zip"
$OcoZipUrl = "https://github.com/AidenGeunGeun/OpencodeOrchestra/releases/download/oco-v2.1.6/oco-windows-x64.zip"

function Say($Message) {
  Write-Host ""
  Write-Host "==> $Message"
}

function Has-Command($Name) {
  return $null -ne (Get-Command $Name -ErrorAction SilentlyContinue)
}

function Refresh-Path {
  $machinePath = [Environment]::GetEnvironmentVariable("Path", "Machine")
  $userPath = [Environment]::GetEnvironmentVariable("Path", "User")
  $env:Path = "$BinDir;$WhisperBinDir;$userPath;$machinePath"
}

function Add-UserPath($PathToAdd) {
  $userPath = [Environment]::GetEnvironmentVariable("Path", "User")
  $parts = @()
  if ($userPath) { $parts = $userPath -split ";" }

  if ($parts -notcontains $PathToAdd) {
    $newPath = if ($userPath) { "$userPath;$PathToAdd" } else { $PathToAdd }
    [Environment]::SetEnvironmentVariable("Path", $newPath, "User")
  }

  Refresh-Path
}

function Install-WithWinget($PackageId, $CommandName) {
  if (Has-Command $CommandName) { return }

  if (-not (Has-Command winget)) {
    throw "winget is required to auto-install $PackageId. Install $CommandName manually, then run this again."
  }

  Say "Installing $PackageId"
  winget install --id $PackageId --exact --silent --accept-package-agreements --accept-source-agreements
  Refresh-Path
}

function Download-File($Url, $OutFile) {
  Invoke-WebRequest -Uri $Url -OutFile $OutFile -UseBasicParsing
}

function Install-WhisperCpp {
  $streamExe = Join-Path $WhisperBinDir "whisper-stream.exe"
  $cliExe = Join-Path $WhisperBinDir "whisper-cli.exe"
  if ((Test-Path $streamExe) -and (Test-Path $cliExe)) {
    Say "whisper.cpp already exists"
    return
  }

  Say "Installing whisper.cpp binaries"
  New-Item -ItemType Directory -Force -Path $WhisperBinDir | Out-Null

  $tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("whispercpp-" + [System.Guid]::NewGuid())
  New-Item -ItemType Directory -Force -Path $tmp | Out-Null
  $zip = Join-Path $tmp "whisper.zip"

  Download-File $WhisperZipUrl $zip
  Expand-Archive -Path $zip -DestinationPath $tmp -Force

  $releaseDir = Join-Path $tmp "Release"
  Copy-Item -Path (Join-Path $releaseDir "*") -Destination $WhisperBinDir -Recurse -Force
  Remove-Item -Recurse -Force $tmp
}

function Install-Model {
  if (Test-Path $ModelFile) {
    Say "Whisper model already exists"
    return
  }

  Say "Downloading Whisper model"
  New-Item -ItemType Directory -Force -Path $ModelDir | Out-Null
  $tmpModel = "$ModelFile.tmp"
  Download-File $ModelUrl $tmpModel
  Move-Item -Force $tmpModel $ModelFile
}

function Install-AltLecture {
  Say "Downloading alt-live-lecture source"
  if (Test-Path (Join-Path $InstallDir ".git")) {
    git -C $InstallDir pull --ff-only
  } else {
    if (Test-Path $InstallDir) { Remove-Item -Recurse -Force $InstallDir }
    git clone $RepoUrl $InstallDir
  }

  Say "Installing alt-lecture"
  Push-Location $InstallDir
  npm install
  npm run build
  Pop-Location

  New-Item -ItemType Directory -Force -Path $BinDir | Out-Null
  $cmdFile = Join-Path $BinDir "alt-lecture.cmd"
  $cliPath = Join-Path $InstallDir "dist\cli.js"
  Set-Content -Path $cmdFile -Encoding ASCII -Value "@echo off`r`nnode `"$cliPath`" %*`r`n"
}

function Install-Oco {
  $ocoExe = Join-Path $BinDir "oco.exe"
  if (Test-Path $ocoExe) {
    Say "OpenCodeOrchestra already exists"
    return
  }

  Say "Installing OpenCodeOrchestra oco-v2.1.6"
  New-Item -ItemType Directory -Force -Path $BinDir | Out-Null

  $tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("oco-" + [System.Guid]::NewGuid())
  New-Item -ItemType Directory -Force -Path $tmp | Out-Null
  $zip = Join-Path $tmp "oco.zip"

  Download-File $OcoZipUrl $zip
  Expand-Archive -Path $zip -DestinationPath $tmp -Force

  $candidate = Get-ChildItem -Path $tmp -Recurse -File -Filter "*.exe" |
    Where-Object { $_.Name -match "oco|opencode|OpenCode" } |
    Select-Object -First 1

  if (-not $candidate) {
    $candidate = Get-ChildItem -Path $tmp -Recurse -File -Filter "*.exe" | Select-Object -First 1
  }

  if (-not $candidate) {
    throw "Could not find an executable in the OpenCodeOrchestra zip."
  }

  Copy-Item -Force $candidate.FullName $ocoExe
  Remove-Item -Recurse -Force $tmp
}

Say "Checking dependencies"
Install-WithWinget "Git.Git" "git"
Install-WithWinget "OpenJS.NodeJS.LTS" "node"
Refresh-Path

Install-WhisperCpp
Install-Model
Install-AltLecture
Install-Oco
Add-UserPath $BinDir
Add-UserPath $WhisperBinDir

Say "Done"
Write-Host "Installed: $BinDir\alt-lecture.cmd"
Write-Host "Installed: $BinDir\oco.exe"
Write-Host "Open a new PowerShell window, then run: alt-lecture status"

try { & (Join-Path $BinDir "alt-lecture.cmd") status } catch { Write-Host $_ }
try { & (Join-Path $BinDir "oco.exe") --version } catch { Write-Host $_ }
