import { describe, expect, it } from 'vitest'
import type { LoteCargaVT, TotalColaboradorLoteCargaVT } from '@/lib/vt/contratosLoteCarga'
import { avaliarAgendas, hashAgenda, snapshotAgenda } from './agendaComunicado'

const total = (valor = 890): TotalColaboradorLoteCargaVT => ({
  colaboradorId: 'p1', status: 'completo', necessidadeCentavos: valor, ajusteCentavos: 0,
  valorCentavos: valor, excedenteTruncadoCentavos: 0, lancamentoAjusteIds: [], pendenciaIds: [],
})

function lote(): LoteCargaVT {
  return {
    id: 'l1', competencia: '2026-12', status: 'confirmado', versaoConteudo: 1, conteudoHash: 'x',
    versaoCalculo: '1', versaoRegras: {},
    fonte: { tipo: 'gestao_escalas_flit', nomeArquivo: 'x.pdf', conteudoHash: 'x', importadoEm: '2026-12-01' },
    linhas: [{
      id: 'd1', colaboradorId: 'p1', departamentoId: 'abaete', data: '2026-12-01', origemDia: 'escala',
      decisaoTrajetoId: 'rota-a', decisaoRevisao: 1, componentes: [], ajustes: [], custoDiaCentavos: 890, pendenciaIds: [],
    }],
    totaisPorColaborador: [total()], pendencias: [], necessidadeCentavos: 890, ajusteCentavos: 0,
    valorCentavos: 890, confirmacao: null, loteSubstituidoId: null,
  }
}

describe('comparação da agenda enviada × atual', () => {
  it('mesma agenda fica inalterada, inclusive com as linhas fora de ordem', () => {
    const atual = lote()
    const anterior = snapshotAgenda(atual, 'p1')
    anterior.dias = [...anterior.dias].reverse()
    expect(avaliarAgendas(atual, new Map([['p1', anterior]]))[0].situacao).toBe('inalterada')
  })

  it('sem envio anterior não acusa modificação', () => {
    const atual = lote()
    const r = avaliarAgendas(atual, new Map())[0]
    expect(r.situacao).toBe('sem_envio')
    expect(r.motivos[0]).toMatch(/Nenhum envio registrado/)
  })

  it('mostra mudança de posto e valor por data', () => {
    const anteriorLote = lote()
    const anterior = snapshotAgenda(anteriorLote, 'p1')
    const atual = lote()
    atual.linhas[0] = { ...atual.linhas[0], departamentoId: 'cbo', custoDiaCentavos: 1120 }
    atual.totaisPorColaborador = [total(1120)]
    const r = avaliarAgendas(atual, new Map([['p1', anterior]]), id => id.toUpperCase())[0]
    expect(r.situacao).toBe('alterada')
    expect(r.motivos).toContain('01/12: ABAETE → CBO')
    expect(r.motivos).toContain('01/12: R$ 8,90 → R$ 11,20')
  })

  it('mostra dias incluídos e retirados sem confundir com metadados', () => {
    const anterior = snapshotAgenda(lote(), 'p1')
    const atual = lote()
    atual.linhas = []
    atual.totaisPorColaborador = [total(0)]
    const r = avaliarAgendas(atual, new Map([['p1', anterior]]))[0]
    expect(r.situacao).toBe('alterada')
    expect(r.motivos).toContain('Dias retirados: 01/12')
  })

  it('pessoa retirada da carga tem situação própria', () => {
    const anterior = snapshotAgenda(lote(), 'p1')
    const atual = lote()
    atual.totaisPorColaborador = []
    const r = avaliarAgendas(atual, new Map([['p1', anterior]]))[0]
    expect(r.situacao).toBe('retirada')
    expect(r.atual.total.valorCentavos).toBe(0)
    expect(r.atual.dias).toEqual([])
  })

  it('voltar exatamente ao conteúdo enviado elimina a pendência de reenvio', () => {
    const anterior = snapshotAgenda(lote(), 'p1')
    const atual = lote()
    const r = avaliarAgendas(atual, new Map([['p1', anterior]]))[0]
    expect(r.situacao).toBe('inalterada')
    expect(r.motivos).toEqual([])
  })
})

describe('parte da agenda', () => {
  it('mês sem parte explícita é mensal (parte 1); dezembro pode ter uma segunda parte separada', () => {
    const mensal = lote()
    expect(snapshotAgenda(mensal, 'p1').parte).toBe(1)
    const segundaQuinzena = lote()
    segundaQuinzena.fonte = { ...segundaQuinzena.fonte, parte: 2, aPartirDe: '2026-12-16' }
    expect(snapshotAgenda(segundaQuinzena, 'p1').parte).toBe(2)
  })
})

describe('hash da agenda', () => {
  it('muda quando a agenda muda e é estável para o mesmo conteúdo', async () => {
    const antes = snapshotAgenda(lote(), 'p1')
    const depois = snapshotAgenda(lote(), 'p1')
    expect(await hashAgenda(antes)).toBe(await hashAgenda(depois))
    depois.total = { ...depois.total, ajusteCentavos: 100 }
    expect(await hashAgenda(antes)).not.toBe(await hashAgenda(depois))
  })
})
