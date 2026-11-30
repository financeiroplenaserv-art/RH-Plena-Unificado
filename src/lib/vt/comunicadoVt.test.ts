import { describe, expect, it } from 'vitest'
import {
  cpfOnzeDigitos,
  filtrarPorBusca,
  formatarCpfComunicado,
  integracoesDoItinerario,
  montarComunicadoVt,
  nomeArquivoComunicado,
  nomeZipComunicados,
  periodoDoLote,
  quadroBuComunicado,
  textoBuComunicado,
  tituloComunicado,
  trajetoDoItinerario,
} from './comunicadoVt'
import {
  ITIN_BUI,
  ITIN_NITEROI_BUN,
  ITIN_NITEROI_UM,
  LOTE_FICTICIO,
  TOTAL_ANA,
  TOTAL_CARLA,
  TOTAL_JOAO,
  marcasPeriodo,
  nomePostoFicticio,
} from './comunicadoVtFixture'

const itinerarios = new Map([
  ['dec-ana-cascais', ITIN_NITEROI_BUN],
  ['dec-ana-evora', ITIN_NITEROI_UM],
  ['dec-joao-great', ITIN_BUI],
])
const periodo = { inicio: '2026-12-01', fim: '2026-12-15' }
const colab = (id: string, nome: string, cpf: string | null, bu: string | null) => ({
  id, nome, cpf, matricula: '000123', empresaId: 'ea', empresaNome: 'PLENA EA', buSituacao: bu, buConsultadoEm: '2026-11-21',
})

describe('formatos do comunicado', () => {
  it('CPF com zeros à esquerda e 11 dígitos', () => {
    expect(cpfOnzeDigitos('1234567890')).toBe('01234567890')
    expect(formatarCpfComunicado('123.456.789-0')).toBe('012.345.678-90')
    expect(formatarCpfComunicado(null)).toBeNull()
    expect(formatarCpfComunicado('123456789012')).toBeNull()
  })
  it('nome do arquivo no padrão do Youk', () => {
    expect(nomeArquivoComunicado('Deandrea de Cássia Lopes da Conceição', '1234567890', '2026-12-15')).toBe(
      'deandrea-conceicao_01234567890_vale-transporte_15-12-2026.pdf',
    )
    expect(nomeArquivoComunicado('Fulano', null, '2026-12-15')).toBeNull()
    expect(nomeZipComunicados('2026-12')).toBe('comunicados-vt_2026-12.zip')
  })
  it('título e período vêm do lote', () => {
    expect(periodoDoLote(LOTE_FICTICIO)).toEqual(periodo)
    expect(tituloComunicado('2026-12', periodo)).toBe('Comunicado de Vale-Transporte — Dezembro/2026, dias 1 a 15')
  })
  it('textos do Bilhete Único', () => {
    expect(textoBuComunicado('Ativado', '2026-11-21')).toEqual({ titulo: 'Seu Bilhete Único (Riocard, consultado em 21/11/2026)', texto: 'Ativado: está tudo certo.' })
    expect(textoBuComunicado('Suspenso Setrans', null).texto).toContain('você paga a diferença')
    expect(textoBuComunicado('Não possui BU', null).texto).toContain('regularize sua situação')
    expect(textoBuComunicado('Ativação Solicitada', null).texto).toContain('em andamento')
    expect(textoBuComunicado(null, null)).toEqual({ titulo: 'Seu Bilhete Único (Riocard)', texto: 'Não consultado: confira a situação do seu Bilhete Único com a Riocard.' })
    expect(quadroBuComunicado('Ativado').tom).toBe('ok')
    for (const x of ['Suspenso Setrans', 'Não possui BU', 'Desativado']) expect(quadroBuComunicado(x).tom).toBe('alerta')
    for (const x of ['Ativação Solicitada', null, 'Texto novo']) expect(quadroBuComunicado(x).tom).toBe('atencao')
    expect(quadroBuComunicado('Suspenso Setrans').situacao).toBe('Seu Bilhete Único está suspenso (Suspenso Setrans)')
    expect(quadroBuComunicado('Texto novo').situacao).toBe('Texto novo')
    expect(quadroBuComunicado(null).situacao).toBe('Não conseguimos consultar seu Bilhete Único')
    expect(JSON.stringify(quadroBuComunicado('Suspenso Setrans'))).not.toMatch(/DP|BUI|BUN/)
  })
  it('busca sem acento', () => {
    expect(filtrarPorBusca([{ n: 'Conceição' }, { n: 'Ana' }], (x) => x.n, 'conceicao')).toHaveLength(1)
  })
})

