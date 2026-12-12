import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  chaveItemFila,
  classificacaoOcorrenciaFlit,
  deduplicarDiasFlit,
  extrairDiasDaPagina,
  faixasDeBusca,
  indexarColaboradoresPorCpf,
  indexarDemissoesFlit,
  intervalosDoSync,
  linhaTemSubstituto,
  mapearStatusFlit,
  montarFilaFlit,
  normalizarCpfFlit,
  periodoAdicionalDoDia,
  planejarPontoFlitDias,
  reconciliarCalendarioFlit,
  reconciliarFilaFlit,
  resolverColaboradorFlit,
  resolverDiasFlit,
  totalDiasDosIntervalos,
  verificarVolumeFlit,
  FLIT_DIAS_REBUSCA_PERIODO_ANTERIOR,
  type DiaFlitResolvido,
  type ItemFilaAtual,
  type LinhaCalendarioFlit,
  type LinhaPontoFlit,
  type StatusCalendarioFlit,
} from './jornadasFlit'
import { limitesPeriodoAdicional, diaExigeSubstituto } from './calculoAdicionais'
import { planejarOcorrencias, type EspelhoColaborador } from '@/lib/ocorrencias/importacaoPonto'

// ===================== Fixtures FICTÍCIAS (nenhum dado real) =====================

const CPF_A = '111.222.333-44'
const CPF_B = '555.666.777-88'

interface RegistroFicticio {
  cpf: string
  data: string
  realizado: string | null
  previsto?: string | null
  batidas?: boolean
  historico?: string[]
}

function registro(r: RegistroFicticio) {
  return {
    data: r.data,
    colaborador: {
      documento: r.cpf,
      pis: '000.00000.00-0',
      nome: 'PESSOA FICTICIA',
      cargo: { descricao: 'CARGO' },
      departamento: { descricao: 'POSTO' },
    },
    jornada_prevista: { ocorrencia: r.previsto === null ? undefined : { tipo: r.previsto ?? 'Dia trabalhado', descricao: '' }, periodos: [] },
    jornada_realizada: {
      ocorrencia: r.realizado === null ? undefined : { tipo: r.realizado, descricao: r.realizado },
      periodos: r.batidas
        ? [{ entrada: { data_hora: `${r.data} 08:00`, fuso: '-03:00', origem: 'flit' }, saida: { data_hora: `${r.data} 17:00`, fuso: '-03:00', origem: 'flit' } }]
        : [],
    },
    horas_normais: 0,
    banco_horas: 0,
    historico: r.historico ?? [],
  }
}

function pagina(registros: RegistroFicticio[], empresa = '00.000.000/0001-00', next?: string) {
  return { jornadas: { [empresa]: registros.map(registro) }, ...(next ? { next } : {}) }
}

function resolvido(colaboradorId: string, data: string, realizado: string, previsto = 'Dia trabalhado'): DiaFlitResolvido {
  const m = mapearStatusFlit(realizado, previsto)
  return {
    colaboradorId,
    data,
    tipoRealizado: realizado,
    tipoPrevisto: previsto,
    temBatida: realizado === 'Dia trabalhado',
    editadoNoFlit: false,
    status: m.status,
    motivoRevisao: m.motivoRevisao,
  }
}

// ===================== Mapeamento =====================

describe('mapearStatusFlit — decisões da gestora (09/12/2026)', () => {
  const casos: [string, StatusCalendarioFlit][] = [
    ['Dia trabalhado', 'trabalhou'],
    ['Falta', 'falta'],
    ['Suspensão', 'falta'],
    ['Folga', 'folga'],
    ['Falta BH', 'folga'],
    ['Feriado', 'folga'],
    ['Férias', 'ferias'],
    ['Atestado', 'afastado'],
    ['Afastado', 'afastado'],
  ]
  it.each(casos)('%s → %s', (tipo, status) => {
    expect(mapearStatusFlit(tipo, 'Dia trabalhado')).toEqual({ status, motivoRevisao: null })
  })

  it('Atestado conta SEMPRE como atestado, mesmo com FOLGA prevista (decisão de 12/12/2026)', () => {
    expect(mapearStatusFlit('Atestado', 'Folga')).toEqual({ status: 'afastado', motivoRevisao: null })
    expect(mapearStatusFlit('Atestado', 'Dia trabalhado').status).toBe('afastado')
  })

  it('tolera acento, caixa e espaços', () => {
    expect(mapearStatusFlit('  FERIAS ', null).status).toBe('ferias')
    expect(mapearStatusFlit('dia  trabalhado', null).status).toBe('trabalhou')
    expect(mapearStatusFlit('suspensao', null).status).toBe('falta')
  })

  it.each(['Abono', 'Jornada externa', 'Suspensão de contrato', 'Tipo Novo Inventado'])('%s não grava — vai para revisão', (tipo) => {
    const r = mapearStatusFlit(tipo, 'Dia trabalhado')
    expect(r.status).toBeNull()
    expect(r.motivoRevisao).toContain(tipo)
  })

  it('dia sem tipo vai para revisão', () => {
    expect(mapearStatusFlit(null, 'Folga').status).toBeNull()
    expect(mapearStatusFlit('', 'Folga').motivoRevisao).toBeTruthy()
  })

  it('falta mapeada exige substituto no calendário já no dia seguinte (diaExigeSubstituto)', () => {
    const { status } = mapearStatusFlit('Falta', 'Dia trabalhado')
    expect(diaExigeSubstituto(status!, '12x36', '2026-01-01', '2026-12-02')).toBe(true)
    const ferias = mapearStatusFlit('Férias', 'Dia trabalhado').status!
    // férias em dia de escala exigem substituto; em folga não (regra existente)
    expect(diaExigeSubstituto(ferias, '12x36', '2026-12-01', '2026-12-01')).toBe(true)
    expect(diaExigeSubstituto(ferias, '12x36', '2026-12-01', '2026-12-02')).toBe(false)
  })
})

