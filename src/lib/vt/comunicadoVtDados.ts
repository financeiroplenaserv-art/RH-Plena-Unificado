// Leitura dos dados do comunicado de VT (28/11/2026). Só leitura; CPF lido em
// memória para ir ao PDF/nome do arquivo gerados no navegador — nunca exibido
// na tela nem enviado a serviço externo.

import { supabase } from '@/lib/supabase'
import { carregarConfigCracha } from '@/lib/ceu/crachasDados'
import { logoDaEmpresa } from '@/lib/ceu/crachas'
import { estruturaAusente } from '@/lib/materiais/erros'
import { lerDiasEscala, type DiasEscalaVt } from '@/lib/vt/calendarioEscala'
import { carregarItinerariosDoLote } from '@/lib/vt/itinerariosDoLote'
import type { LoteCargaVT, TotalColaboradorLoteCargaVT } from '@/lib/vt/contratosLoteCarga'
import {
  ErroComunicado,
  montarComunicadoVt,
  periodoDoLote,
  type ColaboradorComunicado,
  type ComunicadoVt,
} from '@/lib/vt/comunicadoVt'

const LOTE = 100

async function emLotes<T>(ids: string[], ler: (parte: string[]) => Promise<T[]>): Promise<T[]> {
  const saida: T[] = []
  for (let i = 0; i < ids.length; i += LOTE) saida.push(...(await ler(ids.slice(i, i + LOTE))))
  return saida
}

export interface ResultadoComunicados {
  comunicados: ComunicadoVt[]
  /** Quem não gerou (ex.: sem CPF), com o motivo. */
  falhas: { colaboradorId: string; nome: string; motivo: string }[]
}

export async function carregarComunicados(
  lote: LoteCargaVT,
  colaboradorIds: readonly string[],
  nomePosto: (departamentoId: string) => string,
  marcasEmMemoria?: ReadonlyMap<string, DiasEscalaVt> | null,
  opcoes?: { incluirRetiradas?: boolean },
): Promise<ResultadoComunicados> {
  if (lote.status !== 'confirmado') throw new ErroComunicado('O comunicado só sai de lote CONFIRMADO.')
  const ids = [...new Set(colaboradorIds)]

  const colabs = await emLotes(ids, async (parte) => {
    const { data, error } = await supabase
      .from('colaboradores')
      .select('id, nome_completo, cpf, matricula, empresa_id, vt_bu_situacao, vt_bu_consultado_em')
      .in('id', parte)
    if (error) throw new Error(`Não foi possível ler os colaboradores: ${error.message}`)
    return (data ?? []) as {
      id: string; nome_completo: string; cpf: string | null; matricula: string | null; empresa_id: string | null
      vt_bu_situacao: string | null; vt_bu_consultado_em: string | null
    }[]
  })

  const { data: empresas, error: erroEmp } = await supabase.from('empresas').select('id, nome')
  if (erroEmp) throw new Error(`Não foi possível ler as empresas: ${erroEmp.message}`)
  const nomeEmpresa = new Map(((empresas ?? []) as { id: string; nome: string }[]).map((e) => [e.id, e.nome]))

  // Logo por empresa (cracha_config); falha de leitura = logo padrão Plena.
  let config: Awaited<ReturnType<typeof carregarConfigCracha>> | null
  try {
    config = await carregarConfigCracha()
  } catch {
    config = null
  }

  // Marcas do relatório: memória (quem importou) > vt_escala_dias (migration 178).
  const marcas = new Map<string, DiasEscalaVt>()
  const faltam = ids.filter((id) => {
    const m = marcasEmMemoria?.get(id)
    if (m) marcas.set(id, m)
    return !m
  })
  try {
    await emLotes(faltam, async (parte) => {
      const { data, error } = await supabase
        .from('vt_escala_dias')
        .select('colaborador_id, dias')
        .eq('competencia', lote.competencia)
        .in('colaborador_id', parte)
      if (error) throw error
      for (const l of (data ?? []) as { colaborador_id: string; dias: unknown }[]) {
        const d = lerDiasEscala(l.dias)
        if (d) marcas.set(l.colaborador_id, d)
      }
      return []
    })
  } catch (erro) {
    // Sem a tabela, o comunicado mostra só os dias pagos do lote. Outro erro aborta.
    if (!estruturaAusente(erro as never)) throw new Error(`Não foi possível ler a escala: ${(erro as Error).message}`, { cause: erro })
  }

  // Rota confirmada usada no lote: decisão → itinerário.
  const itinerarios = await carregarItinerariosDoLote(lote, ids)

  const periodo = periodoDoLote(lote)
  const comunicados: ComunicadoVt[] = []
  const falhas: ResultadoComunicados['falhas'] = []
  for (const id of ids) {
    const c = colabs.find((x) => x.id === id)
    const total = lote.totaisPorColaborador.find((tt) => tt.colaboradorId === id)
    if (!c || (!total && !opcoes?.incluirRetiradas)) {
      falhas.push({ colaboradorId: id, nome: c?.nome_completo ?? id, motivo: 'fora do lote ou do cadastro' })
      continue
    }
    const totalEfetivo: TotalColaboradorLoteCargaVT = total ?? {
      colaboradorId: id,
      status: 'completo',
      necessidadeCentavos: 0,
      ajusteCentavos: 0,
      valorCentavos: 0,
      excedenteTruncadoCentavos: 0,
      lancamentoAjusteIds: [],
      pendenciaIds: [],
    }
    const colaborador: ColaboradorComunicado = {
      id,
      nome: c.nome_completo,
      cpf: c.cpf,
      matricula: c.matricula,
      empresaId: c.empresa_id,
      empresaNome: c.empresa_id ? nomeEmpresa.get(c.empresa_id) ?? null : null,
      buSituacao: c.vt_bu_situacao,
      buConsultadoEm: c.vt_bu_consultado_em,
    }
    try {
      comunicados.push(montarComunicadoVt({
        lote,
        periodo,
        total: totalEfetivo,
        colaborador,
        marcas: marcas.get(id) ?? null,
        nomePosto,
        itinerarios,
        logo: config ? logoDaEmpresa(config, c.empresa_id) ?? null : null,
      }))
    } catch (erro) {
      falhas.push({ colaboradorId: id, nome: c.nome_completo, motivo: erro instanceof Error ? erro.message : 'erro' })
    }
  }
  return { comunicados, falhas }
}
