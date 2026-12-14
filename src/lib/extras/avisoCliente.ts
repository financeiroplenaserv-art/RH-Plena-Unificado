/**
 * Aviso ao cliente no WhatsApp quando há falta em Extras
 * (plano: docs/PLANO_AVISO_CLIENTE_EXTRAS.md; decisões da gestora de 09 e 12/12/2026).
 *
 * Lógica pura: texto da mensagem, saudação pelo horário de Brasília,
 * normalização do telefone para o link wa.me, opções de destinatário,
 * gatilhos (aviso / correção) e o registro da comunicação no extra.
 * O CORH não envia nada sozinho: abre a conversa com o texto pronto.
 */
import { SUBSTITUTO_SEM_NOME } from '@/types/extras'

export const FRASE_PROVIDENCIANDO = 'Estamos providenciando a cobertura e avisaremos assim que estiver confirmada.'
export const FRASE_ORGANIZANDO =
  'A Plena já está organizando a cobertura do posto e informará o nome do substituto assim que estiver confirmado.'
export const FRASE_FINAL = 'Seguimos plenamente à disposição.'
export const ASSINATURA = '*Plena Facilities*'

export type Saudacao = 'Bom dia' | 'Boa tarde' | 'Boa noite'

/** 00h–11h59 Bom dia; 12h–17h59 Boa tarde; 18h–23h59 Boa noite (hora de Brasília).
 *  Madrugada (0h–4h59) = Bom dia — decisão da gestora em 14/12/2026. */
export function saudacaoPorHora(hora: number): Saudacao {
  if (hora >= 0 && hora < 12) return 'Bom dia'
  if (hora >= 12 && hora < 18) return 'Boa tarde'
  return 'Boa noite'
}

/** 'AAAA-MM-DD' → 'dd/mm' (sem Date: evita o bug de fuso). */
export function diaMes(dataIso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dataIso || '')
  return m ? `${m[3]}/${m[2]}` : dataIso
}

/**
 * Telefone brasileiro → dígitos para o wa.me (55 + DDD + número).
 * Tolera máscaras, espaços, "+55", zero de DDD ("021...") e "0xx21".
 * Devolve null quando não dá para montar um número válido.
 */
export function normalizarTelefoneWhatsApp(telefone: string | null | undefined): string | null {
  if (!telefone) return null
  let d = telefone.replace(/\D/g, '')
  if (!d) return null
  d = d.replace(/^0+/, '')
  // Com 55 na frente: 55 + DDD (2) + 8 ou 9 dígitos.
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2)
  if (d.length !== 10 && d.length !== 11) return null
  const ddd = Number(d.slice(0, 2))
  if (ddd < 11 || ddd > 99) return null
  const numero = d.slice(2)
  // Celular com 9 dígitos começa com 9.
  if (numero.length === 9 && !numero.startsWith('9')) return null
  return `55${d}`
}

/** Link da conversa com o texto pronto. */
export function linkWhatsApp(telefoneNormalizado: string, texto: string): string {
  return `https://wa.me/${telefoneNormalizado}?text=${encodeURIComponent(texto)}`
}

/**
 * Computador: abre direto a conversa no WhatsApp Web (o wa.me passa por uma
 * página intermediária). Texto vazio abre a conversa sem mensagem pronta.
 */
export function linkWhatsAppWeb(telefoneNormalizado: string, texto: string): string {
  const base = `https://web.whatsapp.com/send?phone=${telefoneNormalizado}`
  return texto ? `${base}&text=${encodeURIComponent(texto)}` : base
}

/** Nome fixo da aba do WhatsApp Web: reabrir reaproveita a mesma aba. */
export const JANELA_WHATSAPP_WEB = 'corh-whatsapp'

// ---------------------------------------------------------------
// Destinatário
// ---------------------------------------------------------------

export type IdDestinatario = 'principal' | 'secundario' | 'outro'

export interface OpcaoDestinatario {
  id: IdDestinatario
  rotulo: string
  nome: string
  telefone: string
  /** Todos os números achados no cadastro (para escolher quando houver mais de um). */
  telefones: TelefoneExtraido[]
}

export interface ContatosPosto {
  nome_contato?: string | null
  telefone_contato?: string | null
  nome_contato_2?: string | null
  telefone_contato_2?: string | null
}

