import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

vi.mock('@/lib/vt/comunicadoVtDados', () => ({ carregarComunicados: vi.fn() }))
vi.mock('@/lib/vt/comunicadoVtPdf', () => ({ baixarComunicadosZip: vi.fn(), baixarComunicadosPdfUnico: vi.fn() }))

import { VtComunicadosDialog } from './VtComunicadosDialog'
import { carregarComunicados } from '@/lib/vt/comunicadoVtDados'
import { LOTE_FICTICIO, nomePostoFicticio } from '@/lib/vt/comunicadoVtFixture'

const nomes = new Map([['ana', 'Ana Silva'], ['joao', 'João Souza'], ['carla', 'Carla Conceição']])

describe('VtComunicadosDialog', () => {
  it('todos marcados; desmarcar e buscar sem acento; o PDF único leva só os marcados', async () => {
    vi.mocked(carregarComunicados).mockResolvedValue({ comunicados: [], falhas: [] })
    render(<VtComunicadosDialog open onOpenChange={() => {}} lote={LOTE_FICTICIO} nomes={nomes} nomePosto={nomePostoFicticio} />)
    expect(screen.getByTestId('contagem-comunicados').textContent).toBe('3 de 3 marcados')
    fireEvent.click(screen.getByLabelText('Incluir João Souza'))
    expect(screen.getByTestId('contagem-comunicados').textContent).toBe('2 de 3 marcados')
    fireEvent.change(screen.getByLabelText('Buscar pessoa'), { target: { value: 'conceicao' } })
    expect(screen.queryByLabelText('Incluir Ana Silva')).toBeNull()
    expect(screen.getByLabelText('Incluir Carla Conceição')).toBeTruthy()
    fireEvent.click(screen.getByText('Baixar PDF único (2)'))
    await vi.waitFor(() => expect(carregarComunicados).toHaveBeenCalled())
    expect(vi.mocked(carregarComunicados).mock.calls[0][1]).toEqual(['ana', 'carla'])
  })
})