describe('classificacaoOcorrenciaFlit — mesma classificação do PDF', () => {
  it('falta, atestado, não trabalhado, trabalhado e outro', () => {
    expect(classificacaoOcorrenciaFlit('Falta', 'Dia trabalhado')).toBe('falta')
    expect(classificacaoOcorrenciaFlit('Atestado', 'Dia trabalhado')).toBe('atestado')
    expect(classificacaoOcorrenciaFlit('Atestado', 'Folga')).toBe('atestado') // atestado sempre conta
    expect(classificacaoOcorrenciaFlit('Folga', null)).toBe('nao_trabalhado')
    expect(classificacaoOcorrenciaFlit('Feriado', null)).toBe('nao_trabalhado')
    expect(classificacaoOcorrenciaFlit('Férias', null)).toBe('nao_trabalhado')
    expect(classificacaoOcorrenciaFlit('Dia trabalhado', null)).toBe('trabalhado')
    expect(classificacaoOcorrenciaFlit('Falta BH', null)).toBe('outro')
    expect(classificacaoOcorrenciaFlit('Suspensão', null)).toBe('outro')
    expect(classificacaoOcorrenciaFlit('Afastado', null)).toBe('outro')
    expect(classificacaoOcorrenciaFlit('Abono', null)).toBe('outro')
  })
})

// ===================== Datas =====================

describe('períodos e janelas de busca', () => {
  it('periodoAdicionalDoDia bate com limitesPeriodoAdicional (ciclo 20→19)', () => {
    expect(periodoAdicionalDoDia('2026-12-08')).toEqual(limitesPeriodoAdicional(2026, 11))
    expect(periodoAdicionalDoDia('2026-12-20')).toEqual(limitesPeriodoAdicional(2026, 12))
    expect(periodoAdicionalDoDia('2027-01-19')).toEqual(limitesPeriodoAdicional(2026, 12))
    expect(periodoAdicionalDoDia('2027-01-05')).toEqual({ inicio: '2026-12-20', fim: '2027-01-19' })
  })

  it('busca até ONTEM, nunca hoje', () => {
    const [unico] = intervalosDoSync('2026-12-09')
    expect(unico).toEqual({ inicio: '2026-11-20', fim: '2026-12-08', periodoInicio: '2026-11-20', periodoFim: '2026-12-19' })
  })

  it('no começo do período novo busca também o anterior inteiro', () => {
    // hoje 21/12 → ontem 20/12 (1º dia do período novo)
    const lista = intervalosDoSync('2026-12-21')
    expect(lista).toHaveLength(2)
    expect(lista[0]).toMatchObject({ inicio: '2026-11-20', fim: '2026-12-19' })
    expect(lista[1]).toMatchObject({ inicio: '2026-12-20', fim: '2026-12-20' })
  })

  it(`para de rebuscar o anterior depois de ${FLIT_DIAS_REBUSCA_PERIODO_ANTERIOR} dias`, () => {
    expect(intervalosDoSync('2026-12-26')).toHaveLength(2) // ontem = 25
    expect(intervalosDoSync('2026-12-27')).toHaveLength(1) // ontem = 26
  })

  it('no dia 20 busca o período que acabou ontem (dia 19)', () => {
    const lista = intervalosDoSync('2026-12-20')
    expect(lista).toHaveLength(1)
    expect(lista[0]).toMatchObject({ inicio: '2026-11-20', fim: '2026-12-19' })
  })

  it('vira o ano corretamente', () => {
    const lista = intervalosDoSync('2027-01-01')
    expect(lista[lista.length - 1]).toMatchObject({ inicio: '2026-12-20', fim: '2026-12-31', periodoFim: '2027-01-19' })
  })

  it('faixas de no máximo 7 dias, sem buracos nem sobreposição', () => {
    const faixas = faixasDeBusca('2026-11-20', '2026-12-19')
    expect(faixas[0]).toEqual({ inicio: '2026-11-20', fim: '2026-11-26' })
    expect(faixas[faixas.length - 1]).toEqual({ inicio: '2026-12-18', fim: '2026-12-19' })
    expect(totalDiasDosIntervalos(faixas)).toBe(30)
    expect(faixasDeBusca('2026-12-01', '2026-12-01')).toEqual([{ inicio: '2026-12-01', fim: '2026-12-01' }])
  })
})

