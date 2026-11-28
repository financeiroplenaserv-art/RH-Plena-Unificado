import type { AjusteBeneficioVT } from '@/lib/vt/contratosTarifarios'

export interface FonteLoteCargaVT {
  tipo: 'gestao_escalas_flit'
  nomeArquivo: string | null
  conteudoHash: string
  /** Instante REAL da importação do relatório (não o do cálculo). Fora do hash do lote. */
  importadoEm: string
  /** SHA-256 do relatório parseado (28/11/2026) — identifica "o mesmo relatório". Fora do hash do lote. */
  relatorioHash?: string
}

export interface PendenciaLoteCargaVT {
  id: string
  colaboradorId: string | null
  codigo: string
  mensagem: string
  impeditivaConfirmacao: boolean
}

export interface ComponentePrecoLoteCargaVT {
  componenteId: string
  pacoteId: string
  versaoPrecoId: string
  valorCentavos: number
  vigenteDesde: string
  vigenteAte: string | null
}

export interface LinhaLoteCargaVT {
  id: string
  colaboradorId: string
  departamentoId: string
  data: string
  origemDia: 'escala' | 'cobertura' | 'treinamento'
  decisaoTrajetoId: string | null
  decisaoRevisao: number | null
  componentes: ComponentePrecoLoteCargaVT[]
  ajustes: AjusteBeneficioVT[]
  custoDiaCentavos: number | null
  pendenciaIds: string[]
}

export interface ConfirmacaoLoteCargaVT {
  versaoConteudo: number
  conteudoHash: string
  confirmadaPor: string
  confirmadaEm: string
}

export interface TotalColaboradorLoteCargaVT {
  colaboradorId: string
  status: 'completo' | 'parcial'
  necessidadeCentavos: number
  ajusteCentavos: number
  valorCentavos: number | null
  excedenteTruncadoCentavos: number | null
  lancamentoAjusteIds: string[]
  pendenciaIds: string[]
  /**
   * Extra no mês (migration 176): parte do `ajusteCentavos` que veio de lançamento manual
   * `origem = 'extra_mensal'`. Só existe quando há extra (o hash dos lotes sem extra não muda).
   */
  extraMensalCentavos?: number
  extraMensalMotivo?: string
}

export interface LoteCargaVT {
  id: string
  competencia: string
  status: 'rascunho' | 'confirmado' | 'substituido'
  versaoConteudo: number
  conteudoHash: string
  versaoCalculo: string
  versaoRegras: Readonly<Record<string, string>>
  fonte: FonteLoteCargaVT
  linhas: LinhaLoteCargaVT[]
  totaisPorColaborador: TotalColaboradorLoteCargaVT[]
  pendencias: PendenciaLoteCargaVT[]
  necessidadeCentavos: number
  ajusteCentavos: number
  valorCentavos: number | null
  confirmacao: ConfirmacaoLoteCargaVT | null
  loteSubstituidoId: string | null
}

export type CalcularRascunhoCarga = (
  competencia: string,
  fonte: FonteLoteCargaVT,
  ajustesAnteriores: readonly LancamentoAjusteVT[],
) => LoteCargaVT

export type ConfirmarLoteCarga = (
  loteId: string,
  versaoEsperada: number,
  usuarioId: string,
) => LoteCargaVT

export interface LancamentoAjusteVT {
  id: string
  loteOrigemId: string
  linhaOrigemId: string | null
  colaboradorId: string
  data: string | null
  tipo: 'debito' | 'credito' | 'pendencia'
  /** Ausente = fechamento do mês anterior. 'extra_mensal' = "Extra no mês (R$)" lançado à mão (sem datas). */
  origem?: 'fechamento' | 'extra_mensal'
  valorCentavos: number | null
  evidencia: string
  criadoPor: string
  criadoEm: string
  consumidoPorLoteId: string | null
}

export type ReconciliarLoteCarga = (
  loteConfirmadoId: string,
  evidenciasPonto: readonly unknown[],
  usuarioId: string,
) => LancamentoAjusteVT[]

export interface ArtefatoExportacaoVT {
  id: string
  loteConfirmadoId: string
  loteConteudoHash: string
  formato: 'excel_operacional' | 'riocard_pedido_txt'
  layoutVersao: string
  arquivoHash: string
  chaveIdempotencia: string
  geradoPor: string
  geradoEm: string
}

export type ExportarLoteConfirmado = (
  loteConfirmadoId: string,
  formato: ArtefatoExportacaoVT['formato'],
  usuarioId: string,
) => ArtefatoExportacaoVT
