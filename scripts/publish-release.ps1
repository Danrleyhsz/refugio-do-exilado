# Publishes a GitHub Release with the EXEs from release/ (portable + installer).
# Usage: .\scripts\publish-release.ps1 -Tag v1.5.0 -NotesFile path\notes.md -Repo usuario/refugio-do-exilado
# Uses the GitHub credential already stored by Git Credential Manager (does not print the token).
param(
  [Parameter(Mandatory = $true)][string]$Tag,
  [Parameter(Mandatory = $true)][string]$NotesFile,
  [Parameter(Mandatory = $true)][string]$Repo
)
$ErrorActionPreference = 'Stop'
if ($Repo -notmatch '^[\w.-]+/[\w.-]+$') { throw "Repo invalido: '$Repo'. Use usuario/repo do Refugio do Exilado (NUNCA o repo do Guia do Exilado)." }
Set-Location (Split-Path $PSScriptRoot -Parent)

# Privacy check of the package before publishing.
# The terms live in scripts\.privacy-patterns.txt (one per line), which git ignores: they never reach the repository.
$patternsFile = Join-Path $PSScriptRoot '.privacy-patterns.txt'
if (-not (Test-Path $patternsFile)) { throw 'Crie scripts\.privacy-patterns.txt com os termos a procurar (um por linha).' }
$patterns = @(Get-Content $patternsFile -Encoding UTF8 | Where-Object { $_.Trim() }) + @('C:\Users', 'C:/Users')
$asar = [IO.File]::ReadAllBytes('release\win-unpacked\resources\app.asar')
$txt = [Text.Encoding]::UTF8.GetString($asar)
foreach ($p in $patterns) {
  if ($txt.IndexOf($p.Trim(), [StringComparison]::OrdinalIgnoreCase) -ge 0) { throw 'Dado pessoal encontrado no pacote (ver .privacy-patterns.txt).' }
}

# git credential requires LF; the PowerShell pipe sends CRLF, so it goes through a file.
$inFile = Join-Path $env:TEMP ('gde-cred-' + [guid]::NewGuid() + '.txt')
[IO.File]::WriteAllText($inFile, "protocol=https`nhost=github.com`n`n")
try { $cred = cmd /c "git credential fill < `"$inFile`"" } finally { Remove-Item $inFile -Force }
$token = ($cred | Where-Object { $_ -like 'password=*' }) -replace '^password=', ''
if (-not $token) { throw 'Sem credencial do GitHub. Faca um git push antes para logar.' }
$h = @{ Authorization = "Bearer $token"; 'User-Agent' = 'refugio-do-exilado-release'; Accept = 'application/vnd.github+json' }

$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
# Everything is checked before touching GitHub: the app updater must never see a release without its files.
if ($Tag -ne "v$version") { throw "A tag $Tag nao bate com a versao do package.json (v$version)." }
$files = @(
  @{ Path = "release\Refúgio do Exilado-$version-portatil.exe"; Name = "Refugio-do-Exilado-$version-portatil.exe" },
  @{ Path = "release\Refúgio do Exilado-$version-instalador.exe"; Name = "Refugio-do-Exilado-$version-instalador.exe" }
)
foreach ($f in $files) {
  if (-not (Test-Path -LiteralPath $f.Path)) { throw "Arquivo nao encontrado: $($f.Path)" }
}
$notes = [IO.File]::ReadAllText((Resolve-Path $NotesFile))
$body = @{ tag_name = $Tag; target_commitish = 'main'; name = "Refúgio do Exilado $Tag"; body = $notes; draft = $true; prerelease = $false } | ConvertTo-Json
$rel = Invoke-RestMethod -Method Post -Uri "https://api.github.com/repos/$Repo/releases" -Headers $h -Body ([Text.Encoding]::UTF8.GetBytes($body)) -ContentType 'application/json; charset=utf-8'

# The release stays a draft until both files are up; if an upload fails, delete the draft on GitHub and run again.
foreach ($f in $files) {
  $uri = ($rel.upload_url -replace '\{.*\}', '') + '?name=' + [Uri]::EscapeDataString($f.Name)
  # Uploads a copy: the portable EXE may be open (being tested) and locked for reading.
  $tmp = Join-Path $env:TEMP ('gde-up-' + $f.Name)
  Copy-Item -LiteralPath $f.Path -Destination $tmp -Force
  try { $null = Invoke-RestMethod -Method Post -Uri $uri -Headers $h -InFile $tmp -ContentType 'application/octet-stream' -TimeoutSec 1800 } finally { Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue }
  "enviado: $($f.Name)"
}
$publish = @{ draft = $false } | ConvertTo-Json
$rel = Invoke-RestMethod -Method Patch -Uri "https://api.github.com/repos/$Repo/releases/$($rel.id)" -Headers $h -Body $publish -ContentType 'application/json'
"release: $($rel.html_url)"
