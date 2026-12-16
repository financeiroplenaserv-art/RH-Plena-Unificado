import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { VtLoteCargaReal } from '@/pages/vt/VtLoteCargaReal'
import type { VtColaborador } from '@/hooks/useVt'
import type { ComponenteDecisaoTrajetoVT, DecisaoTrajetoVT, VersaoPrecoPacoteVT } from '@/lib/vt/contratosTarifarios'

const DECISAO: DecisaoTrajetoVT = {
  id: 'decisao-1',
  trajetoLegadoId: 'trajeto-1',
  colaboradorId: 'pessoa-1',
  departamentoId: 'posto-1',
  revisao: 1,
  cotacaoId: null,
  status: 'confirmada',
  confirmadaPor: 'usuario-1',
  confirmadaEm: '2026-01-01T10:00:00Z',
  vigenteDesde: '2026-01-01',
  vigenteAte: null,
  referenciasLegadasNaoResolvidas: [],
}

const COMPONENTE: ComponenteDecisaoTrajetoVT = {
  id: 'componente-1',
  decisaoTrajetoId: DECISAO.id,
  pacoteId: 'pacote-1',
  ordem: 1,
}

const PRECO: VersaoPrecoPacoteVT = {
  id: 'preco-1',
  pacoteId: 'pacote-1',
  valorDiarioCentavos: 1000,
  vigenteDesde: '2026-01-01',
  vigenteAte: null,
}

vi.mock('@/lib/vt/carregarDominioLote', () => ({
  carregarDominioLote: vi.fn(async () => ({
    decisoes: [DECISAO],
    componentes: [COMPONENTE],
    versoesPreco: [PRECO],
    ajustesBeneficio: [],
  })),
}))
// Banco: sem fechamento do mês anterior; a gravação para o Fechamento devolve uma linha por carga.
const banco = vi.hoisted(() => ({
  cargasGravadas: [] as Record<string, unknown>[],
  extras: [] as Record<string, unknown>[],
  exclusoes: [] as Record<string, unknown>[],
  exclusoesAusente: false,
}))
vi.mock('@/lib/supabase', () => {
  const consulta = (tabela: string) => {
    const q: Record<string, unknown> = {}
    let linhas: Record<string, unknown>[] = []
    let apagarId: unknown = null
    let apagando = false
    for (const m of ['select', 'in', 'limit']) q[m] = () => q
    q.eq = (coluna: string, valor: unknown) => {
      if (coluna === 'id') apagarId = valor
      return q
    }
    if (tabela === 'vt_exclusoes_carga') {
      linhas = banco.exclusoes
      q.insert = (row: Record<string, unknown>) => {
        const nova = { id: `e${banco.exclusoes.length + 1}`, excluido_em: '2026-11-28T12:00:00Z', ...row }
        banco.exclusoes.push(nova)
        linhas = [nova]
        return q
      }
      q.delete = () => {
        apagando = true
        return q
      }
    }
    if (tabela === 'vt_extras_mensais') {
      linhas = banco.extras
      q.insert = (row: Record<string, unknown>) => {
        const nova = { id: `x${banco.extras.length + 1}`, ...row }
        banco.extras.push(nova)
        linhas = [nova]
        return q
      }
    }
    q.upsert = (rows: Record<string, unknown>[]) => {
      if (tabela === 'vt_cargas') banco.cargasGravadas.push(...rows)
      linhas = rows.map((_, i) => ({ id: `c${i}` }))
      return q
    }
    q.then = (ok: (v: unknown) => void) => {
      if (tabela === 'vt_exclusoes_carga' && banco.exclusoesAusente) {
        return ok({ data: null, error: { code: '42P01', message: 'relation does not exist' } })
      }
      if (apagando) {
        const i = banco.exclusoes.findIndex((e) => e.id === apagarId)
        const removidas = i >= 0 ? banco.exclusoes.splice(i, 1) : []
        return ok({ data: removidas.map((e) => ({ id: e.id })), error: null })
      }
      return ok({ data: linhas, error: null })
    }
    return q
  }
  return { supabase: { from: consulta } }
})
// Escala detalhada (migration 178): gravação e leitura simuladas.
const escalaBanco = vi.hoisted(() => ({ gravacoes: [] as unknown[], falhar: false }))
vi.mock('@/lib/vt/escalaDiasRepositorio', () => ({
  MENSAGEM_178_AUSENTE: 'Falta aplicar a migration 178 (escala do relatório no banco).',
  gravarEscalaDiasCompetencia: vi.fn(async (params: unknown) => {
    if (escalaBanco.falhar) throw new Error('Falta aplicar a migration 178 (escala do relatório no banco).')
    escalaBanco.gravacoes.push(params)
    return { gravadas: 1, removidas: 0 }
  }),
  lerEscalaDias: vi.fn(async () => ({ situacao: 'vazia' })),
}))
// Lotes que já estavam no banco quando a tela abriu.
const lotesNoBanco = vi.hoisted(() => ({ lista: [] as unknown[] }))
vi.mock('@/lib/vt/repositorioLoteSupabase', async () => {
  const { RepositorioLoteCargaEmMemoria } = await import('@/lib/vt/confirmarLote')
  return {
    RepositorioLoteCargaSupabase: class extends RepositorioLoteCargaEmMemoria {
      constructor() { super(lotesNoBanco.lista as never) }
    },
  }
})

