import { useEffect, useMemo, useState } from 'react'
import { ClipboardCopy, Download, MessageCircle, Share2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ModuleButton } from '@/components/layout/ModuleShell'
import { agoraBrasil, hojeBrasil } from '@/lib/utils'
import {
  ehAparelhoMovel,
  escolherModoEnvio,
  faltaDdd,
  JANELA_WHATSAPP_WEB,
  linkWhatsApp,
  linkWhatsAppWeb,
  montarComunicado,
  montarMensagemAviso,
  nomeCurtoPessoa,
  nomeArquivoCartao,
  normalizarTelefoneWhatsApp,
  opcoesDestinatario,
  MOTIVOS_NAO_ENVIO,
  registroAvisoNaoEnviado,
  registroComunicacaoWhatsApp,
  saudacaoPorHora,
  temSubstituto,
  textoMotivoNaoEnvio,
  type IdDestinatario,
  type MotivoNaoEnvio,
  type OpcaoDestinatario,
  type ExtraAviso,
  type RegistroComunicacao,
} from '@/lib/extras/avisoCliente'
import { gerarCartaoAviso } from '@/lib/extras/avisoClienteCartao'
import {
  carregarFotoColaborador,
  carregarLogoAviso,
  carregarPostoAviso,
  registrarComunicacaoExtra,
  type DadosPostoAviso,
} from '@/lib/extras/avisoClienteDados'

export type { ExtraAviso }

interface Props {
  aberto: boolean
  onOpenChange: (aberto: boolean) => void
  extra: ExtraAviso | null
  /** Aviso de correção (substituto trocado depois do envio). */
  correcao?: boolean
  /** Chamado depois de gravar o registro da comunicação no extra. */
  onRegistrado?: (registro: RegistroComunicacao) => void
  /**
   * Trava do aviso: fechar sem "Concluir" leva ao passo "Não vou enviar agora"
   * (motivo + responsabilidade). Falso = fechar é livre (reenvio pelo botão).
   */
  exigirDeclaracao?: boolean
  /** Nome de quem está logado — vai no detalhe da declaração. */
  usuarioNome?: string
}

type SituacaoCartao = 'carregando' | 'pronto' | 'erro'

function podeCompartilharArquivo(arquivo: File): boolean {
  try {
    return typeof navigator !== 'undefined' && typeof navigator.canShare === 'function' && navigator.canShare({ files: [arquivo] })
  } catch {
    return false
  }
}

function podeCopiarImagem(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.clipboard?.write && typeof ClipboardItem !== 'undefined'
}

