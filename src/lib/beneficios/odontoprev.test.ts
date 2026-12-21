import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it } from 'vitest'
import type { PaginaPDF } from '@/lib/ocorrencias/importacaoPonto'
import {
  conciliarLinhasOdontoprev,
  gerarTxtOdontoprev,
  normalizarNomeOdontoprev,
  parseRelatorioOdontoprev,
  referenciasAlterdataOdontoprev,
  type ColaboradorOdontoprev,
  type LinhaOdontoprev,
  type LinhaOdontoprevConferida,
} from './odontoprev'

interface RegistroFixture {
  chapa: string
  nome: string
  valor?: string
}

function pagina(registros: RegistroFixture[], total = '42,81'): PaginaPDF {
  const itens: PaginaPDF['itens'] = [
    { x: 231, y: 776, texto: 'Competência de Dezembro de 2026' },
  ]
  registros.forEach((registro, indice) => {
    const y = 706 - indice * 12
    itens.push(
      { x: 20, y, texto: String(510687640 + indice) },
      { x: 93, y, texto: registro.chapa },
      { x: 167, y, texto: registro.nome },
      { x: 360, y, texto: 'IntegralDOC LALE 1' },
      { x: 480, y, texto: indice === 0 ? '1' : '0' },
      { x: 503, y, texto: '12/2026' }
    )
    if (registro.valor) itens.push({ x: 555, y, texto: registro.valor })
  })
  itens.push(
    { x: 400, y: 40, texto: 'Total Geral:' },
    { x: 540, y: 40, texto: total }
  )
  return { numero: 1, itens }
}

function linha(overrides: Partial<LinhaOdontoprev> = {}): LinhaOdontoprev {
  return {
    pagina: 1,
    chapa: '786',
    cpf: null,
    nome: 'ADAILTON ALVES MELO',
    plano: 'IntegralDOC LALE 1',
    quantidadeVidas: 2,
    valorCentavos: 2854,
    identificacao: 'nome',
    ...overrides,
  }
}

function colaborador(overrides: Partial<ColaboradorOdontoprev> = {}): ColaboradorOdontoprev {
  return {
    id: 'c1',
    nome_completo: 'ADAILTON ALVES MELO',
    cpf: null,
    matricula: '001022',
    empresa_id: 'e1',
    status: 'Ativo',
    ...overrides,
  }
}

function conferida(overrides: Partial<LinhaOdontoprevConferida> = {}): LinhaOdontoprevConferida {
  return {
    ...linha(),
    colaboradorId: 'c1',
    nomeCorh: 'ADAILTON ALVES MELO',
    matricula: '001022',
    empresaCodigo: '32',
    empresaNome: 'Plena EA',
    statusCorh: 'Ativo',
    pendencia: null,
    ...overrides,
  }
}

describe('parser da relação OdontoPrev', () => {
  it('agrupa titular e dependentes pela chapa e usa o valor total informado uma vez', () => {
    const resultado = parseRelatorioOdontoprev([
      pagina([
        { chapa: '786', nome: 'ADAILTON ALVES MELO', valor: '28,54' },
        { chapa: '786', nome: 'ANA PAULA BATISTA BEZERRA' },
        { chapa: '072.096.297-85', nome: 'ANDRE LUIS JOSE DA FONSECA', valor: '14,27' },
      ]),
    ])

    expect(resultado.erros).toEqual([])
    expect(resultado.competencia).toBe('2026-12')
    expect(resultado.totalGeralCentavos).toBe(4281)
    expect(resultado.linhas).toHaveLength(2)
    expect(resultado.linhas[0]).toMatchObject({ chapa: '786', quantidadeVidas: 2, valorCentavos: 2854, cpf: null })
    expect(resultado.linhas[1]).toMatchObject({ cpf: '07209629785', quantidadeVidas: 1, valorCentavos: 1427 })
  })

  it('recusa chapa sem valor ou com mais de um valor', () => {
    const resultado = parseRelatorioOdontoprev([
      pagina([
        { chapa: '1', nome: 'SEM VALOR' },
        { chapa: '2', nome: 'DUPLICADO A', valor: '10,00' },
        { chapa: '2', nome: 'DUPLICADO B', valor: '10,00' },
      ]),
    ])
    expect(resultado.linhas).toEqual([])
    expect(resultado.erros.map(erro => erro.motivo)).toEqual([
      'Valor total da chapa ausente',
      'Mais de um valor informado para a mesma chapa',
    ])
  })

  it('normaliza somente a forma do nome, sem aproximar grafias', () => {
    expect(normalizarNomeOdontoprev('  José   da   Silva ')).toBe('JOSE DA SILVA')
    expect(normalizarNomeOdontoprev('José da Silva')).toBe(normalizarNomeOdontoprev('JOSE DA SILVA'))
    expect(normalizarNomeOdontoprev('Jose da Silveira')).not.toBe(normalizarNomeOdontoprev('JOSE DA SILVA'))
  })
})

