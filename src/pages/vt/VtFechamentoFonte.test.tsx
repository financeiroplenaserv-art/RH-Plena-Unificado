import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { FonteDoPonto } from './VtFechamentoTab'
import { coberturaFlitDoMes } from '@/lib/vt/fechamentoFlit'

const linhasDoMes = (dias: number) =>
  Array.from({ length: dias }, (_, i) => ({
    colaborador_id: 'c1',
    data: `2026-12-${String(i + 1).padStart(2, '0')}`,
    tipo_realizado: 'Folga',
    tipo_previsto: 'Folga',
    tem_batida: false,
  }))

describe('Fechamento do VT — fonte do ponto', () => {
  it('sem a migration 186: avisa e usa os espelhos PDF', () => {
    render(<FonteDoPonto competencia="2026-12" flit={{ disponivel: false, linhas: [], cobertura: null }} fonte="pdf" onTrocar={vi.fn()} />)
    expect(screen.getByText(/Falta aplicar a migration 186/)).toBeInTheDocument()
    expect(screen.getByText('espelhos PDF')).toBeInTheDocument()
  })

  it('Flit cobrindo o mês: mostra completo e a fonte em uso', () => {
    const linhas = linhasDoMes(31)
    render(
      <FonteDoPonto competencia="2026-12" flit={{ disponivel: true, linhas, cobertura: coberturaFlitDoMes(linhas, '2026-12') }} fonte="flit" onTrocar={vi.fn()} />
    )
    expect(screen.getByText('cobre 01/12/2026 a 31/12/2026 — completo')).toBeInTheDocument()
    expect(screen.getByText('ponto do Flit')).toBeInTheDocument()
  })

  it('Flit parcial: mostra até quando e permite trocar para o PDF', () => {
    const linhas = linhasDoMes(8)
    const onTrocar = vi.fn()
    render(
      <FonteDoPonto competencia="2026-12" flit={{ disponivel: true, linhas, cobertura: coberturaFlitDoMes(linhas, '2026-12') }} fonte="flit" onTrocar={onTrocar} />
    )
    expect(screen.getByText(/ponto do Flit até 08\/12\/2026 · faltam dias: 09\/12\/2026 a 31\/12\/2026/)).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText(/Espelhos PDF \(reserva\)/))
    expect(onTrocar).toHaveBeenCalledWith('pdf')
  })

  it('sem nenhum dado do Flit no mês: a opção Flit fica desabilitada', () => {
    render(
      <FonteDoPonto competencia="2026-12" flit={{ disponivel: true, linhas: [], cobertura: coberturaFlitDoMes([], '2026-12') }} fonte="pdf" onTrocar={vi.fn()} />
    )
    expect(screen.getByLabelText(/Ponto do Flit \(integração diária\)/)).toBeDisabled()
  })
})