// ===================== Leitura da resposta =====================

describe('extrairDiasDaPagina — minimização LGPD', () => {
  it('extrai só CPF, data, tipos, batida e edição', () => {
    const { dias, invalidos } = extrairDiasDaPagina(
      pagina([
        { cpf: CPF_A, data: '2026-12-01', realizado: 'Dia trabalhado', batidas: true, historico: ['editado'] },
        { cpf: CPF_B, data: '2026-12-01', realizado: 'Folga', previsto: 'Folga' },
      ])
    )
    expect(invalidos).toBe(0)
    expect(dias).toEqual([
      { cpf: '11122233344', data: '2026-12-01', tipoRealizado: 'Dia trabalhado', tipoPrevisto: 'Dia trabalhado', temBatida: true, editadoNoFlit: true },
      { cpf: '55566677788', data: '2026-12-01', tipoRealizado: 'Folga', tipoPrevisto: 'Folga', temBatida: false, editadoNoFlit: false },
    ])
    // nada de nome, PIS, horários
    expect(JSON.stringify(dias)).not.toMatch(/FICTICIA|PIS|08:00|POSTO/)
  })

  it('lê várias empresas e conta registros inválidos', () => {
    const p = {
      jornadas: {
        'A': [registro({ cpf: CPF_A, data: '2026-12-01', realizado: 'Falta' })],
        'B': [registro({ cpf: '', data: '2026-12-01', realizado: 'Falta' }), { data: 'xx' }],
      },
    }
    const r = extrairDiasDaPagina(p)
    expect(r.dias).toHaveLength(1)
    expect(r.invalidos).toBe(2)
  })

  it('página sem jornadas não quebra', () => {
    expect(extrairDiasDaPagina({})).toEqual({ dias: [], invalidos: 0 })
    expect(extrairDiasDaPagina(null)).toEqual({ dias: [], invalidos: 0 })
  })

  it('CPF sem zero à esquerda é normalizado', () => {
    expect(normalizarCpfFlit('1234567890')).toBe('01234567890')
    expect(normalizarCpfFlit('')).toBe('')
  })
})

describe('deduplicarDiasFlit', () => {
  it('mesmo tipo vira um registro; tipos diferentes viram revisão (sem palpite)', () => {
    const base = { cpf: '11122233344', tipoPrevisto: null, temBatida: false, editadoNoFlit: false }
    const { dias, conflitos } = deduplicarDiasFlit([
      { ...base, data: '2026-12-01', tipoRealizado: 'Folga' },
      { ...base, data: '2026-12-01', tipoRealizado: 'Folga', temBatida: true },
      { ...base, data: '2026-12-02', tipoRealizado: 'Folga' },
      { ...base, data: '2026-12-02', tipoRealizado: 'Dia trabalhado' },
    ])
    expect(dias).toHaveLength(2)
    expect(dias.find((d) => d.data === '2026-12-01')!.temBatida).toBe(true)
    expect(dias.find((d) => d.data === '2026-12-02')!.tipoRealizado).toBeNull()
    expect(conflitos).toEqual([{ cpf: '11122233344', data: '2026-12-02' }])
  })
})

// ===================== Trava de volume =====================

describe('verificarVolumeFlit', () => {
  it('zero registros com dias buscados é erro', () => {
    expect(verificarVolumeFlit({ registros: 0, dias: 5 }, null)).toMatch(/nenhum registro/)
  })
  it('sem execução anterior passa', () => {
    expect(verificarVolumeFlit({ registros: 100, dias: 5 }, null)).toBeNull()
  })
  it('compara média por dia (a janela cresce 1 dia por dia)', () => {
    expect(verificarVolumeFlit({ registros: 323 * 20, dias: 20 }, { registros: 323 * 19, dias: 19 })).toBeNull()
    expect(verificarVolumeFlit({ registros: 230 * 20, dias: 20 }, { registros: 323 * 19, dias: 19 })).toBeNull() // 71%
    expect(verificarVolumeFlit({ registros: 200 * 20, dias: 20 }, { registros: 323 * 19, dias: 19 })).toMatch(/abaixo do normal/)
  })
})

// ===================== Casamento por CPF =====================