/**
 * Nome do contato para a saudação: o cadastro é texto livre e traz cargo/
 * observação entre parênteses ("SR. RODRIGO (SÍNDICO BLOCO 3)") — remove
 * o que está entre parênteses (inclusive parêntese não fechado) e espaços extras.
 */
export function limparNomeContato(nome: string | null | undefined): string {
  let t = nome ?? ''
  let anterior = ''
  while (anterior !== t) {
    anterior = t
    t = t.replace(/\([^()]*\)/g, ' ')
  }
  t = t.replace(/\([^)]*$/, ' ').replace(/\)/g, ' ')
  return t.replace(/\s+/g, ' ').trim()
}

export interface TelefoneExtraido {
  /** Para exibir e preencher o campo: "(21) 98765-4321" ou "97835-5709". */
  exibicao: string
  /** false = número sem DDD (nunca presumimos o DDD). */
  temDdd: boolean
}

function formatarTelefone(d: string): string {
  const fim = (n: string) => (n.length === 9 ? `${n.slice(0, 5)}-${n.slice(5)}` : `${n.slice(0, 4)}-${n.slice(4)}`)
  if (d.length === 10 || d.length === 11) return `(${d.slice(0, 2)}) ${fim(d.slice(2))}`
  return fim(d)
}

/** Classifica uma sequência de dígitos (sem DDD, com DDD, com 55). null = não é telefone. */
function classificarDigitos(bruto: string): TelefoneExtraido | null {
  let d = bruto.replace(/^0+/, '')
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2)
  if (d.length === 10 || d.length === 11) {
    if (!normalizarTelefoneWhatsApp(d)) return null
    return { exibicao: formatarTelefone(d), temDdd: true }
  }
  if (d.length === 8 || d.length === 9) {
    if (d.length === 9 && !d.startsWith('9')) return null
    return { exibicao: formatarTelefone(d), temDdd: false }
  }
  return null
}

/**
 * Divide um trecho só de dígitos/máscara que juntou dois números separados
 * por espaço ("21 98765-4321 21 97777-0000"): tenta o menor prefixo de
 * blocos que forme um número válido e segue com o resto.
 */
function dividirTrecho(blocos: string[]): TelefoneExtraido[] {
  if (blocos.length === 0) return []
  const tudo = blocos.join('').replace(/\D/g, '')
  const inteiro = classificarDigitos(tudo)
  if (inteiro) return [inteiro]
  for (let i = 1; i < blocos.length; i++) {
    const prefixo = classificarDigitos(blocos.slice(0, i).join('').replace(/\D/g, ''))
    if (prefixo) {
      const resto = dividirTrecho(blocos.slice(i))
      if (resto.length > 0) return [prefixo, ...resto]
    }
  }
  return []
}

/**
 * Todos os telefones de um texto livre do cadastro do posto (com ou sem
 * máscara, parênteses, DDD ou 55). Ignora nomes e outros textos; sem repetir.
 * Ex.: "978355709 / (96460-4375 SR. PAULO" → 97835-5709 e 96460-4375 (sem DDD).
 */
