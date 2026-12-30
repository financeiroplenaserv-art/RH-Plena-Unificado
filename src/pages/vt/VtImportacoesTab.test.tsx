import { existsSync, readFileSync } from 'node:fs'
import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { VtImportacoesTab } from './VtImportacoesTab'

const mocks = vi.hoisted(() => ({
  carregarColaboradores: vi.fn(),
  gravarOptantes: vi.fn(),
  gravarBU: vi.fn(),
}))

vi.mock('@/hooks/useVtImportacoes', () => ({
  useVtImportacoes: () => mocks,
}))

const nomes = [
  'relação de distribuição vt ea.PDF',
  'relação de distribuição vt tech.PDF',
  'não beneficiário ea.PDF',
  'não beneficiário tech.PDF',
]
const cadastro = 'dados-locais/alterdata_optantes_atuais_2026-12-30/colaboradores.json'
const existem = [...nomes.map((nome) => `dados-locais/${nome}`), cadastro].every(existsSync)
const colaboradores = existem ? JSON.parse(readFileSync(cadastro, 'utf8')) : []

function arquivo(nome: string): File {
  return new File([readFileSync(`dados-locais/${nome}`)], nome, { type: 'application/pdf' })
}

describe.skipIf(!existem)('VtImportacoesTab — upload dos quatro relatórios', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('preserva os arquivos ao limpar o input e junta EA + Tech na prévia', async () => {
    let resolver!: (lista: unknown[]) => void
    mocks.carregarColaboradores.mockReturnValue(new Promise((resolve) => { resolver = resolve }))
    render(<VtImportacoesTab podeGerenciar recarregarVt={vi.fn()} />)

    const input = screen.getByLabelText(/PDFs do Alterdata/) as HTMLInputElement
    Object.defineProperty(input, 'files', { value: nomes.map(arquivo), configurable: true })
    fireEvent.change(input)
    Object.defineProperty(input, 'files', { value: [], configurable: true })
    resolver(colaboradores)

    expect(await screen.findByText('Lido: relação de distribuição vt ea.PDF (desconta VT: 229)')).toBeInTheDocument()
    expect(screen.getByText('Lido: relação de distribuição vt tech.PDF (desconta VT: 6)')).toBeInTheDocument()
    expect(screen.getByText('Lido: não beneficiário ea.PDF (não beneficiário: 64)')).toBeInTheDocument()
    expect(screen.getByText('Lido: não beneficiário tech.PDF (não beneficiário: 4)')).toBeInTheDocument()
    expect(screen.getByText('296')).toBeInTheDocument()
    expect(screen.getByText('28')).toBeInTheDocument()
    expect(screen.getByText('Desconto de 6% sem receber VT (não altera)')).toBeInTheDocument()
    expect(screen.getByText('WILIAN PEREIRA')).toBeInTheDocument()
    expect(screen.queryByText('330')).not.toBeInTheDocument()
  }, 60000)

  it('não apresenta prévia quando nenhum registro é reconhecido', async () => {
    mocks.carregarColaboradores.mockResolvedValue(colaboradores)
    render(<VtImportacoesTab podeGerenciar recarregarVt={vi.fn()} />)

    const input = screen.getByLabelText(/PDFs do Alterdata/) as HTMLInputElement
    const invalido = new File(['conteúdo inválido'], 'invalido.pdf', { type: 'application/pdf' })
    Object.defineProperty(input, 'files', { value: [invalido], configurable: true })
    fireEvent.change(input)
    Object.defineProperty(input, 'files', { value: [], configurable: true })

    await vi.waitFor(() => expect(mocks.carregarColaboradores).toHaveBeenCalled())
    await vi.waitFor(() => expect(screen.queryByText('Lendo os arquivos…')).not.toBeInTheDocument())
    expect(screen.queryByText(/fora dos dois relatórios/)).not.toBeInTheDocument()
  }, 60000)
})
