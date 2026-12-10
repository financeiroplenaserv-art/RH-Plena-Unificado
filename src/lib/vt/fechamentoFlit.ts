// Fechamento do VT pelo ponto do Flit (decisão da gestora, 09/12/2026): a aba
// Fechamento lê `ponto_flit_dias` (integração diária, migration 186) em vez dos
// espelhos PDF. Este módulo só TRADUZ as linhas do Flit para a MESMA estrutura
// que `conciliarCarga` (fechamento.ts) já consome — data → { classificacao,
// categoria } por colaborador. As regras de desconto, crédito, posto de
// referência e "trabalhou fora da carga — sem posto" continuam todas em
// fechamento.ts; o mapeamento dos tipos do Flit continua em jornadasFlit.ts.
//
// Evidência (nunca desconta nem credita sem prova):
// - classificação = `classificacaoOcorrenciaFlit` (a mesma da fila de ocorrências);
// - "Dia trabalhado" só conta como trabalhado com BATIDA registrada; sem batida
//   o dia fica "não conferido" (não desconta e não credita);
// - tipo "outro" só é prova de não trabalho quando o tipo tem mapeamento para o
//   calendário (`mapearStatusFlit`: Falta BH, Suspensão, Afastado). Abono,
//   Jornada externa, Suspensão de contrato e tipos desconhecidos = não conferido;
// - registro conflitante (tipo_realizado nulo) ou dia ausente = não conferido.

import { classificacaoOcorrenciaFlit, mapearStatusFlit } from '@/lib/adicionais/jornadasFlit'
import type { CoberturaPeriodo } from '@/lib/vt/escolherEspelho'
import type { DiasEspelho } from '@/lib/vt/fechamento'

/** Colunas de `ponto_flit_dias` usadas no fechamento. */
export interface LinhaPontoFlitFechamento {
  colaborador_id: string
  data: string // 'AAAA-MM-DD'
  tipo_realizado: string | null
  tipo_previsto: string | null
  tem_batida: boolean
}

export type FonteFechamento = 'flit' | 'pdf'

/** Primeiro e último dia do mês civil ('2026-12' → ['2026-12-01', '2026-12-31']). */
export function limitesDoMes(competencia: string): [string, string] {
  const [ano, mes] = competencia.split('-').map(Number)
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate()
  return [`${competencia}-01`, `${competencia}-${String(ultimo).padStart(2, '0')}`]
}

/** Um dia do Flit no formato do espelho; null = sem evidência (não entra no mapa → "não conferido"). */
export function diaFlitParaEspelho(
  l: Pick<LinhaPontoFlitFechamento, 'tipo_realizado' | 'tipo_previsto' | 'tem_batida'>
): { classificacao: ReturnType<typeof classificacaoOcorrenciaFlit>; categoria: string | null } | null {
  if (!l.tipo_realizado || !l.tipo_realizado.trim()) return null
  const classificacao = classificacaoOcorrenciaFlit(l.tipo_realizado, l.tipo_previsto)
  if (classificacao === 'trabalhado') {
    return l.tem_batida ? { classificacao, categoria: null } : { classificacao: 'outro', categoria: null }
  }
  if (classificacao === 'outro') {
    const { status } = mapearStatusFlit(l.tipo_realizado, l.tipo_previsto)
    return { classificacao, categoria: status ? l.tipo_realizado : null }
  }
  return { classificacao, categoria: l.tipo_realizado }
}

/** Mapa colaborador → dias do mês civil (mesma estrutura do espelho PDF mesclado). */
export function diasFlitPorColaborador(linhas: LinhaPontoFlitFechamento[], competencia: string): Map<string, DiasEspelho> {
  const porColab = new Map<string, DiasEspelho>()
  for (const l of linhas) {
    if (!l.data.startsWith(competencia)) continue
    const dia = diaFlitParaEspelho(l)
    let mapa = porColab.get(l.colaborador_id)
    if (!mapa) {
      mapa = new Map()
      porColab.set(l.colaborador_id, mapa)
    }
    if (dia) mapa.set(l.data, dia)
  }
  return porColab
}

export interface CoberturaFlit extends CoberturaPeriodo {
  /** Último dia do mês com algum dado do Flit (null = nenhum). */
  ultimoDia: string | null
}

/**
 * Cobertura do mês civil pelo Flit: um dia está coberto quando há QUALQUER
 * linha do Flit nele (o sync busca todos os colaboradores do dia de uma vez).
 * Completo = todos os dias do mês têm dado.
 */
export function coberturaFlitDoMes(linhas: Pick<LinhaPontoFlitFechamento, 'data'>[], competencia: string): CoberturaFlit {
  const [inicio, fim] = limitesDoMes(competencia)
  const datas = new Set(linhas.map((l) => l.data).filter((d) => d >= inicio && d <= fim))
  const faltando: { de: string; ate: string }[] = []
  const ultimoDiaDoMes = Number(fim.slice(8))
  let buraco: string | null = null
  let anterior: string | null = null
  for (let d = 1; d <= ultimoDiaDoMes; d++) {
    const iso = `${competencia}-${String(d).padStart(2, '0')}`
    if (!datas.has(iso)) {
      if (buraco === null) buraco = iso
    } else if (buraco !== null) {
      faltando.push({ de: buraco, ate: anterior! })
      buraco = null
    }
    anterior = iso
  }
  if (buraco !== null) faltando.push({ de: buraco, ate: fim })
  const ordenadas = [...datas].sort()
  return {
    diasCobertos: datas.size,
    diasDoPeriodo: ultimoDiaDoMes,
    completo: datas.size === ultimoDiaDoMes,
    faltando,
    ultimoDia: ordenadas.length ? ordenadas[ordenadas.length - 1] : null,
  }
}

/**
 * Fonte padrão da aba: Flit quando a tabela existe e cobre o mês inteiro;
 * senão os espelhos PDF (reserva — como antes da integração).
 */
export function fonteSugeridaFechamento(flitDisponivel: boolean, cobertura: CoberturaFlit | null): FonteFechamento {
  return flitDisponivel && cobertura?.completo ? 'flit' : 'pdf'
}
