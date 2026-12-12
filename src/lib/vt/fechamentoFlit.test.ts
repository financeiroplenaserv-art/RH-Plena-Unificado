import { describe, it, expect } from 'vitest'
import {
  coberturaFlitDoMes,
  diaFlitParaEspelho,
  diasFlitPorColaborador,
  fonteSugeridaFechamento,
  limitesDoMes,
  type LinhaPontoFlitFechamento,
} from './fechamentoFlit'
import { conciliarCarga } from './fechamento'
import type { VtCargaDetalhe } from '@/types/vt'

// Fixtures FICTÍCIAS.
const linha = (data: string, tipo: string | null, extra: Partial<LinhaPontoFlitFechamento> = {}): LinhaPontoFlitFechamento => ({
  colaborador_id: 'c1',
  data,
  tipo_realizado: tipo,
  tipo_previsto: 'Dia trabalhado',
  tem_batida: tipo === 'Dia trabalhado',
  ...extra,
})

const posto = (datas: string[], custo = 890, id = 'p1'): VtCargaDetalhe => ({
  departamento_id: id,
  posto: `Posto ${id}`,
  dias: datas.length,
  custo_dia_centavos: custo,
  subtotal_centavos: custo * datas.length,
  datas,
})

describe('diaFlitParaEspelho — só prova vira desconto/crédito', () => {
  it('dia trabalhado com batida = trabalhado', () => {
    expect(diaFlitParaEspelho(linha('2026-12-01', 'Dia trabalhado'))).toEqual({ classificacao: 'trabalhado', categoria: null })
  })
  it('dia trabalhado SEM batida = sem evidência (outro, sem categoria)', () => {
    expect(diaFlitParaEspelho(linha('2026-12-01', 'Dia trabalhado', { tem_batida: false }))).toEqual({ classificacao: 'outro', categoria: null })
  })
  it('falta, atestado, folga, feriado e férias são prova (com o tipo como categoria)', () => {
    expect(diaFlitParaEspelho(linha('2026-12-01', 'Falta'))).toEqual({ classificacao: 'falta', categoria: 'Falta' })
    expect(diaFlitParaEspelho(linha('2026-12-01', 'Atestado'))).toEqual({ classificacao: 'atestado', categoria: 'Atestado' })
    // atestado conta sempre como atestado, mesmo com folga prevista (decisão de 12/12/2026)
    expect(diaFlitParaEspelho(linha('2026-12-01', 'Atestado', { tipo_previsto: 'Folga' }))?.classificacao).toBe('atestado')
    expect(diaFlitParaEspelho(linha('2026-12-01', 'Feriado'))?.classificacao).toBe('nao_trabalhado')
    expect(diaFlitParaEspelho(linha('2026-12-01', 'Férias'))?.categoria).toBe('Férias')
  })
  it('Falta BH, Suspensão e Afastado são prova (têm mapeamento no calendário)', () => {
    for (const t of ['Falta BH', 'Suspensão', 'Afastado']) {
      expect(diaFlitParaEspelho(linha('2026-12-01', t))).toEqual({ classificacao: 'outro', categoria: t })
    }
  })
  it('Abono, Jornada externa, Suspensão de contrato e desconhecido NÃO são prova', () => {
    for (const t of ['Abono', 'Jornada externa', 'Suspensão de contrato', 'Tipo Inventado']) {
      expect(diaFlitParaEspelho(linha('2026-12-01', t))).toEqual({ classificacao: 'outro', categoria: null })
    }
  })
  it('registro conflitante (tipo nulo) = sem dado', () => {
    expect(diaFlitParaEspelho(linha('2026-12-01', null))).toBeNull()
  })
})