export function extrairTelefones(texto: string | null | undefined): TelefoneExtraido[] {
  const resultado: TelefoneExtraido[] = []
  const vistos = new Set<string>()
  for (const m of (texto ?? '').matchAll(/\+?\(?\d[\d\s().-]*\d/g)) {
    const blocos = m[0].split(/\s+/).filter(b => /\d/.test(b))
    for (const t of dividirTrecho(blocos)) {
      if (vistos.has(t.exibicao)) continue
      vistos.add(t.exibicao)
      resultado.push(t)
    }
  }
  return resultado
}

/** Número com 8 ou 9 dígitos: falta o DDD (não presumimos). */
export function faltaDdd(telefone: string | null | undefined): boolean {
  const d = (telefone ?? '').replace(/\D/g, '').replace(/^0+/, '')
  return d.length === 8 || d.length === 9
}

/**
 * Opções do seletor: contato principal (sempre listado, mesmo vazio — é o
 * padrão), 2º contato quando houver nome ou telefone, e "Outra pessoa".
 * "Outra pessoa" vale só para o envio — nunca grava no cadastro do posto.
 * O nome sai sem parênteses; o telefone é o 1º número achado no texto
 * (todos ficam em `telefones` para a pessoa escolher).
 */
export function opcoesDestinatario(contatos: ContatosPosto | null | undefined): OpcaoDestinatario[] {
  const c = contatos ?? {}
  const montar = (id: IdDestinatario, rotulo: string, nome: string | null | undefined, tel: string | null | undefined): OpcaoDestinatario => {
    const telefones = extrairTelefones(tel)
    return {
      id,
      rotulo,
      nome: limparNomeContato(nome),
      telefone: telefones[0]?.exibicao ?? (tel ?? '').trim(),
      telefones,
    }
  }
  const opcoes: OpcaoDestinatario[] = [montar('principal', 'Contato principal do posto', c.nome_contato, c.telefone_contato)]
  if ((c.nome_contato_2 ?? '').trim() || (c.telefone_contato_2 ?? '').trim()) {
    opcoes.push(montar('secundario', '2º contato do posto', c.nome_contato_2, c.telefone_contato_2))
  }
  opcoes.push({ id: 'outro', rotulo: 'Outra pessoa', nome: '', telefone: '', telefones: [] })
  return opcoes
}

// ---------------------------------------------------------------
// Mensagem
// ---------------------------------------------------------------

export function temSubstituto(substitutoNome: string | null | undefined): boolean {
  const nome = (substitutoNome ?? '').trim()
  return nome !== '' && nome.toUpperCase() !== SUBSTITUTO_SEM_NOME
}

// ---------------------------------------------------------------
// Comunicado (cartão e mensagem) — desenho aprovado em 12/12/2026
// ---------------------------------------------------------------

/** Data da falta em relação a hoje (Brasília). */
export type TempoFalta = 'hoje' | 'futuro' | 'passado'

export function tempoDaFalta(dataOcorrencia: string, hoje: string): TempoFalta {
  if (dataOcorrencia === hoje) return 'hoje'
  return dataOcorrencia > hoje ? 'futuro' : 'passado'
}

/** 'AAAA-MM-DD' → 'dd/mm/aaaa'. */
export function diaMesAno(dataIso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dataIso || '')
  return m ? `${m[3]}/${m[2]}/${m[1]}` : dataIso
}

const PARTICULAS = new Set(['da', 'de', 'do', 'das', 'dos', 'e', "d'"])

function capitalizar(palavra: string): string {
  const p = palavra.toLocaleLowerCase('pt-BR')
  return p.charAt(0).toLocaleUpperCase('pt-BR') + p.slice(1)
}

/**
 * Nome curto do cartão/mensagem: primeiro + segundo nome (pula "da/de/dos..."),
 * com iniciais maiúsculas. "LUIZ FERNANDO DA SILVA" → "Luiz Fernando";
 * "MARIA DA SILVA" → "Maria Silva".
 */
export function nomeCurtoPessoa(nome: string | null | undefined): string {
  const palavras = (nome ?? '').trim().split(/\s+/).filter(Boolean)
  if (palavras.length === 0) return ''
  const primeiro = palavras[0]
  const segundo = palavras.slice(1).find(p => !PARTICULAS.has(p.toLocaleLowerCase('pt-BR')))
  return [primeiro, segundo].filter(Boolean).map(p => capitalizar(p as string)).join(' ')
}

export type TipoComunicado = 'substituicao' | 'substituicao_programada' | 'ausencia' | 'ausencia_programada'

const NOME_COMUNICADO: Record<TipoComunicado, string> = {
  substituicao: 'Comunicado de substituição',
  substituicao_programada: 'Comunicado de substituição programada',
  ausencia: 'Comunicado de ausência',
  ausencia_programada: 'Comunicado de ausência programada',
}

/** Trecho de texto; `negrito` = nome da pessoa. */
export interface TrechoTexto {
  texto: string
  negrito?: boolean
}

export interface DadosComunicado {
  /** 'AAAA-MM-DD' da falta. */
  dataOcorrencia: string
  /** 'AAAA-MM-DD' de hoje em Brasília. */
  hoje: string
  ausente: string
  /** null/'SEM NOME' = sem substituto. */
  substituto: string | null
  posto: string
  setor: string
  correcao?: boolean
}

