# Gera o SimpleFi-Instalador.exe na pasta do projeto. Precisa do Inno Setup 7 (https://jrsoftware.org/isdl.php).
# Sem acentos: o PowerShell antigo leria errado.
param([string]$Inno = "$env:ProgramFiles\Inno Setup 7\ISCC.exe", [string]$Trabalho = (Join-Path $env:TEMP "simplefi-instalador"))
$ErrorActionPreference = "Stop"
$raiz = Split-Path $PSScriptRoot
$pacote = Join-Path $Trabalho "pacote"
if (-not (Test-Path $Inno)) { throw "Inno Setup nao encontrado em $Inno. Informe o caminho com -Inno." }
function Test-Saida($o) { if ($LASTEXITCODE -ne 0) { throw "Falhou: $o" } }

if (Test-Path $pacote) { Remove-Item -Recurse -Force $pacote }
foreach ($p in "server", "licencas", "node_modules\better-sqlite3\prebuilds") { New-Item -ItemType Directory -Force (Join-Path $pacote $p) | Out-Null }
Set-Location $raiz

# Tela e servidor. Fora o better-sqlite3, que tem parte nativa, tudo vira um arquivo so.
npm run build; Test-Saida "tela"
npx rolldown server/index.ts --platform node --format esm --external better-sqlite3 --file "$pacote\server\index.mjs"; Test-Saida "servidor"
Copy-Item -Recurse dist $pacote
$sqlite = "node_modules\better-sqlite3"
Copy-Item "$sqlite\package.json", "$sqlite\LICENSE" "$pacote\$sqlite"
Copy-Item -Recurse "$sqlite\lib" "$pacote\$sqlite"
Copy-Item "$sqlite\prebuilds\win32-x64.node" "$pacote\$sqlite\prebuilds"

# Node.js oficial, na mesma versao deste computador, conferido pela soma publicada no site
$v = node -v
$node = Join-Path $Trabalho "node-$v.exe"
$ProgressPreference = "SilentlyContinue"
[Net.ServicePointManager]::SecurityProtocol = "Tls12"
if (-not (Test-Path $node)) { Invoke-WebRequest -UseBasicParsing "https://nodejs.org/dist/$v/win-x64/node.exe" -OutFile $node }
$linhas = (Invoke-WebRequest -UseBasicParsing "https://nodejs.org/dist/$v/SHASUMS256.txt").Content -split "`n"
$certa = (($linhas | Where-Object { $_ -match " win-x64/node\.exe$" }) -split " ")[0]
if (-not $certa -or (Get-FileHash $node -Algorithm SHA256).Hash -ne $certa) { Remove-Item $node; throw "O Node.js baixado nao confere com a soma oficial." }
Copy-Item $node (Join-Path $pacote "node.exe")
Invoke-WebRequest -UseBasicParsing "https://raw.githubusercontent.com/nodejs/node/$v/LICENSE" -OutFile "$pacote\licencas\node.txt"

# Programa que abre o app, pelo compilador que ja vem no Windows
& "$env:SystemRoot\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /codepage:65001 "/win32icon:$PSScriptRoot\simplefi.ico" "/out:$pacote\SimpleFi.exe" /r:System.Windows.Forms.dll /r:System.Drawing.dll "$PSScriptRoot\SimpleFi.cs"; Test-Saida "programa"
Copy-Item celular.bat $pacote

$versao = node -p "require('./package.json').version"
& $Inno /Q "/DVersao=$versao" "/DPacote=$pacote" "/DSaida=$raiz" "$PSScriptRoot\SimpleFi.iss"; Test-Saida "instalador"
Write-Host "Pronto: $raiz\SimpleFi-Instalador.exe"
