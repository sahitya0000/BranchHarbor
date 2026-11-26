[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'

$npm = Get-Command npm.cmd -ErrorAction SilentlyContinue
if (-not $npm) {
    $npm = Get-Command npm -ErrorAction Stop
}

Push-Location $PSScriptRoot
try {
    Write-Host 'Removing existing VSIX packages...'
    Get-ChildItem -LiteralPath $PSScriptRoot -Filter '*.vsix' -File -Force |
        ForEach-Object { Remove-Item -LiteralPath $_.FullName -Force }

    Write-Host 'Installing extension build dependencies...'
    & $npm.Source ci --include=dev
    if ($LASTEXITCODE -ne 0) {
        throw "Dependency installation failed (exit code $LASTEXITCODE)."
    }

    Write-Host 'Checking, testing, building, and packaging Branch Harbor...'
    & $npm.Source run package
    if ($LASTEXITCODE -ne 0) {
        throw "Extension build failed (exit code $LASTEXITCODE)."
    }

    $manifest = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'package.json') -Raw | ConvertFrom-Json
    $package = Join-Path $PSScriptRoot "$($manifest.name)-$($manifest.version).vsix"
    if (-not (Test-Path -LiteralPath $package -PathType Leaf)) {
        throw "Build completed without the expected package: $package"
    }
    Write-Host "Built extension: $package"
}
finally {
    Pop-Location
}