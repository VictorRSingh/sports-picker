$ErrorActionPreference='Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
$logDir=Join-Path $PSScriptRoot 'local-workflow'
New-Item -ItemType Directory -Force $logDir | Out-Null
$node='C:\Program Files\nodejs\node.exe'
try {
 $out=& $node (Join-Path $PSScriptRoot 'daily-cli.mjs') 2>&1
 $code=$LASTEXITCODE
 $msg=($out | Out-String).Trim()
 $record=@{at=(Get-Date).ToUniversalTime().ToString('o');exit=$code;message=$msg}|ConvertTo-Json -Compress
 Add-Content -LiteralPath (Join-Path $logDir 'task.log') -Value $record -Encoding UTF8
 exit $code
}catch{
 Add-Content -LiteralPath (Join-Path $logDir 'task.log') -Value (@{at=(Get-Date).ToUniversalTime().ToString('o');exit=1;message=$_.Exception.Message}|ConvertTo-Json -Compress) -Encoding UTF8
 exit 1
}
