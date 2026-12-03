import { describe, expect, it } from 'vitest'
import { lerListaPagamento } from './importarListaPagamento'
import { LISTA_PAGAMENTO_2026_12 } from './listaPagamentoDezembro2026'

describe('lista excepcional de 04/12/2026', () => {
  it('contém as 26 pessoas da lista da gestora, unindo os motivos repetidos', () => {
    const pessoas = lerListaPagamento(LISTA_PAGAMENTO_2026_12)
    expect(pessoas).toHaveLength(26)
    expect(pessoas.find(p => p.nome === 'ELCIO CARDOSO')?.motivos).toEqual(['atrasos', 'falta'])
    expect(pessoas.find(p => p.nome === 'THALES GONÇALVES DA ROCHA')?.motivos).toEqual(['atrasos', 'falta'])
    expect(pessoas.find(p => p.nome === 'PATRICK DA SILVA NOGUEIRA DOS SANTOS')?.motivos).toEqual(['falta', 'suspensao'])
    expect(pessoas.find(p => p.nome === 'ROBERTA FERREIRA DA SILVA')?.motivos).toEqual(['falta', 'suspensao'])
    expect(pessoas.find(p => p.nome === 'MARCELO ANTONIO CONCEICAO')?.motivos).toEqual(['atestado'])
  })
})
