import { describe, it, expect } from 'vitest'
import { retanguloFoto, palavrasDoParagrafo, quebrarLinhas } from './avisoClienteCartao'

describe('retanguloFoto', () => {
  it('cover centralizado no padrão do quadro (50%/20%)', () => {
    // foto 600×600 numa caixa 300×400: escala 400/600, fica 400×400, sobra 100 na largura
    const r = retanguloFoto(600, 600, 300, 400, null)
    expect(r.w).toBeCloseTo(400)
    expect(r.h).toBeCloseTo(400)
    expect(r.x).toBeCloseTo(-50)
    expect(r.y).toBeCloseTo(0)
  })

  it('zoom > 1 amplia em torno do ponto focal e cobre a caixa', () => {
    const r = retanguloFoto(300, 400, 300, 400, { zoom: 2, px: 50, py: 50 })
    expect(r.w).toBeCloseTo(600)
    expect(r.x).toBeCloseTo(-150)
    expect(r.y).toBeCloseTo(-200)
  })

  it('zoom < 1 afasta (sobra área para o fundo desfocado)', () => {
    const r = retanguloFoto(300, 400, 300, 400, { zoom: 0.5, px: 50, py: 50 })
    expect(r.w).toBeCloseTo(150)
    expect(r.x).toBeCloseTo(75)
  })
})

describe('quebra de linha com negrito', () => {
  it('mantém o estilo de cada palavra', () => {
    expect(palavrasDoParagrafo([{ texto: 'o colaborador ' }, { texto: 'Luiz Fernando', negrito: true }, { texto: ' precisou' }])).toEqual([
      { texto: 'o', negrito: false },
      { texto: 'colaborador', negrito: false },
      { texto: 'Luiz', negrito: true },
      { texto: 'Fernando', negrito: true },
      { texto: 'precisou', negrito: false },
    ])
  })
  it('vírgula depois do nome em negrito cola no nome (sem espaço) e não começa linha', () => {
    const palavras = palavrasDoParagrafo([{ texto: 'designou ' }, { texto: 'Pedro Henrique', negrito: true }, { texto: ', profissional' }])
    expect(palavras[3]).toEqual({ texto: ',', negrito: false, colado: true })
    expect(palavras[4]).toEqual({ texto: 'profissional', negrito: false })
    // largura que só cabe "Henrique": a vírgula fica na mesma linha do nome
    const linhas = quebrarLinhas(palavras, 8, p => p.texto.length, 1)
    expect(linhas.map(l => l.map(p => p.texto).join('|'))).toContain('Henrique|,')
  })
  it('quebra pela largura e nunca perde palavra', () => {
    const palavras = palavrasDoParagrafo([{ texto: 'aa bb cc dddddddddd ee' }])
    const linhas = quebrarLinhas(palavras, 5, p => p.texto.length, 1)
    expect(linhas.map(l => l.map(p => p.texto).join(' '))).toEqual(['aa bb', 'cc', 'dddddddddd', 'ee'])
  })
})
