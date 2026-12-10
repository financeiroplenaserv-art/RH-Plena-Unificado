// Fila "Faltas e atestados do Flit" (migration 186): a ocorrência NUNCA é
// criada sozinha — o operador confirma com 1 clique e o CORH monta a ocorrência
// com a MESMA regra da importação do PDF (planejarOcorrenciaDoGrupo).

import {
  montarPayloadInsert,
  planejarOcorrenciaDoGrupo,
  type ColaboradorResumo,
  type OcorrenciaPlanejada,
} from './importacaoPonto'
import type { PontoFlitFilaItem, StatusItemFilaFlit } from '@/types/pontoFlit'

/**
 * Quem decide a fila = espelho de `pode_decidir_fila_flit()` (migration 186;
 * decisão da gestora, 09/12/2026): os perfis de is_editor() MAIS financeiro e
 * inspetoria — os mesmos que podem inserir em ocorrencias (087/098).
 */
export const PERFIS_DECIDEM_FILA_FLIT = ['admin', 'adm', 'gestor', 'rh', 'dp1', 'dp2', 'mesa', 'financeiro', 'inspetoria'] as const

export function podeDecidirFilaFlit(nivel: string | null | undefined): boolean {
  return !!nivel && (PERFIS_DECIDEM_FILA_FLIT as readonly string[]).includes(nivel)
}

export const ROTULO_STATUS_FILA: Record<StatusItemFilaFlit, string> = {
  pendente: 'Pendente',
  confirmada: 'Confirmada',
  descartada: 'Descartada',
  obsoleta: 'Obsoleta (o Flit mudou)',
}

/** Ocorrência planejada a partir de um item da fila (descrição "Importado do ponto do Flit"). */
export function planejarOcorrenciaDaFila(item: PontoFlitFilaItem, colaborador: ColaboradorResumo): OcorrenciaPlanejada {
  return planejarOcorrenciaDoGrupo(
    {
      natureza: item.natureza,
      tipo: item.tipo,
      dataInicio: item.data_inicio,
      dataFim: item.data_fim,
      dias: item.dias,
      registros: [],
    },
    {
      pagina: 0,
      nomePdf: colaborador.nome_completo,
      cpfPdf: '',
      periodoInicio: null,
      periodoFim: null,
      dias: [],
      fonte: 'flit',
    },
    colaborador,
    'OK'
  )
}

/** Payload do INSERT em `ocorrencias` (mesmo formato da importação do PDF). */
export function payloadOcorrenciaDaFila(
  item: PontoFlitFilaItem,
  colaborador: ColaboradorResumo,
  usuarioId: string | null
): Record<string, string | null> {
  return montarPayloadInsert(planejarOcorrenciaDaFila(item, colaborador), usuarioId)
}

// ===================== Confirmação em lote =====================

/** 'criada' = ocorrência nova; 'vinculada' = já existia (mesmo colaborador, tipo e data). */
export type ResultadoConfirmacaoFila = 'criada' | 'vinculada'

export interface ResumoLoteFila {
  /** Total confirmado (criadas + vinculadas). */
  confirmados: number
  criadas: number
  vinculadas: number
  erros: { itemId: string; mensagem: string }[]
}

function mensagemDeErro(e: unknown): string {
  if (e instanceof Error) return e.message
  const m = (e as { message?: unknown })?.message
  return typeof m === 'string' ? m : String(e)
}

/**
 * Confirma os itens UM A UM, com a mesma lógica idempotente da confirmação
 * individual (`confirmar`: vincula a ocorrência existente ou cria). Um erro
 * num item é registrado e o lote continua — nunca aborta o lote inteiro.
 * Sequencial de propósito: dois itens da mesma pessoa/tipo/data não criam
 * duas ocorrências (o segundo encontra a do primeiro e só vincula).
 */
export async function confirmarItensEmLote<T extends { id: string }>(
  itens: T[],
  confirmar: (item: T) => Promise<ResultadoConfirmacaoFila>,
  aoProgredir?: (feitos: number, total: number) => void
): Promise<ResumoLoteFila> {
  const resumo: ResumoLoteFila = { confirmados: 0, criadas: 0, vinculadas: 0, erros: [] }
  let feitos = 0
  aoProgredir?.(0, itens.length)
  for (const item of itens) {
    try {
      const r = await confirmar(item)
      resumo.confirmados++
      if (r === 'criada') resumo.criadas++
      else resumo.vinculadas++
    } catch (e) {
      resumo.erros.push({ itemId: item.id, mensagem: mensagemDeErro(e) })
    }
    feitos++
    aoProgredir?.(feitos, itens.length)
  }
  return resumo
}

/** Texto do resultado do lote: "N confirmados (N com ocorrência nova, N vinculados...) · N com erro". */
export function textoResumoLote(r: ResumoLoteFila): string {
  const partes = [
    `${r.confirmados} confirmado(s) (${r.criadas} com ocorrência nova, ${r.vinculadas} vinculado(s) a ocorrência existente)`,
  ]
  if (r.erros.length > 0) partes.push(`${r.erros.length} com erro`)
  return partes.join(' · ')
}
