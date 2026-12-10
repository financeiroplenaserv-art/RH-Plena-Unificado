# Gera a TerminalKey da API do Flit (GET /autenticacao) UMA unica vez e
# guarda as tres chaves (AccountKey, GlobalKey, TerminalKey):
#   1) no Gerenciador de Credenciais do Windows (alvos "CORH Flit:...");
#   2) nos secrets do Supabase (FLIT_ACCOUNT_KEY, FLIT_GLOBAL_KEY,
#      FLIT_TERMINAL_KEY);
#   3) mostra a TerminalKey UMA vez na tela para copiar no Bitwarden.
#
# ATENCAO: o Flit so devolve a TerminalKey UMA vez. Para obter de novo e
# preciso pedir ao Flit a revogacao. Por isso o script grava a chave em
# varios lugares antes de qualquer outra coisa e, aconteca o que acontecer,
# mostra a chave na tela no final.
#
# As chaves sao digitadas/coladas na tela (nao passam pelo chat, nao ficam
# em arquivo e so a TerminalKey e exibida, uma vez).
#
# Manter este arquivo SOMENTE com caracteres ASCII (PowerShell 5.1).
#
# Uso (rodar na janela do PowerShell da propria pessoa, NAO pelo agente):
#   powershell -ExecutionPolicy Bypass -File scripts\flit\gerar-terminal-key.ps1

$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$projeto = "jmdjdogskvybsdjtmpmb"

