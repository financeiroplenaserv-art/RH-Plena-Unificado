/**
 * "Tirar desta carga" (pedido da gestora, 28/11/2026 — migration 180): tira UMA pessoa do lote
 * só daquela competência, com motivo obrigatório. Lógica pura; a gravação fica no hook
 * `useVtExclusoesCarga`. A pessoa tirada não entra no lote (nem o extra do mês dela).
 */

export type ResultadoValidacaoExclusao =
  | { ok: true; motivo: string }
  | { ok: false; erro: string }

export function validarExclusaoCarga(motivoTexto: string): ResultadoValidacaoExclusao {
  const motivo = motivoTexto.trim()
  if (!motivo) return { ok: false, erro: 'O motivo é obrigatório.' }
  return { ok: true, motivo }
}

/** Tira de `ids` quem está tirado da carga (preserva a ordem). */
export function removerExcluidosDaCarga<T extends string>(
  ids: readonly T[],
  exclusoes: readonly { colaborador_id: string }[],
): T[] {
  if (exclusoes.length === 0) return [...ids]
  const tirados = new Set(exclusoes.map((e) => e.colaborador_id))
  return ids.filter((id) => !tirados.has(id))
}
