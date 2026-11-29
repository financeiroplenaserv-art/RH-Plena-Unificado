import { describe, expect, it } from 'vitest'
import { abasConferenciaPedidoRiocard, conferirIntegridadePedido } from '@/lib/vt/conferenciaPedidoRiocard'
import type { ResultadoPedidoRiocard, TotalPedidoRiocard } from '@/lib/vt/pedidoRiocard'

const totais: TotalPedidoRiocard[] = [
  { colaboradorId: 'a', nome: 'Ana', valorCentavos: 1000 }, // R$ 6 Riocard + R$ 4 Jaé
  { colaboradorId: 'b', nome: 'Bia', valorCentavos: 2500 }, // só Jaé
  { colaboradorId: 'c', nome: 'Caio', valorCentavos: 800 }, // sem matrícula na Riocard
]
const divisao = new Map([
  ['a', { jaeCentavos: 400, riocardCentavos: 600, diasComJae: 1 }],
  ['b', { jaeCentavos: 2500, riocardCentavos: 0, diasComJae: 2 }],
  ['c', { jaeCentavos: 0, riocardCentavos: 800, diasComJae: 0 }],
])
const resultado: ResultadoPedidoRiocard = {
  arquivos: [{ cnpj: '11111111000111', nomeArquivo: 'x.txt', conteudo: '', totalCentavos: 600, itens: [{ colaboradorId: 'a', nome: 'Ana', matriculaRiocard: '1', valorCentavos: 600 }] }],
  fora: [
    { colaboradorId: 'b', nome: 'Bia', motivo: 'só Jaé' },
    { colaboradorId: 'c', nome: 'Caio', motivo: 'sem matrícula' },
  ],
}

describe('conferência com a parte Jaé', () => {
  it('Riocard (arquivo) + Riocard de quem fica fora + Jaé = total do lote', () => {
    const c = conferirIntegridadePedido(totais, resultado, divisao)
    expect(c).toMatchObject({ ok: true, totalLoteCentavos: 4300, totalArquivosCentavos: 600, totalForaComValorCentavos: 800, totalJaeCentavos: 2900, foraComValor: 1, pessoasJae: 2 })
  })
  it('falha quando falta dinheiro (ex.: Jaé não separado e o Riocard menor)', () => {
    const c = conferirIntegridadePedido(totais, { ...resultado, arquivos: [{ ...resultado.arquivos[0], totalCentavos: 500 }] }, divisao)
    expect(c.ok).toBe(false)
  })
  it('sem divisão vale o comportamento antigo (valor inteiro no Riocard)', () => {
    const c = conferirIntegridadePedido(
      [{ colaboradorId: 'a', nome: 'Ana', valorCentavos: 1000 }],
      { arquivos: [{ ...resultado.arquivos[0], totalCentavos: 1000 }], fora: [] },
    )
    expect(c.ok).toBe(true)
    expect(c.totalJaeCentavos).toBe(0)
  })
  it('o Excel de conferência ganha a aba "Carregar no Jaé (manual)"', () => {
    const abas = abasConferenciaPedidoRiocard(totais, resultado, divisao)
    expect(abas.map((a) => a.nome)).toEqual(['No arquivo', 'Fora do arquivo', 'Carregar no Jaé (manual)'])
    expect(abas[2].linhas).toEqual([
      ['Nome', 'Valor no Jaé (R$)', 'Valor no Riocard (R$)', 'Total do lote (R$)'],
      ['Ana', 4, 6, 10],
      ['Bia', 25, 0, 25],
    ])
  })
})
