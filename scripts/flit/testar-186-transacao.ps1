# Executa 186 + testes em transacao SEMPRE desfeita (nada fica gravado).
# Uso: powershell scripts/flit/testar-186-transacao.ps1
# Antes: backup (ver docs/APLICAR_SYNC_FLIT.md). Arquivo em ASCII puro.

$migrationPath = Join-Path $PSScriptRoot '..\..\supabase\migrations\186_ponto_flit.sql'
$testesPath = Join-Path $PSScriptRoot 'testes\186_testes.sql'
$runnerPath = Join-Path $PSScriptRoot '..\lib\executar-arquivo-sql-management-api.ps1'

$corpo = [IO.File]::ReadAllText($migrationPath, [Text.Encoding]::UTF8)
$testes = [IO.File]::ReadAllText($testesPath, [Text.Encoding]::UTF8)
$consulta = "begin;`n" + $corpo + "`n" + $testes + "`nrollback;`n"
$temp = [IO.Path]::GetTempFileName()

try {
    [IO.File]::WriteAllText($temp, $consulta, [Text.Encoding]::UTF8)
    & $runnerPath -Arquivo $temp
    if ($null -ne $LASTEXITCODE -and $LASTEXITCODE -ne 0) {
        throw "A validacao da migration 186 falhou com codigo $LASTEXITCODE."
    }
} finally {
    Remove-Item $temp -ErrorAction SilentlyContinue
}
