# SOMENTE LEITURA. Chama POST /jornadas do Flit para um intervalo curto e
# grava a resposta crua em dados-locais/flit_sonda_<data>/ (pasta ignorada
# pelo git: contem nome e CPF). Nao grava nada no CORH nem no Flit.
# As chaves sao lidas do Gerenciador de Credenciais do Windows
# ("CORH Flit:*") e nunca sao impressas.
# Manter este arquivo SOMENTE com caracteres ASCII (PowerShell 5.1).
#
# Uso:
#   powershell -ep bypass -f scripts/flit/sondar-jornadas.ps1 -Inicio 2026-11-03 -Fim 2026-11-03
# LIMITE: o Flit recusa (HTTP 500) depois de 10.000 registros numa busca
# (pagina 101). Buscar em faixas de no maximo 7 dias.
#   (opcional) -Cnpj "00.378.476/0001-60"   (padrao: Plena EA e Plena Tech)

param(
    [Parameter(Mandatory = $true)][string]$Inicio,
    [Parameter(Mandatory = $true)][string]$Fim,
    [string[]]$Cnpj = @("00.378.476/0001-60", "41.299.487/0001-32"),
    [int]$MaxPaginas = 200
)

$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class FlitCredSonda {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct CREDENTIAL {
        public uint Flags; public uint Type; public string TargetName; public string Comment;
        public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
        public uint CredentialBlobSize; public IntPtr CredentialBlob; public uint Persist;
        public uint AttributeCount; public IntPtr Attributes; public string TargetAlias; public string UserName;
    }
    [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    public static extern bool CredRead(string target, uint type, uint reservedFlag, out IntPtr credentialPtr);
    [DllImport("advapi32.dll")]
    public static extern void CredFree(IntPtr cred);
    public static string Read(string target) {
        IntPtr ptr;
        if (!CredRead(target, 1, 0, out ptr)) { throw new Exception("credencial ausente: " + target); }
        CREDENTIAL cred = (CREDENTIAL)Marshal.PtrToStructure(ptr, typeof(CREDENTIAL));
        byte[] blob = new byte[cred.CredentialBlobSize];
        Marshal.Copy(cred.CredentialBlob, blob, 0, (int)cred.CredentialBlobSize);
        CredFree(ptr);
        return System.Text.Encoding.UTF8.GetString(blob);
    }
}
"@

$headers = @{
    AccountKey  = [FlitCredSonda]::Read("CORH Flit:AccountKey")
    GlobalKey   = [FlitCredSonda]::Read("CORH Flit:GlobalKey")
    TerminalKey = [FlitCredSonda]::Read("CORH Flit:TerminalKey")
}

$raiz = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$pasta = Join-Path $raiz ("dados-locais\flit_sonda_{0}_{1}" -f $Inicio, $Fim)
New-Item -ItemType Directory -Force -Path $pasta | Out-Null

$corpo = @{ empresas = $Cnpj; data_inicial = $Inicio; data_final = $Fim } | ConvertTo-Json -Compress
$url = "https://api.flitapp.com.br/jornadas"
$pagina = 1
while ($url -and $pagina -le $MaxPaginas) {
    try {
        $resp = Invoke-WebRequest -Uri $url -Method Post -UseBasicParsing -TimeoutSec 180 `
            -Headers $headers -ContentType "application/json; charset=utf-8" `
            -Body ([Text.Encoding]::UTF8.GetBytes($corpo))
    } catch {
        $status = $null; $texto = ""
        if ($_.Exception.Response) {
            $status = [int]$_.Exception.Response.StatusCode
            $leitor = New-Object IO.StreamReader($_.Exception.Response.GetResponseStream())
            $texto = $leitor.ReadToEnd(); $leitor.Close()
        }
        Write-Host "Falha na pagina $pagina (status $status): $texto"
        exit 1
    }
    # Le os bytes como UTF-8 (o PS 5.1 pode decodificar errado o .Content)
    $ms = New-Object IO.MemoryStream
    $resp.RawContentStream.Position = 0
    $resp.RawContentStream.CopyTo($ms)
    $texto = [Text.Encoding]::UTF8.GetString($ms.ToArray())
    $arquivo = Join-Path $pasta ("pagina_{0:D3}.json" -f $pagina)
    [IO.File]::WriteAllText($arquivo, $texto, (New-Object Text.UTF8Encoding($false)))
    Write-Host ("Pagina {0}: {1} bytes" -f $pagina, $texto.Length)

    $proximo = $null
    try {
        $obj = $texto | ConvertFrom-Json
        foreach ($nomeCampo in @("next", "proximo", "next_page")) {
            if ($obj.PSObject.Properties.Name -contains $nomeCampo -and $obj.$nomeCampo) { $proximo = $obj.$nomeCampo }
        }
    } catch { }
    if ($proximo -and $proximo.StartsWith("/")) { $proximo = "https://api.flitapp.com.br" + $proximo }
    $url = $proximo
    $pagina++
}
Write-Host "Respostas gravadas em: $pasta"