describe('casamento por CPF exato', () => {
  const indice = indexarColaboradoresPorCpf([
    { id: 'c1', cpf: '111.222.333-44', status: 'Ativo' },
    { id: 'c2', cpf: '55566677788', status: 'Inativo' },
    { id: 'c3', cpf: '55566677788', status: 'Ativo' },
    { id: 'c4', cpf: '99988877766', status: 'Ativo' },
    { id: 'c5', cpf: '99988877766', status: 'Ativo' },
    { id: 'c6', cpf: null, status: 'Ativo' },
  ])
  it('único cadastro casa', () => {
    expect(resolverColaboradorFlit('11122233344', indice).colaboradorId).toBe('c1')
  })
  it('CPF duplicado: vale o único Ativo (regra do PDF)', () => {
    expect(resolverColaboradorFlit('55566677788', indice).colaboradorId).toBe('c3')
  })
  it('dois Ativos com o mesmo CPF: ambíguo, não grava', () => {
    const r = resolverColaboradorFlit('99988877766', indice)
    expect(r).toMatchObject({ colaboradorId: null, situacao: 'ambiguo' })
    expect(r.candidatos.sort()).toEqual(['c4', 'c5'])
  })
  it('CPF fora do cadastro não casa (nunca por nome)', () => {
    expect(resolverColaboradorFlit('00000000001', indice).situacao).toBe('nao_encontrado')
  })
  it('resolverDiasFlit conta pessoas sem cadastro e não expõe CPF', () => {
    const r = resolverDiasFlit(
      [
        { cpf: '11122233344', data: '2026-12-01', tipoRealizado: 'Falta', tipoPrevisto: 'Dia trabalhado', temBatida: false, editadoNoFlit: false },
        { cpf: '00000000001', data: '2026-12-01', tipoRealizado: 'Folga', tipoPrevisto: 'Folga', temBatida: false, editadoNoFlit: false },
        { cpf: '00000000001', data: '2026-12-02', tipoRealizado: 'Folga', tipoPrevisto: 'Folga', temBatida: false, editadoNoFlit: false },
        { cpf: '99988877766', data: '2026-12-01', tipoRealizado: 'Folga', tipoPrevisto: 'Folga', temBatida: false, editadoNoFlit: false },
      ],
      indice
    )
    expect(r.resolvidos).toHaveLength(1)
    expect(r.resolvidos[0]).toMatchObject({ colaboradorId: 'c1', status: 'falta' })
    expect(r.resolvidos[0]).not.toHaveProperty('cpf')
    expect(r.cpfsNaoEncontrados).toBe(1)
    expect(r.diasNaoEncontrados).toBe(3)
    expect(r.ambiguos).toHaveLength(1)
  })
})

// ===================== ponto_flit_dias =====================

describe('planejarPontoFlitDias', () => {
  const agora = '2026-12-09T08:00:00.000Z'
  const linha = (data: string, tipo: string, extra: Partial<LinhaPontoFlit> = {}): LinhaPontoFlit => ({
    colaborador_id: 'c1', data, tipo_realizado: tipo, tipo_previsto: 'Dia trabalhado', tem_batida: tipo === 'Dia trabalhado',
    editado_no_flit: false, status_mapeado: mapearStatusFlit(tipo, 'Dia trabalhado').status, tipo_anterior: null, mudou_em: null, ...extra,
  })
  it('insere o novo, ignora o igual e registra a mudança de tipo', () => {
    const { gravar, mudancasTipo } = planejarPontoFlitDias(
      [resolvido('c1', '2026-12-01', 'Dia trabalhado'), resolvido('c1', '2026-12-02', 'Atestado'), resolvido('c1', '2026-12-03', 'Folga')],
      [linha('2026-12-01', 'Dia trabalhado'), linha('2026-12-02', 'Falta')],
      agora
    )
    expect(gravar.map((g) => g.data)).toEqual(['2026-12-02', '2026-12-03'])
    expect(gravar[0]).toMatchObject({ tipo_realizado: 'Atestado', tipo_anterior: 'Falta', mudou_em: agora, status_mapeado: 'afastado' })
    expect(gravar[1]).toMatchObject({ tipo_anterior: null, mudou_em: null })
    expect(mudancasTipo).toEqual([{ colaborador_id: 'c1', data: '2026-12-02', de: 'Falta', para: 'Atestado' }])
  })
  it('mudança só de edição preserva o histórico de tipo anterior', () => {
    const { gravar } = planejarPontoFlitDias(
      [{ ...resolvido('c1', '2026-12-01', 'Falta'), editadoNoFlit: true }],
      [linha('2026-12-01', 'Falta', { tipo_anterior: 'Dia trabalhado', mudou_em: '2026-12-02T00:00:00Z' })],
      agora
    )
    expect(gravar[0]).toMatchObject({ editado_no_flit: true, tipo_anterior: 'Dia trabalhado', mudou_em: '2026-12-02T00:00:00Z' })
  })
})

// ===================== Reconciliação do calendário =====================

