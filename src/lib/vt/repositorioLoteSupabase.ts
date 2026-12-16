import { supabase } from '@/lib/supabase'
import { estruturaAusente } from '@/lib/materiais/erros'
import type { LoteCargaVT } from '@/lib/vt/contratosLoteCarga'
import type { VtCargaLoteRow } from '@/types/vt'
import {
  ErroConfirmacaoLoteCarga,
  type CodigoErroConfirmacaoLote,
  type RepositorioSubstituicaoLoteCarga,
} from '@/lib/vt/confirmarLote'

export function loteDeLinha(linha: VtCargaLoteRow): LoteCargaVT {
  return {
    id: linha.id,
    competencia: linha.competencia,
    status: linha.status,
    versaoConteudo: linha.versao_conteudo,
    conteudoHash: linha.conteudo_hash,
    versaoCalculo: linha.versao_calculo,
    versaoRegras: linha.versao_regras,
    fonte: linha.fonte,
    linhas: linha.linhas as LoteCargaVT['linhas'],
    totaisPorColaborador: linha.totais_por_colaborador as LoteCargaVT['totaisPorColaborador'],
    pendencias: linha.pendencias as LoteCargaVT['pendencias'],
    necessidadeCentavos: linha.necessidade_centavos,
    ajusteCentavos: linha.ajuste_centavos,
    valorCentavos: linha.valor_centavos,
    confirmacao: linha.confirmacao,
    loteSubstituidoId: linha.lote_substituido_id,
  }
}

export function codigoErroRpc(mensagem: string): CodigoErroConfirmacaoLote {
  if (mensagem.includes('já está confirmado')) return 'ja_confirmado'
  if (mensagem.includes('pendências')) return 'lote_parcial'
  if (mensagem.includes('sem aprovação') || mensagem.includes('divergência não existe')) {
    return 'divergencias_pendentes'
  }
  if (mensagem.includes('Substituição exige aprovações')) return 'substituicao_requer_aprovacao'
  if (mensagem.includes('mudou') || mensagem.includes('versão') || mensagem.includes('substituído')) {
    return 'conflito_versao'
  }
  if (mensagem.includes('não encontrado')) return 'nao_encontrado'
  return 'conteudo_divergente'
}

export class RepositorioLoteCargaSupabase implements RepositorioSubstituicaoLoteCarga {
  async obter(id: string): Promise<LoteCargaVT | null> {
    const { data, error } = await supabase
      .from('vt_carga_lotes')
      .select('*')
      .eq('id', id)
      .maybeSingle()
    if (error) throw error
    return data ? loteDeLinha(data as VtCargaLoteRow) : null
  }

