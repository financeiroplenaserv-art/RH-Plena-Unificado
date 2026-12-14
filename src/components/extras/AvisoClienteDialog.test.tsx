import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const carregarPostoAviso = vi.fn()
const carregarFotoColaborador = vi.fn()
const carregarLogoAviso = vi.fn()
const registrarComunicacaoExtra = vi.fn()

vi.mock('@/lib/extras/avisoClienteDados', () => ({
  carregarPostoAviso: (...a: unknown[]) => carregarPostoAviso(...a),
  carregarFotoColaborador: (...a: unknown[]) => carregarFotoColaborador(...a),
  carregarLogoAviso: (...a: unknown[]) => carregarLogoAviso(...a),
  registrarComunicacaoExtra: (...a: unknown[]) => registrarComunicacaoExtra(...a),
}))
const gerarCartaoAviso = vi.fn()
vi.mock('@/lib/extras/avisoClienteCartao', () => ({
  gerarCartaoAviso: (...a: unknown[]) => gerarCartaoAviso(...a),
}))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }))

import { AvisoClienteDialog, type ExtraAviso } from './AvisoClienteDialog'

const extraBase: ExtraAviso = {
  id: 'ex1',
  data_ocorrencia: '2020-01-02',
  departamento_id: 'd1',
  departamento_nome: 'Condomínio Abaeté',
  posto: 'ABAETÉ',
  categoria: 'Portaria',
  motivo: 'Atestado',
  colaborador_ausente_nome: 'João da Silva',
  colaborador_ausente_id: 'a1',
  substituto_id: 's1',
  substituto_nome: 'Pedro Souza',
  comunicacao_detalhes: null,
}

const postoComDoisContatos = {
  posto: 'ABAETÉ',
  empresaId: 'e1',
  contatos: {
    nome_contato: 'Carla',
    telefone_contato: '(21) 98765-4321',
    nome_contato_2: 'Rui',
    telefone_contato_2: '21 97777-0000',
  },
}

function previa() {
  return screen.getByTestId('previa-mensagem').textContent ?? ''
}