const COLABORADORES: VtColaborador[] = [
  {
    id: 'pessoa-1',
    nome_completo: 'Pessoa Trabalhou',
    departamento: 'POSTO',
    departamento_id: 'posto-1',
    cidade: 'Niterói',
    endereco: null,
    vt_optante: true,
    vt_tipo_cartao: 'bun',
    cargo: null,
  },
  {
    id: 'pessoa-sem-dias',
    nome_completo: 'Pessoa Sem Dias',
    departamento: 'POSTO',
    departamento_id: 'posto-1',
    cidade: 'Niterói',
    endereco: null,
    vt_optante: true,
    vt_tipo_cartao: 'bun',
    cargo: null,
  },
]

describe('vertical real do lote', () => {
  it('constrói, inclui optante sem dias, confirma e libera o Excel', async () => {
    render(
      <VtLoteCargaReal
        competencia="2026-11"
        dias={[{ colaboradorId: 'pessoa-1', departamentoId: 'posto-1', data: '2026-11-10', origemDia: 'escala' }]}
        colaboradores={COLABORADORES}
        nomeArquivo="escalas.xlsx"
        departamentos={[]}
        usuarioId="usuario-1"
      />,
    )

    const botaoConstruir = screen.getByRole('button', { name: 'Construir rascunho' })
    await waitFor(() => expect(botaoConstruir).toBeEnabled())
    fireEvent.click(botaoConstruir)
    expect(await screen.findByText('Pessoa Sem Dias')).toBeInTheDocument()
    expect(screen.getByText('Rascunho')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Confirmar lote' }))
    expect(await screen.findByText('Confirmado')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Baixar Excel do lote' })).toBeInTheDocument()
    // Confirmar grava a carga para a aba Fechamento (uma linha por pessoa completa).
    expect(await screen.findByText(/carga\(s\) gravada\(s\)/)).toBeInTheDocument()
    expect(banco.cargasGravadas.length).toBeGreaterThan(0)
    expect(banco.cargasGravadas.every((c) => c.status === 'gravada' && c.competencia === '2026-11')).toBe(true)
  })

  it('ordena a tabela pelo nome: A→Z por padrão, Z→A e ordem original ao clicar no cabeçalho', async () => {
    render(
      <VtLoteCargaReal
        competencia="2026-11"
        dias={[{ colaboradorId: 'pessoa-1', departamentoId: 'posto-1', data: '2026-11-10', origemDia: 'escala' }]}
        colaboradores={COLABORADORES}
        nomeArquivo="escalas.xlsx"
        departamentos={[]}
        usuarioId="usuario-1"
      />,
    )
    const botaoConstruir = screen.getByRole('button', { name: 'Construir rascunho' })
    await waitFor(() => expect(botaoConstruir).toBeEnabled())
    fireEvent.click(botaoConstruir)
    await screen.findByText('Pessoa Sem Dias')
    const ordem = () => screen.getAllByRole('row').slice(1).map((r) => r.textContent ?? '')
    expect(ordem()[0]).toContain('Pessoa Sem Dias')
    const cabecalho = screen.getByRole('button', { name: /Colaborador/ })
    fireEvent.click(cabecalho)
    expect(ordem()[0]).toContain('Pessoa Trabalhou')
    fireEvent.click(cabecalho)
    expect(ordem()).toHaveLength(2)
  })

  it('lança o extra do mês com motivo, recalcula o rascunho e mostra "só extra" para quem não tem dias', async () => {
    banco.extras.length = 0
    render(
      <VtLoteCargaReal
        competencia="2026-11"
        dias={[{ colaboradorId: 'pessoa-1', departamentoId: 'posto-1', data: '2026-11-10', origemDia: 'escala' }]}
        colaboradores={COLABORADORES}
        nomeArquivo="escalas.xlsx"
        departamentos={[]}
        usuarioId="usuario-1"
        podeGerenciar
      />,
    )
    const botaoConstruir = screen.getByRole('button', { name: 'Construir rascunho' })
    await waitFor(() => expect(botaoConstruir).toBeEnabled())
    fireEvent.click(botaoConstruir)
    await screen.findByText('Rascunho')

    fireEvent.change(screen.getByLabelText('Pessoa do extra'), { target: { value: 'pessoa-sem-dias' } })
    fireEvent.change(screen.getByLabelText('Extra no mês (R$)'), { target: { value: '15,00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Gravar extra' }))
    expect(await screen.findByText('O motivo é obrigatório.')).toBeInTheDocument()
    expect(banco.extras).toHaveLength(0)

    fireEvent.change(screen.getByLabelText('Motivo do extra'), { target: { value: 'Cobre outro contrato' } })
    fireEvent.click(screen.getByRole('button', { name: 'Gravar extra' }))
    // Recalcula na hora ou, se o salvamento automático ainda estiver rodando, logo em seguida (fila).
    expect(await screen.findByText(/Extra gravado\. (Rascunho recalculado|O rascunho será recalculado em seguida)\./)).toBeInTheDocument()
    expect(banco.extras).toHaveLength(1)
    expect(banco.extras[0]).toMatchObject({ colaborador_id: 'pessoa-sem-dias', competencia: '2026-11', valor_centavos: 1500, motivo: 'Cobre outro contrato' })
    expect(await screen.findByText('só extra, sem dias de trabalho')).toBeInTheDocument()
  })

  it('extra pago no Jaé: seletor "Pago em" grava cartao = jae e o lote mostra "pago no Jaé"', async () => {
    banco.extras.length = 0
    render(
      <VtLoteCargaReal
        competencia="2026-11"
        dias={[{ colaboradorId: 'pessoa-1', departamentoId: 'posto-1', data: '2026-11-10', origemDia: 'escala' }]}
        colaboradores={COLABORADORES}
        nomeArquivo="escalas.xlsx"
        departamentos={[]}
        usuarioId="usuario-1"
        podeGerenciar
      />,
    )
    const botaoConstruir = screen.getByRole('button', { name: 'Construir rascunho' })
    await waitFor(() => expect(botaoConstruir).toBeEnabled())
    fireEvent.click(botaoConstruir)
    await screen.findByText('Rascunho')

    fireEvent.change(await screen.findByLabelText('Extra pago em'), { target: { value: 'jae' } })
    fireEvent.change(screen.getByLabelText('Pessoa do extra'), { target: { value: 'pessoa-sem-dias' } })
    fireEvent.change(screen.getByLabelText('Extra no mês (R$)'), { target: { value: '12,00' } })
    fireEvent.change(screen.getByLabelText('Motivo do extra'), { target: { value: 'Deslocamentos entre contratos' } })
    fireEvent.click(screen.getByRole('button', { name: 'Gravar extra' }))
    await screen.findByText(/Extra gravado\./)
    expect(banco.extras[0]).toMatchObject({ valor_centavos: 1200, cartao: 'jae' })
    expect((await screen.findAllByText(/pago no Jaé/i)).length).toBeGreaterThan(0)
  })

  describe('tirar desta carga', () => {
    const propsBase = {
      competencia: '2026-11',
      dias: [
        { colaboradorId: 'pessoa-1', departamentoId: 'posto-1', data: '2026-11-10', origemDia: 'escala' as const },
      ],
      colaboradores: COLABORADORES,
      nomeArquivo: 'escalas.xlsx',
      departamentos: [],
      usuarioId: 'usuario-1',
    }

    it('exige motivo, tira a pessoa do lote, lista em "Tiradas desta carga" e devolve à carga', async () => {
      banco.exclusoes.length = 0
      banco.extras.length = 0
      render(<VtLoteCargaReal {...propsBase} podeGerenciar />)
      const botaoConstruir = screen.getByRole('button', { name: 'Construir rascunho' })
      await waitFor(() => expect(botaoConstruir).toBeEnabled())
      fireEvent.click(botaoConstruir)
      await screen.findByText('Rascunho')
      expect(await screen.findByLabelText('Ver a escala de Pessoa Sem Dias')).toBeInTheDocument()

      fireEvent.click(screen.getByRole('button', { name: 'Tirar alguém desta carga' }))
      fireEvent.change(screen.getByLabelText('Pessoa do lote'), { target: { value: 'sem dias' } })
      fireEvent.click(screen.getByRole('button', { name: 'Pessoa Sem Dias' }))
      fireEvent.click(screen.getByRole('button', { name: 'Tirar da carga' }))
      expect(await screen.findByText('O motivo é obrigatório.')).toBeInTheDocument()
      expect(banco.exclusoes).toHaveLength(0)

      fireEvent.change(screen.getByLabelText('Motivo (obrigatório)'), { target: { value: 'Já recebeu por fora' } })
      fireEvent.click(screen.getByRole('button', { name: 'Tirar da carga' }))
      expect(await screen.findByText(/Pessoa Sem Dias foi tirada desta carga\. (Rascunho recalculado|O rascunho será recalculado em seguida)\./)).toBeInTheDocument()
      expect(banco.exclusoes[0]).toMatchObject({ colaborador_id: 'pessoa-sem-dias', competencia: '2026-11', motivo: 'Já recebeu por fora', excluido_por: 'usuario-1' })

      // Saiu da tabela do lote; aparece na lista de tiradas com o motivo.
      await waitFor(() => expect(screen.queryByLabelText('Ver a escala de Pessoa Sem Dias')).not.toBeInTheDocument())
      const lista = screen.getByTestId('tiradas-carga')
      expect(lista).toHaveTextContent('Pessoa Sem Dias')
      expect(lista).toHaveTextContent('Já recebeu por fora')

      fireEvent.click(screen.getByRole('button', { name: 'Devolver à carga' }))
      expect(await screen.findByText(/Pessoa Sem Dias voltou para a carga\./)).toBeInTheDocument()
      expect(banco.exclusoes).toHaveLength(0)
      expect(await screen.findByLabelText('Ver a escala de Pessoa Sem Dias')).toBeInTheDocument()
    })

    it('extra do mês de pessoa tirada não entra no lote', async () => {
      banco.exclusoes.length = 0
      banco.extras.length = 0
      banco.extras.push({ id: 'x1', colaborador_id: 'pessoa-sem-dias', competencia: '2026-11', valor_centavos: 1500, motivo: 'Cobre outro contrato' })
      banco.exclusoes.push({ id: 'e1', colaborador_id: 'pessoa-sem-dias', competencia: '2026-11', motivo: 'Vai sair', excluido_por: 'usuario-1', excluido_em: '2026-11-28T12:00:00Z' })
      render(<VtLoteCargaReal {...propsBase} podeGerenciar />)
      expect(await screen.findByText('pessoa tirada desta carga: o extra não entra', { exact: false })).toBeInTheDocument()
      // O salvamento automático constrói o rascunho sozinho (nada salvo no banco ainda).
      expect(await screen.findByLabelText('Ver a escala de Pessoa Trabalhou')).toBeInTheDocument()
      expect(screen.queryByLabelText('Ver a escala de Pessoa Sem Dias')).not.toBeInTheDocument()
      banco.extras.length = 0
      banco.exclusoes.length = 0
    })

    it('sem permissão de gerenciar não há ação; com lote confirmado a ação some', async () => {
      banco.exclusoes.length = 0
      const { rerender } = render(<VtLoteCargaReal {...propsBase} />)
      const botaoConstruir = screen.getByRole('button', { name: 'Construir rascunho' })
      await waitFor(() => expect(botaoConstruir).toBeEnabled())
      fireEvent.click(botaoConstruir)
      await screen.findByText('Rascunho')
      expect(screen.queryByRole('button', { name: 'Tirar alguém desta carga' })).not.toBeInTheDocument()

      rerender(<VtLoteCargaReal {...propsBase} podeGerenciar />)
      expect(await screen.findByRole('button', { name: 'Tirar alguém desta carga' })).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Confirmar lote' }))
      await screen.findByText('Confirmado')
      expect(screen.queryByRole('button', { name: 'Tirar alguém desta carga' })).not.toBeInTheDocument()
    })

    it('sem a migration 180 mostra o aviso e o resto da Carga funciona', async () => {
      banco.exclusoesAusente = true
      try {
        render(<VtLoteCargaReal {...propsBase} podeGerenciar />)
        expect(await screen.findByText(/Falta aplicar a migration 180/)).toBeInTheDocument()
        // O salvamento automático pode já ter construído o rascunho (o botão vira "Recalcular").
        const botaoConstruir = await screen.findByRole('button', { name: /(Construir|Recalcular) rascunho/ })
        await waitFor(() => expect(botaoConstruir).toBeEnabled())
        if (/Construir/.test(botaoConstruir.textContent ?? '')) fireEvent.click(botaoConstruir)
        expect(await screen.findByText('Rascunho')).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: 'Tirar alguém desta carga' })).not.toBeInTheDocument()
      } finally {
        banco.exclusoesAusente = false
      }
    })
  })

  describe('carga do mês em partes (migration 181)', () => {
    const base = {
      competencia: '2026-12',
      colaboradores: COLABORADORES,
      nomeArquivo: 'escalas.xlsx',
      departamentos: [],
      usuarioId: 'usuario-1',
    }
    const dia = (data: string) => ({ colaboradorId: 'pessoa-1', departamentoId: 'posto-1', data, origemDia: 'escala' as const })

    it('1ª parte confirmada; a 2ª nasce como lote separado só com os dias seguintes', async () => {
      banco.exclusoes.length = 0
      banco.extras.length = 0
      // Sem `podeGerenciar` no 1º passo: sem o salvamento automático (que corre com o clique).
      const { rerender } = render(<VtLoteCargaReal {...base} dias={[dia('2026-12-10'), dia('2026-12-15')]} />)
      const construir = screen.getByRole('button', { name: 'Construir rascunho' })
      await waitFor(() => expect(construir).toBeEnabled())
      fireEvent.click(construir)
      await screen.findByText('Rascunho')
      fireEvent.click(await screen.findByRole('button', { name: 'Confirmar lote' }))
      await screen.findByText('Confirmado')

      // Relatório novo com o mês todo: aparece o painel da próxima parte, já com o dia seguinte sugerido.
      rerender(<VtLoteCargaReal {...base} podeGerenciar dias={[dia('2026-12-10'), dia('2026-12-15'), dia('2026-12-17'), dia('2026-12-30')]} />)
      const inicio = (await screen.findByLabelText(/A 2ª parte começa em/)) as HTMLInputElement
      await waitFor(() => expect(inicio.value).toBe('2026-12-16'))

      // Início que repetiria dias já pagos é recusado.
      fireEvent.change(inicio, { target: { value: '2026-12-15' } })
      fireEvent.click(screen.getByRole('button', { name: 'Montar 2ª parte' }))
      expect(await screen.findByText(/dia seria pago duas vezes/)).toBeInTheDocument()

      fireEvent.change(inicio, { target: { value: '2026-12-16' } })
      fireEvent.click(screen.getByRole('button', { name: 'Montar 2ª parte' }))
      const titulo = await screen.findByTestId('titulo-parte')
      expect(titulo).toHaveTextContent('2ª parte (16/12 a 30/12)')
      expect(titulo).toHaveTextContent('A parte anterior já está confirmada')
      // Só os 2 dias novos (17 e 30) viraram linhas: 2 × R$ 10,00 = R$ 20,00 (a 1ª parte segue intacta).
      expect(await screen.findByText(/2 dia\(s\)/)).toBeInTheDocument()
      const partes = screen.getByTestId('partes-do-mes')
      expect(within(partes).getByText(/1ª parte \(10\/12 a 15\/12\) · confirmada/)).toBeInTheDocument()
      expect(within(partes).getByText(/2ª parte \(16\/12 a 30\/12\) · rascunho/)).toBeInTheDocument()

      // Dá para voltar a ver a 1ª parte.
      fireEvent.click(within(partes).getByText(/1ª parte/))
      await waitFor(() => expect(screen.queryByTestId('titulo-parte')).not.toBeInTheDocument())
      expect(await screen.findByText('Confirmado')).toBeInTheDocument()
    })
  })

  it('retificação da 2ª parte: o quadro de aprovação não some depois de recalcular', async () => {
    lotesNoBanco.lista = [{
      id: 'lote-antigo', competencia: '2026-12', status: 'confirmado', versaoConteudo: 13, conteudoHash: 'x',
      versaoCalculo: '4', versaoRegras: {},
      fonte: { tipo: 'gestao_escalas_flit', nomeArquivo: 'antigo.xlsx', conteudoHash: 'y', importadoEm: '2026-12-14T10:00:00Z', parte: 2, aPartirDe: '2026-12-16' },
      linhas: [], totaisPorColaborador: [], pendencias: [], necessidadeCentavos: 0, ajusteCentavos: 0, valorCentavos: 0,
      confirmacao: { versaoConteudo: 13, conteudoHash: 'x', confirmadaPor: 'u', confirmadaEm: '2026-12-14T20:00:00Z' },
      loteSubstituidoId: null,
    }]
    try {
      render(
        <VtLoteCargaReal
          competencia="2026-12"
          dias={[{ colaboradorId: 'pessoa-1', departamentoId: 'posto-1', data: '2026-12-17', origemDia: 'escala' }]}
          colaboradores={COLABORADORES}
          nomeArquivo="novo.xlsx"
          importadoEm="2026-12-16T10:00:00Z"
          departamentos={[]}
          usuarioId="usuario-1"
          podeGerenciar
        />,
      )
      const recalcular = await screen.findByRole('button', { name: 'Recalcular para retificação' })
      await waitFor(() => expect(recalcular).toBeEnabled())
      fireEvent.click(recalcular)
      await screen.findByTestId('retificacao-carga')
      await new Promise((r) => setTimeout(r, 100))
      expect(screen.getByTestId('retificacao-carga')).toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: /Aprovar \d+ divergência/ }))
      const substituir = screen.getByRole('button', { name: 'Confirmar substituição' })
      await waitFor(() => expect(substituir).toBeEnabled())
      fireEvent.click(substituir)
      expect(await screen.findByText('Confirmado')).toBeInTheDocument()
      await waitFor(() => expect(screen.queryByTestId('retificacao-carga')).not.toBeInTheDocument())
      expect(await screen.findByText(/1 dia\(s\)/)).toBeInTheDocument()
    } finally {
      lotesNoBanco.lista = []
    }
  })

  it('salva o rascunho no banco sozinho ao importar (importacaoSeq) e avisa quando o relatório é parcial', async () => {
    const props = {
      competencia: '2026-12',
      cobertura: { primeiro: '2026-12-01', ultimo: '2026-12-15', diasFaltando: ['2026-12-16'], completo: false },
      dias: [{ colaboradorId: 'pessoa-1', departamentoId: 'posto-1', data: '2026-12-10', origemDia: 'escala' as const }],
      colaboradores: COLABORADORES,
      nomeArquivo: 'escalas.xlsx',
      departamentos: [],
      usuarioId: 'usuario-1',
      podeGerenciar: true,
    }
    const { rerender } = render(<VtLoteCargaReal {...props} importacaoSeq={0} />)
    expect(await screen.findByText(/AINDA NÃO está salva no banco/)).toBeInTheDocument()
    expect(screen.getByTestId('aviso-parcial')).toHaveTextContent('até 15/12/2026')

    rerender(<VtLoteCargaReal {...props} importacaoSeq={1} />)
    expect(await screen.findByText(/Rascunho de 2026-12 SALVO no banco/)).toBeInTheDocument()
    expect(screen.getByText('Rascunho')).toBeInTheDocument()
  })

  it('o botão "Arquivo Riocard" só habilita com o lote confirmado', async () => {
    render(
      <VtLoteCargaReal
        competencia="2026-11"
        dias={[{ colaboradorId: 'pessoa-1', departamentoId: 'posto-1', data: '2026-11-10', origemDia: 'escala' }]}
        colaboradores={COLABORADORES}
        nomeArquivo="escalas.xlsx"
        departamentos={[]}
        usuarioId="usuario-1"
        podeGerenciar
      />,
    )
    expect(screen.queryByRole('button', { name: 'Arquivo Riocard' })).not.toBeInTheDocument()
    const botaoConstruir = screen.getByRole('button', { name: 'Construir rascunho' })
    await waitFor(() => expect(botaoConstruir).toBeEnabled())
    fireEvent.click(botaoConstruir)
    await screen.findByText('Rascunho')
    expect(screen.queryByRole('button', { name: 'Arquivo Riocard' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar lote' }))
    await screen.findByText('Confirmado')
    expect(screen.getByRole('button', { name: 'Arquivo Riocard' })).toBeEnabled()
  })

  it('quem não importou nada vê a situação do banco e não consegue construir', async () => {
    render(
      <VtLoteCargaReal competencia={null} dias={[]} colaboradores={COLABORADORES} nomeArquivo={null} departamentos={[]} usuarioId="usuario-2" />,
    )
    expect(await screen.findByText('Nenhuma carga salva no banco')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Construir rascunho' })).toBeDisabled()
  })

  it('grava a escala do relatório junto com o rascunho automático e abre o pop-up ao clicar no nome', async () => {
    escalaBanco.gravacoes.length = 0
    escalaBanco.falhar = false
    const marcas = {
      '2026-12-10': { marca: 'T', local: 'POSTO' },
      '2026-12-11': { marca: 'F', local: 'POSTO' },
    }
    const props = {
      competencia: '2026-12',
      dias: [{ colaboradorId: 'pessoa-1', departamentoId: 'posto-1', data: '2026-12-10', origemDia: 'escala' as const }],
      escala: { competencia: '2026-12', nomeArquivo: 'escalas.xlsx', porColaborador: new Map([['pessoa-1', marcas]]) },
      colaboradores: COLABORADORES,
      nomeArquivo: 'escalas.xlsx',
      departamentos: [{ id: 'posto-1', nome: 'CONDOMINIO POSTO', nome_curto: 'POSTO' }] as never,
      usuarioId: 'usuario-1',
      podeGerenciar: true,
    }
    const { rerender } = render(<VtLoteCargaReal {...props} importacaoSeq={0} />)
    rerender(<VtLoteCargaReal {...props} importacaoSeq={1} />)
    await screen.findByText('Rascunho')
    await waitFor(() => expect(escalaBanco.gravacoes.length).toBeGreaterThan(0))
    expect(escalaBanco.gravacoes[0]).toMatchObject({ competencia: '2026-12', nomeArquivo: 'escalas.xlsx', usuarioId: 'usuario-1' })
    expect(screen.queryByTestId('aviso-escala')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Ver a escala de Pessoa Trabalhou' }))
    expect(await screen.findByRole('heading', { name: /Escala de Pessoa Trabalhou — 12\/2026/ })).toBeInTheDocument()
    expect(screen.getByLabelText(/^10\/12\/2026.*Trabalho \(gera VT\) — posto POSTO/)).toHaveAttribute('data-tipo', 'trabalho_vt')
    expect(screen.getByLabelText(/^11\/12\/2026.*Folga/)).toHaveAttribute('data-tipo', 'folga')
    expect((screen.getByTestId('conta-escala').textContent ?? '').replace(/\u00a0/g, ' ')).toContain('1 dia × R$ 10,00 no posto POSTO = R$ 10,00')
  })

  describe('relatório antigo não sobrescreve o rascunho (28/11/2026)', () => {
    const DIAS = [{ colaboradorId: 'pessoa-1', departamentoId: 'posto-1', data: '2026-12-10', origemDia: 'escala' as const }]
    const base = {
      competencia: '2026-12',
      dias: DIAS,
      colaboradores: COLABORADORES,
      departamentos: [],
      usuarioId: 'usuario-1',
      podeGerenciar: true,
    }
    const NOVO = { nomeArquivo: 'novo.xlsx', importadoEm: '2026-11-28T17:46:00.000Z', relatorioHash: 'hash-novo' }
    const VELHO = { nomeArquivo: 'velho.xlsx', importadoEm: '2026-11-28T17:30:00.000Z', relatorioHash: 'hash-velho' }

    async function construirComNovo() {
      const onDescartar = vi.fn()
      const view = render(<VtLoteCargaReal {...base} {...NOVO} onDescartarRelatorio={onDescartar} />)
      const botao = screen.getByRole('button', { name: 'Construir rascunho' })
      await waitFor(() => expect(botao).toBeEnabled())
      fireEvent.click(botao)
      await screen.findByText('Rascunho')
      // Espera o salvamento automático/fila terminarem antes de trocar o relatório da tela.
      await waitFor(() => expect(screen.getByRole('button', { name: 'Recalcular rascunho' })).toBeEnabled())
      await new Promise((r) => setTimeout(r, 150))
      await waitFor(() => expect(screen.getByRole('button', { name: 'Recalcular rascunho' })).toBeEnabled())
      return { ...view, onDescartar }
    }

    it('banco com relatório mais novo bloqueia o recálculo, mostra o banner e não grava marcas', async () => {
      escalaBanco.gravacoes.length = 0
      escalaBanco.falhar = false
      const { rerender, onDescartar } = await construirComNovo()
      const versaoAntes = screen.getByText(/versão \d+ ·/).textContent

      const escala = { competencia: '2026-12', nomeArquivo: VELHO.nomeArquivo, porColaborador: new Map([['pessoa-1', {}]]) }
      rerender(<VtLoteCargaReal {...base} {...VELHO} escala={escala} importacaoSeq={1} onDescartarRelatorio={onDescartar} />)

      expect(await screen.findByTestId('relatorio-mais-antigo')).toHaveTextContent('novo.xlsx')
      expect(screen.getByTestId('relatorio-mais-antigo')).toHaveTextContent('importe o arquivo mais recente')
      expect(screen.getByRole('button', { name: 'Recalcular rascunho' })).toBeDisabled()
      // O salvamento automático (importacaoSeq) também foi barrado: nada novo no banco nem nas marcas.
      await new Promise((r) => setTimeout(r, 50))
      expect(escalaBanco.gravacoes).toHaveLength(0)
      expect(screen.getByText(/versão \d+ ·/).textContent).toBe(versaoAntes)
    })

    it('"Descartar o relatório desta tela" chama o descarte', async () => {
      const { rerender, onDescartar } = await construirComNovo()
      rerender(<VtLoteCargaReal {...base} {...VELHO} onDescartarRelatorio={onDescartar} />)
      fireEvent.click(await screen.findByRole('button', { name: 'Descartar o relatório desta tela' }))
      expect(onDescartar).toHaveBeenCalledTimes(1)
    })

    it('importar um arquivo NOVO (hora mais recente) é permitido e grava as marcas com a hora real', async () => {
      escalaBanco.gravacoes.length = 0
      const { rerender, onDescartar } = await construirComNovo()
      const maisNovo = { nomeArquivo: 'maisnovo.xlsx', importadoEm: '2026-11-28T19:00:00.000Z', relatorioHash: 'hash-mais-novo' }
      const escala = { competencia: '2026-12', nomeArquivo: maisNovo.nomeArquivo, porColaborador: new Map([['pessoa-1', {}]]) }
      rerender(<VtLoteCargaReal {...base} {...maisNovo} escala={escala} importacaoSeq={1} onDescartarRelatorio={onDescartar} />)

      await waitFor(() => expect(escalaBanco.gravacoes.length).toBeGreaterThan(0))
      expect(escalaBanco.gravacoes[0]).toMatchObject({ nomeArquivo: 'maisnovo.xlsx', importadoEm: '2026-11-28T19:00:00.000Z' })
      expect(screen.queryByTestId('relatorio-mais-antigo')).not.toBeInTheDocument()
      await waitFor(() => expect(screen.getByRole('button', { name: 'Recalcular rascunho' })).toBeEnabled())
    })

    it('mesmo relatório (mesmo hash) pode recalcular, mesmo com hora desconhecida', async () => {
      const { rerender, onDescartar } = await construirComNovo()
      rerender(<VtLoteCargaReal {...base} nomeArquivo={NOVO.nomeArquivo} relatorioHash={NOVO.relatorioHash} importadoEm={null} onDescartarRelatorio={onDescartar} />)
      expect(screen.queryByTestId('relatorio-mais-antigo')).not.toBeInTheDocument()
      const botao = screen.getByRole('button', { name: 'Recalcular rascunho' })
      expect(botao).toBeEnabled()
      expect(screen.getByTestId('ajuda-recalcular')).toHaveTextContent('Use depois de registrar cobertura, confirmar rota ou lançar extra')
      fireEvent.click(botao)
      await waitFor(() => expect(screen.queryByText('Construindo...')).not.toBeInTheDocument())
      expect(screen.queryByTestId('relatorio-mais-antigo')).not.toBeInTheDocument()
    })

    it('relatório de hora desconhecida e diferente do banco bloqueia', async () => {
      const { rerender, onDescartar } = await construirComNovo()
      rerender(<VtLoteCargaReal {...base} nomeArquivo="velho.xlsx" relatorioHash="hash-velho" importadoEm={null} onDescartarRelatorio={onDescartar} />)
      expect(await screen.findByTestId('relatorio-mais-antigo')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Recalcular rascunho' })).toBeDisabled()
    })
  })

  it('falha ao gravar a escala vira aviso visível sem bloquear o rascunho', async () => {
    escalaBanco.falhar = true
    const props = {
      competencia: '2026-12',
      dias: [{ colaboradorId: 'pessoa-1', departamentoId: 'posto-1', data: '2026-12-10', origemDia: 'escala' as const }],
      escala: { competencia: '2026-12', nomeArquivo: 'escalas.xlsx', porColaborador: new Map([['pessoa-1', {}]]) },
      colaboradores: COLABORADORES,
      nomeArquivo: 'escalas.xlsx',
      departamentos: [],
      usuarioId: 'usuario-1',
      podeGerenciar: true,
    }
    const { rerender } = render(<VtLoteCargaReal {...props} importacaoSeq={0} />)
    rerender(<VtLoteCargaReal {...props} importacaoSeq={1} />)
    expect(await screen.findByTestId('aviso-escala')).toHaveTextContent('Falta aplicar a migration 178')
    expect(await screen.findByText('Rascunho')).toBeInTheDocument()
    escalaBanco.falhar = false
  })
})

describe('conferência dos 6% na carga (migration 183)', () => {
  const montar = (conferido: boolean | null | undefined) =>
    render(
      <VtLoteCargaReal
        competencia="2026-11"
        dias={[{ colaboradorId: 'pessoa-1', departamentoId: 'posto-1', data: '2026-11-10', origemDia: 'escala' }]}
        colaboradores={COLABORADORES.map((c) => (conferido === undefined ? c : { ...c, vt_seis_conferido: conferido }))}
        nomeArquivo="escalas.xlsx"
        departamentos={[]}
        usuarioId="usuario-1"
      />,
    )
  const construir = async () => {
    const botao = screen.getByRole('button', { name: 'Construir rascunho' })
    await waitFor(() => expect(botao).toBeEnabled())
    fireEvent.click(botao)
    await screen.findByText('Pessoa Sem Dias')
  }

  it('avisa em UMA linha quem está na carga sem conferência (ignora quem tem valor zero) e lista ao pedir', async () => {
    montar(null)
    await construir()
    const aviso = await screen.findByTestId('aviso-conferencia-seis')
    expect(aviso).toHaveTextContent('1 pessoa na carga sem conferência dos 6% no Alterdata')
    expect(aviso).not.toHaveTextContent('Pessoa Trabalhou')
    fireEvent.click(within(aviso).getByRole('button', { name: 'ver quem' }))
    expect(aviso).toHaveTextContent('Pessoa Trabalhou')
  })

  it('destaca quem foi conferido SEM 6% e ainda recebe', async () => {
    montar(false)
    await construir()
    const aviso = await screen.findByTestId('aviso-conferencia-seis')
    expect(within(aviso).getByRole('alert')).toHaveTextContent('1 pessoa na carga conferida SEM 6% (não deveriam receber)')
  })

  it('não avisa quando todos têm 6% conferido, nem sem a migration', async () => {
    const { unmount } = montar(true)
    await construir()
    expect(screen.queryByTestId('aviso-conferencia-seis')).not.toBeInTheDocument()
    unmount()
    montar(undefined)
    await construir()
    expect(screen.queryByTestId('aviso-conferencia-seis')).not.toBeInTheDocument()
  })
})