. "$PSScriptRoot\..\lib\cred-supabase.ps1"

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public class FlitCred {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct CREDENTIAL {
        public uint Flags;
        public uint Type;
        public string TargetName;
        public string Comment;
        public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
        public uint CredentialBlobSize;
        public IntPtr CredentialBlob;
        public uint Persist;
        public uint AttributeCount;
        public IntPtr Attributes;
        public string TargetAlias;
        public string UserName;
    }

    [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    public static extern bool CredWrite(ref CREDENTIAL cred, uint flags);

    [DllImport("advapi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    public static extern bool CredRead(string target, uint type, uint reservedFlag, out IntPtr credentialPtr);

    [DllImport("advapi32.dll")]
    public static extern void CredFree(IntPtr cred);

    public static void Write(string target, string user, string secret) {
        byte[] blob = System.Text.Encoding.UTF8.GetBytes(secret);
        IntPtr p = Marshal.AllocHGlobal(blob.Length);
        try {
            Marshal.Copy(blob, 0, p, blob.Length);
            CREDENTIAL c = new CREDENTIAL();
            c.Type = 1;            // CRED_TYPE_GENERIC
            c.Persist = 2;         // CRED_PERSIST_LOCAL_MACHINE
            c.TargetName = target;
            c.UserName = user;
            c.CredentialBlob = p;
            c.CredentialBlobSize = (uint)blob.Length;
            if (!CredWrite(ref c, 0)) {
                throw new Exception("CredWrite falhou, erro " + Marshal.GetLastWin32Error());
            }
        } finally {
            Marshal.FreeHGlobal(p);
        }
    }

    public static string Read(string target) {
        IntPtr ptr;
        if (!CredRead(target, 1, 0, out ptr)) { return null; }
        CREDENTIAL cred = (CREDENTIAL)Marshal.PtrToStructure(ptr, typeof(CREDENTIAL));
        string s = null;
        if (cred.CredentialBlobSize > 0) {
            byte[] blob = new byte[cred.CredentialBlobSize];
            Marshal.Copy(cred.CredentialBlob, blob, 0, (int)cred.CredentialBlobSize);
            s = System.Text.Encoding.UTF8.GetString(blob);
        }
        CredFree(ptr);
        return s;
    }
}
"@

function Ler-Segredo([string]$rotulo) {
    $seguro = Read-Host $rotulo -AsSecureString
    $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($seguro)
    $texto = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    if ($null -eq $texto) { $texto = "" }
    return $texto.Trim()
}

Write-Host ""
Write-Host "=== Gerar a TerminalKey do Flit ==="
Write-Host "As chaves digitadas NAO aparecem na tela (isso e normal)."
Write-Host "Cole com o botao direito do mouse e aperte Enter."
Write-Host ""

$accountKey = Ler-Segredo "Cole a AccountKey (do Bitwarden)"
$globalKey  = Ler-Segredo "Cole a GlobalKey (do Bitwarden)"
if ($accountKey.Length -lt 8 -or $globalKey.Length -lt 8) {
    throw "AccountKey ou GlobalKey vazia/curta demais - nada foi feito."
}
Write-Host ("AccountKey recebida: {0} caracteres. GlobalKey recebida: {1} caracteres." -f $accountKey.Length, $globalKey.Length)

# Confere o token do Supabase ANTES de chamar o Flit: se ele faltar, paramos
# aqui, sem gastar a unica chance de obter a TerminalKey.
$tokenSupabase = Get-SupabaseCliToken

Write-Host ""
Write-Host "ATENCAO: o Flit so entrega a TerminalKey UMA vez."
$ok = Read-Host "Digite SIM (maiusculo) para pedir a TerminalKey agora"
if ($ok -cne "SIM") { Write-Host "Cancelado. Nada foi feito."; exit 0 }

# 1) Chamada unica ao Flit
$terminalKey = $null
$corpoBruto = $null
try {
    $resp = Invoke-WebRequest -Uri "https://api.flitapp.com.br/autenticacao" `
        -Method Get -UseBasicParsing -TimeoutSec 60 `
        -Headers @{ AccountKey = $accountKey; GlobalKey = $globalKey }
    $corpoBruto = $resp.Content
} catch {
    $status = $null
    if ($_.Exception.Response) { $status = [int]$_.Exception.Response.StatusCode }
    Write-Host ""
    if ($status -eq 401) {
        Write-Host "O Flit recusou (401 - conta nao autorizada). Confira se a AccountKey"
        Write-Host "e a GlobalKey foram coladas inteiras. Nenhuma TerminalKey foi gerada."
    } elseif ($status -eq 423) {
        Write-Host "O Flit respondeu 423 - integrador BLOQUEADO para nova autenticacao."
        Write-Host "Provavelmente a TerminalKey ja foi gerada antes. E preciso pedir ao"
        Write-Host "Flit a revogacao da chave. Avise o agente."
    } else {
        Write-Host "Falha ao chamar o Flit (status: $status): $($_.Exception.Message)"
        Write-Host "Avise o agente antes de tentar de novo."
    }
    exit 1
}

try {
    $terminalKey = ($corpoBruto | ConvertFrom-Json).terminal_key
} catch { $terminalKey = $null }

if ([string]::IsNullOrWhiteSpace($terminalKey)) {
    Write-Host ""
    Write-Host "O Flit respondeu, mas nao encontrei o campo terminal_key."
    Write-Host "Resposta completa (COPIE TUDO para o Bitwarden e avise o agente):"
    Write-Host $corpoBruto
    Read-Host "Depois de copiar, aperte Enter"
    exit 1
}

$falhas = @()
try {
    # 2) Gerenciador de Credenciais do Windows (local, sem rede)
    try {
        [FlitCred]::Write("CORH Flit:TerminalKey", "flit", $terminalKey)
        [FlitCred]::Write("CORH Flit:AccountKey", "flit", $accountKey)
        [FlitCred]::Write("CORH Flit:GlobalKey", "flit", $globalKey)
        if ([FlitCred]::Read("CORH Flit:TerminalKey") -ne $terminalKey) { throw "conferencia nao bateu" }
        Write-Host "OK - chaves guardadas no Gerenciador de Credenciais do Windows."
    } catch {
        $falhas += "Gerenciador de Credenciais: $($_.Exception.Message)"
    }

    # 3) Secrets do Supabase (para a futura Edge Function)
    try {
        $lista = @(
            @{ name = "FLIT_TERMINAL_KEY"; value = $terminalKey },
            @{ name = "FLIT_ACCOUNT_KEY";  value = $accountKey },
            @{ name = "FLIT_GLOBAL_KEY";   value = $globalKey }
        )
        $body = ConvertTo-Json -InputObject $lista -Compress
        Invoke-RestMethod -Uri "https://api.supabase.com/v1/projects/$projeto/secrets" `
            -Method Post -Headers @{ Authorization = "Bearer $tokenSupabase" } `
            -ContentType "application/json" -Body $body | Out-Null
        $nomes = (Invoke-RestMethod -Uri "https://api.supabase.com/v1/projects/$projeto/secrets" `
            -Method Get -Headers @{ Authorization = "Bearer $tokenSupabase" }) | ForEach-Object { $_.name }
        foreach ($n in @("FLIT_TERMINAL_KEY", "FLIT_ACCOUNT_KEY", "FLIT_GLOBAL_KEY")) {
            if ($nomes -notcontains $n) { throw "secret $n nao apareceu na lista" }
        }
        Write-Host "OK - chaves guardadas nos secrets do Supabase."
    } catch {
        $falhas += "Supabase: $($_.Exception.Message)"
    }
} finally {
    # 4) Aconteca o que acontecer, mostra a TerminalKey uma vez
    Write-Host ""
    Write-Host "================ TERMINALKEY (copie para o Bitwarden) ================"
    Write-Host $terminalKey
    Write-Host "======================================================================"
    Write-Host "Selecione o texto acima, copie (Enter ou botao direito) e cole no item"
    Write-Host "'Flit API' do Bitwarden, na linha TerminalKey. Salve o item."
    Read-Host "Depois de SALVAR no Bitwarden, aperte Enter para limpar a tela"
    Clear-Host
}

if ($falhas.Count -gt 0) {
    Write-Host "ATENCAO - algo nao foi gravado (a chave ja esta no Bitwarden):"
    $falhas | ForEach-Object { Write-Host " - $_" }
    Write-Host "Mostre estas mensagens ao agente (sem a chave)."
    exit 1
}
Write-Host "Tudo certo: TerminalKey no Bitwarden, no Windows e no Supabase."
Write-Host "Pode avisar o agente com 'feito'."
exit 0
