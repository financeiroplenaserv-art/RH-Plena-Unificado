// Comunicado de pagamento de salário (decisão da gestora, 01/12/2026).
// Pagamento no 5º dia útil é a data normal; receber no 1º dia útil é um
// reconhecimento. O sistema NÃO calcula quem recebe no 5º dia: o financeiro
// lança manualmente. Lógica pura (sem I/O), testada ao lado.

import { formatarData } from '@/lib/utils'

export type MotivoPagamento =
  | 'atrasos'
  | 'atestado'
  | 'falta'
  | 'advertencia'
  | 'suspensao'
  | 'assinatura'
  | 'outro'

export const MOTIVOS_PAGAMENTO: { id: MotivoPagamento; rotulo: string; frase: string }[] = [
  { id: 'atrasos', rotulo: '3 atrasos ou mais no período', frase: '3 atrasos ou mais no período' },
  { id: 'atestado', rotulo: 'Atestado', frase: 'Atestado no período' },
  { id: 'falta', rotulo: 'Falta', frase: 'Falta no período' },
  { id: 'advertencia', rotulo: 'Advertência', frase: 'Advertência no período' },
  { id: 'suspensao', rotulo: 'Suspensão', frase: 'Suspensão no período' },
  { id: 'assinatura', rotulo: 'Falta de assinatura em documentos', frase: 'Falta de assinatura em documentos' },
  { id: 'outro', rotulo: 'Outro', frase: 'Outro' },
]

export interface PessoaComunicadoPagamento {
  id: string
  nome: string
  motivos: MotivoPagamento[]
  /** Texto livre; obrigatório quando "outro" está marcado. */
  outro: string
  /** Detalhe opcional (ex.: datas). */
  detalhe: string
}

export interface PeriodoPagamento {
  /** AAAA-MM do mês de referência (mês em que o período termina). */
  mes: string
  /** AAAA-MM-DD */
  inicio: string
  /** AAAA-MM-DD */
  fim: string
}

const pad = (n: number) => String(n).padStart(2, '0')

export function mesValido(mes: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(mes)
}

/** Período 20 do mês anterior a 19 do mês escolhido (aritmética de strings, sem fuso). */
export function periodoDoMes(mes: string): PeriodoPagamento {
  if (!mesValido(mes)) throw new Error(`Mês inválido: ${mes}`)
  const ano = Number(mes.slice(0, 4))
  const m = Number(mes.slice(5, 7))
  const anoAnt = m === 1 ? ano - 1 : ano
  const mAnt = m === 1 ? 12 : m - 1
  return { mes, inicio: `${anoAnt}-${pad(mAnt)}-20`, fim: `${ano}-${pad(m)}-19` }
}

/** Período padrão = o que terminou mais recentemente em `hoje` (AAAA-MM-DD, Brasília). */
export function mesPadraoPorData(hoje: string): string {
  const ano = Number(hoje.slice(0, 4))
  const m = Number(hoje.slice(5, 7))
  const dia = Number(hoje.slice(8, 10))
  // Dia 20 em diante: o período do mês corrente terminou no dia 19 deste mês.
  if (dia >= 20) return `${ano}-${pad(m)}`
  return m === 1 ? `${ano - 1}-12` : `${ano}-${pad(m - 1)}`
}

export function textoPeriodo(p: PeriodoPagamento): string {
  return `${formatarData(p.inicio)} a ${formatarData(p.fim)}`
}

export function textoDataPagamento(mes: string): string {
  return mes === '2026-12' ? '04/12/2026' : 'o 5º dia útil'
}

/** Mensagem do mural: sem nomes e sem quantidade de pessoas. */
export function textoMural(p: PeriodoPagamento): string {
  return (
    'Parabéns a todos que receberam o salário no 1º dia útil! ' +
    'Esse é o reconhecimento da Plena pela pontualidade e pelo compromisso de vocês ' +
    `no período de ${textoPeriodo(p)}. Obrigado por fazerem a diferença!`
  )
}

export function frasesMotivos(pessoa: PessoaComunicadoPagamento): string[] {
  const frases = MOTIVOS_PAGAMENTO.filter(m => pessoa.motivos.includes(m.id)).map(m =>
    m.id === 'outro' ? pessoa.outro.trim() : m.frase
  )
  const detalhe = pessoa.detalhe.trim()
  if (detalhe && frases.length > 0) frases[frases.length - 1] += ` (${detalhe})`
  return frases.filter(Boolean)
}

/**
 * Frase de contato conforme os motivos: atrasos/atestado/falta -> Mesa Operacional;
 * advertência/suspensão -> RH; os dois grupos -> ambos, citando só o que a
 * pessoa tem. Assinatura e outro: sem frase (não inventar).
 */
