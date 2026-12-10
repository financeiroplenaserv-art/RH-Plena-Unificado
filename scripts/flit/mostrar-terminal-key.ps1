# Mostra a TerminalKey do Flit (guardada no Gerenciador de Credenciais do
# Windows, alvo "CORH Flit:TerminalKey") em grupos de 4 caracteres, para
# DIGITAR no Bitwarden quando copiar/colar nao funciona. Depois confere o
# que foi digitado e limpa a tela.
# Manter este arquivo SOMENTE com caracteres ASCII (PowerShell 5.1).
#
# Uso: powershell -ExecutionPolicy Bypass -File scripts\flit\mostrar-terminal-key.ps1

$ErrorActionPreference = "Stop"

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class FlitCredMostrar {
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

$chave = [FlitCredMostrar]::Read("CORH Flit:TerminalKey")
if ([string]::IsNullOrEmpty($chave)) {
    Write-Host "Nao encontrei a TerminalKey no Gerenciador de Credenciais do Windows. Avise o agente."
    exit 1
}

$grupos = @()
for ($i = 0; $i -lt $chave.Length; $i += 4) {
    $grupos += $chave.Substring($i, [Math]::Min(4, $chave.Length - $i))
}

Write-Host ""
Write-Host "TerminalKey em grupos de 4 (os espacos NAO fazem parte da chave):"
Write-Host ""
Write-Host ("    " + ($grupos -join "   ")) -ForegroundColor Yellow
Write-Host ""
Write-Host ("Total: {0} caracteres. Maiusculas e minusculas fazem diferenca." -f $chave.Length)
Write-Host "Atencao a letras parecidas: 0 (zero) x O (letra), 1 (um) x l (L minusculo) x I (i maiusculo)."
Write-Host ""
Write-Host "Digite a chave no Bitwarden (tudo junto, sem espacos) e SALVE."
Write-Host ""

for ($t = 1; $t -le 3; $t++) {
    $digitada = Read-Host "Para conferir, digite aqui a mesma chave que voce salvou no Bitwarden"
    if ($digitada.Trim() -ceq $chave) {
        Write-Host "CONFERE - a chave digitada esta correta." -ForegroundColor Green
        break
    } else {
        Write-Host "Nao confere. Compare letra por letra com a linha amarela e corrija no Bitwarden tambem." -ForegroundColor Red
    }
}

Read-Host "Aperte Enter para limpar a tela"
Clear-Host
Write-Host "Tela limpa. Pode avisar o agente."
