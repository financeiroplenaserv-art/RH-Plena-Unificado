import { describe, expect, it } from 'vitest'
import type { LoteCargaVT } from '@/lib/vt/contratosLoteCarga'
import type { CargaGravadaDoLote } from '@/lib/vt/pontesLote'
import { LOTE_FICTICIO } from '@/lib/vt/comunicadoVtFixture'
import {
  diaSeguinte,
  diasDaParte,
  juntarCargasDasPartes,
  parteDoLote,
  proximaParte,
  rotuloParte,
  validarInicioDaParte,
} from '@/lib/vt/partesLote'

// LOTE_FICTICIO = dezembro/2026, linhas de 02/12 a 15/12, confirmado.
const parte1: LoteCargaVT = LOTE_FICTICIO
const parte2Rascunho: LoteCargaVT = {
  ...LOTE_FICTICIO,
  id: 'lote-2',
  status: 'rascunho',
  confirmacao: null,
  fonte: { ...LOTE_FICTICIO.fonte, parte: 2, aPartirDe: '2026-12-16' },
  linhas: LOTE_FICTICIO.linhas.map((l) => ({ ...l, data: l.data.replace('2026-12-', '2026-12-2') })),
}

describe('partes do mês', () => {
  it('lote sem marca é a 1ª parte', () => {
    expect(parteDoLote(parte1)).toBe(1)
    expect(parteDoLote(parte2Rascunho)).toBe(2)
    expect(rotuloParte(parte1)).toBe('1ª parte (01/12 a 15/12)')
  })

  it('a próxima parte começa no dia seguinte ao último dia pago e só existe com a anterior confirmada', () => {
    expect(proximaParte([parte1])).toEqual({ parte: 2, aPartirDeSugerido: '2026-12-16', ultimoDiaCoberto: '2026-12-15' })
    expect(proximaParte([])).toBeNull()
    expect(proximaParte([{ ...parte1, status: 'rascunho' }])).toBeNull()
    // 2ª parte ainda em rascunho: nada de montar a 3ª.
    expect(proximaParte([parte1, parte2Rascunho])).toBeNull()
    expect(diaSeguinte('2026-12-31')).toBe('2027-01-01')
  })

  it('a nova parte não pode sobrepor dias já pagos nem sair do mês', () => {
    expect(validarInicioDaParte('2026-12-16', '2026-12', '2026-12-15')).toEqual({ ok: true })
    expect(validarInicioDaParte('2026-12-15', '2026-12', '2026-12-15')).toMatchObject({ ok: false })
    expect(validarInicioDaParte('2027-01-02', '2026-12', '2026-12-15')).toMatchObject({ ok: false })
    expect(validarInicioDaParte('', '2026-12', '2026-12-15')).toMatchObject({ ok: false })
  })

  it('a 2ª parte usa só os dias a partir da data', () => {
    const dias = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-31'].map((data) => ({
      colaboradorId: 'a', departamentoId: 'd', data, origemDia: 'escala' as const,
    }))
    expect(diasDaParte(dias, '2026-12-16').map((d) => d.data)).toEqual(['2026-12-16', '2026-12-31'])
    expect(diasDaParte(dias, null)).toHaveLength(4)
  })
})

describe('vt_cargas com as duas partes juntas', () => {
  const carga = (valor: number, ajuste: number, datas: string[], custo = 890): CargaGravadaDoLote => ({
    colaborador_id: 'a', competencia: '2026-12',
    detalhe: [{ departamento_id: 'd', posto: 'CASCAIS', dias: datas.length, custo_dia_centavos: custo, subtotal_centavos: custo * datas.length, dias_cobertura: 0, dias_treinamento: 0, datas }],
    necessidade_centavos: custo * datas.length, ajuste_centavos: ajuste, valor_centavos: valor,
    gerada_por: 'u', status: 'gravada', confirmada_em: '2026-12-10T00:00:00Z', confirmada_por: 'u',
  })

  it('soma valores e une dias/datas do mesmo posto e custo', () => {
    const p1 = carga(1780 + 300, 300, ['2026-12-01', '2026-12-02'])
    const p2 = carga(1780, 0, ['2026-12-16', '2026-12-17'])
    const [j] = juntarCargasDasPartes([[p1], [p2]])
    expect(j.valor_centavos).toBe(2080 + 1780)
    expect(j.ajuste_centavos).toBe(300)
    expect(j.necessidade_centavos).toBe(3560)
    expect(j.detalhe).toHaveLength(1)
    expect(j.detalhe[0].dias).toBe(4)
    expect(j.detalhe[0].datas).toEqual(['2026-12-01', '2026-12-02', '2026-12-16', '2026-12-17'])
  })

  it('é idempotente: juntar de novo as mesmas partes dá o mesmo resultado e não altera as entradas', () => {
    const p1 = carga(1780, 0, ['2026-12-01', '2026-12-02'])
    const p2 = carga(890, 0, ['2026-12-16'])
    const a = juntarCargasDasPartes([[p1], [p2]])
    const b = juntarCargasDasPartes([[p1], [p2]])
    expect(b).toEqual(a)
    expect(p1.detalhe[0].dias).toBe(2)
  })

  it('pessoa só da 2ª parte entra; postos/custos diferentes ficam em linhas separadas', () => {
    const p1 = carga(890, 0, ['2026-12-01'])
    const p2 = { ...carga(1000, 0, ['2026-12-16'], 1000), colaborador_id: 'b' }
    const p2a = carga(500, 0, ['2026-12-17'], 500)
    const r = juntarCargasDasPartes([[p1], [p2, p2a]])
    expect(r.map((c) => c.colaborador_id).sort()).toEqual(['a', 'b'])
    expect(r.find((c) => c.colaborador_id === 'a')!.detalhe).toHaveLength(2)
  })
})
