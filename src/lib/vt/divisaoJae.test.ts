import { describe, expect, it } from 'vitest'
import type { ItinerarioVT, PernaItinerarioVT } from '@/lib/vt/contratosTarifarios'
import type { LinhaLoteCargaVT } from '@/lib/vt/contratosLoteCarga'
import { calcularDivisoesDoLote, dividirJaeRiocard, jaeDoDiaDoItinerario } from '@/lib/vt/divisaoJae'
import { ITIN_BUI, ITIN_NITEROI_UM } from '@/lib/vt/comunicadoVtFixture'

type Tipo = 'niteroi' | 'rio_jae' | 'detro'

function perna(sequencia: number, sentido: 'ida' | 'volta', tipo: Tipo, linha: string, hora: string): PernaItinerarioVT {
  const rio = tipo === 'rio_jae'
  const detro = tipo === 'detro'
  return {
    sequencia,
    linha,
    variante: null,
    operadora: detro ? 'Intermunicipal (DETRO)' : rio ? 'Prefeitura do Rio' : 'Prefeitura de Niterói',
    modal: 'onibus',
    categoriaServico: 'urbano_convencional',
    sistemaTarifario: rio ? 'jae' : detro ? 'detro' : 'riocard',
    escopo: detro ? 'intermunicipal' : 'municipal',
    municipioOrigem: rio ? 'Rio de Janeiro' : detro ? 'São Gonçalo' : 'Niterói',
    municipioDestino: rio ? 'Rio de Janeiro' : 'Niterói',
    sentido,
    embarque: { local: 'Ponto', dataHoraPrevista: `2026-12-16T${hora}:00-03:00` },
    desembarque: { local: 'Ponto', dataHoraPrevista: null },
    tarifaCentavos: null,
    tarifaVigenteDesde: null,
  }
}

function itinerario(pernas: PernaItinerarioVT[]): ItinerarioVT {
  return {
    pernas,
    provedor: 'google_routes',
    consultadoEm: '2026-11-20T10:00:00Z',
    precisao: 'exata',
    evidenciaHash: null,
    calculoMotor: {
      versao: 'motor_v1', dataServico: '2026-12-16', status: 'confirmado', valorDiaCentavos: 0, idaCentavos: 0, voltaCentavos: 0,
      alternativaIdaId: 'a', alternativaVoltaId: 'b',
      cartao: { situacaoBu: 'Ativado', consultadoEm: '2026-11-21', politicaIntegracao: 'presumida' },
      pendencias: [],
    },
  }
}

/** Niterói (Riocard, R$ 4,45) + ônibus do Rio pelo Jaé (R$ 5,00), sem integração entre os dois. */
const ITIN_MISTA = itinerario([
  perna(1, 'ida', 'niteroi', '33', '06:00'), perna(2, 'ida', 'rio_jae', '400', '07:10'),
  perna(1, 'volta', 'rio_jae', '400', '17:00'), perna(2, 'volta', 'niteroi', '33', '18:10'),
])
/** Só o ônibus do Rio (Jaé) em cada sentido. */
const ITIN_SO_JAE = itinerario([perna(1, 'ida', 'rio_jae', '400', '06:00'), perna(1, 'volta', 'rio_jae', '400', '17:00')])
/** Intermunicipal + ônibus do Rio dentro de 3 h: integração BUI (R$ 9,40) — o Jaé NÃO se soma. */
const ITIN_BUI_RIO = itinerario([
  perna(1, 'ida', 'detro', '515M', '05:30'), perna(2, 'ida', 'rio_jae', '400', '06:20'),
  perna(1, 'volta', 'rio_jae', '400', '17:30'), perna(2, 'volta', 'detro', '515M', '17:55'),
])

function linha(id: string, data: string, decisao: string, custo: number): LinhaLoteCargaVT {
  return {
    id: `${id}:${data}`, colaboradorId: id, departamentoId: 'dep', data, origemDia: 'escala', decisaoTrajetoId: decisao,
    decisaoRevisao: 1, componentes: [], ajustes: [], custoDiaCentavos: custo, pendenciaIds: [],
  }
}

