param(
    [ValidateRange(1, 65535)][int]$Port = 8768,
    [string]$ListenAddress = "127.0.0.1",
    [switch]$CloudProviders,
    [switch]$SkipBuild
)
$ErrorActionPreference = "Stop"
$rootDir = $PSScriptRoot
$backendDir = Join-Path $rootDir "backend"
$frontendDir = Join-Path $rootDir "frontend"
$envDir = Join-Path $backendDir ".venv"
$pythonPath = Join-Path $envDir "Scripts\python.exe"

if (!(Test-Path -LiteralPath $pythonPath)) {
    & python -m venv $envDir
    if ($LASTEXITCODE -ne 0) { throw "Could not create the backend virtual environment." }
}
$packageSpec = if ($CloudProviders) { "$backendDir[azure,google,aws]" } else { $backendDir }
& $pythonPath -c "import importlib.util as u, sys; sys.exit(0 if u.find_spec('porter') and u.find_spec('uvicorn') else 1)"
$installed = $LASTEXITCODE -eq 0
if (!$installed -or $CloudProviders) {
    & $pythonPath -m pip install --disable-pip-version-check -e $packageSpec
    if ($LASTEXITCODE -ne 0) { throw "Backend dependency installation failed." }
}
if (!$SkipBuild -or !(Test-Path -LiteralPath (Join-Path $frontendDir "dist\index.html"))) {
    Push-Location -LiteralPath $frontendDir
    try {
        if (!(Test-Path -LiteralPath "node_modules\.bin\vite.cmd")) {
            & npm.cmd ci --no-audit --no-fund
            if ($LASTEXITCODE -ne 0) { throw "Frontend dependency installation failed." }
        }
        & npm.cmd run build
        if ($LASTEXITCODE -ne 0) { throw "Frontend build failed." }
    } finally { Pop-Location }
}
$visitHost = if ($ListenAddress -eq "0.0.0.0") { "127.0.0.1" } else { $ListenAddress }
Write-Host ("Porter is starting at http://{0}:{1}" -f $visitHost, $Port) -ForegroundColor Green
& $pythonPath -m uvicorn porter.api:app --host $ListenAddress --port $Port
exit $LASTEXITCODE
