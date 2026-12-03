// Importação da lista do comunicado de pagamento (colada ou de arquivo).
// Lógica pura. Regras (decisão da gestora, 01/12/2026):
// - Cabeçalho de seção: linha com palavras de seção ("pagamento", "dia util",
//   "atraso(s)", "faltas e", "sancao/sancoes/sansao/sansoes", como palavras
//   inteiras). Cabeçalho com "atraso" abre seção de atrasos (linhas seguintes
//   recebem `atrasos`); os demais cabeçalhos abrem seção "por palavra".
// - Palavras-chave de motivo NO FIM da linha (separadas por espaço, "/", ",",
//   "-" ou " e ") são extraídas; o resto é o nome. Palavra final desconhecida
//   NÃO é adivinhada: fica no nome (e cai em "não encontrado" se não casar).
// - Casamento com o cadastro: SOMENTE nome exato normalizado ("importação
//   nunca grava palpite").

import { distanciaLevenshtein, removerAcentos } from '@/lib/utils'
import { MOTIVOS_PAGAMENTO, type MotivoPagamento } from './comunicadoPagamento'

export function normalizarNome(texto: string): string {
  return removerAcentos(texto).toLowerCase().replace(/\s+/g, ' ').trim()
}

const PALAVRAS_SECAO = new Set([
  'pagamento', 'atraso', 'atrasos', 'sancao', 'sancoes', 'sansao', 'sansoes',
])

function ehCabecalho(norm: string): boolean {
  if (/\bdia util\b/.test(norm) || /\bfaltas e\b/.test(norm)) return true
  return norm.split(/[^a-z0-9]+/).some(p => PALAVRAS_SECAO.has(p))
}

function motivoDaPalavra(palavra: string): MotivoPagamento | null {
  const p = normalizarNome(palavra).replace(/[^a-z]/g, '')
  if (!p) return null
  if (p === 'falta' || p === 'faltas') return 'falta'
  if (p === 'suspensao' || p === 'suspensoes' || p === 'suspenso') return 'suspensao'
  if (p === 'advertencia' || p === 'advertencias') return 'advertencia'
  if (p === 'assinatura' || p === 'assinaturas') return 'assinatura'
  if (p === 'atestado' || p === 'atestados') return 'atestado'
  // Erros de digitação de "atestado" (ex.: "Atetestado")
  if (p.length >= 7 && p.startsWith('ate') && p.includes('stado')) return 'atestado'
  if (p.length >= 7 && p[0] === 'a' && distanciaLevenshtein(p, 'atestado') <= 2) return 'atestado'
  return null
}

export interface ItemListaPagamento {
  /** Nome como veio na lista (sem as palavras de motivo). */
  nome: string
  motivos: MotivoPagamento[]
  /** Primeira linha original em que a pessoa apareceu. */
  linha: string
}

const ORDEM = MOTIVOS_PAGAMENTO.map(m => m.id)
const ordenar = (ms: Iterable<MotivoPagamento>) => ORDEM.filter(id => new Set(ms).has(id))

/** Separa o nome das palavras de motivo no fim da linha. */
export function separarNomeEMotivos(linha: string): { nome: string; motivos: MotivoPagamento[] } {
  const tokens = [...linha.matchAll(/[^\s/,-]+/g)].map(m => ({ txt: m[0], fim: (m.index ?? 0) + m[0].length }))
  const achados: MotivoPagamento[] = []
  let n = tokens.length
  while (n > 1) {
    const t = tokens[n - 1].txt
    const m = motivoDaPalavra(t)
    if (m) {
      achados.push(m)
      n--
    } else if (achados.length > 0 && normalizarNome(t) === 'e') {
      n--
    } else break
  }
  const nome = n === tokens.length ? linha.trim() : linha.slice(0, tokens[n - 1].fim).trim()
  return { nome, motivos: ordenar(achados) }
}

export function lerListaPagamento(texto: string): ItemListaPagamento[] {
  const porNome = new Map<string, ItemListaPagamento>()
  let secaoAtrasos = false
  for (const bruta of texto.split(/\r?\n/)) {
    const linha = bruta.trim()
    if (!linha) continue
    const norm = normalizarNome(linha)
    if (ehCabecalho(norm)) {
      secaoAtrasos = /\batrasos?\b/.test(norm)
      continue
    }
    const { nome, motivos } = separarNomeEMotivos(linha)
    if (!nome) continue
    const todos = secaoAtrasos ? ordenar([...motivos, 'atrasos']) : motivos
    const chave = normalizarNome(nome)
    const existente = porNome.get(chave)
    if (existente) existente.motivos = ordenar([...existente.motivos, ...todos])
    else porNome.set(chave, { nome, motivos: todos, linha })
  }
  return [...porNome.values()]
}

export interface AtivoNome {
  id: string
  nome_completo: string
}

export interface CasadoLista {
  id: string
  nome: string
  motivos: MotivoPagamento[]
  linha: string
}

export interface NaoCasadoLista {
  linha: string
  nome: string
  motivos: MotivoPagamento[]
  causa: 'nao_encontrado' | 'ambiguo'
}

export const ROTULO_CAUSA: Record<NaoCasadoLista['causa'], string> = {
  nao_encontrado: 'Não encontrado entre os ativos',
  ambiguo: 'Nome repetido no cadastro — adicione à mão',
}

export function casarListaComCadastro(itens: ItemListaPagamento[], ativos: AtivoNome[]) {
  const indice = new Map<string, AtivoNome[]>()
  for (const a of ativos) {
    const k = normalizarNome(a.nome_completo)
    indice.set(k, [...(indice.get(k) ?? []), a])
  }
  const casados: CasadoLista[] = []
  const naoCasados: NaoCasadoLista[] = []
  for (const it of itens) {
    const achados = indice.get(normalizarNome(it.nome)) ?? []
    if (achados.length === 1) {
      casados.push({ id: achados[0].id, nome: achados[0].nome_completo, motivos: it.motivos, linha: it.linha })
    } else {
      naoCasados.push({
        linha: it.linha, nome: it.nome, motivos: it.motivos,
        causa: achados.length === 0 ? 'nao_encontrado' : 'ambiguo',
      })
    }
  }
  return { casados, naoCasados }
}

/** Junta os importados à lista atual: une motivos de quem já estava, sem duplicar. */
export function unirNaLista<T extends { id: string; nome: string; motivos: MotivoPagamento[]; outro: string; detalhe: string }>(
  atual: T[], casados: CasadoLista[]
): { lista: T[]; jaEstavam: Set<string> } {
  const jaEstavam = new Set<string>()
  const lista = atual.map(p => ({ ...p }))
  for (const c of casados) {
    const p = lista.find(x => x.id === c.id)
    if (p) {
      jaEstavam.add(c.id)
      p.motivos = ordenar([...p.motivos, ...c.motivos])
    } else {
      lista.push({ id: c.id, nome: c.nome, motivos: c.motivos, outro: '', detalhe: '' } as T)
    }
  }
  return { lista, jaEstavam }
}
