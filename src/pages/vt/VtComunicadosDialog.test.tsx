import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

const mocks = vi.hoisted(() => ({ registrar: vi.fn() }))
vi.mock('@/lib/vt/comunicadoVtDados', () => ({ carregarComunicados: vi.fn() }))
vi.mock('@/lib/vt/comunicadoVtPdf', () => ({
  baixarComunicadosZip: vi.fn(),
  baixarComunicadosPdfUnico: vi.fn(),
  baixarPdfComunicadosBytes: vi.fn(),
  baixarZipComunicadosBytes: vi.fn(),
  gerarPdfComunicadosEmLote: vi.fn().mockResolvedValue(new Uint8Array([1])),
  gerarZipComunicados: vi.fn(),
}))
vi.mock('@/lib/vt/repositorioAgendaComunicado', () => ({
  RepositorioAgendaComunicado: class { registrar = mocks.registrar },
  hashArquivoAgenda: vi.fn().mockResolvedValue('a'.repeat(64)),
}))

import { VtComunicadosDialog } from './VtComunicadosDialog'
import { carregarComunicados } from '@/lib/vt/comunicadoVtDados'
import { LOTE_FICTICIO, nomePostoFicticio } from '@/lib/vt/comunicadoVtFixture'
import type { ComunicadoVt } from '@/lib/vt/comunicadoVt'

const nomes = new Map([['ana', 'Ana Silva'], ['joao', 'João Souza'], ['carla', 'Carla Conceição']])

describe('VtComunicadosDialog', () => {
  it('todos marcados; desmarcar e buscar sem acento; o PDF único leva só os marcados e registra o envio', async () => {
    mocks.registrar.mockResolvedValue({ id: 'e1', revisao: 1, arquivo_nome: 'comunicados-vt_2026-12.pdf' })
    vi.mocked(carregarComunicados).mockResolvedValue({ comunicados: [{ colaborador: { id: 'ana', nome: 'Ana Silva', cpf: '123.456.789-01', matricula: '1', empresa: 'Plena' }, logo: null } as ComunicadoVt], falhas: [] })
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
    await vi.waitFor(() => expect(mocks.registrar).toHaveBeenCalled())
    expect(mocks.registrar.mock.calls[0].slice(1)).toEqual([['ana'], 'comunicado', 'a'.repeat(64), 'comunicados-vt_2026-12.pdf'])
  })
})