export interface Comunicado {
  tipo: TipoComunicado
  tempo: TempoFalta
  titulo: string
  /** "Hoje, dd/mm/aaaa" ou "Dia dd/mm/aaaa". */
  rotuloData: string
  rotuloAusente: string
  /** null quando não há substituto. */
  rotuloSubstituto: string | null
  ausente: string
  substituto: string | null
  paragrafos: TrechoTexto[][]
  ficha: { rotulo: string; valor: string }[]
  rodape: string
}

export function montarComunicado(d: DadosComunicado): Comunicado {
  const tempo = tempoDaFalta(d.dataOcorrencia, d.hoje)
  const comSub = temSubstituto(d.substituto)
  const futuro = tempo === 'futuro'
  const tipo: TipoComunicado = comSub
    ? futuro ? 'substituicao_programada' : 'substituicao'
    : futuro ? 'ausencia_programada' : 'ausencia'
  const ausente = nomeCurtoPessoa(d.ausente) || d.ausente.trim()
  const substituto = comSub ? nomeCurtoPessoa(d.substituto) || (d.substituto ?? '').trim() : null
  const dm = diaMes(d.dataOcorrencia)

  // Texto neutro: o cadastro não guarda gênero (decisão da gestora, 14/12/2026 —
  // nunca "o colaborador"/"a colaboradora" por palpite do nome).
  const p1: TrechoTexto[] =
    tempo === 'futuro'
      ? [
          { texto: 'Informamos com antecedência que ' },
          { texto: ausente, negrito: true },
          { texto: `, da equipe do posto, precisará se ausentar no dia ${dm} por motivo particular.` },
        ]
      : [
          { texto: 'Informamos que ' },
          { texto: ausente, negrito: true },
          { texto: tempo === 'hoje' ? ', da equipe do posto, precisou se ausentar hoje por motivo particular.' : `, da equipe do posto, precisou se ausentar em ${dm} por motivo particular.` },
        ]
  const p2: TrechoTexto[] = substituto
    ? [
        { texto: `Para assegurar a continuidade do atendimento, a Plena ${futuro ? 'já designou' : 'designou'} ` },
        { texto: substituto, negrito: true },
        { texto: ', profissional da nossa equipe, que seguirá a rotina do posto com o mesmo padrão de qualidade.' },
      ]
    : [{ texto: futuro ? FRASE_ORGANIZANDO : FRASE_PROVIDENCIANDO }]

  return {
    tipo,
    tempo,
    titulo: d.correcao ? `${NOME_COMUNICADO[tipo]} (correção)` : NOME_COMUNICADO[tipo],
    rotuloData: tempo === 'hoje' ? `Hoje, ${diaMesAno(d.dataOcorrencia)}` : `Dia ${diaMesAno(d.dataOcorrencia)}`,
    rotuloAusente: tempo === 'hoje' ? 'Ausente hoje' : tempo === 'futuro' ? 'Ausente no dia' : `Ausente em ${dm}`,
    rotuloSubstituto: substituto ? (tempo === 'hoje' ? 'Quem cobre hoje' : tempo === 'futuro' ? 'Quem vai cobrir' : 'Quem cobriu') : null,
    ausente,
    substituto,
    paragrafos: [p1, p2],
    ficha: [
      { rotulo: 'Posto', valor: d.posto.trim() || '—' },
      { rotulo: 'Setor', valor: d.setor.trim() || '—' },
    ],
    rodape: FRASE_FINAL,
  }
}

export interface DadosMensagemAviso extends DadosComunicado {
  saudacao: Saudacao
  /** Nome que vai em "Prezado(a) <nome>" (vazio → só "Prezado(a)"). */
  nomeContato: string
  /**
   * true (padrão) = o cartão vai junto: mensagem curta.
   * false = sem cartão (geração falhou): texto completo com as frases do cartão.
   */
  comCartao?: boolean
  /** Não é mais usado (o comunicado diz sempre "motivo particular"); mantido por compatibilidade. */
  motivo?: string
}

