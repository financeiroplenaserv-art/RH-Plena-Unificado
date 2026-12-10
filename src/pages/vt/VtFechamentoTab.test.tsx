import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import type { PreviaFechamento } from '@/hooks/useVtFechamento'

const previas: PreviaFechamento[] = [
  { colaborador_id: 'limpa', nome: 'Pessoa Sem Pendência', resultado: resultado(), semEspelho: false, jaFechadoEm: null },
  { colaborador_id: 'desconto', nome: 'Pessoa Com Desconto', resultado: resultado({ diasDescontados: 1, descontoCentavos: 890 }), semEspelho: false, jaFechadoEm: null },
]

function resultado(parcial: Partial<PreviaFechamento['resultado']> = {}): PreviaFechamento['resultado'] {
  return {
    detalhe: [], diasDetalhe: [], diasPlanejados: 10, diasTrabalhados: 10,
    diasDescontados: 0, diasNaoConferidos: 0, descontoCentavos: 0,
    diasCreditados: 0, creditoCentavos: 0, diasForaSemPosto: [],
    ...parcial,
  }
}

vi.mock('@/hooks/useVtFechamento', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/hooks/useVtFechamento')>()
  return {
    ...original,
    useVtFechamento: () => ({
      competencias: [], previas, loading: false, processando: false,
      listarCompetencias: vi.fn().mockResolvedValue(undefined),
      carregarCargas: vi.fn(), espelhosDoMes: vi.fn(), processar: vi.fn(), pontoFlitDoMes: vi.fn(), processarFlit: vi.fn(), gravar: vi.fn(),
    }),
  }
})

import { VtFechamentoTab } from './VtFechamentoTab'

describe('VtFechamentoTab — visão inicial de pendências', () => {
  it('mostra primeiro quem exige ação e permite abrir a lista completa sem mudar os resultados', () => {
    render(<VtFechamentoTab usuarioId="u1" podeGerenciar />)

    expect(screen.getByText('Pessoa Com Desconto')).toBeInTheDocument()
    expect(screen.queryByText('Pessoa Sem Pendência')).not.toBeInTheDocument()
    expect(screen.getByText('1 de 2 pessoas exibidas')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Mostrar todas' }))
    expect(screen.getByText('Pessoa Sem Pendência')).toBeInTheDocument()
    expect(screen.getByText('Pessoa Com Desconto')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Mostrar só pendências' }))
    expect(screen.queryByText('Pessoa Sem Pendência')).not.toBeInTheDocument()
    expect(screen.getByText('Pessoa Com Desconto')).toBeInTheDocument()
  })
})