describe('conciliação com o CORH', () => {
  const empresas = [{ id: 'e1', nome: 'Plena EA', codigo_alterdata: '32' }]

  it('casa por CPF mesmo quando o cadastro não tem o zero à esquerda', () => {
    const [resultado] = conciliarLinhasOdontoprev(
      [linha({ chapa: '072.096.297-85', cpf: '07209629785', nome: 'ANDRE LUIS JOSE DA FONSECA', identificacao: 'cpf' })],
      [colaborador({ cpf: '7209629785' })],
      empresas
    )
    expect(resultado.pendencia).toBeNull()
    expect(resultado.colaboradorId).toBe('c1')
  })

  it('casa por nome completo exato normalizado e usa matrícula e empresa do CORH', () => {
    const [resultado] = conciliarLinhasOdontoprev(
      [linha()],
      [colaborador({ nome_completo: 'adailton álves melo' })],
      empresas
    )
    expect(resultado).toMatchObject({ matricula: '001022', empresaCodigo: '32', pendencia: null })
  })

  it('usa somente os aliases confirmados quando o nome exato não existe', () => {
    const resultado = conciliarLinhasOdontoprev(
      [
        linha({ chapa: '10101', nome: 'BRUNO SANTANA' }),
        linha({ chapa: '89980', nome: 'ANAIDE DA SILVA ABEL DO NASCIMENTO' }),
        linha({ chapa: '6106', nome: 'ROBSON ESPIRITO SANTO DOS SANTOS' }),
      ],
      [
        colaborador({ id: 'bruno', nome_completo: 'BRUNO SANT ANA', matricula: '000871' }),
        colaborador({ id: 'anaide', nome_completo: 'ANAIDE DA SILVA ABEL', matricula: '001021', status: 'Afastado' }),
        colaborador({ id: 'robson', nome_completo: 'ROBSON ESPIRITO SANTO DOS SANTOS DA SILVA', matricula: '000988' }),
      ],
      empresas
    )

    expect(resultado.map(item => item.colaboradorId)).toEqual(['bruno', 'anaide', 'robson'])
    expect(resultado.map(item => item.matricula)).toEqual(['000871', '001021', '000988'])
    expect(resultado.every(item => item.pendencia === null)).toBe(true)
  })

  it('marca nome não encontrado e homônimos sem único ativo', () => {
    const [naoEncontrado, ambiguo] = conciliarLinhasOdontoprev(
      [linha({ chapa: '1', nome: 'NAO CADASTRADO' }), linha({ chapa: '2' })],
      [colaborador(), colaborador({ id: 'c2' })],
      empresas
    )
    expect(naoEncontrado.pendencia).toContain('Nome completo não encontrado')
    expect(ambiguo.pendencia).toContain('Mais de um cadastro com este nome completo')
  })

  it('escolhe o único ativo entre cadastros com o mesmo nome', () => {
    const [resultado] = conciliarLinhasOdontoprev(
      [linha()],
      [colaborador({ id: 'antigo', status: 'Inativo' }), colaborador({ id: 'atual' })],
      empresas
    )
    expect(resultado.colaboradorId).toBe('atual')
    expect(resultado.pendencia).toBeNull()
  })

  it('impede desconto duplicado quando o mesmo colaborador aparece em duas chapas', () => {
    const resultado = conciliarLinhasOdontoprev(
      [linha(), linha({ chapa: '999' })],
      [colaborador()],
      empresas
    )
    expect(resultado).toHaveLength(2)
    expect(resultado.every(item => item.pendencia?.includes('aparece mais de uma vez'))).toBe(true)
  })
})

