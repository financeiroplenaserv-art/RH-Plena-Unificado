import { describe, it, expect } from 'vitest'
import {
  confirmadaMudouNoFlit,
  confirmarItensEmLote,
  idsConfirmadasQueMudaram,
  payloadOcorrenciaDaFila,
  planejarOcorrenciaDaFila,
  podeDecidirFilaFlit,
  textoResumoLote,
} from './filaFlit'
import type { PontoFlitFilaItem } from '@/types/pontoFlit'

const item = (p: Partial<PontoFlitFilaItem>): PontoFlitFilaItem => ({
  id: 'f1', colaborador_id: 'c1', natureza: 'falta', tipo: 'Falta Injustificada', data_inicio: '2026-12-01', data_fim: '2026-12-01',
  dias: 1, status: 'pendente', chave: 'k', ocorrencia_id: null, motivo_descarte: null, decidido_por: null, decidido_em: null,
  obsoleta_em: null, criado_em: '', atualizado_em: '', ...p,
})
const colab = { id: 'c1', nome_completo: 'Pessoa Ficticia', cpf: null, empresa_id: 'e1', status: 'Ativo' }

describe('fila do Flit — confirmação gera a mesma ocorrência do PDF', () => {
  it('falta de 1 dia', () => {
    const p = payloadOcorrenciaDaFila(item({}), colab, 'u1')
    expect(p).toMatchObject({
      colaborador_id: 'c1', empresa_id: 'e1', tipo_ocorrencia: 'Falta Injustificada', data_ocorrencia: '2026-12-01',
      titulo: 'Falta injustificada em 01/12/2026', usuario_id: 'u1',
    })
    expect(p.descricao).toContain('Importado do ponto do Flit')
    expect(p.descricao).not.toContain('página')
  })
  it('atestado de 3 dias nasce Pendente (exige documento)', () => {
    const pl = planejarOcorrenciaDaFila(
      item({ natureza: 'atestado', tipo: 'Falta Justificada (atestado)', data_inicio: '2026-12-01', data_fim: '2026-12-03', dias: 3 }),
      colab
    )
    expect(pl.titulo).toBe('Atestado de 3 dias')
    expect(pl.status).toBe('Pendente')
    expect(pl.descricao).toContain('Período de 01/12/2026 a 03/12/2026 — 3 dias corridos.')
  })
  it('decidem os perfis de is_editor() + financeiro e inspetoria (pode_decidir_fila_flit)', () => {
    for (const n of ['admin', 'adm', 'gestor', 'rh', 'dp1', 'dp2', 'mesa', 'financeiro', 'inspetoria']) expect(podeDecidirFilaFlit(n)).toBe(true)
    for (const n of ['visualizador', 'dp3', null]) expect(podeDecidirFilaFlit(n)).toBe(false)
  })
})

describe('confirmarItensEmLote', () => {
  it('confirma um a um, conta criadas/vinculadas e não aborta no erro', async () => {
    const progresso: string[] = []
    const ordem: string[] = []
    const r = await confirmarItensEmLote(
      [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }],
      async (i) => {
        ordem.push(i.id)
        if (i.id === 'b') throw new Error('sem permissão')
        if (i.id === 'c') throw { message: 'erro do PostgREST' }
        return i.id === 'a' ? 'criada' : 'vinculada'
      },
      (f, t) => progresso.push(`${f}/${t}`)
    )
    expect(ordem).toEqual(['a', 'b', 'c', 'd'])
    expect(r).toEqual({
      confirmados: 2,
      criadas: 1,
      vinculadas: 1,
      erros: [
        { itemId: 'b', mensagem: 'sem permissão' },
        { itemId: 'c', mensagem: 'erro do PostgREST' },
      ],
    })
    expect(progresso).toEqual(['0/4', '1/4', '2/4', '3/4', '4/4'])
    expect(textoResumoLote(r)).toBe('2 confirmado(s) (1 com ocorrência nova, 1 vinculado(s) a ocorrência existente) · 2 com erro')
  })

  it('é sequencial: o segundo item só começa quando o primeiro termina', async () => {
    let emAndamento = 0
    let maximo = 0
    await confirmarItensEmLote([{ id: 'a' }, { id: 'b' }, { id: 'c' }], async () => {
      emAndamento++
      maximo = Math.max(maximo, emAndamento)
      await new Promise((r) => setTimeout(r, 1))
      emAndamento--
      return 'vinculada'
    })
    expect(maximo).toBe(1)
  })

  it('lote vazio', async () => {
    const r = await confirmarItensEmLote([], async () => 'criada')
    expect(r).toEqual({ confirmados: 0, criadas: 0, vinculadas: 0, erros: [] })
    expect(textoResumoLote(r)).not.toContain('erro')
  })
})

describe('confirmada que o Flit mudou depois da confirmação', () => {
  const decidido = '2026-12-05T12:00:00.000Z'
  const conf = (p: Partial<PontoFlitFilaItem> = {}) => item({ status: 'confirmada', decidido_em: decidido, ocorrencia_id: 'oc', ...p })
  const linha = (data: string, tipo: string, mudou_em: string | null, previsto = 'Dia trabalhado') => ({
    colaborador_id: 'c1', data, tipo_realizado: tipo, tipo_previsto: previsto, mudou_em,
  })

  it('falta confirmada que virou atestado depois da confirmação → destaque', () => {
    expect(confirmadaMudouNoFlit(conf(), [linha('2026-12-01', 'Atestado', '2026-12-06T08:00:00.000Z')])).toBe(true)
  })
  it('mudança ANTES da confirmação, ou que mantém a natureza, não destaca', () => {
    expect(confirmadaMudouNoFlit(conf(), [linha('2026-12-01', 'Atestado', '2026-12-04T08:00:00.000Z')])).toBe(false)
    expect(confirmadaMudouNoFlit(conf(), [linha('2026-12-01', 'Falta', '2026-12-06T08:00:00.000Z')])).toBe(false)
  })
  it('só itens confirmados, do mesmo colaborador e dentro do período', () => {
    const l = linha('2026-12-01', 'Folga', '2026-12-06T08:00:00.000Z')
    expect(confirmadaMudouNoFlit(item({ decidido_em: decidido }), [l])).toBe(false) // pendente
    expect(confirmadaMudouNoFlit(conf({ colaborador_id: 'c2' }), [l])).toBe(false)
    expect(confirmadaMudouNoFlit(conf(), [{ ...l, data: '2026-12-02' }])).toBe(false)
  })
  it('atestado: folga no meio é aceita; na borda não', () => {
    const at = conf({ natureza: 'atestado', tipo: 'Falta Justificada (atestado)', data_inicio: '2026-12-01', data_fim: '2026-12-03', dias: 3 })
    expect(confirmadaMudouNoFlit(at, [linha('2026-12-02', 'Folga', '2026-12-06T08:00:00.000Z')])).toBe(false)
    expect(confirmadaMudouNoFlit(at, [linha('2026-12-03', 'Dia trabalhado', '2026-12-06T08:00:00.000Z')])).toBe(true)
    expect(confirmadaMudouNoFlit(at, [linha('2026-12-01', 'Atestado', '2026-12-06T08:00:00.000Z', 'Folga')])).toBe(false)
  })
  it('idsConfirmadasQueMudaram devolve só os destacados', () => {
    const ids = idsConfirmadasQueMudaram(
      [conf({ id: 'a' }), conf({ id: 'b', data_inicio: '2026-12-02', data_fim: '2026-12-02' })],
      [linha('2026-12-01', 'Folga', '2026-12-06T08:00:00.000Z')]
    )
    expect([...ids]).toEqual(['a'])
  })
})