describe('diasFlitPorColaborador + conciliarCarga — mesmas regras do PDF', () => {
  const linhas = [
    linha('2026-11-30', 'Falta'), // fora do mês: ignorada
    linha('2026-12-01', 'Dia trabalhado'),
    linha('2026-12-02', 'Falta'),
    linha('2026-12-03', 'Abono'),
    linha('2026-12-04', 'Dia trabalhado', { tem_batida: false }),
    linha('2026-12-06', 'Dia trabalhado'), // fora da carga → crédito
    linha('2026-12-07', null), // conflito
    linha('2026-12-02', 'Folga', { colaborador_id: 'c2' }),
  ]
  const porColab = diasFlitPorColaborador(linhas, '2026-12')

  it('separa por colaborador, só o mês civil, sem dias sem evidência', () => {
    expect([...porColab.keys()].sort()).toEqual(['c1', 'c2'])
    expect([...porColab.get('c1')!.keys()].sort()).toEqual(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-06'])
  })

  it('desconta falta, não desconta sem evidência e credita no posto de referência', () => {
    const r = conciliarCarga(
      [posto(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-07'])],
      porColab.get('c1')!,
      'flit'
    )
    expect(r.diasTrabalhados).toBe(1)
    expect(r.diasDescontados).toBe(1)
    expect(r.descontoCentavos).toBe(890)
    // 03 abono, 04 sem batida, 05 sem registro, 07 conflito
    expect(r.diasNaoConferidos).toBe(4)
    expect(r.diasCreditados).toBe(1)
    expect(r.creditoCentavos).toBe(890)
    expect(r.diasDetalhe.find((d) => d.data === '2026-12-05')?.evidencia).toBe('sem registro no ponto do Flit')
    expect(r.diasDetalhe.find((d) => d.data === '2026-12-02')?.evidencia).toBe('Falta')
  })

  it('sem nenhum dia planejado: trabalhou fora da carga — sem posto, nunca credita', () => {
    const r = conciliarCarga([], porColab.get('c1')!, 'flit')
    expect(r.diasCreditados).toBe(0)
    expect(r.diasForaSemPosto).toEqual(['2026-12-01', '2026-12-06'])
  })

  it('o texto da evidência do PDF continua o mesmo', () => {
    const r = conciliarCarga([posto(['2026-12-09'])], new Map())
    expect(r.diasDetalhe[0].evidencia).toBe('sem linha no espelho')
  })
})

describe('cobertura do mês civil pelo Flit', () => {
  it('limites do mês (inclusive fevereiro e dezembro)', () => {
    expect(limitesDoMes('2026-12')).toEqual(['2026-12-01', '2026-12-31'])
    expect(limitesDoMes('2027-02')).toEqual(['2027-02-01', '2027-02-28'])
  })

  it('completo quando todo dia do mês tem dado', () => {
    const linhas = Array.from({ length: 31 }, (_, i) => linha(`2026-12-${String(i + 1).padStart(2, '0')}`, 'Folga'))
    const c = coberturaFlitDoMes(linhas, '2026-12')
    expect(c).toMatchObject({ completo: true, diasCobertos: 31, diasDoPeriodo: 31, faltando: [], ultimoDia: '2026-12-31' })
    expect(fonteSugeridaFechamento(true, c)).toBe('flit')
  })

  it('mês em andamento: mostra até que dia e o que falta; sugere o PDF', () => {
    const linhas = [linha('2026-12-01', 'Folga'), linha('2026-12-02', 'Folga'), linha('2026-12-04', 'Folga'), linha('2026-11-30', 'Folga')]
    const c = coberturaFlitDoMes(linhas, '2026-12')
    expect(c.diasCobertos).toBe(3)
    expect(c.ultimoDia).toBe('2026-12-04')
    expect(c.faltando).toEqual([
      { de: '2026-12-03', ate: '2026-12-03' },
      { de: '2026-12-05', ate: '2026-12-31' },
    ])
    expect(fonteSugeridaFechamento(true, c)).toBe('pdf')
  })

  it('sem dado e sem tabela: PDF', () => {
    const c = coberturaFlitDoMes([], '2026-12')
    expect(c).toMatchObject({ diasCobertos: 0, ultimoDia: null, faltando: [{ de: '2026-12-01', ate: '2026-12-31' }] })
    expect(fonteSugeridaFechamento(false, null)).toBe('pdf')
  })
})
