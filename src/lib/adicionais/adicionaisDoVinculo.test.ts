import { describe, expect, it } from 'vitest'
import type { ContratoAdicional } from '@/types/adicionais'
import { adicionaisEfetivos, diasBaseAdicionalDaUniao } from './adicionaisDoVinculo'
import { gerarDiasDoPeriodo } from './calculoAdicionais'

const contrato = {
  adicionais: { insalubridade: true, noturno: true, periculosidade: true, feriado: true, intrajornada: true },
} as ContratoAdicional

describe('adicionais efetivos do vínculo', () => {
  it('NULL herda os flags do contrato', () => {
    expect(adicionaisEfetivos({ adicionais: null }, contrato)).toEqual(contrato.adicionais)
  })

  it('array vazio significa nenhum adicional, sem herdar', () => {
    expect(Object.values(adicionaisEfetivos({ adicionais: [] }, contrato)).every(v => v === false)).toBe(true)
  })

  it('lista explícita é um subconjunto independente do contrato', () => {
    const efetivos = adicionaisEfetivos({ adicionais: ['insalubridade'] }, contrato)
    expect(efetivos.insalubridade).toBe(true)
    expect(efetivos.periculosidade).toBe(false)
  })
})

describe('base de adicional pela união dos dias', () => {
  it('vínculos sequenciais somam seus dias sem dobrar', () => {
    const datas = gerarDiasDoPeriodo('2026-08-20', '2026-08-29')
      .concat(gerarDiasDoPeriodo('2026-09-05', '2026-09-19'))
    expect(diasBaseAdicionalDaUniao(datas, '2026-08-20', '2026-09-19')).toBe(25)
  })

  it('sobreposição conta cada data uma vez', () => {
    const datas = gerarDiasDoPeriodo('2026-08-20', '2026-09-10')
      .concat(gerarDiasDoPeriodo('2026-09-01', '2026-09-19'))
    expect(diasBaseAdicionalDaUniao(datas, '2026-08-20', '2026-09-19')).toBe(30)
  })

  it('cobertura integral de um período de 28 dias continua valendo 30', () => {
    const datas = gerarDiasDoPeriodo('2027-02-20', '2027-03-19')
    expect(datas).toHaveLength(28)
    expect(diasBaseAdicionalDaUniao(datas, '2027-02-20', '2027-03-19')).toBe(30)
  })
})
