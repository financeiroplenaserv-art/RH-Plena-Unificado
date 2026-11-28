import { describe, expect, it } from 'vitest'
import { avaliarRelatorioNaTela, hashDoRelatorio, textoRelatorioMaisAntigo } from '@/lib/vt/relatorioMaisNovo'
import type { FonteLoteCargaVT } from '@/lib/vt/contratosLoteCarga'
import type { PessoaRelatorio } from '@/lib/vt/gestaoEscalasFlit'

const banco = (extra: Partial<FonteLoteCargaVT> = {}): FonteLoteCargaVT => ({
  tipo: 'gestao_escalas_flit',
  nomeArquivo: 'novo.xlsx',
  conteudoHash: 'h-dias',
  importadoEm: '2026-11-28T17:44:00.000Z',
  relatorioHash: 'rel-novo',
  ...extra,
})

describe('avaliarRelatorioNaTela', () => {
  it('sem lote no banco libera', () => {
    expect(avaliarRelatorioNaTela({ nomeArquivo: 'a', importadoEm: null, relatorioHash: null }, null).bloquear).toBe(false)
  })

  it('mesmo hash do relatório libera, mesmo com hora de tela mais antiga (recalcular após cobertura)', () => {
    const r = avaliarRelatorioNaTela(
      { nomeArquivo: 'novo.xlsx', importadoEm: '2026-11-28T10:00:00.000Z', relatorioHash: 'rel-novo' },
      banco(),
    )
    expect(r.bloquear).toBe(false)
  })

  it('banco mais novo que a tela bloqueia (o incidente)', () => {
    const r = avaliarRelatorioNaTela(
      { nomeArquivo: 'velho.xlsx', importadoEm: '2026-11-28T17:30:00.000Z', relatorioHash: 'rel-velho' },
      banco(),
    )
    expect(r).toMatchObject({ bloquear: true, motivo: 'banco_mais_novo' })
  })

  it('tela mais nova que o banco libera (importar arquivo novo sempre é permitido)', () => {
    const r = avaliarRelatorioNaTela(
      { nomeArquivo: 'outro.xlsx', importadoEm: '2026-11-28T18:00:00.000Z', relatorioHash: 'rel-outro' },
      banco(),
    )
    expect(r.bloquear).toBe(false)
  })

  it('hora da tela desconhecida e relatório diferente bloqueia', () => {
    const r = avaliarRelatorioNaTela({ nomeArquivo: 'velho.xlsx', importadoEm: null, relatorioHash: 'rel-velho' }, banco())
    expect(r).toMatchObject({ bloquear: true, motivo: 'hora_desconhecida' })
  })

  it('hora da tela desconhecida mas mesmo hash libera', () => {
    const r = avaliarRelatorioNaTela({ nomeArquivo: 'novo.xlsx', importadoEm: null, relatorioHash: 'rel-novo' }, banco())
    expect(r.bloquear).toBe(false)
  })

  it('lote antigo sem hash: mesmo nome de arquivo libera, nome diferente com hora desconhecida bloqueia', () => {
    const legado = banco({ relatorioHash: undefined })
    expect(avaliarRelatorioNaTela({ nomeArquivo: 'novo.xlsx', importadoEm: null, relatorioHash: 'x' }, legado).bloquear).toBe(false)
    expect(avaliarRelatorioNaTela({ nomeArquivo: 'velho.xlsx', importadoEm: null, relatorioHash: 'x' }, legado).bloquear).toBe(true)
  })

  it('lote antigo sem hash e nome diferente: hora da tela mais nova libera, mais antiga bloqueia', () => {
    const legado = banco({ relatorioHash: undefined })
    expect(avaliarRelatorioNaTela({ nomeArquivo: 'v.xlsx', importadoEm: '2026-11-28T18:00:00.000Z', relatorioHash: 'x' }, legado).bloquear).toBe(false)
    expect(avaliarRelatorioNaTela({ nomeArquivo: 'v.xlsx', importadoEm: '2026-11-28T17:00:00.000Z', relatorioHash: 'x' }, legado).bloquear).toBe(true)
  })
})

describe('hashDoRelatorio / texto', () => {
  const pessoas: PessoaRelatorio[] = [
    { nome: 'A', departamentoTexto: 'P', cargo: 'C', horario: 'h', dias: [{ data: '2026-12-01', marca: 'trabalha', texto: '[T]' }] },
  ]

  it('é estável e muda com o conteúdo', async () => {
    const a = await hashDoRelatorio(pessoas)
    expect(await hashDoRelatorio(JSON.parse(JSON.stringify(pessoas)))).toBe(a)
    expect(await hashDoRelatorio([{ ...pessoas[0], cargo: 'D' }])).not.toBe(a)
  })

  it('texto do banner cita arquivo e hora', () => {
    const t = textoRelatorioMaisAntigo(banco(), () => '28/11 17:44')
    expect(t).toContain('novo.xlsx')
    expect(t).toContain('28/11 17:44')
    expect(t).toContain('importe o arquivo mais recente')
  })
})
