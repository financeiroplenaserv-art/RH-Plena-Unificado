import { describe, expect, it } from 'vitest'
import { planejarCopiaVinculos, type VinculoParaCopia } from './copiarVinculos'

function v(id: string, inicio: string, fim: string, extra: Partial<VinculoParaCopia> = {}): VinculoParaCopia {
  return { id, contrato_id: 'c1', colaborador_id: 'p1', data_inicio: inicio, data_fim: fim, ...extra }
}

describe('cópia de vínculos pelo período 20→19', () => {
  it('seleciona somente o período anterior, nunca o atual', () => {
    const previa = planejarCopiaVinculos([
      v('anterior', '2026-10-20', '2026-11-19'),
      v('atual', '2026-11-20', '2026-12-19', { colaborador_id: 'p2' }),
    ], new Date(2026, 11, 4))
    expect(previa.periodoAnterior).toEqual({ inicio: '2026-10-20', fim: '2026-11-19' })
    expect(previa.periodoAtual).toEqual({ inicio: '2026-11-20', fim: '2026-12-19' })
    expect(previa.itens.map(i => i.origem.id)).toEqual(['anterior'])
    expect(previa.itens[0]).toMatchObject({ data_inicio: '2026-11-20', data_fim: '2026-12-19', situacao: 'novo', selecionado: true })
  })

  it('repetição sequencial de colaborador e contrato continua permitida', () => {
    const previa = planejarCopiaVinculos([
      v('antigo', '2026-09-20', '2026-10-19'),
      v('origem', '2026-10-20', '2026-11-19'),
    ], new Date(2026, 11, 4))
    expect(previa.itens[0].situacao).toBe('novo')
  })

  it('destino exato é ignorado, inclusive quando duas origens produzem o mesmo destino', () => {
    const previa = planejarCopiaVinculos([
      v('origem-a', '2026-10-20', '2026-11-19'),
      v('origem-b', '2026-10-20', '2026-11-19'),
      v('atual', '2026-11-20', '2026-12-19', { colaborador_id: 'p2' }),
      v('destino', '2026-11-20', '2026-12-19'),
    ], new Date(2026, 11, 4))
    expect(previa.itens.map(i => i.situacao)).toEqual(['ja_existe', 'ja_existe'])
  })

  it('sobreposição não idêntica fica desmarcada, mas pode ser escolhida explicitamente', () => {
    const previa = planejarCopiaVinculos([
      v('origem', '2026-10-20', '2026-11-09'),
      v('destino-parcial', '2026-11-20', '2026-12-19'),
    ], new Date(2026, 11, 4))
    expect(previa.itens[0]).toMatchObject({ situacao: 'sobreposto', selecionado: false })
    previa.itens[0].selecionado = true
    expect(previa.itens[0].selecionado).toBe(true)
  })

  it('virada de ano mantém os períodos corretos', () => {
    const previa = planejarCopiaVinculos([v('origem', '2026-11-20', '2026-12-19')], new Date(2027, 0, 10))
    expect(previa.periodoAnterior).toEqual({ inicio: '2026-11-20', fim: '2026-12-19' })
    expect(previa.periodoAtual).toEqual({ inicio: '2026-12-20', fim: '2027-01-19' })
    expect(previa.itens[0]).toMatchObject({ data_inicio: '2026-12-20', data_fim: '2027-01-19' })
  })

  it('data de origem inválida não entra na cópia', () => {
    const previa = planejarCopiaVinculos([v('invalido', '2026-11-20', '2026-11-19')], new Date(2026, 11, 4))
    expect(previa.itens).toEqual([])
  })

  it('dias 19 e 20 escolhem os períodos 20→19 corretos', () => {
    const origens = [v('origem', '2026-10-20', '2026-11-19')]
    expect(planejarCopiaVinculos(origens, new Date(2026, 11, 19)).periodoAtual)
      .toEqual({ inicio: '2026-11-20', fim: '2026-12-19' })
    expect(planejarCopiaVinculos(origens, new Date(2026, 11, 20)).periodoAtual)
      .toEqual({ inicio: '2026-12-20', fim: '2027-01-19' })
  })

  it('31 de janeiro desloca para 28 de fevereiro', () => {
    const previa = planejarCopiaVinculos([v('origem', '2027-01-01', '2027-01-31')], new Date(2027, 1, 15))
    expect(previa.itens[0]).toMatchObject({ data_inicio: '2027-02-01', data_fim: '2027-02-28' })
  })
})
