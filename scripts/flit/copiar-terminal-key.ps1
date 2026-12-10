# Copia a TerminalKey do Flit, guardada no Gerenciador de Credenciais do
# Windows (alvo "CORH Flit:TerminalKey"), para a area de transferencia.
# NAO mostra a chave na tela: so informa quantos caracteres foram copiados.
# Depois de colar no Bitwarden, a area de transferencia e limpa.
# Manter este arquivo SOMENTE com caracteres ASCII (PowerShell 5.1).
#
# Uso: powershell -ExecutionPolicy Bypass -File scripts\flit\copiar-terminal-key.ps1

$ErrorActionPreference = "Stop"

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class FlitCredLer {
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

$chave = [FlitCredLer]::Read("CORH Flit:TerminalKey")
if ([string]::IsNullOrEmpty($chave)) {
    Write-Host "Nao encontrei a TerminalKey no Gerenciador de Credenciais do Windows."
    Write-Host "Avise o agente (ela tambem foi enviada ao Supabase)."
    exit 1
}

Set-Clipboard -Value $chave
Write-Host ("TerminalKey copiada para a area de transferencia ({0} caracteres)." -f $chave.Length)
Write-Host "Agora va ao Bitwarden e cole com Ctrl+V na linha TerminalKey. Salve o item."
Read-Host "Depois de SALVAR no Bitwarden, aperte Enter (a area de transferencia sera limpa)"
Set-Clipboard -Value " "
Write-Host "Area de transferencia limpa. Pode avisar o agente."
