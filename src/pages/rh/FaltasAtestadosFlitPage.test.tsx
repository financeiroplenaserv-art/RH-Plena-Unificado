import { describe, expect, it, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

// Fixtures FICTÍCIAS. Três pendentes: A já tem ocorrência (vincula), B não tem
// (cria) e C falha no insert — o lote não pode abortar por causa de C.
const fila = [
  { id: 'iA', colaborador_id: 'cA', natureza: 'falta', tipo: 'Falta Injustificada', data_inicio: '2026-12-01', data_fim: '2026-12-01', dias: 1, status: 'pendente' },
  { id: 'iB', colaborador_id: 'cB', natureza: 'falta', tipo: 'Falta Injustificada', data_inicio: '2026-12-02', data_fim: '2026-12-02', dias: 1, status: 'pendente' },
  { id: 'iC', colaborador_id: 'cC', natureza: 'falta', tipo: 'Falta Injustificada', data_inicio: '2026-12-03', data_fim: '2026-12-03', dias: 1, status: 'pendente' },
].map((i) => ({ ...i, chave: i.id, ocorrencia_id: null, motivo_descarte: null, decidido_por: null, decidido_em: null, obsoleta_em: null, criado_em: '', atualizado_em: '' }))

const colaboradores = [
  { id: 'cA', nome_completo: 'Pessoa Ficticia A', empresa_id: 'e1', status: 'Ativo' },
  { id: 'cB', nome_completo: 'Pessoa Ficticia B', empresa_id: 'e1', status: 'Ativo' },
  { id: 'cC', nome_completo: 'Pessoa Ficticia C', empresa_id: 'e1', status: 'Ativo' },
]

const chamadas = { inserts: [] as unknown[], rpcs: [] as unknown[] }
// Variáveis trocadas pelos testes do destaque "o Flit mudou depois da confirmação"
const mock = {
  fila: fila as unknown[],
  ponto: { data: [] as unknown[], error: null as unknown },
}

function builder(tabela: string) {
  const filtros: Record<string, unknown> = {}
  let operacao: 'select' | 'insert' = 'select'
  let payload: Record<string, unknown> | null = null
  const b: Record<string, unknown> = {}
  const encadeia = () => b
  for (const m of ['select', 'order', 'range', 'limit', 'in', 'not']) b[m] = encadeia
  b.eq = (col: string, v: unknown) => {
    filtros[col] = v
    return b
  }
  b.insert = (p: Record<string, unknown>) => {
    operacao = 'insert'
    payload = p
    chamadas.inserts.push(p)
    return b
  }
  b.then = (resolve: (v: unknown) => unknown) => {
    let resposta: unknown = { data: [], error: null }
    if (tabela === 'ponto_flit_fila') resposta = { data: mock.fila, error: null }
    if (tabela === 'ponto_flit_dias') resposta = mock.ponto
    if (tabela === 'colaboradores') resposta = { data: colaboradores, error: null }
    if (tabela === 'ocorrencias' && operacao === 'select') {
      resposta = { data: filtros.colaborador_id === 'cA' ? [{ id: 'ocA' }] : [], error: null }
    }
    if (tabela === 'ocorrencias' && operacao === 'insert') {
      resposta = payload?.colaborador_id === 'cC'
        ? { data: null, error: { message: 'new row violates row-level security policy' } }
        : { data: [{ id: 'novo' }], error: null }
    }
    return Promise.resolve(resposta).then(resolve)
  }
  return b
}

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (t: string) => builder(t),
    rpc: (nome: string, args: unknown) => {
      chamadas.rpcs.push({ nome, args })
      return Promise.resolve({ data: null, error: null })
    },
  },
}))
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1', nivel_acesso: 'financeiro' } }) }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))

import { FaltasAtestadosFlitPage } from './FaltasAtestadosFlitPage'

describe('Faltas e atestados do Flit — Confirmar selecionados', () => {
  beforeEach(() => {
    chamadas.inserts = []
    chamadas.rpcs = []
    mock.fila = fila
    mock.ponto = { data: [], error: null }
  })

  it('financeiro confirma em lote: vincula, cria e registra o erro sem abortar', async () => {
    render(
      <MemoryRouter>
        <FaltasAtestadosFlitPage />
      </MemoryRouter>
    )
    await screen.findByText('Pessoa Ficticia A')
    fireEvent.click(screen.getByLabelText('Selecionar todos os pendentes'))
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar selecionados (3)' }))

    await waitFor(() =>
      expect(
        screen.getByText('2 confirmado(s) (1 com ocorrência nova, 1 vinculado(s) a ocorrência existente) · 1 com erro')
      ).toBeInTheDocument()
    )
    expect(screen.getByText(/Pessoa Ficticia C \(03\/12\/2026\): new row violates/)).toBeInTheDocument()
    // A: só vinculou (sem insert); B: criou; C: tentou criar e falhou — sem RPC
    expect(chamadas.inserts).toHaveLength(2)
    expect(chamadas.rpcs).toEqual([
      { nome: 'flit_confirmar_item_fila', args: { p_id: 'iA', p_ocorrencia_id: 'ocA' } },
      { nome: 'flit_confirmar_item_fila', args: { p_id: 'iB', p_ocorrencia_id: 'novo' } },
    ])
  })
})

describe('Faltas e atestados do Flit — confirmada que o Flit mudou', () => {
  const confirmada = {
    ...fila[0], id: 'iX', status: 'confirmada', ocorrencia_id: 'ocX', decidido_em: '2026-12-02T10:00:00.000Z',
  }
  beforeEach(() => {
    chamadas.inserts = []
    chamadas.rpcs = []
    mock.fila = [confirmada]
  })

  it('destaca a ocorrência confirmada cujo dia mudou no Flit depois da confirmação', async () => {
    mock.ponto = {
      data: [{ colaborador_id: 'cA', data: '2026-12-01', tipo_realizado: 'Atestado', tipo_previsto: 'Dia trabalhado', mudou_em: '2026-12-03T08:00:00.000Z' }],
      error: null,
    }
    render(
      <MemoryRouter>
        <FaltasAtestadosFlitPage />
      </MemoryRouter>
    )
    expect(await screen.findByText(/1 ocorrência confirmada: O Flit mudou este dia depois da confirmação/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mostrar' })).toBeInTheDocument()
    expect(await screen.findByText('O Flit mudou este dia depois da confirmação — revise a ocorrência')).toBeInTheDocument()
    // nada é cancelado sozinho
    expect(chamadas.rpcs).toEqual([])
  })

  it('sem acesso a ponto_flit_dias (financeiro/inspetoria), o destaque some sem erro', async () => {
    mock.ponto = { data: null as unknown as unknown[], error: { message: 'permission denied for table ponto_flit_dias' } }
    render(
      <MemoryRouter>
        <FaltasAtestadosFlitPage />
      </MemoryRouter>
    )
    await screen.findByText('Pessoa Ficticia A')
    expect(screen.queryByText(/depois da confirmação/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Erro ao carregar/)).not.toBeInTheDocument()
  })
})
