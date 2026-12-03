import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('@/components/AutocompleteColaborador', () => ({
  AutocompleteColaborador: ({ onChange }: { onChange: (c: { id: string; nome_completo: string }) => void }) => (
    <button onClick={() => onChange({ id: 'c1', nome_completo: 'Maria da Silva' })}>mock-adicionar</button>
  ),
}))
vi.mock('@/lib/beneficios/comunicadoPagamentoDados', () => ({
  carregarDadosComunicadoPagamento: vi.fn(),
  carregarListaDezembro2026: vi.fn().mockResolvedValue({ pessoas: [], naoCasados: [] }),
  carregarAtivosParaImportar: vi.fn().mockResolvedValue([
    { id: 'e1', nome_completo: 'Elcio Cardoso' },
    { id: 't1', nome_completo: 'Thales Goncalves da Rocha' },
  ]),
}))
vi.mock('@/lib/beneficios/comunicadoPagamentoPdf', () => ({ baixarPdfComunicadosPagamento: vi.fn() }))

import { ComunicadoPagamentoPage } from './ComunicadoPagamentoPage'

const montar = () =>
  render(
    <MemoryRouter>
      <ComunicadoPagamentoPage />
    </MemoryRouter>
  )

describe('ComunicadoPagamentoPage', () => {
  beforeEach(() => localStorage.clear())

  it('renderiza, valida motivo e persiste o rascunho sem CPF', () => {
    montar()
    expect(screen.getByText('Comunicado de pagamento', { selector: 'h1, h2' })).toBeTruthy()
    const baixar = screen.getByRole('button', { name: /Baixar comunicados/ }) as HTMLButtonElement
    expect(baixar.disabled).toBe(true)

    fireEvent.click(screen.getByText('mock-adicionar'))
    expect(screen.getByText('Maria da Silva')).toBeTruthy()
    expect(screen.getByText('Marque pelo menos um motivo')).toBeTruthy()
    expect(baixar.disabled).toBe(true)

    fireEvent.click(screen.getByLabelText('Falta'))
    expect(screen.queryByText('Marque pelo menos um motivo')).toBeNull()
    expect(baixar.disabled).toBe(false)

    const chaves = Object.keys(localStorage).filter(k => k.startsWith('corh:beneficios:comunicadoPagamento:'))
    expect(chaves.length).toBe(1)
    expect(localStorage.getItem(chaves[0])).not.toMatch(/cpf/i)

    fireEvent.click(screen.getByText('mock-adicionar'))
    expect(screen.getAllByText('Maria da Silva').length).toBe(1)
  })

  it('importa lista colada: lança os casados e mantém os não encontrados', async () => {
    montar()
    fireEvent.click(screen.getByRole('button', { name: /Importar lista/ }))
    fireEvent.change(screen.getByLabelText('Lista para importar'), {
      target: { value: ['Atrasos', 'ELCIO CARDOSO', 'THALES GONÇALVES DA ROCHA faltas', 'FULANO INEXISTENTE'].join(String.fromCharCode(10)) },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Ler lista' }))
    const lancar = await screen.findByRole('button', { name: /Lançar 2 pessoas/ })
    expect(screen.getByText(/Não encontrados/)).toBeTruthy()
    fireEvent.click(lancar)
    await waitFor(() => expect(screen.getByText('Elcio Cardoso')).toBeTruthy())
    expect(screen.getByText('Thales Goncalves da Rocha')).toBeTruthy()
    expect(screen.getByText(/FULANO INEXISTENTE/)).toBeTruthy()
    expect(screen.queryByText('Marque pelo menos um motivo')).toBeNull()
  })

  it('preenche dezembro com a lista de 04/12 e guarda o rascunho', async () => {
    const dados = await import('@/lib/beneficios/comunicadoPagamentoDados')
    vi.mocked(dados.carregarListaDezembro2026).mockResolvedValue({
      pessoas: [{ id: 'e1', nome: 'Elcio Cardoso', motivos: ['atrasos', 'falta'], outro: '', detalhe: '' }],
      naoCasados: [],
    })
    montar()
    fireEvent.change(screen.getByLabelText('Mês de referência'), { target: { value: '2026-12' } })

    expect(await screen.findByText('Elcio Cardoso')).toBeTruthy()
    expect(screen.getByText('Quem recebe 04/12/2026')).toBeTruthy()
    expect(screen.getByLabelText('3 atrasos ou mais no período')).toBeChecked()
    expect(screen.getByLabelText('Falta')).toBeChecked()
    expect(localStorage.getItem('corh:beneficios:comunicadoPagamento:2026-12')).toContain('Elcio Cardoso')
  })
})