export function montarMensagemAviso(d: DadosMensagemAviso): string {
  const c = montarComunicado(d)
  const nome = d.nomeContato.trim()
  const abertura = nome ? `${d.saudacao}, Prezado(a) ${nome}!` : `${d.saudacao}, Prezado(a)!`
  const posto = d.posto.trim()
  const local = posto ? ` no ${posto}` : ''

  if (d.comCartao !== false) {
    const corpo = d.correcao
      ? `Segue o comunicado corrigido da nossa equipe${local}. Ele substitui o enviado anteriormente.`
      : `Segue o ${NOME_COMUNICADO[c.tipo].toLocaleLowerCase('pt-BR')} da nossa equipe${local}.`
    return [abertura, '', corpo, '', FRASE_FINAL, ASSINATURA].join('\n')
  }

  const paragrafo = (trechos: TrechoTexto[]) => trechos.map(t => (t.negrito ? `*${t.texto}*` : t.texto)).join('')
  const linhas = [`*${c.titulo}*`, '', abertura, '']
  if (d.correcao) linhas.push('Este comunicado substitui o enviado anteriormente.', '')
  for (const p of c.paragrafos) linhas.push(paragrafo(p), '')
  for (const f of c.ficha) linhas.push(`*${f.rotulo}:* ${f.valor}`)
  linhas.push('', FRASE_FINAL, ASSINATURA)
  return linhas.join('\n')
}

// ---------------------------------------------------------------
// Gatilhos
// ---------------------------------------------------------------

export interface ExtraParaAviso {
  colaborador_ausente_id?: string | null
  colaborador_ausente_nome?: string | null
  substituto_id?: string | null
  substituto_nome?: string | null
  comunicacao_tipo?: string | null
}

/** O aviso só se aplica a lançamento com falta (ausente informado). */
export function ofereceAvisoCliente(extra: ExtraParaAviso): boolean {
  return !!(extra.colaborador_ausente_id || (extra.colaborador_ausente_nome ?? '').trim())
}

/** Comunicação ao cliente já registrada (WhatsApp ou e-mail). */
export function temComunicacaoRegistrada(extra: Pick<ExtraParaAviso, 'comunicacao_tipo'>): boolean {
  return extra.comunicacao_tipo === 'WhatsApp' || extra.comunicacao_tipo === 'Email'
}

function chaveSubstituto(e: ExtraParaAviso): string {
  if (e.substituto_id) return `id:${e.substituto_id}`
  const nome = (e.substituto_nome ?? '').trim().toUpperCase()
  return nome ? `nome:${nome}` : 'vazio'
}

/**
 * Correção: o lançamento já tinha comunicação registrada ANTES da edição e o
 * substituto mudou (inclusive de/para "SEM NOME").
 */
export function deveOferecerCorrecao(antes: ExtraParaAviso, depois: ExtraParaAviso): boolean {
  if (!temComunicacaoRegistrada(antes)) return false
  if (!ofereceAvisoCliente(depois)) return false
  return chaveSubstituto(antes) !== chaveSubstituto(depois)
}

// ---------------------------------------------------------------
// Registro da comunicação no extra
// ---------------------------------------------------------------

export interface RegistroComunicacao {
  comunicacao_tipo: 'WhatsApp' | 'Não enviado'
  comunicacao_data: string
  comunicacao_hora: string
  comunicacao_detalhes: string | null
}

/**
 * Campos a gravar ao abrir o WhatsApp/compartilhar. Reenvio atualiza data e
 * hora (vale o último envio); os detalhes já escritos à mão são mantidos —
 * só preenche quando estão vazios.
 * @param agora Date de agoraBrasil() (componentes locais = Brasília)
 */
export function registroComunicacaoWhatsApp(
  agora: Date,
  detalhesAtuais: string | null | undefined,
  correcao = false,
  destinatario?: { nome?: string | null; telefone?: string | null },
  usuarioNome = '',
): RegistroComunicacao {
  const para = quem(destinatario)
  const automatico = `${inicioAutomatico(correcao, usuarioNome)}${para ? ` para ${para}` : ''}`
  return montarRegistroWhatsApp(agora, detalhesAtuais, automatico)
}

/**
 * Início do detalhe automático (decisão da gestora, 14/12/2026): só quem enviou
 * e para quem — "Enviado por Ana para Carla". O registro é gravado ao abrir a
 * conversa e quem enviou responde por ele ("Não consegui enviar" desfaz).
 * Certeza de entrega só com a API oficial do WhatsApp.
 */
