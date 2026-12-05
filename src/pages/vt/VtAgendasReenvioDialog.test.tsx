import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { LoteCargaVT, TotalColaboradorLoteCargaVT } from '@/lib/vt/contratosLoteCarga'
import { snapshotAgenda } from '@/lib/vt/agendaComunicado'
import type { ComunicadoVt } from '@/lib/vt/comunicadoVt'

const mocks = vi.hoisted(() => ({
  listar: vi.fn(),
  registrar: vi.fn(),
  carregarComunicados: vi.fn(),
  gerar: vi.fn(),
  baixar: vi.fn(),
  buscarNomes: vi.fn(),
}))

vi.mock('@/lib/vt/repositorioAgendaComunicado', () => ({
  RepositorioAgendaComunicado: class {
    listarUltimos = mocks.listar
    registrar = mocks.registrar
  },
  hashArquivoAgenda: vi.fn().mockResolvedValue('a'.repeat(64)),
}))
vi.mock('@/lib/vt/comunicadoVtDados', () => ({ carregarComunicados: mocks.carregarComunicados }))
vi.mock('@/lib/vt/nomesColaboradores', () => ({ buscarNomesColaboradores: mocks.buscarNomes }))
vi.mock('@/lib/vt/comunicadoVtPdf', () => ({
  gerarPdfComunicadosEmLote: mocks.gerar,
  baixarPdfComunicadosBytes: mocks.baixar,
}))

import { VtAgendasReenvioDialog } from './VtAgendasReenvioDialog'

function total(id: string, valor: number): TotalColaboradorLoteCargaVT {
  return {
    colaboradorId: id, status: 'completo', necessidadeCentavos: valor, ajusteCentavos: 0,
    valorCentavos: valor, excedenteTruncadoCentavos: 0, lancamentoAjusteIds: [], pendenciaIds: [],
  }
}

function loteAnterior(): LoteCargaVT {
  return {
    id: 'l1', competencia: '2026-12', status: 'confirmado', versaoConteudo: 1, conteudoHash: 'x',
    versaoCalculo: '1', versaoRegras: {},
    fonte: { tipo: 'gestao_escalas_flit', nomeArquivo: 'x.pdf', conteudoHash: 'x', importadoEm: '2026-12-01' },
    linhas: [{
      id: 'd1', colaboradorId: 'p1', departamentoId: 'abaete', data: '2026-12-01', origemDia: 'escala',
      decisaoTrajetoId: 'rota-a', decisaoRevisao: 1, componentes: [], ajustes: [], custoDiaCentavos: 890, pendenciaIds: [],
    }],
    totaisPorColaborador: [total('p1', 890)], pendencias: [], necessidadeCentavos: 890, ajusteCentavos: 0,
    valorCentavos: 890, confirmacao: null, loteSubstituidoId: null,
  }
}

function loteAtual(): LoteCargaVT {
  const lote = loteAnterior()
  lote.linhas[0] = { ...lote.linhas[0], departamentoId: 'cbo', custoDiaCentavos: 1120 }
  lote.linhas.push({ ...lote.linhas[0], id: 'd2', colaboradorId: 'p2' })
  lote.totaisPorColaborador = [total('p1', 1120), total('p2', 1120)]
  return lote
}

const nomes = new Map([['p1', 'Maria'], ['p2', 'João']])
const props = () => ({
  open: true,
  onOpenChange: vi.fn(),
  lote: loteAtual(),
  nomes,
  nomePosto: (id: string) => id.toUpperCase(),
  podeGerenciar: true,
})

describe('central de agendas a reenviar', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.listar.mockResolvedValue({
      porColaborador: new Map([['p1', {
        envioId: 'e1', enviadoEm: '2026-12-01', conteudoHash: 'x', snapshot: snapshotAgenda(loteAnterior(), 'p1'),
      }]]),
      ausente: false,
    })
    mocks.registrar.mockResolvedValue({ id: 'e2', revisao: 2, arquivo_nome: 'comunicados-vt_2026-12_r2.pdf' })
    mocks.carregarComunicados.mockResolvedValue({ comunicados: [{ colaborador: { id: 'p1', nome: 'Maria', cpf: '123.456.789-01', matricula: '1', empresa: 'Plena' }, logo: null } as ComunicadoVt], falhas: [] })
    mocks.gerar.mockResolvedValue(new Uint8Array([1, 2, 3]))
    mocks.buscarNomes.mockResolvedValue(new Map())
  })

  it('mostra a mudança e gera PDF só dela, registrando a nova revisão', async () => {
    render(<VtAgendasReenvioDialog {...props()} />)
    expect(await screen.findByText('Agenda modificada')).toBeInTheDocument()
    expect(screen.getByText('01/12: ABAETE → CBO')).toBeInTheDocument()
    expect(screen.getByText('Sem envio registrado')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Baixar retificação PDF (1)' }))
    await waitFor(() => expect(mocks.registrar).toHaveBeenCalled())
    expect(mocks.registrar.mock.calls[0].slice(1)).toEqual([['p1'], 'comunicado', 'a'.repeat(64)])
    expect(mocks.baixar).toHaveBeenCalledWith(new Uint8Array([1, 2, 3]), 'comunicados-vt_2026-12_r2.pdf')
  })

  it('marca uma agenda sem envio anterior como enviada para formar a linha de base', async () => {
    render(<VtAgendasReenvioDialog {...props()} />)
    await screen.findByText('Agenda modificada')
    fireEvent.click(screen.getByLabelText('Incluir Maria'))
    fireEvent.click(screen.getByLabelText('Incluir João'))
    fireEvent.click(screen.getByRole('button', { name: 'Marcar como enviada (1)' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Sim, registrar envio' }))
    await waitFor(() => expect(mocks.registrar).toHaveBeenCalled())
    expect(mocks.registrar.mock.calls[0].slice(1)).toEqual([['p2'], 'registro_manual', null])
  })

  it('seleciona todas as pessoas sem envio de uma vez para formar a linha de base', async () => {
    render(<VtAgendasReenvioDialog {...props()} />)
    await screen.findByText('Agenda modificada')

    fireEvent.click(screen.getByRole('button', { name: 'Selecionar sem envio (1)' }))
    fireEvent.click(screen.getByRole('button', { name: 'Marcar como enviada (2)' }))
    expect(mocks.registrar).not.toHaveBeenCalled()
    fireEvent.click(await screen.findByRole('button', { name: 'Sim, registrar envio' }))

    await waitFor(() => expect(mocks.registrar).toHaveBeenCalled())
    expect(mocks.registrar.mock.calls[0].slice(1)).toEqual([['p1', 'p2'], 'registro_manual', null])
  })

  it('busca no cadastro os nomes que não estão na lista de ativos, sem mostrar o UUID', async () => {
    mocks.buscarNomes.mockResolvedValue(new Map([['p1', 'Maria'], ['p2', 'João']]))
    render(<VtAgendasReenvioDialog {...props()} nomes={new Map()} />)

    expect(await screen.findByText('Maria')).toBeInTheDocument()
    expect(screen.getByText('João')).toBeInTheDocument()
    expect(mocks.buscarNomes).toHaveBeenCalledWith(['p1', 'p2'])
    expect(screen.queryByText('p1')).not.toBeInTheDocument()
    expect(screen.queryByText('p2')).not.toBeInTheDocument()
  })

  it('informa quando a migration do histórico está ausente', async () => {
    mocks.listar.mockResolvedValue({ porColaborador: new Map(), ausente: true })
    render(<VtAgendasReenvioDialog {...props()} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('migration 185')
  })
})
