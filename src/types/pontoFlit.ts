// Integração diária Flit → CORH (migration 186 — branch flit-integracao).
// Minimização LGPD: nenhuma tabela guarda nome, CPF, PIS ou horários.

export type ModoSyncFlit = 'sombra' | 'gravar'
export type StatusItemFilaFlit = 'pendente' | 'confirmada' | 'descartada' | 'obsoleta'

/** Último estado conhecido de cada dia do colaborador no Flit. */
export interface PontoFlitDia {
  id: string
  colaborador_id: string
  data: string
  tipo_realizado: string | null
  tipo_previsto: string | null
  tem_batida: boolean
  editado_no_flit: boolean
  status_mapeado: string | null
  tipo_anterior: string | null
  mudou_em: string | null
  atualizado_em: string
}

export interface AvisoSyncFlit {
  tipo:
    | 'substituto_mudou'
    | 'ocorrencia_confirmada_mudou'
    | 'revisao'
    | 'cpf_ambiguo'
    | 'registro_duplicado'
    | 'demitido_sem_substituto'
  colaborador_id?: string | null
  /** cpf_ambiguo: os cadastros candidatos */
  colaboradores?: string[]
  vinculo_id?: string | null
  item_fila_id?: string | null
  data?: string | null
  de?: string | null
  para?: string | null
  /** demitido_sem_substituto: dias de trabalho sem lançamento depois da demissão */
  dias?: number
  mensagem: string
}

/** Uma execução do sync (cron ou "Atualizar agora"). */
export interface PontoFlitSyncLog {
  id: string
  inicio: string
  fim: string | null
  origem: 'cron' | 'manual'
  usuario_id: string | null
  modo: ModoSyncFlit
  ok: boolean | null
  periodo_inicio: string | null
  periodo_fim: string | null
  ponto_ate: string | null
  registros: number
  dias_buscados: number
  invalidos: number
  colaboradores_casados: number
  cpfs_nao_encontrados: number
  dias_ponto_gravados: number
  mudariam: number
  gravados: number
  mantidos_substituto: number
  sem_vinculo: number
  em_revisao: number
  sem_registro_flit: number
  fila_novos: number
  fila_obsoletos: number
  diferencas: Record<string, unknown>
  avisos: AvisoSyncFlit[]
  erro: string | null
}

/** Falta/atestado detectado pelo Flit, aguardando decisão humana. */
export interface PontoFlitFilaItem {
  id: string
  colaborador_id: string
  natureza: 'falta' | 'atestado'
  tipo: string
  data_inicio: string
  data_fim: string
  dias: number
  status: StatusItemFilaFlit
  chave: string
  ocorrencia_id: string | null
  motivo_descarte: string | null
  decidido_por: string | null
  decidido_em: string | null
  obsoleta_em: string | null
  criado_em: string
  atualizado_em: string
}