describe('reconciliarCalendarioFlit — sem reset, preservando substitutos', () => {
  const intervalos = [{ inicio: '2026-11-20', fim: '2026-12-08' }]
  const vinculos = [
    { id: 'v1', colaborador_id: 'c1', data_inicio: '2026-11-20', data_fim: '2026-12-19' },
    { id: 'v2', colaborador_id: 'c1', data_inicio: '2026-11-20', data_fim: '2026-12-19' }, // 2º adicional
    { id: 'v3', colaborador_id: 'c2', data_inicio: '2026-12-03', data_fim: '2026-12-19' },
  ]
  const cal = (vinculo_id: string, data: string, status: string, sub: Partial<LinhaCalendarioFlit> = {}): LinhaCalendarioFlit => ({
    vinculo_id, data, status, substituto_colaborador_id: null, substituto_sem_adicional: false, ...sub,
  })

  it('insere novo, atualiza diferente e ignora igual — em todos os vínculos do dia', () => {
    const r = reconciliarCalendarioFlit({
      dias: [resolvido('c1', '2026-12-01', 'Falta'), resolvido('c1', '2026-12-02', 'Dia trabalhado')],
      vinculos,
      calendario: [cal('v1', '2026-12-01', 'trabalhou'), cal('v1', '2026-12-02', 'trabalhou'), cal('v2', '2026-12-02', 'trabalhou')],
      intervalos,
    })
    expect(r.upserts).toEqual([
      { vinculo_id: 'v1', data: '2026-12-01', status: 'falta' },
      { vinculo_id: 'v2', data: '2026-12-01', status: 'falta' },
    ])
    expect(r).toMatchObject({ novos: 1, alterados: 1, iguais: 2 })
    expect(r.diferencasPorTipo).toEqual({ 'trabalhou→falta': 1, '(vazio)→falta': 1 })
  })

  it('linha com substituto NUNCA é sobrescrita e gera aviso quando o Flit muda', () => {
    const r = reconciliarCalendarioFlit({
      dias: [resolvido('c1', '2026-12-01', 'Atestado'), resolvido('c1', '2026-12-04', 'Folga'), resolvido('c1', '2026-12-05', 'Falta')],
      vinculos: [vinculos[0]],
      calendario: [
        cal('v1', '2026-12-01', 'falta', { substituto_colaborador_id: 's1' }),
        cal('v1', '2026-12-04', 'folga_substituicao', { substituto_colaborador_id: 's1' }),
        cal('v1', '2026-12-05', 'falta', { substituto_colaborador_id: 's1', substituto_sem_adicional: true }),
      ],
      intervalos,
    })
    expect(r.upserts).toEqual([])
    expect(r.mantidosSubstituto).toBe(3)
    // 01: falta → afastado (aviso); 04: folga ≈ folga_substituicao (sem aviso); 05: igual
    expect(r.avisos).toHaveLength(1)
    expect(r.avisos[0]).toMatchObject({ tipo: 'substituto_mudou', vinculo_id: 'v1', data: '2026-12-01', de: 'falta', para: 'afastado' })
  })

  it('folga_substituicao sem id de substituto também é preservada', () => {
    expect(linhaTemSubstituto({ status: 'folga_substituicao', substituto_colaborador_id: null, substituto_sem_adicional: false })).toBe(true)
    expect(linhaTemSubstituto({ status: 'falta', substituto_colaborador_id: null, substituto_sem_adicional: true })).toBe(true)
    expect(linhaTemSubstituto({ status: 'falta', substituto_colaborador_id: null, substituto_sem_adicional: null })).toBe(false)
  })

  it('sem vínculo cobrindo a data não grava (e nunca cria vínculo)', () => {
    const r = reconciliarCalendarioFlit({
      dias: [resolvido('c2', '2026-12-01', 'Falta'), resolvido('c2', '2026-12-03', 'Falta'), resolvido('c9', '2026-12-03', 'Falta')],
      vinculos,
      calendario: [],
      intervalos,
    })
    expect(r.upserts).toEqual([{ vinculo_id: 'v3', data: '2026-12-03', status: 'falta' }])
    expect(r.semVinculo).toBe(2)
  })

  it('tipo não gravável não toca a linha e entra na revisão', () => {
    const r = reconciliarCalendarioFlit({
      dias: [resolvido('c1', '2026-12-01', 'Abono')],
      vinculos: [vinculos[0]],
      calendario: [cal('v1', '2026-12-01', 'trabalhou')],
      intervalos,
    })
    expect(r.upserts).toEqual([])
    expect(r.emRevisao).toBe(1)
    expect(r.avisos[0]).toMatchObject({ tipo: 'revisao', para: 'Abono' })
  })

  it('linha sem dado do Flit é MANTIDA (conta, não apaga) e dias fora da janela nunca são tocados', () => {
    const r = reconciliarCalendarioFlit({
      dias: [resolvido('c1', '2026-12-10', 'Falta')], // depois de ontem: ignorado
      vinculos: [vinculos[0]],
      calendario: [
        cal('v1', '2026-12-02', 'trabalhou'),
        cal('v1', '2026-12-03', 'falta', { substituto_colaborador_id: 's1' }),
        cal('v1', '2026-12-12', 'trabalhou'),
      ],
      intervalos,
    })
    expect(r.upserts).toEqual([])
    expect(r.semRegistroNoFlit).toBe(1) // só a linha de 02/12 sem substituto
  })

  it('vínculo sem data_fim cobre a data', () => {
    const r = reconciliarCalendarioFlit({
      dias: [resolvido('c1', '2026-12-01', 'Férias')],
      vinculos: [{ id: 'vx', colaborador_id: 'c1', data_inicio: '2026-01-01', data_fim: null }],
      calendario: [],
      intervalos,
    })
    expect(r.upserts[0]).toMatchObject({ vinculo_id: 'vx', status: 'ferias' })
  })
})