  /**
   * Último lote da competência. Sem `parte`: o da parte mais alta (carga em partes — migration 181);
   * com `parte`: o dessa parte. Dentro da parte vale o CONFIRMADO (senão o rascunho mais novo) e nunca
   * o substituído: o lote de uma retificação recomeça na versão 1, então escolher pela versão traria
   * de volta o lote antigo ('confirmado' < 'rascunho' na ordem de status).
   * Sem a migration 181 a coluna não existe: cai para a leitura antiga.
   */
  async obterUltimoPorCompetencia(competencia: string, parte?: number): Promise<LoteCargaVT | null> {
    let consulta = supabase.from('vt_carga_lotes').select('*').eq('competencia', competencia).neq('status', 'substituido')
    if (parte != null) consulta = consulta.eq('parte', parte)
    const { data, error } = await consulta
      .order('parte', { ascending: false })
      .order('status', { ascending: true })
      .order('versao_conteudo', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (error && estruturaAusente(error, true) && parte == null) {
      const antigo = await supabase
        .from('vt_carga_lotes')
        .select('*')
        .eq('competencia', competencia)
        .neq('status', 'substituido')
        .order('status', { ascending: true })
        .order('versao_conteudo', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      if (antigo.error) throw antigo.error
      return antigo.data ? loteDeLinha(antigo.data as VtCargaLoteRow) : null
    }
    if (error) throw error
    return data ? loteDeLinha(data as VtCargaLoteRow) : null
  }

  /**
   * Último lote de CADA parte da competência (1ª, 2ª...). `ausente = true` quando a migration 181
   * ainda não foi aplicada (só existe a 1ª parte, lida pelo caminho antigo).
   */
  async listarPartes(competencia: string): Promise<{ partes: LoteCargaVT[]; ausente: boolean }> {
    const { data, error } = await supabase
      .from('vt_carga_lotes')
      .select('*')
      .eq('competencia', competencia)
      .neq('status', 'substituido')
      .order('parte', { ascending: true })
      .order('status', { ascending: true })
      .order('versao_conteudo', { ascending: false })
      .order('created_at', { ascending: false })
    if (error) {
      if (estruturaAusente(error, true)) {
        const unico = await this.obterUltimoPorCompetencia(competencia)
        return { partes: unico ? [unico] : [], ausente: true }
      }
      throw error
    }
    const vistas = new Set<number>()
    const partes: LoteCargaVT[] = []
    for (const linha of (data ?? []) as VtCargaLoteRow[]) {
      const lote = loteDeLinha(linha)
      const n = linha.parte ?? lote.fonte?.parte ?? 1
      if (vistas.has(n)) continue
      vistas.add(n)
      partes.push(lote)
    }
    return { partes, ausente: false }
  }

  /** Competência do lote mais recente do banco (null = nenhum). Só leitura — para a aba Carga de quem não importou. */
  async competenciaMaisRecente(): Promise<string | null> {
    const { data, error } = await supabase
      .from('vt_carga_lotes')
      .select('competencia')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (error) throw error
    return (data as { competencia: string } | null)?.competencia ?? null
  }

  async salvarRascunho(lote: LoteCargaVT, versaoEsperada: number): Promise<LoteCargaVT> {
    const { data, error } = await supabase.rpc('vt_salvar_rascunho_lote', {
      p_lote: lote,
      p_versao_esperada: versaoEsperada,
    })
    if (error) throw new ErroConfirmacaoLoteCarga(codigoErroRpc(error.message), error.message)
    return data as LoteCargaVT
  }

  async aprovarDivergencia(
    anteriorId: string,
    novoId: string,
    colaboradorId: string,
  ): Promise<string> {
    const { data, error } = await supabase.rpc('vt_aprovar_divergencia', {
      p_anterior_id: anteriorId,
      p_novo_id: novoId,
      p_colaborador_id: colaboradorId,
    })
    if (error) throw new ErroConfirmacaoLoteCarga(codigoErroRpc(error.message), error.message)
    return data
  }

  async confirmarSeVersao(lote: LoteCargaVT, versaoEsperada: number): Promise<void> {
    const { error } = await supabase.rpc('vt_confirmar_lote', {
      p_lote_id: lote.id,
      p_versao_esperada: versaoEsperada,
    })
    if (error) throw new ErroConfirmacaoLoteCarga(codigoErroRpc(error.message), error.message)
  }

  async confirmarSubstitutoSeVersao({
    anteriorId,
    versaoEsperadaAnterior,
    novo,
    versaoEsperadaNovo,
  }: {
    anteriorId: string
    versaoEsperadaAnterior: number
    novo: LoteCargaVT
    versaoEsperadaNovo: number
  }): Promise<void> {
    const { error } = await supabase.rpc('vt_confirmar_substituto', {
      p_anterior_id: anteriorId,
      p_versao_esperada_anterior: versaoEsperadaAnterior,
      p_novo_id: novo.id,
      p_versao_esperada_novo: versaoEsperadaNovo,
    })
    if (error) throw new ErroConfirmacaoLoteCarga(codigoErroRpc(error.message), error.message)
  }
}
