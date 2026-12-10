// Estado do sync diário do Flit para as telas (lógica pura, testada).
// Mesma regra do selo do PerformanceLab (statusSync): âmbar quando a última
// execução falhou ou quando o último sucesso tem mais de 26h.

import { LIMITE_ATRASO_SYNC_MS } from '@/lib/bi/agregacoes'
import type { ModoSyncFlit, PontoFlitSyncLog } from '@/types/pontoFlit'

export const MENSAGEM_MIGRATION_186 = 'Falta aplicar a migration 186 (integração com o Flit).'

export type StatusSyncFlit = 'sem_execucao' | 'em_andamento' | 'ok' | 'atrasado' | 'erro'

type LogMinimo = Pick<PontoFlitSyncLog, 'inicio' | 'fim' | 'ok'>

/**
 * `ultima` = execução mais recente (qualquer resultado);
 * `ultimaOk` = execução bem-sucedida mais recente.
 */
export function statusSyncFlit(
  ultima: LogMinimo | null | undefined,
  ultimaOk: LogMinimo | null | undefined,
  agora: Date = new Date()
): StatusSyncFlit {
  if (!ultima) return 'sem_execucao'
  if (ultima.ok === null && !ultima.fim) return 'em_andamento'
  if (ultima.ok === false) return 'erro'
  const ref = ultimaOk?.fim ?? ultimaOk?.inicio
  if (!ref) return 'atrasado'
  const t = new Date(ref).getTime()
  if (isNaN(t)) return 'atrasado'
  return agora.getTime() - t > LIMITE_ATRASO_SYNC_MS ? 'atrasado' : 'ok'
}

/** Modo lido de `configuracoes.flit_sync_config`; qualquer coisa estranha = sombra. */
export function lerModoFlit(valor: unknown): ModoSyncFlit {
  let obj: unknown = valor
  if (typeof valor === 'string') {
    try {
      obj = JSON.parse(valor)
    } catch {
      return 'sombra'
    }
  }
  if (obj && typeof obj === 'object' && (obj as { modo?: unknown }).modo === 'gravar') return 'gravar'
  return 'sombra'
}

export const ROTULO_MODO_FLIT: Record<ModoSyncFlit, string> = {
  sombra: 'Modo sombra — o Flit é lido e comparado, mas o calendário NÃO é alterado',
  gravar: 'Modo gravar — o calendário é atualizado pelo Flit',
}

/** Diferenças "de→para" do log (só os pares com contagem numérica). */
export function diferencasPorTipo(log: Pick<PontoFlitSyncLog, 'diferencas'> | null | undefined): [string, number][] {
  const porTipo = (log?.diferencas as { por_tipo?: unknown } | undefined)?.por_tipo
  if (!porTipo || typeof porTipo !== 'object') return []
  return Object.entries(porTipo as Record<string, unknown>)
    .filter((e): e is [string, number] => typeof e[1] === 'number' && e[1] > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
}
