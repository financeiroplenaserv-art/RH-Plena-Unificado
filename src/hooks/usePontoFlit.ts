import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { estruturaAusente } from '@/lib/materiais/erros'
import { lerModoFlit, statusSyncFlit, type StatusSyncFlit } from '@/lib/adicionais/pontoFlitStatus'
import type { ModoSyncFlit, PontoFlitSyncLog } from '@/types/pontoFlit'

/**
 * Nomes dos colaboradores citados nos avisos/fila (resolvidos no cliente — o
 * log e a fila não guardam nome, por minimização). Lotes de 100 ids.
 */
export async function buscarNomesColaboradores(ids: string[]): Promise<Map<string, string>> {
  const unicos = [...new Set(ids.filter(Boolean))]
  const mapa = new Map<string, string>()
  for (let i = 0; i < unicos.length; i += 100) {
    const lote = unicos.slice(i, i + 100)
    const { data, error } = await supabase.from('colaboradores').select('id, nome_completo').in('id', lote)
    if (error) throw error
    for (const c of (data ?? []) as { id: string; nome_completo: string | null }[]) {
      mapa.set(c.id, c.nome_completo ?? '—')
    }
  }
  return mapa
}

export interface EstadoPontoFlit {
  carregando: boolean
  /** true quando a migration 186 ainda não foi aplicada (42P01/PGRST205). */
  migrationPendente: boolean
  erro: string | null
  modo: ModoSyncFlit
  ultima: PontoFlitSyncLog | null
  ultimaOk: PontoFlitSyncLog | null
  status: StatusSyncFlit
  recarregar: () => Promise<void>
}

/**
 * Lê o estado do sync diário do Flit: última execução, última bem-sucedida
 * (para "Ponto do Flit até dd/mm") e o modo atual (sombra/gravar).
 * Tolera a migration 186 ainda não aplicada.
 */
export function usePontoFlit(): EstadoPontoFlit {
  const [carregando, setCarregando] = useState(true)
  const [migrationPendente, setMigrationPendente] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [modo, setModo] = useState<ModoSyncFlit>('sombra')
  const [ultima, setUltima] = useState<PontoFlitSyncLog | null>(null)
  const [ultimaOk, setUltimaOk] = useState<PontoFlitSyncLog | null>(null)

  const recarregar = useCallback(async () => {
    setCarregando(true)
    setErro(null)
    try {
      const [rUltima, rOk, rCfg] = await Promise.all([
        supabase.from('ponto_flit_sync_log').select('*').order('inicio', { ascending: false }).limit(1),
        supabase.from('ponto_flit_sync_log').select('*').eq('ok', true).order('inicio', { ascending: false }).limit(1),
        supabase.from('configuracoes').select('valor').eq('chave', 'flit_sync_config').maybeSingle(),
      ])
      const erroLog = rUltima.error ?? rOk.error
      if (erroLog) {
        if (estruturaAusente(erroLog)) {
          setMigrationPendente(true)
          setUltima(null)
          setUltimaOk(null)
          return
        }
        throw erroLog
      }
      setMigrationPendente(false)
      setUltima(((rUltima.data ?? [])[0] as PontoFlitSyncLog | undefined) ?? null)
      setUltimaOk(((rOk.data ?? [])[0] as PontoFlitSyncLog | undefined) ?? null)
      setModo(rCfg.error ? 'sombra' : lerModoFlit(rCfg.data?.valor))
    } catch (e) {
      setErro(e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e))
    } finally {
      setCarregando(false)
    }
  }, [])

  useEffect(() => {
    void recarregar()
  }, [recarregar])

  return {
    carregando,
    migrationPendente,
    erro,
    modo,
    ultima,
    ultimaOk,
    status: statusSyncFlit(ultima, ultimaOk),
    recarregar,
  }
}
