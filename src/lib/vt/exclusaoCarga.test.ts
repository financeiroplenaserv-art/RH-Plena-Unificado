import { describe, expect, it } from 'vitest'
import { removerExcluidosDaCarga, validarExclusaoCarga } from '@/lib/vt/exclusaoCarga'

describe('exclusão da carga', () => {
  it('exige motivo não vazio e apara espaços', () => {
    expect(validarExclusaoCarga('   ')).toEqual({ ok: false, erro: 'O motivo é obrigatório.' })
    expect(validarExclusaoCarga('  Já recebeu  ')).toEqual({ ok: true, motivo: 'Já recebeu' })
  })

  it('remove só quem foi tirado, mantendo a ordem', () => {
    const ids = ['a', 'b', 'c']
    expect(removerExcluidosDaCarga(ids, [{ colaborador_id: 'b' }])).toEqual(['a', 'c'])
    expect(removerExcluidosDaCarga(ids, [])).toEqual(['a', 'b', 'c'])
    expect(removerExcluidosDaCarga(ids, [{ colaborador_id: 'zzz' }])).toEqual(['a', 'b', 'c'])
  })
})
