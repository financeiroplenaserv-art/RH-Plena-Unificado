// Conferência registrada dos "6% de VT" no Alterdata (decisão da gestora, 29/11/2026 — migration 183).
// Quem regula se a pessoa recebe VT é o campo "% VT = 6" da ficha no Alterdata (a API do e-Contador não
// o expõe). O CORH guarda uma conferência por pessoa: NULL = não conferido; true = tem 6%; false = não tem.
// A conferência registrada atualiza vt_optante junto e MANDA sobre a importação dos PDFs do Alterdata.
// Lógica pura: sem acesso a banco.

import { formatarDataDeTimestamp } from '@/lib/utils'

export interface ConferenciaSeis {
  /** undefined = coluna ausente (migration 183 não aplicada); null = não conferido. */
  vt_seis_conferido?: boolean | null
  vt_seis_conferido_em?: string | null
}

export type SituacaoSeis = 'nao_conferido' | 'com_seis' | 'sem_seis'

export type FiltroConferenciaSeis = 'todos' | 'sem_conferencia' | 'com_seis' | 'sem_seis'

export function situacaoSeis(c: ConferenciaSeis): SituacaoSeis {
  if (c.vt_seis_conferido === true) return 'com_seis'
  if (c.vt_seis_conferido === false) return 'sem_seis'
  return 'nao_conferido'
}

/** A migration 183 está aplicada? (a leitura devolve null, nunca undefined, quando a coluna existe). */
export function conferenciaDisponivel(colaboradores: ConferenciaSeis[]): boolean {
  return colaboradores.some((c) => c.vt_seis_conferido !== undefined)
}

export function rotuloConferenciaSeis(c: ConferenciaSeis): string {
  const s = situacaoSeis(c)
  if (s === 'nao_conferido') return 'não conferido'
  const data = formatarDataDeTimestamp(c.vt_seis_conferido_em)
  const quando = data ? ` ${data.slice(0, 5)}` : ''
  return `conferido${quando} (${s === 'com_seis' ? 'sim' : 'não'})`
}

export function passaFiltroConferencia(c: ConferenciaSeis, filtro: FiltroConferenciaSeis): boolean {
  if (filtro === 'todos') return true
  const s = situacaoSeis(c)
  if (filtro === 'sem_conferencia') return s === 'nao_conferido'
  return s === filtro
}

export interface PessoaNaCarga {
  colaboradorId: string
  valorCentavos: number | null
}

export interface ItemConferenciaCarga {
  id: string
  nome: string
  matricula: string | null
  valorCentavos: number | null
}

export interface ResumoConferenciaCarga {
  /** false = migration 183 ausente: nada a avisar. */
  disponivel: boolean
  semConferencia: ItemConferenciaCarga[]
  /** Conferidas SEM 6% e ainda com valor na carga — não deveriam receber. */
  conferidasSemSeis: ItemConferenciaCarga[]
}

/** Quem está na carga (com valor diferente de zero) sem conferência ou conferido sem 6%. */
export function resumoConferenciaCarga(
  totais: PessoaNaCarga[],
  colaboradores: (ConferenciaSeis & { id: string; nome_completo: string; matricula?: string | null })[],
): ResumoConferenciaCarga {
  const disponivel = conferenciaDisponivel(colaboradores)
  const resumo: ResumoConferenciaCarga = { disponivel, semConferencia: [], conferidasSemSeis: [] }
  if (!disponivel) return resumo
  const porId = new Map(colaboradores.map((c) => [c.id, c]))
  for (const t of totais) {
    if (t.valorCentavos === 0) continue
    const c = porId.get(t.colaboradorId)
    if (!c) continue
    const item: ItemConferenciaCarga = {
      id: c.id,
      nome: c.nome_completo,
      matricula: c.matricula ?? null,
      valorCentavos: t.valorCentavos,
    }
    const s = situacaoSeis(c)
    if (s === 'nao_conferido') resumo.semConferencia.push(item)
    else if (s === 'sem_seis') resumo.conferidasSemSeis.push(item)
  }
  const ordem = (a: ItemConferenciaCarga, b: ItemConferenciaCarga) => a.nome.localeCompare(b.nome, 'pt-BR')
  resumo.semConferencia.sort(ordem)
  resumo.conferidasSemSeis.sort(ordem)
  return resumo
}
