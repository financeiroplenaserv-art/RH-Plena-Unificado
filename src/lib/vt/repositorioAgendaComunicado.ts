import { supabase } from '@/lib/supabase'
import { estruturaAusente } from '@/lib/materiais/erros'
import type { LoteCargaVT } from '@/lib/vt/contratosLoteCarga'
import { hashAgenda, snapshotAgenda, snapshotAgendaRetirada, type SnapshotAgendaComunicado } from '@/lib/vt/agendaComunicado'

export interface EnvioAgendaAnterior {
  envioId: string
  enviadoEm: string
  conteudoHash: string
  snapshot: SnapshotAgendaComunicado
}

export interface ResultadoRegistroEnvio {
  id: string
  revisao: number
  arquivo_nome: string
}

export class RepositorioAgendaComunicado {
  async listarUltimos(competencia: string, parte: number): Promise<{ porColaborador: Map<string, EnvioAgendaAnterior>; ausente: boolean }> {
    const { data: envios, error } = await supabase
      .from('vt_comunicado_envios')
      .select('id, enviado_em')
      .eq('competencia', competencia)
      .eq('parte', parte)
      .order('revisao', { ascending: false })
    if (error) {
      if (estruturaAusente(error, true)) return { porColaborador: new Map(), ausente: true }
      throw error
    }
    const ids = (envios ?? []).map(e => e.id)
    if (ids.length === 0) return { porColaborador: new Map(), ausente: false }

    const { data: itens, error: erroItens } = await supabase
      .from('vt_comunicado_envio_itens')
      .select('envio_id, colaborador_id, conteudo_hash, snapshot')
      .in('envio_id', ids)
    if (erroItens) throw erroItens

    const dataPorEnvio = new Map((envios ?? []).map(e => [e.id, e.enviado_em]))
    const porColaborador = new Map<string, EnvioAgendaAnterior>()
    for (const item of (itens ?? []) as {
      envio_id: string; colaborador_id: string; conteudo_hash: string; snapshot: SnapshotAgendaComunicado
    }[]) {
      if (porColaborador.has(item.colaborador_id)) continue
      porColaborador.set(item.colaborador_id, {
        envioId: item.envio_id,
        enviadoEm: dataPorEnvio.get(item.envio_id)!,
        conteudoHash: item.conteudo_hash,
        snapshot: item.snapshot,
      })
    }
    return { porColaborador, ausente: false }
  }

  async registrar(
    lote: LoteCargaVT,
    colaboradorIds: readonly string[],
    tipo: 'comunicado' | 'registro_manual',
    arquivoSha256: string | null,
    arquivoNome?: string | null,
  ): Promise<ResultadoRegistroEnvio> {
    const ids = [...new Set(colaboradorIds)]
    const presentes = new Set(lote.totaisPorColaborador.map(t => t.colaboradorId))
    const itens = await Promise.all(ids.map(async colaboradorId => {
      const snapshot = presentes.has(colaboradorId)
        ? snapshotAgenda(lote, colaboradorId)
        : snapshotAgendaRetirada(lote, colaboradorId)
      return {
        colaborador_id: colaboradorId,
        conteudo_hash: await hashAgenda(snapshot),
        snapshot,
      }
    }))
    const { data, error } = await supabase.rpc('vt_registrar_envio_comunicados', {
      p_lote_id: lote.id,
      p_arquivo_sha256: arquivoSha256,
      p_itens: itens,
      p_tipo: tipo,
      ...(arquivoNome ? { p_arquivo_nome: arquivoNome } : {}),
    })
    if (error) {
      if (estruturaAusente(error, true)) throw new Error('Falta aplicar a migration 185 (histórico de comunicados).')
      throw error
    }
    return data as ResultadoRegistroEnvio
  }
}

export async function hashArquivoAgenda(bytes: Uint8Array): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes as BufferSource)
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}
