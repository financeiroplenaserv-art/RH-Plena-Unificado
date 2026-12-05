import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { AlertTriangle, ArrowDown, ArrowUp, Users } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Filters } from '@/components/corh/Filters'
import { EmptyState } from '@/components/corh/EmptyState'
import { StatusBadge } from '@/components/corh/StatusBadge'
import { ConfirmDialog } from '@/components/corh/ConfirmDialog'
import { ModuleCard } from '@/components/layout/ModuleShell'
import { nomeCurtoDepartamentoFuzzy } from '@/lib/departamentos'
import { ordenarPorNome, type DirecaoNome } from '@/lib/vt/ordenacao'
import type { VtColaborador, VtDepartamento } from '@/hooks/useVt'
import type { TipoCartaoVT, VtTrajeto } from '@/types/vt'
import { BuRiocardBadge } from './BuRiocardBadge'
import { ConsultaRiocardAcoes } from './ConsultaRiocardAcoes'
import { ColunasTabela } from './ColunasTabela'

// A aba mantém só a operação de optantes e a consulta da situação do BU.
// Conferências dos 6% seguem nos avisos da Carga; a exceção de tarifa cheia
// permanece no cadastro e aparece como selo, sem uma coluna operacional própria.

type FiltroBu = 'todos' | 'nao_consultado' | string

const SITUACOES_BU = [
  'Ativado',
  'Suspenso Setrans',
  'Não possui BU',
  'Desativado',
  'Ativação Solicitada',
]

interface VtColaboradoresTabProps {
  colaboradores: VtColaborador[]
  departamentos: VtDepartamento[]
  /** Trajetos gravados — desmarcar "Usa VT" de quem tem trajeto pede confirmação. */
  trajetos: VtTrajeto[]
  loading: boolean
  podeGerenciar: boolean
  salvarVtColaborador: (
    id: string,
    dados: { vt_optante: boolean; vt_tipo_cartao: TipoCartaoVT | null }
  ) => Promise<boolean>
  /** Selo "Ferista": carteira ativa OU cobertura em andamento/agendada (decisão da gestora, 23/10/2026). */
  ehFerista: (colaboradorId: string) => boolean
  /** Mostra "Consultar na Riocard" + "Copiar CPF" (só com `colaborador.ver_cpf_completo`). */
  podeVerCpf?: boolean
}