describe('TXT Alterdata evento 767', () => {
  it('gera referências do primeiro ao último dia da competência', () => {
    expect(referenciasAlterdataOdontoprev('2026-12')).toEqual({ ref1: '011226', ref2: '311226' })
    expect(referenciasAlterdataOdontoprev('2028-02')).toEqual({ ref1: '010228', ref2: '290228' })
  })

  it('gera 61 posições com o total da chapa e a matrícula do CORH', () => {
    const resultado = gerarTxtOdontoprev([
      conferida(),
      conferida({ nome: 'PENDENTE', pendencia: 'Nome completo não encontrado' }),
    ], '2026-12')

    expect(resultado.gerados).toBe(1)
    expect(resultado.pulados).toHaveLength(1)
    expect(resultado.conteudo).toHaveLength(61)
    expect(resultado.conteudo.slice(0, 6)).toBe('000001')
    expect(resultado.conteudo.slice(6, 11)).toBe('00032')
    expect(resultado.conteudo.slice(11, 17)).toBe('011226')
    expect(resultado.conteudo.slice(17, 23)).toBe('311226')
    expect(resultado.conteudo.slice(37, 40)).toBe('767')
    expect(resultado.conteudo.slice(40, 54)).toBe('00000000002854')
    expect(resultado.conteudo.slice(54, 60)).toBe('001022')
    expect(resultado.conteudo.slice(60)).toBe('F')
  })
})

const arquivoReal = resolve(process.cwd(), 'dados-locais/NOVO RELACAO DE ASSOCIADOS POR ORDERM ALFABETICA.pdf')

describe('arquivo real OdontoPrev de dezembro/2026', () => {
  it.skipIf(!existsSync(arquivoReal))('lê 72 titulares e gera o TXT completo com o total geral', async () => {
    const pdf = await getDocument({ data: new Uint8Array(readFileSync(arquivoReal)) }).promise
    const paginas: PaginaPDF[] = []
    for (let numero = 1; numero <= pdf.numPages; numero++) {
      const content = await (await pdf.getPage(numero)).getTextContent()
      paginas.push({
        numero,
        itens: content.items
          .filter(item => 'str' in item)
          .map(item => ({
            x: (item as { transform: number[] }).transform[4],
            y: (item as { transform: number[] }).transform[5],
            texto: (item as { str: string }).str,
          })),
      })
    }

    const resultado = parseRelatorioOdontoprev(paginas)
    expect(resultado.erros).toEqual([])
    expect(resultado.competencia).toBe('2026-12')
    expect(resultado.totalGeralCentavos).toBe(259366)
    expect(resultado.linhas).toHaveLength(72)
    expect(resultado.linhas.filter(item => item.cpf)).toHaveLength(19)
    expect(resultado.linhas.reduce((total, item) => total + item.quantidadeVidas, 0)).toBe(170)
    expect(resultado.linhas.reduce((total, item) => total + item.valorCentavos, 0)).toBe(259366)

    const colaboradores = resultado.linhas.map((item, indice) => colaborador({
      id: `c${indice}`,
      nome_completo: item.nome,
      cpf: item.cpf,
      matricula: String(indice + 1),
    }))
    const conferidas = conciliarLinhasOdontoprev(resultado.linhas, colaboradores, [
      { id: 'e1', nome: 'Plena EA', codigo_alterdata: '32' },
    ])
    expect(conferidas.every(item => item.pendencia === null)).toBe(true)

    const txt = gerarTxtOdontoprev(conferidas, '2026-12')
    const registros = txt.conteudo.split('\r\n')
    expect(txt.gerados).toBe(72)
    expect(txt.pulados).toEqual([])
    expect(registros.every(registro => registro.length === 61)).toBe(true)
    expect(registros.every(registro => registro.slice(37, 40) === '767')).toBe(true)
    expect(registros.reduce((total, registro) => total + Number(registro.slice(40, 54)), 0)).toBe(259366)
  }, 15000)
})
