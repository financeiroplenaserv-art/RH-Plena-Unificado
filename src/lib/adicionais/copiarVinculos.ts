import type { AdicionalTipo } from '@/types/adicionais'
import { limitesPeriodoAdicional, periodoAdicionalDaData } from './calculoAdicionais'

export interface VinculoParaCopia {
  id: string
  contrato_id: string
  colaborador_id: string
  data_inicio: string
  data_fim: string
  adicionais?: AdicionalTipo[] | null
  colaborador_nome?: string
  contrato_nome?: string
  created_at?: string
}

export type SituacaoCopiaVinculo = 'novo' | 'ja_existe' | 'sobreposto' | 'invalido'

export interface ItemCopiaVinculo {
  origem: VinculoParaCopia
  data_inicio: string
  data_fim: string
  situacao: SituacaoCopiaVinculo
  selecionado: boolean
}

export interface PreviaCopiaVinculos {
  periodoAnterior: { inicio: string; fim: string }
  periodoAtual: { inicio: string; fim: string }
  itens: ItemCopiaVinculo[]
}

function deslocarMes(dataStr: string, meses: number): string {
  const [ano, mes, dia] = dataStr.split('-').map(Number)
  const data = new Date(ano, mes - 1 + meses, 1)
  const ultimoDia = new Date(data.getFullYear(), data.getMonth() + 1, 0).getDate()
  data.setDate(Math.min(dia, ultimoDia))
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}-${String(data.getDate()).padStart(2, '0')}`
}

function chave(v: Pick<VinculoParaCopia, 'contrato_id' | 'colaborador_id' | 'data_inicio' | 'data_fim'>): string {
  return `${v.contrato_id}|${v.colaborador_id}|${v.data_inicio}|${v.data_fim}`
}

function sobrepoe(aInicio: string, aFim: string, bInicio: string, bFim: string): boolean {
  return aInicio <= bFim && bInicio <= aFim
}

export function planejarCopiaVinculos(vinculos: VinculoParaCopia[], hoje: Date): PreviaCopiaVinculos {
  const atual = periodoAdicionalDaData(hoje)
  const periodoAtual = limitesPeriodoAdicional(atual.ano, atual.mes)
  const anteriorData = new Date(atual.ano, atual.mes - 2, 1)
  const periodoAnterior = limitesPeriodoAdicional(anteriorData.getFullYear(), anteriorData.getMonth() + 1)
  const origens = vinculos.filter(v => sobrepoe(v.data_inicio, v.data_fim, periodoAnterior.inicio, periodoAnterior.fim))
  const destinos = new Set<string>()

  const itens = origens.map(origem => {
    const destino = {
      contrato_id: origem.contrato_id,
      colaborador_id: origem.colaborador_id,
      data_inicio: deslocarMes(origem.data_inicio, 1),
      data_fim: deslocarMes(origem.data_fim, 1),
    }
    const chaveDestino = chave(destino)
    let situacao: SituacaoCopiaVinculo
    if (origem.data_fim < origem.data_inicio) {
      situacao = 'invalido'
    } else if (destinos.has(chaveDestino) || vinculos.some(v => chave(v) === chaveDestino)) {
      situacao = 'ja_existe'
    } else if (vinculos.some(v =>
      v.contrato_id === destino.contrato_id && v.colaborador_id === destino.colaborador_id &&
      sobrepoe(v.data_inicio, v.data_fim, destino.data_inicio, destino.data_fim)
    )) {
      situacao = 'sobreposto'
    } else {
      situacao = 'novo'
    }
    destinos.add(chaveDestino)
    return { origem, ...destino, situacao, selecionado: situacao === 'novo' }
  })

  return { periodoAnterior, periodoAtual, itens }
}