export function VtColaboradoresTab({
  colaboradores,
  departamentos,
  trajetos,
  loading,
  podeGerenciar,
  salvarVtColaborador,
  ehFerista,
  podeVerCpf = false,
}: VtColaboradoresTabProps) {
  const [busca, setBusca] = useState('')
  const [buscaAplicada, setBuscaAplicada] = useState('')
  const [situacao, setSituacao] = useState<'todos' | 'optantes' | 'nao_optantes'>('optantes')
  const [situacaoAplicada, setSituacaoAplicada] = useState<'todos' | 'optantes' | 'nao_optantes'>('optantes')
  const [situacaoBu, setSituacaoBu] = useState<FiltroBu>('todos')
  const [situacaoBuAplicada, setSituacaoBuAplicada] = useState<FiltroBu>('todos')
  const [salvandoId, setSalvandoId] = useState<string | null>(null)
  const [direcaoNome, setDirecaoNome] = useState<DirecaoNome>('az')
  const [alteracaoVt, setAlteracaoVt] = useState<{
    colaborador: VtColaborador
    marcado: boolean
    totalTrajetos: number
  } | null>(null)

  const filtrados = useMemo(() => {
    const termo = buscaAplicada.trim().toLowerCase()
    let base = termo
      ? colaboradores.filter((c) => c.nome_completo.toLowerCase().includes(termo))
      : colaboradores
    if (situacaoAplicada === 'optantes') base = base.filter((c) => c.vt_optante)
    if (situacaoAplicada === 'nao_optantes') base = base.filter((c) => !c.vt_optante)
    if (situacaoBuAplicada === 'nao_consultado') base = base.filter((c) => !c.vt_bu_situacao)
    else if (situacaoBuAplicada !== 'todos') base = base.filter((c) => c.vt_bu_situacao === situacaoBuAplicada)
    return ordenarPorNome(base, (c) => c.nome_completo, direcaoNome)
  }, [colaboradores, buscaAplicada, situacaoAplicada, situacaoBuAplicada, direcaoNome])

  const aplicarFiltros = () => {
    setBuscaAplicada(busca)
    setSituacaoAplicada(situacao)
    setSituacaoBuAplicada(situacaoBu)
  }
  const limparFiltros = () => {
    setBusca('')
    setBuscaAplicada('')
    setSituacao('todos')
    setSituacaoAplicada('todos')
    setSituacaoBu('todos')
    setSituacaoBuAplicada('todos')
  }

  const optantes = useMemo(() => colaboradores.filter((c) => c.vt_optante).length, [colaboradores])

  const salvar = async (
    colaborador: VtColaborador,
    dados: { vt_optante: boolean; vt_tipo_cartao: TipoCartaoVT | null }
  ) => {
    setSalvandoId(colaborador.id)
    const ok = await salvarVtColaborador(colaborador.id, dados)
    setSalvandoId(null)
    if (ok) toast.success(`VT de ${colaborador.nome_completo} salvo`)
  }

  const aoMarcarOptante = (c: VtColaborador, marcado: boolean) => {
    setAlteracaoVt({
      colaborador: c,
      marcado,
      totalTrajetos: trajetos.filter((t) => t.colaborador_id === c.id).length,
    })
  }

  const confirmarAlteracaoVt = () => {
    if (!alteracaoVt) return
    const { colaborador, marcado } = alteracaoVt
    void salvar(colaborador, { vt_optante: marcado, vt_tipo_cartao: colaborador.vt_tipo_cartao ?? null })
    setAlteracaoVt(null)
  }

  return (
    <div className="space-y-4">
      <Filters onApply={aplicarFiltros} onClear={limparFiltros} loading={loading}>
        <div className="space-y-1.5">
          <Label htmlFor="vt-busca">Nome</Label>
          <Input
            id="vt-busca"
            placeholder="Buscar por nome..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && aplicarFiltros()}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="vt-situacao">Situação VT</Label>
          <Select value={situacao} onValueChange={(v) => setSituacao(v as typeof situacao)}>
            <SelectTrigger id="vt-situacao">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos</SelectItem>
              <SelectItem value="optantes">Só optantes</SelectItem>
              <SelectItem value="nao_optantes">Só não optantes</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="vt-bu">BU na Riocard</Label>
          <Select value={situacaoBu} onValueChange={setSituacaoBu}>
            <SelectTrigger id="vt-bu">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos</SelectItem>
              {SITUACOES_BU.map((situacao) => (
                <SelectItem key={situacao} value={situacao}>
                  {situacao}
                </SelectItem>
              ))}
              <SelectItem value="nao_consultado">Não consultado</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </Filters>

      <ModuleCard
        title="Optantes do vale-transporte"
        description={`${optantes} optantes de ${colaboradores.length} colaboradores ativos`}
      >
        {filtrados.length === 0 ? (
          <EmptyState
            icon={<Users className="size-6" />}
            description={loading ? 'Carregando colaboradores...' : 'Nenhum colaborador encontrado.'}
          />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[900px] table-fixed text-sm">
              <ColunasTabela larguras={['30%', '17%', '13%', '8%', '32%']} />
              <thead>
                <tr className="border-b border-border bg-muted/40 text-left text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 uppercase tracking-wide hover:text-foreground"
                      title={direcaoNome === 'az' ? 'Ordenar Z→A' : 'Ordenar A→Z'}
                      onClick={() => setDirecaoNome((d) => (d === 'az' ? 'za' : 'az'))}
                    >
                      Nome
                      {direcaoNome === 'az' ? (
                        <ArrowUp className="size-3.5" />
                      ) : (
                        <ArrowDown className="size-3.5" />
                      )}
                    </button>
                  </th>
                  <th className="px-4 py-3">Posto</th>
                  <th className="px-4 py-3">Cidade</th>
                  <th className="px-4 py-3 text-center">Usa VT</th>
                  <th className="px-4 py-3">BU na Riocard</th>
                </tr>
              </thead>
              <tbody>
                {filtrados.map((c) => (
                  <tr key={c.id} className="border-b border-border last:border-0 hover:bg-accent/40">
                    <td className="px-4 py-2.5 font-medium text-foreground">
                      <span className="inline-flex items-center gap-2">
                        {c.nome_completo}
                        {ehFerista(c.id) && (
                          <StatusBadge variant="info" dot={false}>
                            Ferista
                          </StatusBadge>
                        )}
                        {c.vt_tarifa_cheia && (
                          <span title={`Motivo: ${c.vt_tarifa_cheia_motivo ?? '—'}`}>
                            <StatusBadge variant="warning" dot={false}>
                              Tarifa cheia (exceção)
                            </StatusBadge>
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      {nomeCurtoDepartamentoFuzzy(departamentos, c.departamento_id, c.departamento)}
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">{c.cidade || '—'}</td>
                    <td className="px-4 py-2.5 text-center">
                      <Checkbox
                        checked={!!c.vt_optante}
                        disabled={!podeGerenciar || salvandoId === c.id}
                        onCheckedChange={(marcado) => aoMarcarOptante(c, marcado === true)}
                        aria-label={`Usa VT — ${c.nome_completo}`}
                      />
                    </td>
                    <td className="px-4 py-2.5">
                      <BuRiocardBadge
                        situacao={c.vt_bu_situacao}
                        ativado={c.vt_bu_ativado}
                        consultadoEm={c.vt_bu_consultado_em}
                        mostrarConsulta
                      />
                      {podeVerCpf && <ConsultaRiocardAcoes cpf={c.cpf} nome={c.nome_completo} />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </ModuleCard>

      <ConfirmDialog
        open={!!alteracaoVt}
        onOpenChange={() => setAlteracaoVt(null)}
        icon={<AlertTriangle className="size-6 text-amber-600" />}
        iconClassName="bg-amber-50"
        title={alteracaoVt?.marcado ? 'Marcar uso de vale-transporte?' : 'Desmarcar uso de vale-transporte?'}
        description={
          alteracaoVt
            ? alteracaoVt.marcado
              ? `Confirme que ${alteracaoVt.colaborador.nome_completo} passa a receber vale-transporte. A mudança vale para as próximas cargas.`
              : `Confirme que ${alteracaoVt.colaborador.nome_completo} não deve mais receber vale-transporte. A mudança vale para as próximas cargas.${alteracaoVt.totalTrajetos > 0 ? ` Os ${alteracaoVt.totalTrajetos} trajeto(s) cadastrado(s) deixam de ser usados, mas não serão apagados.` : ''}`
            : ''
        }
        confirmLabel={alteracaoVt?.marcado ? 'Sim, marcar VT' : 'Sim, desmarcar VT'}
        onConfirm={confirmarAlteracaoVt}
      />
    </div>
  )
}
