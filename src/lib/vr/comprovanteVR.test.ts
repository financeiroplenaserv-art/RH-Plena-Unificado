import { describe, it, expect } from 'vitest'
import { gerarComprovanteIndividualHTML, gerarRecibosLoteHTML } from './comprovanteVR'
import type { VRResultadoCalculo, VRConfiguracao } from '@/types'

const configBase: VRConfiguracao = {
  valorVR: 30,
  descontoPercentual: 0,
  dataCorte: '2026-06-20',
  dataEfetivacao: '2026-06-25',
  cnpjCliente: '00.000.000/0000-00',
  produto: 'VR',
  empresaAlterdata: '00032',
  dadosEmpresa: {
    razaoSocial: 'Plena EA',
  },
}

function criarResultado(parcial: Partial<VRResultadoCalculo>): VRResultadoCalculo {
  const diasElegiveis = parcial.diasElegiveis ?? 10
  const extra = parcial.extra ?? 0
  return {
    cpf: '00000000000',
    nome: 'Colaborador Teste',
    matricula: '001234',
    diasElegiveis,
    diasPdf: diasElegiveis,
    diasEscala: diasElegiveis,
    diasAbatimento: 0,
    valorBruto: diasElegiveis * configBase.valorVR + extra,
    extra,
    matchTipo: 'cpf',
    detalhes: [],
    ...parcial,
  }
}

describe('gerarRecibosLoteHTML', () => {
  it('não deve somar o extra duas vezes no total geral da capa', () => {
    const resultados = [
      criarResultado({ nome: 'Acácio', diasElegiveis: 10, extra: 50 }),
      criarResultado({ nome: 'Maria', diasElegiveis: 5, extra: 0 }),
    ]

    const html = gerarRecibosLoteHTML(resultados, configBase)

    // Total correto: Acácio (10*30 + 50 = 350) + Maria (5*30 = 150) = 500
    expect(html).toContain('R$ 500.00')
    expect(html).not.toContain('R$ 550.00')
  })

  it('deve manter o total individual correto quando há extra', () => {
    const resultados = [criarResultado({ nome: 'Acácio', diasElegiveis: 10, extra: 50 })]

    const html = gerarRecibosLoteHTML(resultados, configBase)

    expect(html).toContain('R$ 350.00')
  })

  it('deve explicar em todos os recibos o desconto de faltas após o corte', () => {
    const resultados = [
      criarResultado({ nome: 'Acácio' }),
      criarResultado({ nome: 'Maria' }),
    ]

    const html = gerarRecibosLoteHTML(resultados, configBase)

    expect(html.match(/<strong>Importante:<\/strong>/g)).toHaveLength(2)
    expect(html).toContain('após a data de corte (20/06/2026)')
    expect(html).toContain('até o último dia do mês (30/06/2026)')
    expect(html).toContain('na carga de VR do mês seguinte, com o desconto do valor correspondente')
  })

  it('deve incluir a mesma orientação no comprovante individual', () => {
    const html = gerarComprovanteIndividualHTML(criarResultado({}), configBase)

    expect(html).toContain('<strong>Importante:</strong>')
    expect(html).toContain('após a data de corte (20/06/2026)')
    expect(html).toContain('até o último dia do mês (30/06/2026)')
  })
})