export function fraseContato(motivos: MotivoPagamento[]): string | null {
  const junta = (xs: string[]) => xs.join(' e ')
  const mesa = [
    motivos.includes('atrasos') ? 'atrasos' : '',
    motivos.includes('atestado') ? 'atestado' : '',
    motivos.includes('falta') ? 'faltas' : '',
  ].filter(Boolean)
  const rh = [motivos.includes('advertencia') ? 'advertência' : '', motivos.includes('suspensao') ? 'suspensão' : ''].filter(Boolean)
  if (mesa.length && rh.length) {
    return `Em caso de dúvida, fale com a Mesa Operacional (${junta(mesa)}) ou com o RH (${junta(rh)}).`
  }
  if (mesa.length) return 'Em caso de dúvida, fale com a Mesa Operacional.'
  if (rh.length) return 'Em caso de dúvida, fale com o RH.'
  return null
}

export interface ParagrafosComunicadoPagamento {
  titulo: string
  periodo: string
  abertura: string
  motivos: string[]
  /** Com quem falar em caso de dúvida (null = sem frase de contato). */
  contato: string | null
  fechamento: string
}

export function paragrafosComunicado(pessoa: PessoaComunicadoPagamento, p: PeriodoPagamento): ParagrafosComunicadoPagamento {
  const tratamento = pessoa.nome.trim().split(/\s+/)[0] || pessoa.nome
  const per = textoPeriodo(p)
  const pagamento = p.mes === '2026-12'
    ? 'em 04/12/2026, como exceção neste mês'
    : 'no 5º dia útil, que corresponde ao prazo regular adotado pela empresa. Portanto, não haverá atraso no pagamento'
  return {
    titulo: 'Comunicado de pagamento de salário',
    periodo: `Período de apuração: ${per}`,
    abertura:
      `Olá, ${tratamento}. Gostaríamos de esclarecer a data do seu próximo pagamento. ` +
      `O salário referente ao período de ${per} será pago ${pagamento}. ` +
      'O pagamento no 1º dia útil é uma antecipação concedida como reconhecimento, mas não se aplica a todos os períodos. ' +
      'Neste caso, a antecipação não foi confirmada pelo(s) seguinte(s) motivo(s):',
    motivos: frasesMotivos(pessoa),
    contato: fraseContato(pessoa.motivos),
    fechamento: 'Uma nova avaliação será realizada no próximo período. Estamos à disposição para qualquer esclarecimento.',
  }
}

/** Erro de validação da pessoa (null = ok). */
export function validarPessoa(p: PessoaComunicadoPagamento): string | null {
  if (p.motivos.length === 0) return 'Marque pelo menos um motivo'
  if (p.motivos.includes('outro') && !p.outro.trim()) return 'Descreva o motivo em "Outro"'
  return null
}

export function nomeArquivoComunicadoPagamento(mes: string): string {
  return `comunicado-pagamento_${mes}.pdf`
}

export function chaveRascunho(mes: string): string {
  return `corh:beneficios:comunicadoPagamento:${mes}`
}

/** Serializa SEM CPF: só id, nome, motivos, texto "outro" e detalhe. */
export function serializarRascunho(pessoas: PessoaComunicadoPagamento[]): string {
  return JSON.stringify({
    versao: 1,
    pessoas: pessoas.map(p => ({ id: p.id, nome: p.nome, motivos: p.motivos, outro: p.outro, detalhe: p.detalhe })),
  })
}

const IDS_MOTIVO = new Set<string>(MOTIVOS_PAGAMENTO.map(m => m.id))

/** Formato inválido em qualquer ponto = ignora o rascunho inteiro (null). */
export function lerRascunho(texto: string | null): PessoaComunicadoPagamento[] | null {
  if (!texto) return null
  try {
    const bruto = JSON.parse(texto) as unknown
    if (!bruto || typeof bruto !== 'object') return null
    const o = bruto as { versao?: unknown; pessoas?: unknown }
    if (o.versao !== 1 || !Array.isArray(o.pessoas)) return null
    const ids = new Set<string>()
    const saida: PessoaComunicadoPagamento[] = []
    for (const item of o.pessoas) {
      if (!item || typeof item !== 'object') return null
      const p = item as Record<string, unknown>
      if (typeof p.id !== 'string' || !p.id || typeof p.nome !== 'string') return null
      if (typeof p.outro !== 'string' || typeof p.detalhe !== 'string') return null
      if (!Array.isArray(p.motivos) || !p.motivos.every(m => typeof m === 'string' && IDS_MOTIVO.has(m))) return null
      if (ids.has(p.id)) return null
      ids.add(p.id)
      saida.push({ id: p.id, nome: p.nome, motivos: p.motivos as MotivoPagamento[], outro: p.outro, detalhe: p.detalhe })
    }
    return saida
  } catch {
    return null
  }
}

/** CPF 000.000.000-00 ou null se vazio/inválido (padStart 11). */
export function cpfComunicado(cpf: string | null | undefined): string | null {
  const d = String(cpf ?? '').replace(/\D/g, '')
  if (!d || d.length > 11) return null
  const c = d.padStart(11, '0')
  if (/^0+$/.test(c)) return null
  return c.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4')
}