// ===================== Fila =====================

describe('montarFilaFlit — mesmo agrupamento do PDF (planejarOcorrencias)', () => {
  const dias = [
    resolvido('c1', '2026-12-01', 'Falta'),
    resolvido('c1', '2026-12-02', 'Falta'),
    resolvido('c1', '2026-12-03', 'Dia trabalhado'),
    resolvido('c1', '2026-12-04', 'Falta'),
    resolvido('c1', '2026-12-05', 'Atestado'),
    resolvido('c1', '2026-12-06', 'Folga', 'Folga'),
    resolvido('c1', '2026-12-07', 'Atestado'),
    resolvido('c1', '2026-12-08', 'Dia trabalhado'),
    resolvido('c1', '2026-12-09', 'Atestado', 'Folga'), // em folga prevista: continua atestado (12/12/2026)
    resolvido('c1', '2026-12-10', 'Suspensão'),
  ]

  it('agrupa faltas consecutivas e funde atestados pulando folga', () => {
    const fila = montarFilaFlit(dias)
    expect(fila.map((i) => [i.tipo, i.data_inicio, i.data_fim, i.dias])).toEqual([
      ['Falta Injustificada', '2026-12-01', '2026-12-02', 2],
      ['Falta Injustificada', '2026-12-04', '2026-12-04', 1],
      ['Falta Justificada (atestado)', '2026-12-05', '2026-12-07', 3],
      ['Falta Justificada (atestado)', '2026-12-09', '2026-12-09', 1],
    ])
    expect(fila[0].chave).toBe(chaveItemFila('c1', 'Falta Injustificada', '2026-12-01', '2026-12-02'))
  })

  it('dá exatamente os mesmos grupos que o PDF daria', () => {
    const espelho: EspelhoColaborador = {
      pagina: 1, nomePdf: 'X', cpfPdf: '', periodoInicio: null, periodoFim: null,
      dias: dias.map((d) => ({
        data: d.data, realizado: '', justificativa: '', categoria: d.tipoRealizado,
        classificacao: classificacaoOcorrenciaFlit(d.tipoRealizado, d.tipoPrevisto),
      })),
    }
    const pdf = planejarOcorrencias(espelho, null, 'NAO_ENCONTRADO').map((p) => [p.tipo, p.dataInicio, p.dataFim, p.dias])
    expect(montarFilaFlit(dias).map((i) => [i.tipo, i.data_inicio, i.data_fim, i.dias])).toEqual(pdf)
  })

  it('atestado longo vira licença pela duração', () => {
    const longo = Array.from({ length: 16 }, (_, k) => resolvido('c1', `2026-11-${String(20 + k).padStart(2, '0')}`, 'Atestado'))
    expect(montarFilaFlit(longo)[0].tipo).toBe('Licença Médica (acima 15 dias — INSS)')
  })
})