describe('trajeto sem número de linha', () => {
  it('Niterói com BUN: ida e volta iguais com a integração', () => {
    expect(integracoesDoItinerario(ITIN_NITEROI_BUN).ida).toEqual(['bun'])
    const tr = trajetoDoItinerario('CASCAIS', ITIN_NITEROI_BUN, [890])
    expect(tr.sentidos).toEqual([
      { rotulo: 'Ida e volta', descricao: 'ônibus municipal de Niterói + ônibus municipal de Niterói (integração do Bilhete Único de Niterói)', integracoes: ['bun'] },
    ])
    expect(JSON.stringify(tr)).not.toContain('39A')
    expect(tr.idaCentavos).toBe(445)
  })
  it('intermunicipal + Niterói pelo BUI', () => {
    const tr = trajetoDoItinerario('GREAT', ITIN_BUI, [1880])
    expect(tr.sentidos[0].rotulo).toBe('Ida e volta')
    expect(tr.sentidos[0].descricao).toBe('ônibus intermunicipal + ônibus municipal de Niterói (integração do Bilhete Único Intermunicipal)')
  })
  it('um ônibus só não tem integração; sem rota avisa', () => {
    expect(trajetoDoItinerario('ÉVORA', ITIN_NITEROI_UM, [890]).sentidos[0].descricao).toBe('ônibus municipal de Niterói')
    expect(trajetoDoItinerario('X', null, [890]).semRota).toBe(true)
  })
})

describe('montarComunicadoVt', () => {
  it('Niterói com cobertura em 2 postos: conta, ajuste e extra batem com o snapshot', () => {
    const c = montarComunicadoVt({
      lote: LOTE_FICTICIO, periodo, total: TOTAL_ANA, colaborador: colab('ana', 'Ana Exemplo da Silva', '11122233344', 'Ativado'),
      marcas: marcasPeriodo([1, 3, 5, 7, 9, 11, 13, 15]), nomePosto: nomePostoFicticio, itinerarios,
    })
    expect(c.nomeArquivo).toBe('ana-silva_11122233344_vale-transporte_15-12-2026.pdf')
    expect(c.colaborador.cpf).toBe('111.222.333-44')
    expect(c.trajetos.map((t) => t.posto)).toEqual(['CASCAIS', 'ÉVORA'])
    expect(c.conta.map((l) => l.texto)).toEqual([
      '4 dias × R$ 8,90 (CASCAIS)',
      '4 dias × R$ 8,90 (ÉVORA, cobertura de férias)',
      'Desconto do fechamento do mês anterior (faltas)',
      'Extra do mês (reunião no escritório dia 10)',
      'VALOR CARREGADO NO SEU CARTÃO',
    ])
    expect(c.conta.at(-1)?.valorCentavos).toBe(TOTAL_ANA.valorCentavos)
    expect(c.semanas.flat().filter(Boolean)).toHaveLength(15)
    expect(c.semanas.flat().find((d) => d?.dia === 9)?.posto).toBe('ÉVORA')
    expect(c.motivoZero).toBeNull()
  })
  it('R$ 0,00 explica o motivo (férias no período inteiro)', () => {
    const ferias: Record<number, string> = {}
    for (let d = 1; d <= 15; d++) ferias[d] = 'FR'
    const c = montarComunicadoVt({
      lote: LOTE_FICTICIO, periodo, total: TOTAL_CARLA, colaborador: colab('carla', 'Carla Teste', '22233344455', null),
      marcas: marcasPeriodo([], ferias), nomePosto: nomePostoFicticio, itinerarios,
    })
    expect(c.motivoZero).toBe('férias em todo o período')
    expect(c.trajetos).toEqual([])
  })
  it('recusa lote não confirmado e pessoa sem CPF', () => {
    const base = { periodo, total: TOTAL_JOAO, marcas: null, nomePosto: nomePostoFicticio, itinerarios }
    expect(() => montarComunicadoVt({ ...base, lote: { ...LOTE_FICTICIO, status: 'rascunho' }, colaborador: colab('joao', 'João', '33344455566', null) })).toThrow(/CONFIRMADO/)
    expect(() => montarComunicadoVt({ ...base, lote: LOTE_FICTICIO, colaborador: colab('joao', 'João', null, null) })).toThrow(/CPF/)
  })
})

