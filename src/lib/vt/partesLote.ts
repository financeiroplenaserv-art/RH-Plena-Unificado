// Carga do mês em PARTES (decisão da gestora, 29/11/2026; migration 181).
// Dezembro/2026 foi comprado só até 15/12; a 2ª parte (16 a 31) é um LOTE SEPARADO com os dias
// seguintes ao fim da 1ª. Lógica pura: nada aqui toca o banco.

import type { CargaGravadaDoLote } from '@/lib/vt/pontesLote'
import type { DiaPlanejadoLoteVT } from '@/lib/vt/construirLote'
import type { LoteCargaVT } from '@/lib/vt/contratosLoteCarga'
import type { VtCargaDetalhe } from '@/types/vt'

export function parteDoLote(lote: Pick<LoteCargaVT, 'fonte'>): number {
  const p = lote.fonte?.parte
  return typeof p === 'number' && Number.isInteger(p) && p >= 1 ? p : 1
}

function dataBr(iso: string): string {
  const [a, m, d] = iso.split('-')
  return `${d}/${m}/${a}`
}

export function diaSeguinte(data: string): string {
  const [a, m, d] = data.split('-').map(Number)
  return new Date(Date.UTC(a, m - 1, d + 1)).toISOString().slice(0, 10)
}

/** Último dia (AAAA-MM-DD) com linha no lote; null se o lote não tem linha. */
export function ultimoDiaDoLote(lote: Pick<LoteCargaVT, 'linhas'>): string | null {
  const datas = lote.linhas.map((l) => l.data).sort()
  return datas.length ? datas[datas.length - 1] : null
}

/** Primeiro dia (AAAA-MM-DD) com linha no lote; null se o lote não tem linha. */
export function primeiroDiaDoLote(lote: Pick<LoteCargaVT, 'linhas'>): string | null {
  const datas = lote.linhas.map((l) => l.data).sort()
  return datas.length ? datas[0] : null
}

/** Rótulo curto: "1ª parte (01/12 a 15/12)". */
export function rotuloParte(lote: Pick<LoteCargaVT, 'fonte' | 'linhas'>): string {
  const parte = parteDoLote(lote)
  const ini = lote.fonte?.aPartirDe ?? primeiroDiaDoLote(lote)
  const fim = ultimoDiaDoLote(lote)
  const periodo = ini && fim ? ` (${dataBr(ini).slice(0, 5)} a ${dataBr(fim).slice(0, 5)})` : ''
  return `${parte}ª parte${periodo}`
}

export interface ProximaParte {
  parte: number
  /** Sugestão: dia seguinte ao último dia pago das partes confirmadas. */
  aPartirDeSugerido: string
  /** Último dia já coberto pelas partes confirmadas. */
  ultimoDiaCoberto: string
}

/**
 * Qual é a próxima parte a montar. Recebe o ÚLTIMO lote de cada parte da competência; só vale se a
 * parte mais alta está CONFIRMADA (parte em rascunho = ainda está sendo montada) e tem linhas.
 */
export function proximaParte(partes: readonly LoteCargaVT[]): ProximaParte | null {
  if (partes.length === 0) return null
  const maisAlta = [...partes].sort((a, b) => parteDoLote(b) - parteDoLote(a))[0]
  if (maisAlta.status !== 'confirmado') return null
  const confirmadas = partes.filter((p) => p.status === 'confirmado')
  const ultimo = confirmadas.map(ultimoDiaDoLote).filter((x): x is string => !!x).sort().at(-1)
  if (!ultimo) return null
  return { parte: parteDoLote(maisAlta) + 1, aPartirDeSugerido: diaSeguinte(ultimo), ultimoDiaCoberto: ultimo }
}

export type ValidacaoInicioParte = { ok: true } | { ok: false; erro: string }

/** A nova parte precisa começar DEPOIS do último dia já pago (senão o dia seria pago duas vezes). */
export function validarInicioDaParte(aPartirDe: string, competencia: string, ultimoDiaCoberto: string): ValidacaoInicioParte {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(aPartirDe) || !aPartirDe.startsWith(`${competencia}-`)) {
    return { ok: false, erro: `A data de início precisa estar em ${competencia}.` }
  }
  if (aPartirDe <= ultimoDiaCoberto) {
    return { ok: false, erro: `A parte já confirmada vai até ${dataBr(ultimoDiaCoberto)}; a nova precisa começar depois, senão o dia seria pago duas vezes.` }
  }
  return { ok: true }
}

/** Só os dias a partir da data (os anteriores já foram pagos na parte confirmada). */
export function diasDaParte(dias: readonly DiaPlanejadoLoteVT[], aPartirDe: string | null | undefined): DiaPlanejadoLoteVT[] {
  return aPartirDe ? dias.filter((d) => d.data >= aPartirDe) : [...dias]
}

/** Nome do zip dos comunicados: a 1ª parte mantém o nome de sempre. */
export function sufixoParte(parte: number): string {
  return parte > 1 ? `_parte${parte}` : ''
}

/**
 * Junta as cargas (vt_cargas) de todas as partes confirmadas: uma linha por pessoa, somando
 * necessidade/ajuste/valor e unindo o detalhe por posto e custo (dias, subtotal e datas). Idempotente:
 * quem grava sempre parte de TODAS as partes confirmadas, nunca soma sobre o que já está no banco.
 */
export function juntarCargasDasPartes(porParte: readonly CargaGravadaDoLote[][]): CargaGravadaDoLote[] {
  const porPessoa = new Map<string, CargaGravadaDoLote>()
  for (const cargas of porParte) {
    for (const c of cargas) {
      const atual = porPessoa.get(c.colaborador_id)
      if (!atual) {
        porPessoa.set(c.colaborador_id, { ...c, detalhe: c.detalhe.map((d) => ({ ...d, datas: [...(d.datas ?? [])] })) })
        continue
      }
      const grupos = new Map<string, VtCargaDetalhe>(atual.detalhe.map((d) => [`${d.departamento_id}|${d.custo_dia_centavos}`, d]))
      for (const d of c.detalhe) {
        const chave = `${d.departamento_id}|${d.custo_dia_centavos}`
        const g = grupos.get(chave)
        if (!g) {
          grupos.set(chave, { ...d, datas: [...(d.datas ?? [])] })
          continue
        }
        g.dias += d.dias
        g.subtotal_centavos += d.subtotal_centavos
        g.dias_cobertura = (g.dias_cobertura ?? 0) + (d.dias_cobertura ?? 0)
        g.dias_treinamento = (g.dias_treinamento ?? 0) + (d.dias_treinamento ?? 0)
        g.datas = [...new Set([...(g.datas ?? []), ...(d.datas ?? [])])].sort()
      }
      porPessoa.set(c.colaborador_id, {
        ...atual,
        detalhe: [...grupos.values()].sort((a, b) => a.posto.localeCompare(b.posto, 'pt-BR') || a.custo_dia_centavos - b.custo_dia_centavos),
        necessidade_centavos: atual.necessidade_centavos + c.necessidade_centavos,
        ajuste_centavos: atual.ajuste_centavos + c.ajuste_centavos,
        valor_centavos: atual.valor_centavos + c.valor_centavos,
      })
    }
  }
  return [...porPessoa.values()]
}