function inicioAutomatico(correcao: boolean, usuarioNome: string): string {
  const por = usuarioNome.trim() ? ` por ${usuarioNome.trim()}` : ''
  return correcao ? `Correção enviada${por}` : `Enviado${por}`
}

/** Nome do destinatário (sem nome: o telefone). */
function quem(d?: { nome?: string | null; telefone?: string | null }): string {
  return (d?.nome ?? '').trim() || (d?.telefone ?? '').trim()
}

function dois(n: number): string {
  return String(n).padStart(2, '0')
}

/** 'HH:MM' de um Date de agoraBrasil() (componentes locais = Brasília). */
export function horaHHMM(agora: Date): string {
  return `${dois(agora.getHours())}:${dois(agora.getMinutes())}`
}

function montarRegistroWhatsApp(agora: Date, detalhesAtuais: string | null | undefined, automatico: string): RegistroComunicacao {
  const data = `${agora.getFullYear()}-${dois(agora.getMonth() + 1)}-${dois(agora.getDate())}`
  // Detalhes escritos à mão são mantidos (o automático vem depois); os
  // gerados pelo CORH (envio ou "não enviado" anterior) são substituídos.
  const atuais = (detalhesAtuais ?? '').trim()
  const manual = ehDetalheAutomatico(atuais) ? '' : atuais
  return {
    comunicacao_tipo: 'WhatsApp',
    comunicacao_data: data,
    comunicacao_hora: horaHHMM(agora),
    comunicacao_detalhes: manual ? `${manual} · ${automatico}` : automatico,
  }
}

/** Um envio já feito nesta sessão (envio em sequência — decisão de 14/12/2026). */
export interface EnvioAviso {
  nome?: string | null
  telefone?: string | null
  /** 'HH:MM' (Brasília) do envio. */
  hora: string
}

/**
 * Registro de VÁRIOS envios (um por pessoa). Com 1 envio o texto é o de sempre
 * ("Enviado por Ana para Carla", a hora já está em
 * comunicacao_hora); com 2 ou mais, cada pessoa leva a hora:
 * "Enviado por Ana para Carla às 10:58, Rui às 11:00".
 * comunicacao_data/hora = a de `agora` (o envio mais recente).
 */
export function registroComunicacaoEnvios(
  agora: Date,
  detalhesAtuais: string | null | undefined,
  correcao: boolean,
  envios: EnvioAviso[],
  usuarioNome = '',
): RegistroComunicacao {
  if (envios.length <= 1) return registroComunicacaoWhatsApp(agora, detalhesAtuais, correcao, envios[0], usuarioNome)
  const lista = envios.map(e => `${quem(e) || 'sem nome'} às ${e.hora}`).join(', ')
  const automatico = `${inicioAutomatico(correcao, usuarioNome)} para ${lista}`
  return montarRegistroWhatsApp(agora, detalhesAtuais, automatico)
}

/** Detalhe gravado pelo próprio CORH (envio, correção ou "não enviado") — pode ser sobrescrito. */
export function ehDetalheAutomatico(detalhes: string): boolean {
  // Inclui os textos antigos (até 14/12/2026: "Aviso enviado pelo CORH").
  return /^(Enviado (por|para) |Correção enviada( por| para|$)|Conversa aberta no CORH|Correção: conversa aberta no CORH|Aviso enviado pelo CORH|Correção enviada pelo CORH|Aviso NÃO enviado)/.test(detalhes)
}

// ---------------------------------------------------------------
// Aviso NÃO enviado (trava do aviso — decisão de 14/12/2026)
// ---------------------------------------------------------------

export type MotivoNaoEnvio = 'telefone_ou_pessoalmente' | 'sem_contato' | 'cliente_nao_quer' | 'outro'

export const MOTIVOS_NAO_ENVIO: { id: MotivoNaoEnvio; rotulo: string }[] = [
  { id: 'telefone_ou_pessoalmente', rotulo: 'Avisei por telefone/pessoalmente' },
  { id: 'sem_contato', rotulo: 'Posto sem contato/telefone errado' },
  { id: 'cliente_nao_quer', rotulo: 'Cliente não quer ser avisado' },
  { id: 'outro', rotulo: 'Outro' },
]