export function AvisoClienteDialog({
  aberto,
  onOpenChange,
  extra,
  correcao = false,
  onRegistrado,
  exigirDeclaracao = false,
  usuarioNome = '',
}: Props) {
  const [posto, setPosto] = useState<DadosPostoAviso | null>(null)
  const [erroPosto, setErroPosto] = useState<string | null>(null)
  const [destinoId, setDestinoId] = useState<IdDestinatario>('principal')
  const [nome, setNome] = useState('')
  const [telefone, setTelefone] = useState('')
  const [situacaoCartao, setSituacaoCartao] = useState<SituacaoCartao>('carregando')
  const [cartao, setCartao] = useState<Blob | null>(null)
  const [cartaoUrl, setCartaoUrl] = useState<string | null>(null)
  // Nomes (curtos) de quem está sem foto no cadastro — o cartão usa silhueta.
  const [semFoto, setSemFoto] = useState<string[]>([])
  const [enviando, setEnviando] = useState(false)
  // Passo 2 do modo computador: a janela fica aberta lembrando de colar o cartão
  // (o WhatsApp abre por cima e um toast passava despercebido — 12/12/2026).
  // Etapa final (depois de abrir/compartilhar). O registro da comunicação só é
  // gravado no "Concluir" — abrir a conversa não prova que a mensagem foi enviada
  // (em teste, abrir gravou "avisado" num extra real — 12/12/2026).
  //   colar: computador com cartão (lembra o Ctrl+V)
  //   texto: só o texto pelo link
  //   compartilhado: celular (Web Share)
  const [passo2, setPasso2] = useState<
    { tipo: 'colar' | 'texto' | 'compartilhado'; copiou: boolean; copiadoDeNovo: boolean } | null
  >(null)
  const [concluindo, setConcluindo] = useState(false)
  const [erroRegistro, setErroRegistro] = useState<string | null>(null)
  const [linkPendente, setLinkPendente] = useState<string | null>(null)
  const [tentouEnviar, setTentouEnviar] = useState(false)
  // Passo "Não vou enviar agora" (só com exigirDeclaracao).
  const [declarando, setDeclarando] = useState(false)
  const [motivoNaoEnvio, setMotivoNaoEnvio] = useState<MotivoNaoEnvio | null>(null)
  const [textoOutro, setTextoOutro] = useState('')
  const [assumiu, setAssumiu] = useState(false)
  const [gravandoDeclaracao, setGravandoDeclaracao] = useState(false)
  const [erroDeclaracao, setErroDeclaracao] = useState<string | null>(null)

  // Carrega posto/contatos e prepara o cartão a cada abertura.
  useEffect(() => {
    if (!aberto || !extra) return
    let cancelado = false
    setPosto(null)
    setErroPosto(null)
    setCartao(null)
    setPasso2(null)
    setLinkPendente(null)
    setTentouEnviar(false)
    setSemFoto([])
    setErroRegistro(null)
    setConcluindo(false)
    setDeclarando(false)
    setMotivoNaoEnvio(null)
    setTextoOutro('')
    setAssumiu(false)
    setGravandoDeclaracao(false)
    setErroDeclaracao(null)
    setSituacaoCartao('carregando')

    ;(async () => {
      let dadosPosto: DadosPostoAviso
      try {
        dadosPosto = await carregarPostoAviso(extra.departamento_id, extra.departamento_nome, extra.posto)
      } catch (err) {
        if (cancelado) return
        setErroPosto(err instanceof Error ? err.message : 'Erro ao carregar o posto')
        dadosPosto = { posto: (extra.posto ?? '').trim(), empresaId: null, contatos: {} }
      }
      if (cancelado) return
      setPosto(dadosPosto)
      const principal = opcoesDestinatario(dadosPosto.contatos)[0]
      setDestinoId('principal')
      setNome(principal.nome)
      setTelefone(principal.telefone)

      // Cartão sempre (com ou sem substituto); sem foto, silhueta.
      try {
        const comSub = temSubstituto(extra.substituto_nome)
        const [fotoAus, fotoSub, logo] = await Promise.all([
          carregarFotoColaborador(extra.colaborador_ausente_id),
          comSub ? carregarFotoColaborador(extra.substituto_id) : Promise.resolve({ fotoDataUrl: null, foco: null }),
          carregarLogoAviso(dadosPosto.empresaId),
        ])
        if (cancelado) return
        const faltando: string[] = []
        if (!fotoAus.fotoDataUrl) faltando.push(nomeCurtoPessoa(extra.colaborador_ausente_nome) || 'ausente')
        if (comSub && !fotoSub.fotoDataUrl) faltando.push(nomeCurtoPessoa(extra.substituto_nome) || 'substituto')
        setSemFoto(faltando)
        const blob = await gerarCartaoAviso({
          comunicado: montarComunicado({
            dataOcorrencia: extra.data_ocorrencia,
            hoje: hojeBrasil(),
            ausente: extra.colaborador_ausente_nome ?? '',
            substituto: extra.substituto_nome,
            posto: dadosPosto.posto,
            setor: extra.categoria ?? '',
            correcao,
          }),
          fotoAusenteDataUrl: fotoAus.fotoDataUrl,
          focoAusente: fotoAus.foco,
          fotoSubstitutoDataUrl: fotoSub.fotoDataUrl,
          focoSubstituto: fotoSub.foco,
          logoDataUrl: logo,
        })
        if (cancelado) return
        if (!blob) throw new Error('Cartão vazio')
        setCartao(blob)
        setSituacaoCartao('pronto')
      } catch (err) {
        console.error('Erro ao gerar o cartão do aviso:', err)
        if (!cancelado) setSituacaoCartao('erro')
      }
    })()

    return () => {
      cancelado = true
    }
  }, [aberto, extra, correcao])

  // URL de prévia do cartão (liberada ao trocar/fechar).
  useEffect(() => {
    if (!cartao || typeof URL.createObjectURL !== 'function') {
      setCartaoUrl(null)
      return
    }
    const url = URL.createObjectURL(cartao)
    setCartaoUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [cartao])

  const opcoes: OpcaoDestinatario[] = useMemo(() => opcoesDestinatario(posto?.contatos), [posto])

  const escolherDestino = (id: IdDestinatario) => {
    setDestinoId(id)
    const op = opcoes.find(o => o.id === id)
    setNome(op?.nome ?? '')
    setTelefone(op?.telefone ?? '')
  }

  const telefoneNormalizado = normalizarTelefoneWhatsApp(telefone)
  const telefonesDoDestino = opcoes.find(o => o.id === destinoId)?.telefones ?? []

  const mensagem = useMemo(() => {
    if (!extra) return ''
    return montarMensagemAviso({
      saudacao: saudacaoPorHora(agoraBrasil().getHours()),
      nomeContato: nome,
      posto: posto?.posto ?? (extra.posto ?? ''),
      dataOcorrencia: extra.data_ocorrencia,
      hoje: hojeBrasil(),
      setor: extra.categoria ?? '',
      ausente: extra.colaborador_ausente_nome ?? '',
      substituto: extra.substituto_nome,
      correcao,
      // Sem cartão (geração falhou): texto completo, com as frases do cartão.
      comCartao: situacaoCartao !== 'erro',
    })
  }, [extra, nome, posto, correcao, situacaoCartao])

  const ehCelular = typeof navigator !== 'undefined' && ehAparelhoMovel(navigator.userAgent, navigator.maxTouchPoints)
  const arquivoCartao = useMemo(
    () => (cartao && extra ? new File([cartao], nomeArquivoCartao(posto?.posto ?? '', extra.data_ocorrencia), { type: 'image/png' }) : null),
    [cartao, extra, posto],
  )
  const modo = escolherModoEnvio({
    ehCelular,
    podeCompartilharArquivo: arquivoCartao ? podeCompartilharArquivo(arquivoCartao) : false,
    temCartao: !!arquivoCartao,
  })

  /** "Concluir": grava o registro (data/hora = agora em Brasília) e fecha. Falha mantém a janela com o aviso. */
  const concluir = async () => {
    if (!extra || concluindo) return
    setConcluindo(true)
    setErroRegistro(null)
    const registro = registroComunicacaoWhatsApp(agoraBrasil(), extra.comunicacao_detalhes, correcao)
    try {
      await registrarComunicacaoExtra(extra.id, registro)
      toast.success(`Comunicação registrada: WhatsApp às ${registro.comunicacao_hora}`)
      onRegistrado?.(registro)
      onOpenChange(false)
    } catch (err) {
      const msg = `A comunicação não foi registrada no lançamento (${err instanceof Error ? err.message : 'erro'}). Anote no lançamento.`
      setErroRegistro(msg)
      toast.warning(msg, { duration: 8000 })
    } finally {
      setConcluindo(false)
    }
  }

  /**
   * Pedido de fechar (X, Esc, clique fora, botão Fechar). Com a trava, leva ao
   * passo de declaração; dentro dele, volta para o envio. "Concluir" e a
   * declaração confirmada fecham direto por onOpenChange(false).
   */
  const pedirFechar = (abrir: boolean) => {
    if (abrir) return onOpenChange(true)
    if (!exigirDeclaracao) return onOpenChange(false)
    if (gravandoDeclaracao) return
    setDeclarando(d => !d)
  }

  const motivoTexto = motivoNaoEnvio ? textoMotivoNaoEnvio(motivoNaoEnvio, textoOutro) : null
  const podeConfirmarDeclaracao = !!motivoTexto && assumiu && !gravandoDeclaracao

  const confirmarNaoEnvio = async () => {
    if (!extra || !motivoTexto || !assumiu || gravandoDeclaracao) return
    setGravandoDeclaracao(true)
    setErroDeclaracao(null)
    const registro = registroAvisoNaoEnviado(agoraBrasil(), motivoTexto, usuarioNome)
    try {
      await registrarComunicacaoExtra(extra.id, registro)
      toast.success('Registrado: aviso ao cliente não enviado')
      onRegistrado?.(registro)
      onOpenChange(false)
    } catch (err) {
      const msg = `Não foi possível registrar (${err instanceof Error ? err.message : 'erro'}). Tente de novo.`
      setErroDeclaracao(msg)
      toast.warning(msg, { duration: 8000 })
    } finally {
      setGravandoDeclaracao(false)
    }
  }

  // Chamada SEM await antes: o navegador só permite abrir a aba no mesmo
  // instante do clique (senão o bloqueador de pop-up barra).
  const abrirConversa = (link: string, alvo = '_blank') => {
    const janela = window.open(link, alvo)
    if (janela) {
      janela.opener = null
      janela.focus?.()
    } else {
      // Bloqueador de pop-up: deixa o link para a pessoa clicar.
      setLinkPendente(link)
    }
  }

  const baixarCartao = () => {
    if (!cartao || !extra) return
    const url = URL.createObjectURL(cartao)
    const a = document.createElement('a')
    a.href = url
    a.download = nomeArquivoCartao(posto?.posto ?? '', extra.data_ocorrencia)
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  // Inicia a cópia de forma síncrona (a área de transferência exige a página em
  // foco) e devolve a promessa; quem chama pode abrir a aba logo em seguida.
  const copiarCartao = (): Promise<boolean> => {
    if (!cartao || !podeCopiarImagem()) return Promise.resolve(false)
    try {
      return navigator.clipboard.write([new ClipboardItem({ 'image/png': cartao })]).then(
        () => true,
        (err) => {
          console.error('Erro ao copiar o cartão:', err)
          return false
        },
      )
    } catch (err) {
      console.error('Erro ao copiar o cartão:', err)
      return Promise.resolve(false)
    }
  }

  const copiarDeNovo = async () => {
    const copiou = await copiarCartao()
    setPasso2({ tipo: 'colar', copiou, copiadoDeNovo: copiou })
  }

  const enviar = async () => {
    setTentouEnviar(true)
    if (!extra) return
    if (!telefoneNormalizado) {
      toast.error('Telefone inválido: informe o número do WhatsApp com DDD.')
      return
    }
    setLinkPendente(null)
    const link = linkWhatsApp(telefoneNormalizado, mensagem)
    if (modo !== 'compartilhar' || !arquivoCartao) {
      // Computador: copia e abre NO MESMO INSTANTE do clique (nada de await antes).
      const copia = cartao ? copiarCartao() : null
      abrirConversa(linkWhatsAppWeb(telefoneNormalizado, mensagem), JANELA_WHATSAPP_WEB)
      if (copia) {
        setEnviando(true)
        const copiou = await copia
        setEnviando(false)
        setPasso2({ tipo: 'colar', copiou, copiadoDeNovo: false })
      } else {
        setPasso2({ tipo: 'texto', copiou: false, copiadoDeNovo: false })
      }
      return
    }
    setEnviando(true)
    try {
      if (modo === 'compartilhar' && arquivoCartao) {
        try {
          await navigator.share({ files: [arquivoCartao], text: mensagem })
          setPasso2({ tipo: 'compartilhado', copiou: false, copiadoDeNovo: false })
          return
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') return
          // Sem compartilhamento: segue pelo modo computador.
        }
      }
      if (cartao) {
        const copiou = await copiarCartao()
        setPasso2({ tipo: 'colar', copiou, copiadoDeNovo: false })
      } else {
        setPasso2({ tipo: 'texto', copiou: false, copiadoDeNovo: false })
      }
      abrirConversa(link)
    } finally {
      setEnviando(false)
    }
  }

  const textoSituacaoCartao: Record<SituacaoCartao, string> = {
    carregando: 'Preparando o cartão...',
    pronto: '',
    erro: 'Não foi possível gerar o cartão: vai o texto completo.',
  }

  const rotuloBotao =
    modo === 'compartilhar'
      ? 'Compartilhar no WhatsApp'
      : cartao
        ? passo2
          ? 'Abrir conversa de novo'
          : 'Copiar cartão e abrir conversa'
        : 'Abrir WhatsApp'
  const IconeBotao = modo === 'compartilhar' ? Share2 : MessageCircle

  return (
    <Dialog open={aberto} onOpenChange={pedirFechar}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        {declarando ? (
          <>
            <DialogHeader>
              <DialogTitle>Não vou enviar agora</DialogTitle>
              <DialogDescription>
                O cliente precisa saber da troca. Diga por que o aviso não será enviado por aqui.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <fieldset className="space-y-2">
                <legend className="mb-1 text-sm font-medium">Motivo</legend>
                {MOTIVOS_NAO_ENVIO.map(m => (
                  <label
                    key={m.id}
                    className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm transition-colors ${
                      motivoNaoEnvio === m.id ? 'border-primary bg-accent/40' : 'border-border hover:bg-accent/20'
                    }`}
                  >
                    <input
                      type="radio"
                      name="motivo-nao-envio"
                      value={m.id}
                      aria-label={m.rotulo}
                      checked={motivoNaoEnvio === m.id}
                      onChange={() => setMotivoNaoEnvio(m.id)}
                    />
                    {m.rotulo}
                  </label>
                ))}
              </fieldset>
              {motivoNaoEnvio === 'outro' && (
                <div className="space-y-1">
                  <Label htmlFor="aviso-motivo-outro">Qual o motivo?</Label>
                  <Input
                    id="aviso-motivo-outro"
                    value={textoOutro}
                    onChange={e => setTextoOutro(e.target.value)}
                    placeholder="Escreva o motivo"
                  />
                </div>
              )}
              <label className="flex cursor-pointer items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={assumiu}
                  onChange={e => setAssumiu(e.target.checked)}
                />
                Assumo a responsabilidade por não enviar o aviso ao cliente
              </label>
              {erroDeclaracao && (
                <p role="alert" className="text-sm font-medium text-red-600">
                  {erroDeclaracao}
                </p>
              )}
            </div>
            <DialogFooter className="gap-2 sm:gap-2">
              <ModuleButton type="button" variant="outline" onClick={() => setDeclarando(false)} disabled={gravandoDeclaracao}>
                Voltar para enviar
              </ModuleButton>
              <ModuleButton type="button" onClick={() => void confirmarNaoEnvio()} disabled={!podeConfirmarDeclaracao}>
                {gravandoDeclaracao ? 'Registrando...' : 'Confirmar que não vou enviar'}
              </ModuleButton>
            </DialogFooter>
          </>
        ) : (
        <>
        <DialogHeader>
          <DialogTitle>{correcao ? 'Enviar correção ao cliente' : 'Avisar cliente no WhatsApp'}</DialogTitle>
          <DialogDescription>
            {correcao
              ? 'O substituto mudou depois do aviso. Envie a correção para o cliente.'
              : 'Confira o destinatário e a mensagem antes de abrir a conversa.'}
          </DialogDescription>
        </DialogHeader>

        {!extra ? null : (
          <div className="space-y-5">
            {erroPosto && <p className="text-sm text-amber-700">{erroPosto}</p>}

            <fieldset className="space-y-2">
              <legend className="mb-1 text-sm font-medium">Para quem</legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {opcoes.map(o => (
                  <label
                    key={o.id}
                    className={`flex cursor-pointer flex-col rounded-lg border px-3 py-2 text-sm transition-colors ${
                      destinoId === o.id ? 'border-primary bg-accent/40' : 'border-border hover:bg-accent/20'
                    }`}
                  >
                    <span className="flex items-center gap-2 font-medium">
                      <input
                        type="radio"
                        name="destinatario-aviso"
                        value={o.id}
                        aria-label={o.rotulo}
                        checked={destinoId === o.id}
                        onChange={() => escolherDestino(o.id)}
                      />
                      {o.rotulo}
                    </span>
                    {o.id !== 'outro' && (
                      <span className="truncate pl-5 text-xs text-muted-foreground">
                        {[o.nome, o.telefones.length > 0 ? o.telefones.map(t => t.exibicao).join(' / ') : o.telefone]
                          .filter(Boolean)
                          .join(' · ') || 'Sem contato cadastrado'}
                      </span>
                    )}
                  </label>
                ))}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="aviso-nome">Nome</Label>
                  <Input id="aviso-nome" value={nome} onChange={e => setNome(e.target.value)} placeholder="Nome de quem recebe" />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="aviso-telefone">Telefone (WhatsApp)</Label>
                  <Input
                    id="aviso-telefone"
                    value={telefone}
                    onChange={e => setTelefone(e.target.value)}
                    placeholder="(21) 99999-9999"
                    inputMode="tel"
                  />
                </div>
              </div>
              {telefonesDoDestino.length > 1 && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-muted-foreground">Números no cadastro:</span>
                  {telefonesDoDestino.map(t => (
                    <button
                      key={t.exibicao}
                      type="button"
                      aria-pressed={telefone === t.exibicao}
                      onClick={() => setTelefone(t.exibicao)}
                      className={`rounded-full border px-3 py-1 tabular-nums transition-colors ${
                        telefone === t.exibicao ? 'border-primary bg-accent/40 font-medium' : 'border-border hover:bg-accent/20'
                      }`}
                    >
                      {t.exibicao}
                    </button>
                  ))}
                </div>
              )}
              {destinoId === 'outro' && (
                <p className="text-xs text-muted-foreground">Vale só para este envio; o cadastro do posto não muda.</p>
              )}
              {!telefoneNormalizado && (tentouEnviar || telefone.trim() !== '' || posto) && (
                <p role="alert" className="text-sm text-red-600">
                  {!telefone.trim()
                    ? 'Sem telefone. Informe um número com DDD.'
                    : faltaDdd(telefone)
                      ? 'Falta o DDD — informe com DDD.'
                      : 'Telefone inválido. Informe com DDD.'}
                </p>
              )}
            </fieldset>

            <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
              <div className="space-y-1">
                <p className="text-sm font-medium">Mensagem</p>
                <pre
                  data-testid="previa-mensagem"
                  className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-lg border bg-muted/30 p-3 font-sans text-sm"
                >
                  {mensagem}
                </pre>
              </div>
              <div className="space-y-1 sm:w-56">
                <p className="text-sm font-medium">Cartão</p>
                {situacaoCartao === 'pronto' && cartaoUrl ? (
                  <img src={cartaoUrl} alt="Cartão do comunicado" className="w-full rounded-lg border" />
                ) : (
                  <p className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
                    {situacaoCartao === 'pronto' ? 'Cartão pronto.' : textoSituacaoCartao[situacaoCartao]}
                  </p>
                )}
                {situacaoCartao === 'pronto' && semFoto.length > 0 && (
                  <p className="text-xs text-muted-foreground">Sem foto no cadastro: {semFoto.join(', ')} (vai com silhueta).</p>
                )}
              </div>
            </div>

            {modo === 'copiar_e_abrir' && !passo2 && cartao && (
              <ol className="list-decimal space-y-1 rounded-xl border-2 border-primary bg-accent/40 p-4 pl-8 text-sm">
                <li>
                  Clique em <span className="font-semibold">Copiar cartão e abrir conversa</span>.
                </li>
                <li>
                  No WhatsApp, <span className="font-semibold">não aperte Enter</span>: clique na caixa de mensagem e aperte{' '}
                  <span className="font-semibold">Ctrl+V</span>. O cartão aparece com o texto embaixo. Clique em enviar.
                </li>
                <li>
                  Volte a esta tela e clique em <span className="font-semibold">Concluir</span>.
                </li>
              </ol>
            )}
            {passo2 && (
              <div role="status" className="space-y-3 rounded-xl border-2 border-primary bg-accent/40 p-4">
                <p className="text-base font-semibold">
                  {passo2.tipo === 'colar'
                    ? passo2.copiou
                      ? 'Na conversa do WhatsApp, não aperte Enter: aperte Ctrl+V. O cartão aparece com o texto embaixo. Envie.'
                      : 'Não deu para copiar o cartão: use "Baixar cartão" e anexe na conversa pelo clipe.'
                    : passo2.tipo === 'compartilhado'
                      ? 'Enviou no WhatsApp? Clique em Concluir para registrar o aviso.'
                      : 'Envie a mensagem na conversa e clique em Concluir para registrar o aviso.'}
                </p>
                {passo2.tipo === 'colar' && (
                  <p className="text-sm text-muted-foreground">Depois de enviar, clique em Concluir para registrar o aviso.</p>
                )}
                {passo2.copiadoDeNovo && <p className="text-sm text-muted-foreground">Cartão copiado de novo.</p>}
                {erroRegistro && (
                  <p role="alert" className="text-sm font-medium text-red-600">
                    {erroRegistro}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  {passo2.tipo === 'colar' && (
                    <ModuleButton type="button" variant="outline" onClick={() => void copiarDeNovo()}>
                      <ClipboardCopy className="mr-2 h-4 w-4" />
                      Copiar o cartão de novo
                    </ModuleButton>
                  )}
                  <ModuleButton type="button" onClick={() => void concluir()} disabled={concluindo}>
                    {concluindo ? 'Registrando...' : 'Concluir'}
                  </ModuleButton>
                </div>
              </div>
            )}
            {linkPendente && (
              <p role="alert" className="rounded-lg border-2 border-red-500 p-3 text-sm font-medium text-red-700">
                O navegador bloqueou a nova aba.{' '}
                <a
                  href={linkPendente}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-primary underline"
                >
                  Abrir a conversa
                </a>
              </p>
            )}
          </div>
        )}

        <DialogFooter className="gap-2 sm:gap-2">
          <ModuleButton type="button" variant="outline" onClick={() => pedirFechar(false)}>
            Fechar
          </ModuleButton>
          {cartao && (
            <ModuleButton type="button" variant="outline" onClick={baixarCartao}>
              <Download className="mr-2 h-4 w-4" />
              Baixar cartão
            </ModuleButton>
          )}
          <ModuleButton
            type="button"
            variant={passo2 ? 'outline' : 'primary'}
            onClick={() => void enviar()}
            disabled={!extra || enviando || situacaoCartao === 'carregando'}
          >
            <IconeBotao className="mr-2 h-4 w-4" />
            {rotuloBotao}
          </ModuleButton>
        </DialogFooter>
        </>
        )}
      </DialogContent>
    </Dialog>
  )
}
