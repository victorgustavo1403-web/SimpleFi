# Liga e desliga o inicio junto com o Windows. Sem acentos: o PowerShell antigo leria errado.
param([ValidateSet("alternar", "rodar")][string]$Acao = "alternar", [string]$Pasta = [Environment]::GetFolderPath("Startup"), [int]$Porta = 3333)
$ErrorActionPreference = "Stop"
$raiz = Split-Path $PSScriptRoot
$servidor = Join-Path $raiz "server\index.ts"
$atalho = Join-Path $Pasta "SimpleFi.lnk"

if ($Acao -eq "rodar") {
  Set-Location $raiz
  New-Item -ItemType Directory -Force dados | Out-Null
  $env:PORTA = $Porta
  # O cmd so junta as mensagens no registro; tudo roda na janela escondida deste script
  cmd /c "node --import tsx `"$servidor`" > dados\simplefi.log 2>&1"
  exit $LASTEXITCODE
}

if (Test-Path $atalho) {
  Remove-Item $atalho
  Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" |
    Where-Object { $_.CommandLine -and $_.CommandLine.Contains($servidor) } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
  Write-Host "Desativado. O SimpleFi nao abre mais junto com o Windows."
  exit 0
}

$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node -or [int]((& node -p "process.versions.node") -split "\.")[0] -lt 22) {
  Write-Host "Instale o Node.js 22 ou mais novo em https://nodejs.org e tente de novo."; exit 1
}
if (-not (Test-Path (Join-Path $raiz "dist\index.html"))) { Write-Host "Use o iniciar.bat uma vez antes."; exit 1 }

$a = (New-Object -ComObject WScript.Shell).CreateShortcut($atalho)
$a.TargetPath = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
$a.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$PSCommandPath`" rodar -Porta $Porta"
$a.WorkingDirectory = $raiz
$a.WindowStyle = 7
$a.Save()
Start-Process $atalho
Write-Host "Ativado. O SimpleFi abre sozinho, sem janela, em http://localhost:$Porta"
