// Divisão do valor do lote em parte RIOCARD e parte JAÉ, por pessoa (pedido da gestora, 29/11/2026).
// Quem usa ônibus municipal do Rio fora de integração BUI paga essa condução no Jaé, que é carregado
// à mão e à parte. A divisão é DERIVADA da rota confirmada usada em cada dia do lote — o snapshot e
// o hash do lote não mudam, e Jaé + Riocard = valor final do lote.
//
// Regra do Jaé (Regras §5): só a perna 'onibus_municipal_rio' cobrada à parte (fora de par BUI) é
// Jaé. Com integração BUI válida o valor já está no BUI (Riocard) e não se soma Jaé.
// Ajuste do fechamento e extra do mês ficam na parte RIOCARD, EXCETO o extra marcado "Pago em: Jaé"
// (29/11/2026, migration 182 — deslocamentos entre contratos durante o dia), que soma na parte JAÉ; se o valor final for menor que o Jaé
// dos dias (desconto grande), o Jaé é limitado ao valor final e o Riocard fica em zero.

import type { ItinerarioVT } from '@/lib/vt/contratosTarifarios'
import type { LinhaLoteCargaVT, LoteCargaVT } from '@/lib/vt/contratosLoteCarga'
import { recalcularDiaDoItinerario } from '@/lib/vt/recalculoItinerario'

/** Parte do custo de UM dia que é paga no Jaé (0 se não há perna do Jaé ou sem cálculo gravado). */
export function jaeDoDiaDoItinerario(itinerario: ItinerarioVT | null | undefined): number {
  if (!itinerario) return 0
  const r = recalcularDiaDoItinerario(itinerario)
  if (!r) return 0
  return (r.ida.valorJaeCentavos ?? 0) + (r.volta.valorJaeCentavos ?? 0)
}

export interface DivisaoJaeRiocard {
  /** Quanto carregar no Riocard (inclui ajuste do fechamento e extra do mês). */
  riocardCentavos: number
  /** Quanto carregar no Jaé (manual). 0 = a pessoa não usa o Jaé neste lote. */
  jaeCentavos: number
  /** Dias do lote em que há perna do Jaé. */
  diasComJae: number
}

export function dividirJaeRiocard(
  linhasDaPessoa: readonly LinhaLoteCargaVT[],
  valorFinalCentavos: number | null,
  itinerarios: ReadonlyMap<string, ItinerarioVT | null>,
  /** Extra do mês pago no Jaé (total.extraMensalJaeCentavos). */
  extraJaeCentavos = 0,
): DivisaoJaeRiocard {
  const valor = Math.max(0, valorFinalCentavos ?? 0)
  const cache = new Map<string, number>()
  let jae = Math.max(0, extraJaeCentavos)
  let diasComJae = 0
  for (const l of linhasDaPessoa) {
    if (l.custoDiaCentavos == null || !l.decisaoTrajetoId) continue
    let doDia = cache.get(l.decisaoTrajetoId)
    if (doDia === undefined) {
      doDia = jaeDoDiaDoItinerario(itinerarios.get(l.decisaoTrajetoId))
      cache.set(l.decisaoTrajetoId, doDia)
    }
    const aplicado = Math.min(doDia, l.custoDiaCentavos)
    if (aplicado > 0) {
      jae += aplicado
      diasComJae += 1
    }
  }
  const jaeFinal = Math.min(jae, valor)
  return { riocardCentavos: valor - jaeFinal, jaeCentavos: jaeFinal, diasComJae }
}

/** Divisão de TODAS as pessoas do lote (a partir do snapshot e das rotas confirmadas). */
export function calcularDivisoesDoLote(
  lote: Pick<LoteCargaVT, 'linhas' | 'totaisPorColaborador'>,
  itinerarios: ReadonlyMap<string, ItinerarioVT | null>,
): Map<string, DivisaoJaeRiocard> {
  const porPessoa = new Map<string, LinhaLoteCargaVT[]>()
  for (const l of lote.linhas) porPessoa.set(l.colaboradorId, [...(porPessoa.get(l.colaboradorId) ?? []), l])
  return new Map(
    lote.totaisPorColaborador.map((t) => [t.colaboradorId, dividirJaeRiocard(porPessoa.get(t.colaboradorId) ?? [], t.valorCentavos, itinerarios, t.extraMensalJaeCentavos ?? 0)]),
  )
}
