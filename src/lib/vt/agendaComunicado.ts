import type { LoteCargaVT, TotalColaboradorLoteCargaVT } from '@/lib/vt/contratosLoteCarga'
import { jsonCanonico, sha256Hex } from '@/lib/vt/loteConteudo'
import { reaisBR } from '@/lib/vt/comunicadoVt'

export interface DiaAgendaComunicado {
  data: string
  departamentoId: string
  origemDia: 'escala' | 'cobertura' | 'treinamento'
  decisaoTrajetoId: string | null
  custoDiaCentavos: number | null
}

export interface SnapshotAgendaComunicado {
  colaboradorId: string
  competencia: string
  parte: number
  retirada: boolean
  dias: DiaAgendaComunicado[]
  total: TotalColaboradorLoteCargaVT
}

export type SituacaoAgenda = 'sem_envio' | 'inalterada' | 'alterada' | 'retirada'

export interface AvaliacaoAgenda {
  colaboradorId: string
  situacao: SituacaoAgenda
  anterior: SnapshotAgendaComunicado | null
  atual: SnapshotAgendaComunicado
  motivos: string[]
}

function totalRetirada(colaboradorId: string): TotalColaboradorLoteCargaVT {
  return {
    colaboradorId,
    status: 'completo',
    necessidadeCentavos: 0,
    ajusteCentavos: 0,
    valorCentavos: 0,
    excedenteTruncadoCentavos: 0,
    lancamentoAjusteIds: [],
    pendenciaIds: [],
  }
}

export function snapshotAgenda(
  lote: LoteCargaVT,
  colaboradorId: string,
  retirada = false,
): SnapshotAgendaComunicado {
  const total = lote.totaisPorColaborador.find(t => t.colaboradorId === colaboradorId) ?? totalRetirada(colaboradorId)
  return {
    colaboradorId,
    competencia: lote.competencia,
    parte: lote.fonte.parte ?? 1,
    retirada,
    dias: lote.linhas
      .filter(l => l.colaboradorId === colaboradorId)
      .map(l => ({
        data: l.data,
        departamentoId: l.departamentoId,
        origemDia: l.origemDia,
        decisaoTrajetoId: l.decisaoTrajetoId,
        custoDiaCentavos: l.custoDiaCentavos,
      }))
      .sort((a, b) => a.data.localeCompare(b.data) || a.departamentoId.localeCompare(b.departamentoId)),
    total: {
      ...total,
      lancamentoAjusteIds: [...total.lancamentoAjusteIds].sort(),
      pendenciaIds: [...total.pendenciaIds].sort(),
    },
  }
}

export function snapshotAgendaRetirada(lote: LoteCargaVT, colaboradorId: string): SnapshotAgendaComunicado {
  return { ...snapshotAgenda(lote, colaboradorId, true), dias: [] }
}

export async function hashAgenda(snapshot: SnapshotAgendaComunicado): Promise<string> {
  return sha256Hex(jsonCanonico(snapshot))
}

function dataBR(data: string): string {
  return data.slice(8, 10) + '/' + data.slice(5, 7)
}

function motivosDaAlteracao(
  anterior: SnapshotAgendaComunicado,
  atual: SnapshotAgendaComunicado,
  nomePosto: (id: string) => string,
): string[] {
  if (atual.retirada) return ['Pessoa retirada desta carga']
  const motivos: string[] = []
  const antes = new Map(anterior.dias.map(d => [d.data, d]))
  const depois = new Map(atual.dias.map(d => [d.data, d]))
  const incluidos = atual.dias.filter(d => !antes.has(d.data)).map(d => dataBR(d.data))
  const retirados = anterior.dias.filter(d => !depois.has(d.data)).map(d => dataBR(d.data))
  if (incluidos.length) motivos.push(`Dias incluídos: ${incluidos.join(', ')}`)
  if (retirados.length) motivos.push(`Dias retirados: ${retirados.join(', ')}`)

  for (const [data, novo] of depois) {
    const velho = antes.get(data)
    if (!velho) continue
    const postoMudou = velho.departamentoId !== novo.departamentoId
    const valorMudou = velho.custoDiaCentavos !== novo.custoDiaCentavos
    if (postoMudou) motivos.push(`${dataBR(data)}: ${nomePosto(velho.departamentoId)} → ${nomePosto(novo.departamentoId)}`)
    if (valorMudou) {
      motivos.push(`${dataBR(data)}: ${velho.custoDiaCentavos == null ? 'sem preço' : reaisBR(velho.custoDiaCentavos)} → ${novo.custoDiaCentavos == null ? 'sem preço' : reaisBR(novo.custoDiaCentavos)}`)
    }
    if (!postoMudou && !valorMudou && velho.decisaoTrajetoId !== novo.decisaoTrajetoId) {
      motivos.push(`${dataBR(data)}: trajeto alterado`)
    }
  }
  if (anterior.total.necessidadeCentavos !== atual.total.necessidadeCentavos) {
    motivos.push(`Necessidade: ${reaisBR(anterior.total.necessidadeCentavos)} → ${reaisBR(atual.total.necessidadeCentavos)}`)
  }
  if (anterior.total.ajusteCentavos !== atual.total.ajusteCentavos) {
    motivos.push(`Ajustes/extras: ${reaisBR(anterior.total.ajusteCentavos)} → ${reaisBR(atual.total.ajusteCentavos)}`)
  }
  if (anterior.total.valorCentavos !== atual.total.valorCentavos) {
    motivos.push(`Valor total: ${anterior.total.valorCentavos == null ? '—' : reaisBR(anterior.total.valorCentavos)} → ${atual.total.valorCentavos == null ? '—' : reaisBR(atual.total.valorCentavos)}`)
  }
  return motivos
}

export function avaliarAgendas(
  lote: LoteCargaVT,
  anteriores: ReadonlyMap<string, SnapshotAgendaComunicado>,
  nomePosto: (id: string) => string = id => id,
): AvaliacaoAgenda[] {
  const ids = new Set([...lote.totaisPorColaborador.map(t => t.colaboradorId), ...anteriores.keys()])
  return [...ids].sort().map(colaboradorId => {
    const anterior = anteriores.get(colaboradorId) ?? null
    const atual = lote.totaisPorColaborador.some(t => t.colaboradorId === colaboradorId)
      ? snapshotAgenda(lote, colaboradorId)
      : snapshotAgendaRetirada(lote, colaboradorId)
    if (!anterior) return { colaboradorId, situacao: 'sem_envio', anterior, atual, motivos: ['Nenhum envio registrado para esta pessoa'] }
    if (jsonCanonico(anterior) === jsonCanonico(atual)) {
      return { colaboradorId, situacao: 'inalterada', anterior, atual, motivos: [] }
    }
    return {
      colaboradorId,
      situacao: atual.retirada ? 'retirada' : 'alterada',
      anterior,
      atual,
      motivos: motivosDaAlteracao(anterior, atual, nomePosto),
    }
  })
}