describe('reconciliarFilaFlit', () => {
  const intervalos = [{ inicio: '2026-11-20', fim: '2026-12-08' }]
  const atual = (id: string, tipo: string, ini: string, fim: string, status: ItemFilaAtual['status']): ItemFilaAtual => ({
    id, colaborador_id: 'c1', tipo, data_inicio: ini, data_fim: fim, status, chave: chaveItemFila('c1', tipo, ini, fim), ocorrencia_id: status === 'confirmada' ? 'oc1' : null,
  })

  it('item novo entra; existente não duplica', () => {
    const planejados = montarFilaFlit([resolvido('c1', '2026-12-01', 'Falta'), resolvido('c1', '2026-12-05', 'Falta')])
    const r = reconciliarFilaFlit(planejados, [atual('i1', 'Falta Injustificada', '2026-12-01', '2026-12-01', 'pendente')], intervalos)
    expect(r.inserir.map((i) => i.data_inicio)).toEqual(['2026-12-05'])
    expect(r.obsoletar).toEqual([])
  })

  it('falta virou atestado: pendente antigo fica obsoleto e o novo entra pendente', () => {
    const planejados = montarFilaFlit([resolvido('c1', '2026-12-01', 'Atestado')])
    const r = reconciliarFilaFlit(planejados, [atual('i1', 'Falta Injustificada', '2026-12-01', '2026-12-01', 'pendente')], intervalos)
    expect(r.obsoletar).toEqual(['i1'])
    expect(r.inserir).toHaveLength(1)
    expect(r.inserir[0].tipo).toBe('Falta Justificada (atestado)')
  })

  it('falta cresceu (1 → 2 dias): antigo obsoleto, novo pendente', () => {
    const planejados = montarFilaFlit([resolvido('c1', '2026-12-01', 'Falta'), resolvido('c1', '2026-12-02', 'Falta')])
    const r = reconciliarFilaFlit(planejados, [atual('i1', 'Falta Injustificada', '2026-12-01', '2026-12-01', 'pendente')], intervalos)
    expect(r.obsoletar).toEqual(['i1'])
    expect(r.inserir[0]).toMatchObject({ data_inicio: '2026-12-01', data_fim: '2026-12-02' })
  })

  it('confirmada que o Flit mudou: mantém e AVISA (dia já decidido)', () => {
    const r = reconciliarFilaFlit([], [atual('i1', 'Falta Injustificada', '2026-12-01', '2026-12-01', 'confirmada')], intervalos)
    expect(r.obsoletar).toEqual([])
    expect(r.avisos).toEqual([expect.objectContaining({ tipo: 'ocorrencia_confirmada_mudou', item_fila_id: 'i1' })])
  })

  it('descartada não volta e obsoleta que volta é reativada', () => {
    const planejados = montarFilaFlit([resolvido('c1', '2026-12-01', 'Falta'), resolvido('c1', '2026-12-04', 'Falta')])
    const r = reconciliarFilaFlit(
      planejados,
      [
        atual('i1', 'Falta Injustificada', '2026-12-01', '2026-12-01', 'descartada'),
        atual('i2', 'Falta Injustificada', '2026-12-04', '2026-12-04', 'obsoleta'),
      ],
      intervalos
    )
    expect(r.inserir).toEqual([])
    expect(r.reativar).toEqual(['i2'])
  })

  it('item que começou antes da janela não fica obsoleto nem é duplicado cortado', () => {
    const planejados = montarFilaFlit([resolvido('c1', '2026-11-20', 'Falta')]) // cortado no 1º dia da janela
    const r = reconciliarFilaFlit(planejados, [atual('i1', 'Falta Injustificada', '2026-11-19', '2026-11-20', 'pendente')], intervalos)
    expect(r.inserir).toEqual([])
    expect(r.obsoletar).toEqual([])
  })
})

// ===================== Demitidos (decisão da gestora, 12/12/2026) =====================

