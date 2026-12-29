import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { CONFIG_DOCUMENTOS_PADRAO } from '@/lib/colaboradores/documentosAdmissao'
import type { DepartamentoFuzzy } from '@/lib/departamentos'

const carregarConfigDocumentos = vi.fn()
const carregarConfigCracha = vi.fn()
const carregarPosto = vi.fn()
const carregarTurnoERegime = vi.fn()
const carregarNomeEmpresa = vi.fn()
const buscarDataUrlPublica = vi.fn()
const salvarConfigDocumentos = vi.fn()

vi.mock('@/lib/colaboradores/documentosAdmissaoDados', () => ({
  buscarDataUrlPublica: (...args: unknown[]) => buscarDataUrlPublica(...args),
  carregarConfigDocumentos: (...args: unknown[]) => carregarConfigDocumentos(...args),
  carregarNomeEmpresa: (...args: unknown[]) => carregarNomeEmpresa(...args),
  carregarPosto: (...args: unknown[]) => carregarPosto(...args),
  carregarTurnoERegime: (...args: unknown[]) => carregarTurnoERegime(...args),
  salvarConfigDocumentos: (...args: unknown[]) => salvarConfigDocumentos(...args),
}))
vi.mock('@/lib/ceu/crachasDados', () => ({
  carregarConfigCracha: (...args: unknown[]) => carregarConfigCracha(...args),
  carregarFotoDataUrl: vi.fn(async () => null),
}))
vi.mock('@/lib/ceu/crachasImpressao', () => ({ imprimirDocumentoHtml: vi.fn(async () => undefined) }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }))

import { DocumentosApresentacaoDialog } from './DocumentosApresentacaoDialog'

const posto: DepartamentoFuzzy = {
  id: 'posto-1',
  nome: 'Condomínio Teste',
  nome_curto: 'TESTE',
  empresa_id: 'empresa-1',
  status: 'Ativo',
}

const colaborador = {
  id: 'colaborador-1',
  nome_completo: 'Fabiano Lopes Vieira',
  cargo: 'ASG',
  cargo_cracha: null,
  departamento: 'CONDOMINIO TESTE',
  departamento_id: posto.id,
  empresa_id: posto.empresa_id,
  foto_path: null,
  foto_foco: null,
  horario_quadro: null,
}

function renderizar() {
  return render(
    <DocumentosApresentacaoDialog
      aberto
      onFechar={() => {}}
      colaborador={colaborador}
      departamentos={[posto]}
      podeSalvarPadrao={false}
    />,
  )
}

