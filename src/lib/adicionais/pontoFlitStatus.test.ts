import { describe, it, expect } from 'vitest'
import { diferencasPorTipo, lerModoFlit, statusSyncFlit } from './pontoFlitStatus'

const agora = new Date('2026-12-09T12:00:00Z')
const log = (inicio: string, ok: boolean | null, fim: string | null = inicio) => ({ inicio, fim, ok })

describe('statusSyncFlit', () => {
  it('sem execução', () => expect(statusSyncFlit(null, null, agora)).toBe('sem_execucao'))
  it('em andamento (sem fim nem resultado)', () => expect(statusSyncFlit(log('2026-12-09T11:59:00Z', null, null), null, agora)).toBe('em_andamento'))
  it('última falhou = erro (âmbar)', () => {
    const ok = log('2026-12-09T07:00:00Z', true)
    expect(statusSyncFlit(log('2026-12-09T08:00:00Z', false), ok, agora)).toBe('erro')
  })
  it('sucesso recente = ok; mais de 26h = atrasado', () => {
    const recente = log('2026-12-09T07:00:00Z', true)
    expect(statusSyncFlit(recente, recente, agora)).toBe('ok')
    const velho = log('2026-12-08T09:00:00Z', true)
    expect(statusSyncFlit(velho, velho, agora)).toBe('atrasado')
  })
})

describe('lerModoFlit — ausente ou estranho = sombra', () => {
  it.each([
    ['{"modo":"gravar"}', 'gravar'],
    ['{"modo":"sombra"}', 'sombra'],
    [{ modo: 'gravar' }, 'gravar'],
    ['{"modo":"GRAVAR"}', 'sombra'],
    ['lixo', 'sombra'],
    [null, 'sombra'],
    [undefined, 'sombra'],
  ])('%j → %s', (v, esperado) => expect(lerModoFlit(v)).toBe(esperado))
})

describe('diferencasPorTipo', () => {
  it('ordena pela quantidade e ignora o que não é número', () => {
    expect(diferencasPorTipo({ diferencas: { por_tipo: { 'trabalhou→falta': 2, '(vazio)→folga': 9, x: 'a', z: 0 }, novos: 3 } })).toEqual([
      ['(vazio)→folga', 9],
      ['trabalhou→falta', 2],
    ])
    expect(diferencasPorTipo(null)).toEqual([])
    expect(diferencasPorTipo({ diferencas: {} })).toEqual([])
  })
})