describe('demitidos — dias depois da data de demissão', () => {
  const intervalos = [{ inicio: '2026-11-20', fim: '2026-12-08' }]
  const vinculos = [{ id: 'v1', colaborador_id: 'c1', data_inicio: '2026-11-20', data_fim: null }]
  const demissoes = indexarDemissoesFlit([
    { id: 'c1', data_demissao: '2026-11-26' },
    { id: 'c2', data_demissao: null },
    { id: 'c3', data_demissao: 'invalida' },
  ])

  it('indexa só datas válidas', () => {
    expect([...demissoes]).toEqual([['c1', '2026-11-26']])
  })

  it('folga é gravada; dia de trabalho não grava e gera UM aviso por pessoa', () => {
    const r = reconciliarCalendarioFlit({
      dias: [
        resolvido('c1', '2026-11-26', 'Falta'), // dia da própria demissão: regra normal
        resolvido('c1', '2026-11-27', 'Falta'),
        resolvido('c1', '2026-11-28', 'Folga', 'Folga'),
        resolvido('c1', '2026-11-29', 'Falta', 'Folga'), // previsto Folga → folga
        resolvido('c1', '2026-11-30', 'Dia trabalhado'),
        resolvido('c1', '2026-12-01', 'Falta'), // já tem substituto: fora do aviso
      ],
      vinculos,
      calendario: [
        { vinculo_id: 'v1', data: '2026-12-01', status: 'falta', substituto_colaborador_id: 'cX', substituto_sem_adicional: false },
      ],
      intervalos,
      demissoes,
    })
    expect(r.upserts).toEqual([
      { vinculo_id: 'v1', data: '2026-11-26', status: 'falta' },
      { vinculo_id: 'v1', data: '2026-11-28', status: 'folga' },
      { vinculo_id: 'v1', data: '2026-11-29', status: 'folga' },
    ])
    expect(r.posDemissaoNaoGravados).toBe(3)
    expect(r.semRegistroNoFlit).toBe(0)
    const avisos = r.avisos.filter((a) => a.tipo === 'demitido_sem_substituto')
    expect(avisos).toEqual([
      {
        tipo: 'demitido_sem_substituto',
        colaborador_id: 'c1',
        data: '2026-11-27',
        de: '2026-11-26',
        para: null,
        dias: 2,
        mensagem: 'demitido(a) em 26/11 — 2 dias de trabalho sem lançamento a partir de 27/11: lance o substituto',
      },
    ])
    expect(r.avisos[0].tipo).toBe('demitido_sem_substituto') // no topo
  })

  it('feriado depois da demissão grava folga; Falta BH não grava e entra no aviso', () => {
    const r = reconciliarCalendarioFlit({
      dias: [resolvido('c1', '2026-11-27', 'Feriado'), resolvido('c1', '2026-11-28', 'Falta BH')],
      vinculos,
      calendario: [],
      intervalos,
      demissoes,
    })
    expect(r.upserts).toEqual([{ vinculo_id: 'v1', data: '2026-11-27', status: 'folga' }])
    expect(r.posDemissaoNaoGravados).toBe(1)
    expect(r.avisos).toEqual([
      expect.objectContaining({ tipo: 'demitido_sem_substituto', data: '2026-11-28', dias: 1, mensagem: expect.stringContaining('1 dia de trabalho') }),
    ])
  })

  it('sem data de demissão, nada muda', () => {
    const r = reconciliarCalendarioFlit({ dias: [resolvido('c1', '2026-11-27', 'Falta')], vinculos, calendario: [], intervalos })
    expect(r.upserts).toEqual([{ vinculo_id: 'v1', data: '2026-11-27', status: 'falta' }])
  })

  it('a fila ignora os dias depois da demissão', () => {
    const fila = montarFilaFlit(
      [resolvido('c1', '2026-11-25', 'Falta'), resolvido('c1', '2026-11-26', 'Falta'), resolvido('c1', '2026-11-27', 'Falta'), resolvido('c1', '2026-11-28', 'Atestado')],
      demissoes
    )
    expect(fila.map((i) => [i.tipo, i.data_inicio, i.data_fim])).toEqual([['Falta Injustificada', '2026-11-25', '2026-11-26']])
  })

  it('pendente depois da demissão vira obsoleta; confirmada não é mexida nem avisada', () => {
    const atual = (id: string, ini: string, fim: string, status: ItemFilaAtual['status']): ItemFilaAtual => ({
      id, colaborador_id: 'c1', tipo: 'Falta Injustificada', data_inicio: ini, data_fim: fim, status,
      chave: chaveItemFila('c1', 'Falta Injustificada', ini, fim), ocorrencia_id: status === 'confirmada' ? 'oc' : null,
    })
    const planejados = montarFilaFlit([resolvido('c1', '2026-11-25', 'Falta'), resolvido('c1', '2026-11-26', 'Falta'), resolvido('c1', '2026-11-27', 'Falta')], demissoes)
    const r = reconciliarFilaFlit(
      planejados,
      [
        atual('i1', '2026-11-25', '2026-11-27', 'pendente'), // atravessa a demissão → obsoleta e volta cortada
        atual('i2', '2026-11-28', '2026-11-28', 'pendente'),
        atual('i3', '2026-11-30', '2026-11-30', 'confirmada'),
        atual('i4', '2026-12-15', '2026-12-15', 'pendente'), // fora da janela, depois da demissão
      ],
      intervalos,
      demissoes
    )
    expect(r.obsoletar.sort()).toEqual(['i1', 'i2', 'i4'])
    expect(r.inserir.map((i) => [i.data_inicio, i.data_fim])).toEqual([['2026-11-25', '2026-11-26']])
    expect(r.avisos).toEqual([])
  })
})

// ===================== Cópia na Edge Function =====================

describe('cópia na Edge Function sync-flit', () => {
  const raiz = resolve(__dirname, '../../..')
  const fn = readFileSync(resolve(raiz, 'supabase/functions/sync-flit/index.ts'), 'utf8').replace(/\r\n/g, '\n')
  // Mesma extração de scripts/sincronizar-sync-flit.mjs
  const fatia = (arq: string) => {
    const linhas = readFileSync(resolve(raiz, arq), 'utf8').replace(/\r\n/g, '\n').split('\n')
    const i = linhas.findIndex((l) => l.startsWith('// >>> SYNC-FLIT: INÍCIO'))
    const j = linhas.findIndex((l) => l.startsWith('// <<< SYNC-FLIT: FIM'))
    return linhas.slice(i + 1, j).join('\n').trimEnd()
  }
  it.each(['src/lib/ocorrencias/importacaoPonto.ts', 'src/lib/adicionais/jornadasFlit.ts'])(
    'a function contém a fatia SYNC-FLIT de %s idêntica (rode node scripts/sincronizar-sync-flit.mjs)',
    (arq) => {
      expect(fn.includes(`// >>> LÓGICA PURA: ${arq} (cópia — não editar aqui)\n` + fatia(arq) + `\n// <<< FIM: ${arq}`)).toBe(true)
    }
  )
  it('a function nunca chama /autenticacao nem /empresa', () => {
    expect(fn).not.toMatch(/['"`]\/autenticacao/)
    expect(fn).not.toMatch(/['"`]\/empresa/)
  })
})