describe('DocumentosApresentacaoDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { value: () => {}, configurable: true })
    carregarConfigDocumentos.mockResolvedValue(CONFIG_DOCUMENTOS_PADRAO)
    carregarConfigCracha.mockResolvedValue(null)
    carregarPosto.mockResolvedValue({
      ...posto,
      endereco: 'Rua João Batista da Costa, 450',
      bairro: 'Pendotiba',
      cidade: 'Niterói',
    })
    carregarTurnoERegime.mockResolvedValue({ turno: '07h às 16h TESTE', regime: '5x2' })
    carregarNomeEmpresa.mockResolvedValue('PLENA EA FACILITIES SERVIÇOS LTDA.')
    buscarDataUrlPublica.mockResolvedValue('data:image/png;base64,LOGO')
    salvarConfigDocumentos.mockResolvedValue(undefined)
  })

  it('preenche uma vez e gera carta, guia e aviso com os mesmos dados', async () => {
    renderizar()

    expect(await screen.findByDisplayValue('Rua João Batista da Costa, 450, Pendotiba, Niterói')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Orientador'), {
      target: { value: 'Encarregada Lourene Morais' },
    })
    fireEvent.change(screen.getByLabelText('Substituindo (opcional)'), {
      target: { value: 'Francisco das Chagas Silva' },
    })
    fireEvent.change(screen.getByLabelText('Treinamento em horário diferente (opcional)'), {
      target: { value: '05/01/2027, das 08h às 12h' },
    })

    fireEvent.click(screen.getByRole('button', { name: 'Pré-visualizar' }))
    const previaCarta = await screen.findByTitle('Pré-visualização')
    expect(previaCarta).toHaveAttribute('srcdoc', expect.stringContaining('Apresentação de Colaborador'))
    expect(previaCarta).toHaveAttribute('srcdoc', expect.stringContaining('Fabiano Lopes Vieira'))

    fireEvent.click(screen.getByRole('button', { name: 'Voltar e editar' }))
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Guia do colaborador' }), { button: 0, ctrlKey: false })
    fireEvent.click(screen.getByRole('button', { name: 'Pré-visualizar' }))
    const previaGuia = await screen.findByTitle('Pré-visualização')
    expect(previaGuia).toHaveAttribute('srcdoc', expect.stringContaining('Guia de boas-vindas'))
    expect(previaGuia).toHaveAttribute('srcdoc', expect.stringContaining('Encarregada Lourene Morais'))
    expect(previaGuia).toHaveAttribute('srcdoc', expect.stringContaining('Francisco das Chagas Silva'))
    expect(previaGuia).toHaveAttribute('srcdoc', expect.stringContaining('Treinamento em horário diferente'))
    expect(previaGuia).toHaveAttribute('srcdoc', expect.stringContaining('05/01/2027, das 08h às 12h'))

    fireEvent.click(screen.getByRole('button', { name: 'Voltar e editar' }))
    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Aviso à equipe' }), { button: 0, ctrlKey: false })
    const aviso = screen.getByLabelText('Texto do aviso') as HTMLTextAreaElement
    expect(aviso.value).toContain('Fabiano Lopes Vieira')
    expect(aviso.value).toContain('Encarregada Lourene Morais')
    expect(aviso.value).toContain('substituindo Francisco das Chagas Silva')
    expect(aviso.value).toContain('com treinamento em 05/01/2027, das 08h às 12h')
  })

  it('copia o e-mail ao cliente e o aviso à equipe', async () => {
    const writeText = vi.fn(async (texto: string) => {
      void texto
    })
    Object.assign(navigator, { clipboard: { writeText } })
    renderizar()
    await screen.findByDisplayValue('Rua João Batista da Costa, 450, Pendotiba, Niterói')

    fireEvent.click(screen.getByRole('button', { name: 'Copiar texto do e-mail' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1))
    expect(writeText.mock.calls[0][0]).toContain('Assunto: Apresentação de colaborador')
    expect(writeText.mock.calls[0][0]).toContain('Fabiano Lopes')

    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Aviso à equipe' }), { button: 0, ctrlKey: false })
    fireEvent.click(await screen.findByRole('button', { name: 'Copiar texto' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2))
    expect(writeText.mock.calls[1][0]).toContain('o(a) novo(a) colaborador(a) ASG Fabiano Lopes Vieira')
  })

  it('permite digitar outro inspetor e usa essa pessoa no guia e no aviso', async () => {
    carregarConfigDocumentos.mockResolvedValue({
      ...CONFIG_DOCUMENTOS_PADRAO,
      porPosto: { [posto.id]: { tutor: '', inspetor: 'Carlos Mendes' } },
    })
    renderizar()

    const nomeOutro = (await screen.findByLabelText('Nome do outro inspetor')) as HTMLInputElement
    expect(nomeOutro.value).toBe('Carlos Mendes')
    fireEvent.change(nomeOutro, { target: { value: 'Carlos Mendes' } })
    fireEvent.change(screen.getByLabelText('Tratamento do inspetor'), {
      target: { value: 'Inspetor' },
    })
    fireEvent.change(screen.getByLabelText('Telefone do outro inspetor (opcional)'), {
      target: { value: '(21) 98888-7777' },
    })

    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Aviso à equipe' }), { button: 0, ctrlKey: false })
    const aviso = (await screen.findByLabelText('Texto do aviso')) as HTMLTextAreaElement
    expect(aviso.value).toContain('Orientação: Inspetor Carlos Mendes')

    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Guia do colaborador' }), { button: 0, ctrlKey: false })
    fireEvent.click(await screen.findByRole('button', { name: 'Pré-visualizar' }))
    const previaGuia = await screen.findByTitle('Pré-visualização')
    expect(previaGuia).toHaveAttribute('srcdoc', expect.stringContaining('(21) 98888-7777 (Inspetor Carlos Mendes)'))
  })
})
