import { supabase } from '@/lib/supabase'
import type { ModoSyncFlit } from '@/types/pontoFlit'

// Busca o período aberto inteiro em faixas de 7 dias; pode passar de 1 minuto.
const REQUEST_TIMEOUT_MS = 180_000

export interface ResultadoSyncFlit {
  ok: boolean
  modo: ModoSyncFlit
  registros?: number
  gravados?: number
  mudariam?: number
  fila_novos?: number
  total_avisos?: number
  [chave: string]: unknown
}

/**
 * Dispara o sync do Flit fora do horário do cron (botão "Atualizar agora" da
 * tela Ponto do Flit). A Edge Function `sync-flit` só aceita usuário logado
 * com perfil admin/adm; o sync é idempotente. Mesmo padrão de performancelabApi.
 */
export async function sincronizarFlit(): Promise<ResultadoSyncFlit> {
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
  if (!supabaseUrl) throw new Error('VITE_SUPABASE_URL não configurada')

  const { data, error } = await supabase.auth.getSession()
  if (error || !data.session) throw new Error('Usuário não autenticado')

  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

  try {
    const response = await fetch(`${supabaseUrl}/functions/v1/sync-flit`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${data.session.access_token}`,
        'Content-Type': 'application/json',
      },
      body: '{}',
      signal: controller.signal,
    })
    if (!response.ok) {
      const corpo = (await response.json().catch(() => ({}))) as { error?: string }
      throw new Error(corpo.error || 'Erro ao sincronizar com o Flit')
    }
    return (await response.json()) as ResultadoSyncFlit
  } finally {
    clearTimeout(timeoutId)
  }
}