describe('AvisoClienteDialog', () => {
  let abrir: ReturnType<typeof vi.fn>

  beforeEach(() => {
    vi.clearAllMocks()
    carregarPostoAviso.mockResolvedValue(postoComDoisContatos)
    carregarFotoColaborador.mockResolvedValue({ fotoDataUrl: null, foco: null })
    carregarLogoAviso.mockResolvedValue(null)
    // Padrão: o cartão não sai (texto completo). Testes com cartão sobrescrevem.
    gerarCartaoAviso.mockRejectedValue(new Error('sem canvas'))
    registrarComunicacaoExtra.mockResolvedValue(undefined)
    abrir = vi.fn(() => ({ opener: {} }))
    vi.stubGlobal('open', abrir)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('sem cartão: pré-seleciona o contato principal e vai o texto completo', async () => {
    render(<AvisoClienteDialog aberto onOpenChange={() => {}} extra={extraBase} />)
    await waitFor(() => expect(screen.getByLabelText('Nome — Contato principal do posto')).toHaveValue('Carla'))
    expect(screen.getByLabelText('Telefone (WhatsApp) — Contato principal do posto')).toHaveValue('(21) 98765-4321')
    expect(await screen.findByText('Não foi possível gerar o cartão: vai o texto completo.')).toBeInTheDocument()
    expect(previa()).toContain('Prezado(a) Carla!')
    expect(previa()).toContain('*Comunicado de substituição*')
    expect(previa()).toContain('*João Silva*, da equipe do posto, precisou se ausentar em 02/01 por motivo particular.')
    expect(previa()).toContain('a Plena designou *Pedro Souza*')
    expect(previa()).toContain('*Posto:* ABAETÉ')
    expect(previa()).not.toContain('Atestado')
    expect(screen.queryByText(/Motivo na mensagem/)).not.toBeInTheDocument()
  })

  it('com cartão: mensagem curta e foto do ausente e do substituto', async () => {
    gerarCartaoAviso.mockResolvedValue(new Blob(['x'], { type: 'image/png' }))
    render(<AvisoClienteDialog aberto onOpenChange={() => {}} extra={extraBase} />)
    await waitFor(() => expect(previa()).toContain('Segue o comunicado de'))
    expect(previa()).toContain('Segue o comunicado de substituição da nossa equipe no ABAETÉ.')
    expect(previa()).not.toContain('*Posto:*')
    expect(carregarFotoColaborador).toHaveBeenCalledWith('a1')
    expect(carregarFotoColaborador).toHaveBeenCalledWith('s1')
    const comunicado = gerarCartaoAviso.mock.calls[0][0].comunicado
    expect(comunicado.titulo).toBe('Comunicado de substituição')
    expect(comunicado.rotuloAusente).toBe('Ausente em 02/01')
    expect(screen.getByText('Sem foto no cadastro: João Silva, Pedro Souza (vai com silhueta).')).toBeInTheDocument()
  })

  it('2º contato: desmarcar o principal e marcar o 2º troca a mensagem para ele', async () => {
    render(<AvisoClienteDialog aberto onOpenChange={() => {}} extra={extraBase} />)
    await waitFor(() => expect(screen.getByLabelText('Nome — Contato principal do posto')).toHaveValue('Carla'))
    expect(screen.getByLabelText('2º contato do posto')).not.toBeChecked()
    fireEvent.click(screen.getByLabelText('2º contato do posto'))
    expect(screen.getByLabelText('Nome — 2º contato do posto')).toHaveValue('Rui')
    expect(screen.getByLabelText('Telefone (WhatsApp) — 2º contato do posto')).toHaveValue('(21) 97777-0000')
    // Os dois marcados: a prévia é a do primeiro da fila.
    expect(previa()).toContain('Prezado(a) Carla!')
    fireEvent.click(screen.getByLabelText('Contato principal do posto'))
    expect(previa()).toContain('Prezado(a) Rui!')
  })

  it('outra pessoa: campos livres; ao abrir a conversa já anota hora e para quem', async () => {
    const onRegistrado = vi.fn()
    const onOpenChange = vi.fn()
    render(<AvisoClienteDialog aberto onOpenChange={onOpenChange} extra={extraBase} onRegistrado={onRegistrado} />)
    await waitFor(() => expect(screen.getByLabelText('Nome — Contato principal do posto')).toHaveValue('Carla'))
    fireEvent.click(screen.getByRole('button', { name: /Adicionar outra pessoa/ }))
    expect(screen.getByLabelText('Nome — Outra pessoa 1')).toHaveValue('')
    expect(screen.getByText('Outra pessoa vale só para este envio; o cadastro do posto não muda.')).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('Contato principal do posto'))
    fireEvent.change(screen.getByLabelText('Nome — Outra pessoa 1'), { target: { value: 'Síndico Marcos' } })
    fireEvent.change(screen.getByLabelText('Telefone (WhatsApp) — Outra pessoa 1'), { target: { value: '21 99111-2222' } })
    expect(previa()).toContain('Prezado(a) Síndico Marcos!')
    fireEvent.click(screen.getByRole('button', { name: /Abrir WhatsApp/ }))
    await waitFor(() => expect(abrir).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(registrarComunicacaoExtra).toHaveBeenCalledTimes(1))
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(registrarComunicacaoExtra.mock.calls[0][1].comunicacao_detalhes).toBe('Enviado para Síndico Marcos')
    expect(await screen.findByText(/Anotado no lançamento: WhatsApp às/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Pronto' }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(registrarComunicacaoExtra).toHaveBeenCalledTimes(1)
    expect(abrir.mock.calls[0][0]).toMatch(/^https:\/\/web\.whatsapp\.com\/send\?phone=5521991112222&text=/)
    expect(decodeURIComponent(String(abrir.mock.calls[0][0]))).toContain('Prezado(a) Síndico Marcos!')
    expect(registrarComunicacaoExtra.mock.calls[0][0]).toBe('ex1')
    expect(registrarComunicacaoExtra.mock.calls[0][1]).toMatchObject({ comunicacao_tipo: 'WhatsApp' })
    expect(onRegistrado).toHaveBeenCalled()
  })

  describe('envio em sequência (várias pessoas)', () => {
    async function prepararTres() {
      const onOpenChange = vi.fn()
      const dialog = render(<AvisoClienteDialog aberto onOpenChange={onOpenChange} extra={extraBase} exigirDeclaracao />)
      await waitFor(() => expect(screen.getByLabelText('Nome — Contato principal do posto')).toHaveValue('Carla'))
      fireEvent.click(screen.getByLabelText('2º contato do posto'))
      fireEvent.click(screen.getByRole('button', { name: /Adicionar outra pessoa/ }))
      fireEvent.change(screen.getByLabelText('Nome — Outra pessoa 1'), { target: { value: 'Marcos' } })
      fireEvent.change(screen.getByLabelText('Telefone (WhatsApp) — Outra pessoa 1'), { target: { value: '21 99111-2222' } })
      return { onOpenChange, dialog }
    }
    const textoAberto = (i: number) => decodeURIComponent(String(abrir.mock.calls[i][0]))

    it('envia um de cada vez, com saudação própria, e acumula o registro', async () => {
      const { onOpenChange } = await prepararTres()
      const botao1 = screen.getByRole('button', { name: /Abrir WhatsApp para Carla \(1 de 3\)/ })
      fireEvent.click(botao1)
      await waitFor(() => expect(registrarComunicacaoExtra).toHaveBeenCalledTimes(1))
      expect(registrarComunicacaoExtra.mock.calls[0][1].comunicacao_detalhes).toBe(
        'Enviado para Carla',
      )
      expect(await screen.findByText(/Enviado para Carla às \d{2}:\d{2}/)).toBeInTheDocument()
      expect(screen.getByText('Falta enviar para 2 pessoas. Você pode parar por aqui.')).toBeInTheDocument()
      // A prévia já é a do próximo.
      expect(previa()).toContain('Prezado(a) Rui!')

      fireEvent.click(screen.getByRole('button', { name: /Enviar para o próximo: Rui \(2 de 3\)/ }))
      await waitFor(() => expect(registrarComunicacaoExtra).toHaveBeenCalledTimes(2))
      fireEvent.click(await screen.findByRole('button', { name: /Enviar para o próximo: Marcos \(3 de 3\)/ }))
      await waitFor(() => expect(registrarComunicacaoExtra).toHaveBeenCalledTimes(3))

      expect(abrir).toHaveBeenCalledTimes(3)
      expect(textoAberto(0)).toContain('phone=5521987654321')
      expect(textoAberto(0)).toContain('Prezado(a) Carla!')
      expect(textoAberto(1)).toContain('phone=5521977770000')
      expect(textoAberto(1)).toContain('Prezado(a) Rui!')
      expect(textoAberto(2)).toContain('phone=5521991112222')
      expect(textoAberto(2)).toContain('Prezado(a) Marcos!')
      // Mesma aba nomeada nas três conversas.
      expect(abrir.mock.calls.every(c => c[1] === 'corh-whatsapp')).toBe(true)

      const detalhes = registrarComunicacaoExtra.mock.calls[2][1].comunicacao_detalhes as string
      expect(detalhes).toMatch(
        /^Enviado para Carla às \d{2}:\d{2}, Rui às \d{2}:\d{2}, Marcos às \d{2}:\d{2}$/,
      )
      expect(await screen.findByText('Pronto', { selector: 'button' })).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Pronto' }))
      expect(onOpenChange).toHaveBeenCalledWith(false)
    })

    it('"Não consegui enviar" para um de dois: regrava só com quem recebeu', async () => {
      await prepararTres()
      fireEvent.click(screen.getByRole('button', { name: /Abrir WhatsApp para Carla/ }))
      await waitFor(() => expect(registrarComunicacaoExtra).toHaveBeenCalledTimes(1))
      fireEvent.click(await screen.findByRole('button', { name: /Enviar para o próximo: Rui/ }))
      await waitFor(() => expect(registrarComunicacaoExtra).toHaveBeenCalledTimes(2))
      fireEvent.click(screen.getByRole('button', { name: 'Não consegui enviar para Rui' }))
      await waitFor(() => expect(registrarComunicacaoExtra).toHaveBeenCalledTimes(3))
      expect(registrarComunicacaoExtra.mock.calls[2][1].comunicacao_detalhes).toBe('Enviado para Carla')
      expect(screen.queryByText(/Enviado para Rui/)).not.toBeInTheDocument()
    })

    it('"Não consegui enviar" para o único: leva à declaração e grava "Não enviado"', async () => {
      const onOpenChange = vi.fn()
      // Reenvio (sem a trava original): mesmo assim, desfeito o envio, exige declarar.
      render(<AvisoClienteDialog aberto onOpenChange={onOpenChange} extra={extraBase} usuarioNome="Ana Mesa" />)
      await waitFor(() => expect(screen.getByLabelText('Nome — Contato principal do posto')).toHaveValue('Carla'))
      fireEvent.click(screen.getByRole('button', { name: /Abrir WhatsApp/ }))
      await waitFor(() => expect(registrarComunicacaoExtra).toHaveBeenCalledTimes(1))
      expect(registrarComunicacaoExtra.mock.calls[0][1].comunicacao_detalhes).toBe(
        'Enviado por Ana Mesa para Carla',
      )
      fireEvent.click(await screen.findByRole('button', { name: 'Não consegui enviar' }))
      expect(await screen.findByText('Não vou enviar agora', { selector: 'h2' })).toBeInTheDocument()
      // Fechar agora não é livre: continua cobrando a declaração.
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
      expect(onOpenChange).not.toHaveBeenCalled()
      if (!screen.queryByText('Não vou enviar agora', { selector: 'h2' })) {
        fireEvent.click(screen.getAllByRole('button', { name: 'Fechar' })[0])
      }
      expect(await screen.findByText('Não vou enviar agora', { selector: 'h2' })).toBeInTheDocument()
      fireEvent.click(screen.getByLabelText('Posto sem contato/telefone errado'))
      fireEvent.click(screen.getByLabelText(/Assumo a responsabilidade/))
      fireEvent.click(screen.getByRole('button', { name: 'Confirmar que não vou enviar' }))
      await waitFor(() => expect(registrarComunicacaoExtra).toHaveBeenCalledTimes(2))
      expect(registrarComunicacaoExtra.mock.calls[1][1]).toMatchObject({ comunicacao_tipo: 'Não enviado' })
      expect(registrarComunicacaoExtra.mock.calls[1][1].comunicacao_detalhes).toContain('declarado por Ana Mesa')
      expect(onOpenChange).toHaveBeenCalledWith(false)
    })

    it('parar no meio: fechar é livre depois do 1º envio anotado', async () => {
      const { onOpenChange } = await prepararTres()
      fireEvent.click(screen.getByRole('button', { name: /Abrir WhatsApp para Carla/ }))
      await screen.findByText(/Anotado no lançamento/)
      fireEvent.click(screen.getAllByRole('button', { name: 'Fechar' })[0])
      expect(onOpenChange).toHaveBeenCalledWith(false)
      expect(screen.queryByText('Não vou enviar agora', { selector: 'h2' })).not.toBeInTheDocument()
      expect(abrir).toHaveBeenCalledTimes(1)
    })

    it('antes do 1º envio a trava continua', async () => {
      const { onOpenChange } = await prepararTres()
      fireEvent.click(screen.getAllByRole('button', { name: 'Fechar' })[0])
      expect(await screen.findByText('Não vou enviar agora', { selector: 'h2' })).toBeInTheDocument()
      expect(onOpenChange).not.toHaveBeenCalled()
    })

    it('falha ao anotar o 2º envio: não perde quem já recebeu e o Concluir regrava a lista toda', async () => {
      await prepararTres()
      fireEvent.click(screen.getByRole('button', { name: /Abrir WhatsApp para Carla/ }))
      await screen.findByText(/Anotado no lançamento/)
      registrarComunicacaoExtra.mockRejectedValueOnce(new Error('Sem rede'))
      fireEvent.click(screen.getByRole('button', { name: /Enviar para o próximo: Rui/ }))
      expect(await screen.findByText(/não foi anotado no lançamento \(Sem rede\)/)).toBeInTheDocument()
      expect(screen.getByText(/Enviado para Carla/)).toBeInTheDocument()
      expect(screen.getByText(/Enviado para Rui/)).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Concluir' }))
      await waitFor(() => expect(registrarComunicacaoExtra).toHaveBeenCalledTimes(3))
      expect(registrarComunicacaoExtra.mock.calls[2][1].comunicacao_detalhes).toMatch(/Carla às \d{2}:\d{2}, Rui às \d{2}:\d{2}$/)
    })

    it('telefone inválido na vez de alguém: avisa e não abre a conversa', async () => {
      await prepararTres()
      fireEvent.change(screen.getByLabelText('Telefone (WhatsApp) — Contato principal do posto'), { target: { value: '123' } })
      fireEvent.click(screen.getByRole('button', { name: /Abrir WhatsApp para Carla/ }))
      await new Promise(r => setTimeout(r, 0))
      expect(abrir).not.toHaveBeenCalled()
      expect(registrarComunicacaoExtra).not.toHaveBeenCalled()
    })

    it('remover a outra pessoa tira da fila', async () => {
      await prepararTres()
      fireEvent.click(screen.getByRole('button', { name: 'Remover Outra pessoa 1' }))
      expect(screen.queryByLabelText('Nome — Outra pessoa 1')).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: /Abrir WhatsApp para Carla \(1 de 2\)/ })).toBeInTheDocument()
    })
  })

  it('sem telefone: avisa e não abre o WhatsApp', async () => {
    carregarPostoAviso.mockResolvedValue({ posto: 'ABAETÉ', empresaId: null, contatos: { nome_contato: 'Carla' } })
    render(<AvisoClienteDialog aberto onOpenChange={() => {}} extra={extraBase} />)
    expect(await screen.findByText('Sem telefone. Informe um número com DDD.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Abrir WhatsApp/ }))
    await new Promise(r => setTimeout(r, 0))
    expect(abrir).not.toHaveBeenCalled()
    expect(registrarComunicacaoExtra).not.toHaveBeenCalled()
  })

  it('sem substituto: comunicado de ausência, só a foto do ausente', async () => {
    gerarCartaoAviso.mockResolvedValue(new Blob(['x'], { type: 'image/png' }))
    render(
      <AvisoClienteDialog
        aberto
        onOpenChange={() => {}}
        extra={{ ...extraBase, substituto_id: null, substituto_nome: 'SEM NOME' }}
      />,
    )
    await waitFor(() => expect(previa()).toContain('Segue o comunicado de'))
    expect(previa()).toContain('Segue o comunicado de ausência da nossa equipe no ABAETÉ.')
    expect(carregarFotoColaborador).toHaveBeenCalledTimes(1)
    expect(carregarFotoColaborador).toHaveBeenCalledWith('a1')
    const comunicado = gerarCartaoAviso.mock.calls[0][0].comunicado
    expect(comunicado.substituto).toBeNull()
    expect(comunicado.paragrafos[1][0].texto).toContain('Estamos providenciando a cobertura')
  })

  it('correção: título e mensagem curta de correção', async () => {
    gerarCartaoAviso.mockResolvedValue(new Blob(['x'], { type: 'image/png' }))
    render(<AvisoClienteDialog aberto onOpenChange={() => {}} extra={extraBase} correcao />)
    expect(screen.getByText('Enviar correção ao cliente')).toBeInTheDocument()
    await waitFor(() =>
      expect(previa()).toContain('Segue o comunicado corrigido da nossa equipe no ABAETÉ. Ele substitui o enviado anteriormente.'),
    )
    expect(gerarCartaoAviso.mock.calls[0][0].comunicado.titulo).toBe('Comunicado de substituição (correção)')
  })

  it('telefone sujo (caso ABAETÉ): escolhe o número e avisa que falta o DDD', async () => {
    carregarPostoAviso.mockResolvedValue({
      posto: 'ABAETÉ',
      empresaId: null,
      contatos: { nome_contato: 'SR. RODRIGO KEZEN LEITE (SÍNDICO BLOCO 3)', telefone_contato: '978355709 / (96460-4375 SR. PAULO' },
    })
    render(<AvisoClienteDialog aberto onOpenChange={() => {}} extra={extraBase} />)
    await waitFor(() => expect(screen.getByLabelText('Nome — Contato principal do posto')).toHaveValue('SR. RODRIGO KEZEN LEITE'))
    expect(previa()).toContain('Prezado(a) SR. RODRIGO KEZEN LEITE!')
    expect(screen.getByLabelText('Telefone (WhatsApp) — Contato principal do posto')).toHaveValue('97835-5709')
    expect(screen.getByText('Falta o DDD — informe com DDD.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '96460-4375' }))
    expect(screen.getByLabelText('Telefone (WhatsApp) — Contato principal do posto')).toHaveValue('96460-4375')
    fireEvent.click(screen.getByRole('button', { name: /Abrir WhatsApp/ }))
    await new Promise(r => setTimeout(r, 0))
    expect(abrir).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Telefone (WhatsApp) — Contato principal do posto'), { target: { value: '(21) 96460-4375' } })
    expect(screen.queryByText('Falta o DDD — informe com DDD.')).not.toBeInTheDocument()
  })

  it('computador com cartão: dois passos na própria janela', async () => {
    gerarCartaoAviso.mockResolvedValue(new Blob(['x'], { type: 'image/png' }))
    const escrever = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('ClipboardItem', class { itens: unknown; constructor(itens: unknown) { this.itens = itens } })
    Object.defineProperty(navigator, 'clipboard', { value: { write: escrever }, configurable: true })
    const onOpenChange = vi.fn()
    render(<AvisoClienteDialog aberto onOpenChange={onOpenChange} extra={extraBase} />)
    const botao = await screen.findByRole('button', { name: /Copiar cartão e abrir conversa/ })
    await waitFor(() => expect(botao).not.toBeDisabled())
    fireEvent.click(botao)
    expect(await screen.findByText('Na conversa do WhatsApp, não aperte Enter: aperte Ctrl+V. O cartão aparece com o texto embaixo. Envie.')).toBeInTheDocument()
    expect(escrever).toHaveBeenCalledTimes(1)
    expect(abrir).toHaveBeenCalledTimes(1)
    expect(onOpenChange).not.toHaveBeenCalled()
    await waitFor(() => expect(registrarComunicacaoExtra).toHaveBeenCalledTimes(1))
    fireEvent.click(screen.getByRole('button', { name: /Copiar o cartão de novo/ }))
    await waitFor(() => expect(escrever).toHaveBeenCalledTimes(2))
    expect(await screen.findByText('Cartão copiado de novo.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Pronto' }))
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
    expect(registrarComunicacaoExtra).toHaveBeenCalledTimes(1)
  })

  it('sem cartão: não mostra o passo 2', async () => {
    render(<AvisoClienteDialog aberto onOpenChange={() => {}} extra={extraBase} />)
    await waitFor(() => expect(screen.getByLabelText('Nome — Contato principal do posto')).toHaveValue('Carla'))
    fireEvent.click(screen.getByRole('button', { name: /Abrir WhatsApp/ }))
    await waitFor(() => expect(abrir).toHaveBeenCalled())
    expect(screen.queryByText(/Ctrl\+V/)).not.toBeInTheDocument()
    expect(await screen.findByText(/Anotado no lançamento/)).toBeInTheDocument()
  })

  it('fechar sem abrir o WhatsApp (sem trava) não grava nada', async () => {
    const onOpenChange = vi.fn()
    render(<AvisoClienteDialog aberto onOpenChange={onOpenChange} extra={extraBase} />)
    await waitFor(() => expect(screen.getByLabelText('Nome — Contato principal do posto')).toHaveValue('Carla'))
    fireEvent.click(screen.getAllByRole('button', { name: 'Fechar' })[0])
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(registrarComunicacaoExtra).not.toHaveBeenCalled()
  })

  it('falha ao anotar: avisa, e o Concluir tenta de novo sem fechar enquanto falhar', async () => {
    registrarComunicacaoExtra.mockRejectedValue(new Error('Sem permissão'))
    const onOpenChange = vi.fn()
    render(<AvisoClienteDialog aberto onOpenChange={onOpenChange} extra={extraBase} />)
    await waitFor(() => expect(screen.getByLabelText('Nome — Contato principal do posto')).toHaveValue('Carla'))
    fireEvent.click(screen.getByRole('button', { name: /Abrir WhatsApp/ }))
    expect(await screen.findByText(/não foi anotado no lançamento \(Sem permissão\)/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Concluir' }))
    await waitFor(() => expect(registrarComunicacaoExtra).toHaveBeenCalledTimes(2))
    expect(onOpenChange).not.toHaveBeenCalled()
    registrarComunicacaoExtra.mockResolvedValue(undefined)
    fireEvent.click(screen.getByRole('button', { name: 'Concluir' }))
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
  })

  describe('trava do aviso (exigirDeclaracao)', () => {
    async function abrirComTrava(onOpenChange = vi.fn(), onRegistrado = vi.fn()) {
      render(
        <AvisoClienteDialog
          aberto
          onOpenChange={onOpenChange}
          extra={extraBase}
          exigirDeclaracao
          usuarioNome="Maria Gestora"
          onRegistrado={onRegistrado}
        />,
      )
      await waitFor(() => expect(screen.getByLabelText('Nome — Contato principal do posto')).toHaveValue('Carla'))
      fireEvent.click(screen.getAllByRole('button', { name: 'Fechar' })[0])
      expect(await screen.findByText('Não vou enviar agora', { selector: 'h2' })).toBeInTheDocument()
      return { onOpenChange, onRegistrado }
    }
    const confirmar = () => screen.getByRole('button', { name: 'Confirmar que não vou enviar' })

    it('fechar leva ao passo de declaração sem fechar a janela', async () => {
      const { onOpenChange } = await abrirComTrava()
      expect(onOpenChange).not.toHaveBeenCalled()
      expect(registrarComunicacaoExtra).not.toHaveBeenCalled()
      expect(confirmar()).toBeDisabled()
    })

    it('depois de abrir o WhatsApp (envio anotado), fechar é livre', async () => {
      const onOpenChange = vi.fn()
      render(<AvisoClienteDialog aberto onOpenChange={onOpenChange} extra={extraBase} exigirDeclaracao usuarioNome="Maria" />)
      await waitFor(() => expect(screen.getByLabelText('Nome — Contato principal do posto')).toHaveValue('Carla'))
      fireEvent.click(screen.getByRole('button', { name: /Abrir WhatsApp/ }))
      await waitFor(() => expect(registrarComunicacaoExtra).toHaveBeenCalledTimes(1))
      await screen.findByText(/Anotado no lançamento/)
      fireEvent.click(screen.getAllByRole('button', { name: 'Fechar' })[0])
      expect(onOpenChange).toHaveBeenCalledWith(false)
      expect(screen.queryByText('Não vou enviar agora', { selector: 'h2' })).not.toBeInTheDocument()
    })

    it('Esc também leva à declaração', async () => {
      const onOpenChange = vi.fn()
      render(<AvisoClienteDialog aberto onOpenChange={onOpenChange} extra={extraBase} exigirDeclaracao />)
      await waitFor(() => expect(screen.getByLabelText('Nome — Contato principal do posto')).toHaveValue('Carla'))
      fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })
      expect(await screen.findByText('Não vou enviar agora', { selector: 'h2' })).toBeInTheDocument()
      expect(onOpenChange).not.toHaveBeenCalled()
    })

    it('exige motivo e responsabilidade para confirmar', async () => {
      await abrirComTrava()
      fireEvent.click(screen.getByLabelText('Posto sem contato/telefone errado'))
      expect(confirmar()).toBeDisabled()
      fireEvent.click(screen.getByLabelText(/Assumo a responsabilidade/))
      expect(confirmar()).not.toBeDisabled()
    })

    it('"Outro" exige texto livre', async () => {
      await abrirComTrava()
      fireEvent.click(screen.getByLabelText('Outro'))
      fireEvent.click(screen.getByLabelText(/Assumo a responsabilidade/))
      expect(confirmar()).toBeDisabled()
      fireEvent.change(screen.getByLabelText('Qual o motivo?'), { target: { value: '   ' } })
      expect(confirmar()).toBeDisabled()
      fireEvent.change(screen.getByLabelText('Qual o motivo?'), { target: { value: 'Cliente de férias' } })
      expect(confirmar()).not.toBeDisabled()
    })

    it('confirmar grava "Não enviado" com o detalhe e fecha', async () => {
      const { onOpenChange, onRegistrado } = await abrirComTrava()
      fireEvent.click(screen.getByLabelText('Avisei por telefone/pessoalmente'))
      fireEvent.click(screen.getByLabelText(/Assumo a responsabilidade/))
      fireEvent.click(confirmar())
      await waitFor(() => expect(registrarComunicacaoExtra).toHaveBeenCalledTimes(1))
      expect(registrarComunicacaoExtra.mock.calls[0][0]).toBe('ex1')
      const registro = registrarComunicacaoExtra.mock.calls[0][1]
      expect(registro.comunicacao_tipo).toBe('Não enviado')
      expect(registro.comunicacao_data).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(registro.comunicacao_hora).toMatch(/^\d{2}:\d{2}$/)
      expect(registro.comunicacao_detalhes).toMatch(
        /^Aviso NÃO enviado — motivo: Avisei por telefone\/pessoalmente — declarado por Maria Gestora em \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/,
      )
      await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
      expect(onRegistrado).toHaveBeenCalledWith(registro)
    })

    it('erro ao gravar mostra o aviso e não fecha', async () => {
      registrarComunicacaoExtra.mockRejectedValue(new Error('Sem permissão'))
      const { onOpenChange } = await abrirComTrava()
      fireEvent.click(screen.getByLabelText('Cliente não quer ser avisado'))
      fireEvent.click(screen.getByLabelText(/Assumo a responsabilidade/))
      fireEvent.click(confirmar())
      expect(await screen.findByText(/Não foi possível registrar \(Sem permissão\)/)).toBeInTheDocument()
      expect(onOpenChange).not.toHaveBeenCalled()
    })

    it('"Voltar para enviar" retorna à tela do aviso', async () => {
      await abrirComTrava()
      fireEvent.click(screen.getByRole('button', { name: 'Voltar para enviar' }))
      expect(await screen.findByLabelText('Nome — Contato principal do posto')).toBeInTheDocument()
    })

    it('Concluir continua fechando direto', async () => {
      const onOpenChange = vi.fn()
      render(<AvisoClienteDialog aberto onOpenChange={onOpenChange} extra={extraBase} exigirDeclaracao />)
      await waitFor(() => expect(screen.getByLabelText('Nome — Contato principal do posto')).toHaveValue('Carla'))
      fireEvent.click(screen.getByRole('button', { name: /Abrir WhatsApp/ }))
      fireEvent.click(await screen.findByRole('button', { name: 'Concluir' }))
      await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false))
      expect(registrarComunicacaoExtra.mock.calls[0][1]).toMatchObject({ comunicacao_tipo: 'WhatsApp' })
    })
  })

  it('celular: compartilhar já anota o envio', async () => {
    gerarCartaoAviso.mockResolvedValue(new Blob(['x'], { type: 'image/png' }))
    const compartilhar = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (Linux; Android 14)', configurable: true })
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true })
    Object.defineProperty(navigator, 'share', { value: compartilhar, configurable: true })
    try {
      const onOpenChange = vi.fn()
      render(<AvisoClienteDialog aberto onOpenChange={onOpenChange} extra={extraBase} />)
      const botao = await screen.findByRole('button', { name: /Compartilhar no WhatsApp/ })
      await waitFor(() => expect(botao).not.toBeDisabled())
      fireEvent.click(botao)
      expect(await screen.findByText('Escolha o contato no WhatsApp e envie.')).toBeInTheDocument()
      expect(compartilhar).toHaveBeenCalledTimes(1)
      expect(abrir).not.toHaveBeenCalled()
      await waitFor(() => expect(registrarComunicacaoExtra).toHaveBeenCalledTimes(1))
      fireEvent.click(screen.getByRole('button', { name: 'Pronto' }))
      expect(onOpenChange).toHaveBeenCalledWith(false)
    } finally {
      const nav = navigator as unknown as Record<string, unknown>
      delete nav.userAgent
      delete nav.canShare
      delete nav.share
    }
  })
})