describe('parte Jaé de um dia (motor)', () => {
  it('rota mista: Niterói no Riocard e o ônibus do Rio no Jaé', () => {
    expect(jaeDoDiaDoItinerario(ITIN_MISTA)).toBe(1000) // R$ 5,00 por sentido
  })
  it('só Jaé: o dia inteiro é Jaé', () => {
    expect(jaeDoDiaDoItinerario(ITIN_SO_JAE)).toBe(1000)
  })
  it('com integração BUI válida não há Jaé (já está no BUI/Riocard)', () => {
    expect(jaeDoDiaDoItinerario(ITIN_BUI_RIO)).toBe(0)
  })
  it('rotas sem perna do Rio e sem cálculo gravado não têm Jaé', () => {
    expect(jaeDoDiaDoItinerario(ITIN_NITEROI_UM)).toBe(0)
    expect(jaeDoDiaDoItinerario(ITIN_BUI)).toBe(0)
    expect(jaeDoDiaDoItinerario(null)).toBe(0)
    expect(jaeDoDiaDoItinerario({ ...ITIN_MISTA, calculoMotor: undefined })).toBe(0)
  })
})

describe('divisão Jaé × Riocard por pessoa', () => {
  const itins = new Map<string, ItinerarioVT | null>([['d-mista', ITIN_MISTA], ['d-jae', ITIN_SO_JAE], ['d-bui', ITIN_BUI_RIO], ['d-sem', null]])

  it('rota mista: Jaé + Riocard = valor final; ajuste e extra ficam no Riocard', () => {
    // 3 dias × R$ 18,90 (9,45 × 2)... valor do lote: 3 × 1890 = 5670, ajuste +300 e extra +500 = 6470
    const ls = ['16', '17', '18'].map((d) => linha('priscila', `2026-12-${d}`, 'd-mista', 1890))
    const r = dividirJaeRiocard(ls, 6470, itins)
    expect(r).toEqual({ jaeCentavos: 3000, riocardCentavos: 3470, diasComJae: 3 })
    expect(r.jaeCentavos + r.riocardCentavos).toBe(6470)
  })
  it('só Jaé: nada no Riocard', () => {
    const ls = ['16', '17'].map((d) => linha('eliana', `2026-12-${d}`, 'd-jae', 1000))
    expect(dividirJaeRiocard(ls, 2000, itins)).toEqual({ jaeCentavos: 2000, riocardCentavos: 0, diasComJae: 2 })
  })
  it('com integração BUI não separa nada', () => {
    const ls = [linha('rio', '2026-12-16', 'd-bui', 1880)]
    expect(dividirJaeRiocard(ls, 1880, itins)).toEqual({ jaeCentavos: 0, riocardCentavos: 1880, diasComJae: 0 })
  })
  it('desconto grande: o Jaé nunca passa do valor final (o Riocard vai a zero)', () => {
    const ls = [linha('p', '2026-12-16', 'd-jae', 1000), linha('p', '2026-12-17', 'd-jae', 1000)]
    expect(dividirJaeRiocard(ls, 1200, itins)).toEqual({ jaeCentavos: 1200, riocardCentavos: 0, diasComJae: 2 })
  })
  it('rota sem itinerário gravado é tudo Riocard (e valor nulo vira zero)', () => {
    const ls = [linha('p', '2026-12-16', 'd-sem', 890)]
    expect(dividirJaeRiocard(ls, 890, itins)).toEqual({ jaeCentavos: 0, riocardCentavos: 890, diasComJae: 0 })
    expect(dividirJaeRiocard(ls, null, itins).riocardCentavos).toBe(0)
  })
  it('calcularDivisoesDoLote cobre todas as pessoas e a soma bate com o lote', () => {
    const lote = {
      linhas: [linha('a', '2026-12-16', 'd-mista', 1890), linha('b', '2026-12-16', 'd-jae', 1000), linha('c', '2026-12-16', 'd-bui', 1880)],
      totaisPorColaborador: [
        { colaboradorId: 'a', valorCentavos: 1890 }, { colaboradorId: 'b', valorCentavos: 1000 }, { colaboradorId: 'c', valorCentavos: 1880 },
      ],
    } as unknown as Parameters<typeof calcularDivisoesDoLote>[0]
    const m = calcularDivisoesDoLote(lote, itins)
    const soma = [...m.values()].reduce((s, d) => s + d.jaeCentavos + d.riocardCentavos, 0)
    expect(soma).toBe(1890 + 1000 + 1880)
    expect(m.get('b')).toEqual({ jaeCentavos: 1000, riocardCentavos: 0, diasComJae: 1 })
  })
})
