import { describe, expect, it } from 'vitest'
import {
  conferenciaDisponivel,
  passaFiltroConferencia,
  resumoConferenciaCarga,
  rotuloConferenciaSeis,
  situacaoSeis,
} from './conferenciaSeis'

describe('conferência dos 6%', () => {
  it('classifica a situação', () => {
    expect(situacaoSeis({ vt_seis_conferido: true })).toBe('com_seis')
    expect(situacaoSeis({ vt_seis_conferido: false })).toBe('sem_seis')
    expect(situacaoSeis({ vt_seis_conferido: null })).toBe('nao_conferido')
    expect(situacaoSeis({})).toBe('nao_conferido')
  })

  it('detecta coluna ausente', () => {
    expect(conferenciaDisponivel([{}, {}])).toBe(false)
    expect(conferenciaDisponivel([{ vt_seis_conferido: null }])).toBe(true)
  })

  it('monta o rótulo com a data de Brasília', () => {
    expect(rotuloConferenciaSeis({ vt_seis_conferido: null })).toBe('não conferido')
    expect(rotuloConferenciaSeis({ vt_seis_conferido: true, vt_seis_conferido_em: '2026-11-29T15:00:00Z' })).toBe('conferido 29/11 (sim)')
    expect(rotuloConferenciaSeis({ vt_seis_conferido: false, vt_seis_conferido_em: '2026-11-29T15:00:00Z' })).toBe('conferido 29/11 (não)')
  })

  it('filtra', () => {
    expect(passaFiltroConferencia({ vt_seis_conferido: null }, 'sem_conferencia')).toBe(true)
    expect(passaFiltroConferencia({ vt_seis_conferido: true }, 'sem_conferencia')).toBe(false)
    expect(passaFiltroConferencia({ vt_seis_conferido: false }, 'sem_seis')).toBe(true)
    expect(passaFiltroConferencia({ vt_seis_conferido: false }, 'todos')).toBe(true)
  })

  it('resume a carga: ignora valor zero e quem tem 6%', () => {
    const colabs = [
      { id: 'a', nome_completo: 'Bia', matricula: '1', vt_seis_conferido: null },
      { id: 'b', nome_completo: 'Ana', matricula: '2', vt_seis_conferido: false },
      { id: 'c', nome_completo: 'Caio', matricula: '3', vt_seis_conferido: true },
      { id: 'd', nome_completo: 'Duda', matricula: '4', vt_seis_conferido: null },
    ]
    const r = resumoConferenciaCarga(
      [
        { colaboradorId: 'a', valorCentavos: 1000 },
        { colaboradorId: 'b', valorCentavos: 2000 },
        { colaboradorId: 'c', valorCentavos: 3000 },
        { colaboradorId: 'd', valorCentavos: 0 },
      ],
      colabs,
    )
    expect(r.disponivel).toBe(true)
    expect(r.semConferencia.map((i) => i.id)).toEqual(['a'])
    expect(r.conferidasSemSeis.map((i) => i.nome)).toEqual(['Ana'])
  })

  it('sem a migration não avisa nada', () => {
    const r = resumoConferenciaCarga([{ colaboradorId: 'a', valorCentavos: 1 }], [{ id: 'a', nome_completo: 'Bia' }])
    expect(r.disponivel).toBe(false)
    expect(r.semConferencia).toEqual([])
  })
})
