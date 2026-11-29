// Dados FICTÍCIOS para os testes e as amostras do comunicado de VT (sem CPF real).
import type { ItinerarioVT, PernaItinerarioVT } from '@/lib/vt/contratosTarifarios'
import type { LinhaLoteCargaVT, LoteCargaVT, TotalColaboradorLoteCargaVT } from '@/lib/vt/contratosLoteCarga'
import type { DiasEscalaVt } from '@/lib/vt/calendarioEscala'

function perna(
  sequencia: number,
  sentido: 'ida' | 'volta',
  tipo: 'niteroi' | 'detro',
  linha: string,
  hora: string,
): PernaItinerarioVT {
  const niteroi = tipo === 'niteroi'
  return {
    sequencia,
    linha,
    variante: null,
    operadora: niteroi ? 'Prefeitura de Niterói' : 'Intermunicipal (DETRO)',
    modal: 'onibus',
    categoriaServico: 'urbano_convencional',
    sistemaTarifario: niteroi ? 'riocard' : 'detro',
    escopo: niteroi ? 'municipal' : 'intermunicipal',
    municipioOrigem: niteroi ? 'Niterói' : 'São Gonçalo',
    municipioDestino: 'Niterói',
    sentido,
    embarque: { local: 'Ponto', dataHoraPrevista: `2026-12-01T${hora}:00-03:00` },
    desembarque: { local: 'Ponto', dataHoraPrevista: null },
    tarifaCentavos: null,
    tarifaVigenteDesde: null,
  }
}

function itinerario(pernas: PernaItinerarioVT[], ida: number, volta: number, situacaoBu: string): ItinerarioVT {
  return {
    pernas,
    provedor: 'google_routes',
    consultadoEm: '2026-11-20T10:00:00Z',
    precisao: 'exata',
    evidenciaHash: null,
    calculoMotor: {
      versao: 'motor_v1',
      dataServico: '2026-12-01',
      status: 'confirmado',
      valorDiaCentavos: ida + volta,
      idaCentavos: ida,
      voltaCentavos: volta,
      alternativaIdaId: 'a',
      alternativaVoltaId: 'b',
      cartao: { situacaoBu, consultadoEm: '2026-11-21', politicaIntegracao: 'presumida' },
      pendencias: [],
    },
  }
}

/** Niterói: 2 ônibus municipais integrados pelo BUN. */
export const ITIN_NITEROI_BUN = itinerario(
  [perna(1, 'ida', 'niteroi', '62', '06:00'), perna(2, 'ida', 'niteroi', '39A', '06:25'), perna(1, 'volta', 'niteroi', '39A', '18:00'), perna(2, 'volta', 'niteroi', '62', '18:25')],
  445, 445, 'Ativado',
)
/** Niterói: 1 ônibus só (posto da cobertura). */
export const ITIN_NITEROI_UM = itinerario(
  [perna(1, 'ida', 'niteroi', '33', '06:00'), perna(1, 'volta', 'niteroi', '33', '18:00')],
  445, 445, 'Ativado',
)
/** Intermunicipal + ônibus de Niterói integrados pelo BUI. */
export const ITIN_BUI = itinerario(
  [perna(1, 'ida', 'detro', '515M', '05:30'), perna(2, 'ida', 'niteroi', '30', '06:20'), perna(1, 'volta', 'niteroi', '30', '17:30'), perna(2, 'volta', 'detro', '515M', '17:55')],
  940, 940, 'Suspenso Setrans',
)

function linhas(colaboradorId: string, dep: string, decisao: string, datas: number[], custo: number, origemDia: LinhaLoteCargaVT['origemDia'] = 'escala'): LinhaLoteCargaVT[] {
  return datas.map((d) => {
    const data = `2026-12-${String(d).padStart(2, '0')}`
    return {
      id: `${colaboradorId}:${dep}:${data}:${origemDia}`,
      colaboradorId,
      departamentoId: dep,
      data,
      origemDia,
      decisaoTrajetoId: decisao,
      decisaoRevisao: 1,
      componentes: [],
      ajustes: [],
      custoDiaCentavos: custo,
      pendenciaIds: [],
    }
  })
}

export const LINHAS_ANA = [
  ...linhas('ana', 'dep-cascais', 'dec-ana-cascais', [1, 3, 5, 7], 890),
  ...linhas('ana', 'dep-evora', 'dec-ana-evora', [9, 11, 13, 15], 890, 'cobertura'),
]
export const LINHAS_JOAO = linhas('joao', 'dep-great', 'dec-joao-great', [2, 3, 4, 5, 6, 9, 10, 11, 12, 13], 1880)

export const TOTAL_ANA: TotalColaboradorLoteCargaVT = {
  colaboradorId: 'ana', status: 'completo', necessidadeCentavos: 7120, ajusteCentavos: 1500 - 1780,
  valorCentavos: 7120 - 1780 + 1500, excedenteTruncadoCentavos: 0, lancamentoAjusteIds: ['f1', 'x1'], pendenciaIds: [],
  extraMensalCentavos: 1500, extraMensalMotivo: 'reunião no escritório dia 10',
}
export const TOTAL_JOAO: TotalColaboradorLoteCargaVT = {
  colaboradorId: 'joao', status: 'completo', necessidadeCentavos: 18800, ajusteCentavos: 0,
  valorCentavos: 18800, excedenteTruncadoCentavos: 0, lancamentoAjusteIds: [], pendenciaIds: [],
}
export const TOTAL_CARLA: TotalColaboradorLoteCargaVT = {
  colaboradorId: 'carla', status: 'completo', necessidadeCentavos: 0, ajusteCentavos: 0,
  valorCentavos: 0, excedenteTruncadoCentavos: 0, lancamentoAjusteIds: [], pendenciaIds: [],
}

export const LOTE_FICTICIO: LoteCargaVT = {
  id: 'lote-1', competencia: '2026-12', status: 'confirmado', versaoConteudo: 1, conteudoHash: 'x', versaoCalculo: 'v', versaoRegras: {},
  fonte: { tipo: 'gestao_escalas_flit', nomeArquivo: 'gestao.xlsx', conteudoHash: 'x', importadoEm: '2026-11-25T10:00:00Z' },
  linhas: [...LINHAS_ANA, ...LINHAS_JOAO],
  totaisPorColaborador: [TOTAL_ANA, TOTAL_JOAO, TOTAL_CARLA],
  pendencias: [], necessidadeCentavos: 25920, ajusteCentavos: -280, valorCentavos: 25640,
  confirmacao: { versaoConteudo: 1, conteudoHash: 'x', confirmadaPor: 'u', confirmadaEm: '2026-11-26T10:00:00Z' }, loteSubstituidoId: null,
}

export function marcasPeriodo(trabalho: number[], extra: Record<number, string> = {}): DiasEscalaVt {
  const m: DiasEscalaVt = {}
  for (let d = 1; d <= 15; d++) {
    const data = `2026-12-${String(d).padStart(2, '0')}`
    m[data] = { marca: extra[d] ?? (trabalho.includes(d) ? 'T' : 'F'), local: 'POSTO' }
  }
  return m
}

export const NOMES_POSTO: Record<string, string> = {
  'dep-cascais': 'CASCAIS',
  'dep-evora': 'ÉVORA',
  'dep-great': 'GREAT',
}
export const nomePostoFicticio = (id: string) => NOMES_POSTO[id] ?? id