/** Texto do motivo; "Outro" exige o texto livre (devolve null se vazio). */
export function textoMotivoNaoEnvio(motivo: MotivoNaoEnvio, textoOutro: string): string | null {
  if (motivo === 'outro') return textoOutro.trim() || null
  return MOTIVOS_NAO_ENVIO.find(m => m.id === motivo)?.rotulo ?? null
}

/**
 * Registro de "Não enviado": tipo, data/hora de Brasília e detalhe com motivo,
 * quem declarou e quando.
 * @param agora Date de agoraBrasil() (componentes locais = Brasília)
 */
export function registroAvisoNaoEnviado(agora: Date, motivo: string, usuarioNome: string): RegistroComunicacao {
  const p = (n: number) => String(n).padStart(2, '0')
  const data = `${agora.getFullYear()}-${p(agora.getMonth() + 1)}-${p(agora.getDate())}`
  const hora = `${p(agora.getHours())}:${p(agora.getMinutes())}`
  const quando = `${p(agora.getDate())}/${p(agora.getMonth() + 1)}/${agora.getFullYear()} ${hora}`
  return {
    comunicacao_tipo: 'Não enviado',
    comunicacao_data: data,
    comunicacao_hora: hora,
    comunicacao_detalhes: `Aviso NÃO enviado — motivo: ${motivo} — declarado por ${usuarioNome.trim() || 'usuário não identificado'} em ${quando}`,
  }
}

/** Nome de quem declarou, extraído do detalhe gravado (null se não for o formato esperado). */
export function quemDeclarouNaoEnviado(detalhes: string | null | undefined): string | null {
  const m = /declarado por (.+) em \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}\s*$/.exec(detalhes ?? '')
  return m ? m[1].trim() : null
}

// ---------------------------------------------------------------
// Modo de envio (computador × celular)
// ---------------------------------------------------------------

export type ModoEnvio = 'compartilhar' | 'copiar_e_abrir' | 'so_texto'

/**
 * Celular com Web Share de arquivo → compartilhar o cartão + texto.
 * Sem isso (ou no computador) → copia o cartão e abre a conversa.
 * Sem cartão → só o texto pelo link.
 */
export function escolherModoEnvio(o: { ehCelular: boolean; podeCompartilharArquivo: boolean; temCartao: boolean }): ModoEnvio {
  if (!o.temCartao) return 'so_texto'
  if (o.ehCelular && o.podeCompartilharArquivo) return 'compartilhar'
  return 'copiar_e_abrir'
}

/** Detecção simples de celular/tablet pelo user agent. */
export function ehAparelhoMovel(userAgent: string, maxTouchPoints = 0): boolean {
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(userAgent)) return true
  // iPadOS se apresenta como Macintosh
  return /Macintosh/i.test(userAgent) && maxTouchPoints > 1
}

/** Nome do arquivo do cartão (sem acento/espaço). */
export function nomeArquivoCartao(posto: string, dataOcorrencia: string): string {
  const base = (posto || 'posto')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
  return `aviso-${base || 'posto'}-${dataOcorrencia}.png`
}

// ---------------------------------------------------------------
// Extra (já salvo) usado no dialog
// ---------------------------------------------------------------

/** Campos do extra já salvo usados no aviso. */
export interface ExtraAviso {
  id: string
  data_ocorrencia: string
  departamento_id: string | null
  departamento_nome: string | null
  posto: string | null
  categoria: string | null
  motivo: string | null
  colaborador_ausente_nome: string | null
  /** Para a foto do ausente no cartão (opcional: chamadores antigos). */
  colaborador_ausente_id?: string | null
  substituto_id: string | null
  substituto_nome: string | null
  comunicacao_detalhes: string | null
}

/** Monta o ExtraAviso a partir do id gravado e dos dados do lançamento. */
export function extraParaAviso(id: string, d: Omit<ExtraAviso, 'id'>): ExtraAviso {
  return {
    id,
    data_ocorrencia: d.data_ocorrencia,
    departamento_id: d.departamento_id,
    departamento_nome: d.departamento_nome,
    posto: d.posto,
    categoria: d.categoria,
    motivo: d.motivo,
    colaborador_ausente_nome: d.colaborador_ausente_nome,
    colaborador_ausente_id: d.colaborador_ausente_id ?? null,
    substituto_id: d.substituto_id,
    substituto_nome: d.substituto_nome,
    comunicacao_detalhes: d.comunicacao_detalhes,
  }
}
