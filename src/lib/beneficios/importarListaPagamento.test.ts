import { describe, it, expect } from 'vitest'
import {
  casarListaComCadastro,
  lerListaPagamento,
  separarNomeEMotivos,
  unirNaLista,
} from './importarListaPagamento'

const FIXTURE = `Pagamento 5º dia útil - atrasos

ADRIANO MONTEIRO DE CARVALHO FILHO
ANTONIO MARCOS GOMES DE ALMEIDA
ELCIO CARDOSO
THALES GONÇALVES DA ROCHA

Faltas e sansões
ACACIO DA SILVA COUTINHO Atestado
ALEXANDRE DE LIMA GONCALVES Faltas
ELCIO CARDOSO falta
MARCELO ANTONIO CONCEICAO Atetestado
PATRICK DA SILVA NOGUEIRA DOS SANTOS Faltas/suspensão
ROBERTA FERREIRA DA SILVA Falta/suspensão
THALES GONÇALVES DA ROCHA faltas
`

describe('lerListaPagamento', () => {
  const itens = lerListaPagamento(FIXTURE)
  const por = (nome: string) => itens.find(i => i.nome === nome)

  it('ignora cabeçalhos e linhas vazias e une a mesma pessoa', () => {
    expect(itens.map(i => i.nome)).toEqual([
      'ADRIANO MONTEIRO DE CARVALHO FILHO',
      'ANTONIO MARCOS GOMES DE ALMEIDA',
      'ELCIO CARDOSO',
      'THALES GONÇALVES DA ROCHA',
      'ACACIO DA SILVA COUTINHO',
      'ALEXANDRE DE LIMA GONCALVES',
      'MARCELO ANTONIO CONCEICAO',
      'PATRICK DA SILVA NOGUEIRA DOS SANTOS',
      'ROBERTA FERREIRA DA SILVA',
    ])
    expect(por('ELCIO CARDOSO')?.motivos).toEqual(['atrasos', 'falta'])
    expect(por('THALES GONÇALVES DA ROCHA')?.motivos).toEqual(['atrasos', 'falta'])
    expect(por('ADRIANO MONTEIRO DE CARVALHO FILHO')?.motivos).toEqual(['atrasos'])
  })
  it('extrai palavras-chave, inclusive erro de digitação e duas juntas', () => {
    expect(por('ACACIO DA SILVA COUTINHO')?.motivos).toEqual(['atestado'])
    expect(por('MARCELO ANTONIO CONCEICAO')?.motivos).toEqual(['atestado'])
    expect(por('PATRICK DA SILVA NOGUEIRA DOS SANTOS')?.motivos).toEqual(['falta', 'suspensao'])
    expect(por('ROBERTA FERREIRA DA SILVA')?.motivos).toEqual(['falta', 'suspensao'])
  })
  it('palavra final desconhecida fica no nome', () => {
    expect(separarNomeEMotivos('JOAO DA SILVA Xyz')).toEqual({ nome: 'JOAO DA SILVA Xyz', motivos: [] })
    expect(separarNomeEMotivos('JOAO DA SILVA Falta e Advertência')).toEqual({
      nome: 'JOAO DA SILVA', motivos: ['falta', 'advertencia'],
    })
  })
})

describe('casarListaComCadastro', () => {
  const itens = lerListaPagamento(FIXTURE)
  it('casa só nome exato normalizado; separa não encontrado e ambíguo', () => {
    const ativos = [
      { id: '1', nome_completo: 'Thales Goncalves da Rocha' },
      { id: '2', nome_completo: 'ELCIO CARDOSO' },
      { id: '3', nome_completo: 'Roberta Ferreira da Silva' },
      { id: '4', nome_completo: 'Roberta  Ferreira da Silva' },
      { id: '5', nome_completo: 'Acacio da Silva Coutinho Junior' },
    ]
    const { casados, naoCasados } = casarListaComCadastro(itens, ativos)
    expect(casados.map(c => c.id).sort()).toEqual(['1', '2'])
    expect(casados.find(c => c.id === '1')?.nome).toBe('Thales Goncalves da Rocha')
    expect(naoCasados.find(n => n.nome === 'ROBERTA FERREIRA DA SILVA')?.causa).toBe('ambiguo')
    expect(naoCasados.find(n => n.nome === 'ACACIO DA SILVA COUTINHO')?.causa).toBe('nao_encontrado')
  })
})

describe('unirNaLista', () => {
  it('une motivos de quem já estava, sem duplicar', () => {
    const atual = [{ id: '2', nome: 'ELCIO CARDOSO', motivos: ['falta' as const], outro: '', detalhe: 'x' }]
    const { lista, jaEstavam } = unirNaLista(atual, [
      { id: '2', nome: 'ELCIO CARDOSO', motivos: ['atrasos', 'falta'], linha: '' },
      { id: '9', nome: 'NOVO', motivos: ['atestado'], linha: '' },
    ])
    expect(lista).toHaveLength(2)
    expect(lista[0].motivos).toEqual(['atrasos', 'falta'])
    expect(lista[0].detalhe).toBe('x')
    expect([...jaEstavam]).toEqual(['2'])
  })
})