describe('comunicado com parte Jaé (29/11/2026)', () => {
  const rio = (sequencia: number, sentido: 'ida' | 'volta', hora: string) => ({
    ...ITIN_NITEROI_UM.pernas[0],
    sequencia,
    sentido,
    linha: '400',
    operadora: 'Prefeitura do Rio',
    sistemaTarifario: 'jae' as const,
    municipioOrigem: 'Rio de Janeiro',
    municipioDestino: 'Rio de Janeiro',
    embarque: { local: 'Ponto', dataHoraPrevista: `2026-12-01T${hora}:00-03:00` },
  })
  const [nIda, nVolta] = ITIN_NITEROI_UM.pernas
  const mista = {
    ...ITIN_NITEROI_UM,
    pernas: [{ ...nIda, sequencia: 1 }, rio(2, 'ida', '07:10'), rio(1, 'volta', '17:00'), { ...nVolta, sequencia: 2, embarque: { ...nVolta.embarque, dataHoraPrevista: '2026-12-01T18:10:00-03:00' } }],
  }
  const soJae = { ...ITIN_NITEROI_UM, pernas: [rio(1, 'ida', '06:00'), rio(1, 'volta', '17:00')] }
  const linhas = (decisao: string, custo: number) =>
    ['2026-12-03', '2026-12-04'].map((data) => ({
      id: `p:${data}`, colaboradorId: 'p', departamentoId: 'dep-cascais', data, origemDia: 'escala' as const, decisaoTrajetoId: decisao,
      decisaoRevisao: 1, componentes: [], ajustes: [], custoDiaCentavos: custo, pendenciaIds: [],
    }))
  const total = (valor: number) => ({
    colaboradorId: 'p', status: 'completo' as const, necessidadeCentavos: valor, ajusteCentavos: 0, valorCentavos: valor,
    excedenteTruncadoCentavos: 0, lancamentoAjusteIds: [], pendenciaIds: [],
  })
  const montar = (decisao: string, custo: number, itin: typeof mista) =>
    montarComunicadoVt({
      lote: { ...LOTE_FICTICIO, linhas: linhas(decisao, custo) }, periodo, total: total(custo * 2),
      colaborador: colab('p', 'Priscila Teste', '55566677788', 'Ativado'), marcas: null, nomePosto: nomePostoFicticio,
      itinerarios: new Map([[decisao, itin]]),
    })

  it('rota mista: mostra o que vai no Riocard e o que vai no Jaé, somando o valor do lote', () => {
    const c = montar('d-mista', 1890, mista)
    expect(c.divisao).toEqual({ jaeCentavos: 2000, riocardCentavos: 1780, diasComJae: 2 })
    const ultimas = c.conta.slice(-3).map((l) => [l.texto, l.valorCentavos])
    expect(ultimas).toEqual([
      ['Total do período (Riocard + Jaé)', 3780],
      ['VALOR CARREGADO NO RIOCARD', 1780],
      ['VALOR A CARREGAR NO JAÉ', 2000],
    ])
    expect(c.notaJae).toContain('Jaé')
  })

  it('só Jaé: uma linha só, a do Jaé', () => {
    const c = montar('d-jae', 1000, soJae as typeof mista)
    expect(c.divisao).toEqual({ jaeCentavos: 2000, riocardCentavos: 0, diasComJae: 2 })
    expect(c.conta.at(-1)).toMatchObject({ texto: 'VALOR A CARREGAR NO JAÉ', valorCentavos: 2000, destaque: true })
    expect(c.conta.some((l) => l.texto.includes('RIOCARD'))).toBe(false)
  })

  it('sem Jaé nada muda: a linha final continua a de sempre', () => {
    const c = montar('d-sem-jae', 890, ITIN_NITEROI_UM as typeof mista)
    expect(c.divisao).toBeNull()
    expect(c.notaJae).toBeNull()
    expect(c.conta.at(-1)?.texto).toBe('VALOR CARREGADO NO SEU CARTÃO')
  })

  it('o zip da 2ª parte tem o sufixo da parte', () => {
    expect(nomeZipComunicados('2026-12', 2)).toBe('comunicados-vt_2026-12_parte2.zip')
    expect(nomeZipComunicados('2026-12', 1)).toBe('comunicados-vt_2026-12.zip')
  })
})
