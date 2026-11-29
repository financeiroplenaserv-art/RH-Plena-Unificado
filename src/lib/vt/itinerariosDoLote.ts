// Rota confirmada usada em cada linha do lote: decisão → itinerário. Só leitura.
// Usado pelo comunicado e pela divisão Jaé × Riocard (arquivo Riocard).

import { supabase } from '@/lib/supabase'
import type { ItinerarioVT } from '@/lib/vt/contratosTarifarios'
import type { LoteCargaVT } from '@/lib/vt/contratosLoteCarga'

const LOTE = 100

async function emLotes<T>(ids: string[], ler: (parte: string[]) => Promise<T[]>): Promise<T[]> {
  const saida: T[] = []
  for (let i = 0; i < ids.length; i += LOTE) saida.push(...(await ler(ids.slice(i, i + LOTE))))
  return saida
}

/** decisaoTrajetoId → itinerário (null = a decisão não tem itinerário gravado). */
export async function carregarItinerariosDoLote(
  lote: Pick<LoteCargaVT, 'linhas'>,
  colaboradorIds?: readonly string[],
): Promise<Map<string, ItinerarioVT | null>> {
  const filtro = colaboradorIds ? new Set(colaboradorIds) : null
  const decisaoIds = [...new Set(
    lote.linhas.filter((l) => (!filtro || filtro.has(l.colaboradorId)) && l.decisaoTrajetoId).map((l) => l.decisaoTrajetoId as string),
  )]
  const decisoes = await emLotes(decisaoIds, async (parte) => {
    const { data, error } = await supabase.from('vt_trajeto_decisoes').select('id, itinerario_id').in('id', parte)
    if (error) throw new Error(`Não foi possível ler as rotas: ${error.message}`)
    return (data ?? []) as { id: string; itinerario_id: string | null }[]
  })
  const itinerarioIds = [...new Set(decisoes.map((d) => d.itinerario_id).filter((x): x is string => !!x))]
  const itins = await emLotes(itinerarioIds, async (parte) => {
    const { data, error } = await supabase.from('vt_itinerarios').select('id, itinerario').in('id', parte)
    if (error) throw new Error(`Não foi possível ler os itinerários: ${error.message}`)
    return (data ?? []) as { id: string; itinerario: ItinerarioVT }[]
  })
  const itinPorId = new Map(itins.map((i) => [i.id, i.itinerario]))
  return new Map(decisoes.map((d) => [d.id, d.itinerario_id ? itinPorId.get(d.itinerario_id) ?? null : null]))
}
