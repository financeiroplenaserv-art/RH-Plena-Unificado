import { Suspense, lazy, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, ChevronDown, ChevronRight, ClipboardList, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { AdicionaisShell } from './AdicionaisShell'
import { ModuleCard, ModuleButton } from '@/components/layout/ModuleShell'
import { PageHeader } from '@/components/corh/PageHeader'
import { StatusBadge } from '@/components/corh/StatusBadge'
import { useAuth } from '@/hooks/useAuth'
import { buscarNomesColaboradores, usePontoFlit } from '@/hooks/usePontoFlit'
import { sincronizarFlit } from '@/services/flitApi'
import { podeCriarOcorrencia } from '@/lib/permissoes'
import { formatarData, formatarDataHora } from '@/lib/utils'
import {
  MENSAGEM_MIGRATION_186,
  ROTULO_MODO_FLIT,
  diferencasPorTipo,
  type StatusSyncFlit,
} from '@/lib/adicionais/pontoFlitStatus'
import type { AvisoSyncFlit } from '@/types/pontoFlit'

// O fluxo do PDF carrega o pdfjs — só baixa o código quando um admin abre a reserva.
const ImportacaoPdfReserva = lazy(() =>
  import('./ImportarPontoPage').then((m) => ({ default: m.ImportacaoPdfReserva }))
)

const SELO: Record<StatusSyncFlit, { texto: string; variante: 'success' | 'warning' | 'info' | 'neutral' }> = {
  ok: { texto: 'Sincronizado', variante: 'success' },
  atrasado: { texto: 'Sem sincronizar há mais de 26h', variante: 'warning' },
  erro: { texto: 'A última sincronização falhou', variante: 'warning' },
  em_andamento: { texto: 'Sincronizando...', variante: 'info' },
  sem_execucao: { texto: 'Ainda não sincronizado', variante: 'neutral' },
}

const ROTULO_AVISO: Record<AvisoSyncFlit['tipo'], string> = {
  substituto_mudou: 'Dia com substituto mudou no Flit',
  ocorrencia_confirmada_mudou: 'Ocorrência confirmada mudou no Flit',
  revisao: 'Tipo do Flit para revisar',
  cpf_ambiguo: 'CPF com mais de um cadastro ativo',
  registro_duplicado: 'Registro repetido no Flit',
  demitido_sem_substituto: 'Demitido sem substituto',
}

function Numero({ rotulo, valor, destaque }: { rotulo: string; valor: number | null | undefined; destaque?: boolean }) {
  return (
    <div className="rounded-md border border-border px-3 py-2">
      <div className="text-[11px] text-muted-foreground">{rotulo}</div>
      <div className={`text-lg font-semibold tabular-nums ${destaque ? 'text-amber-700' : ''}`}>{valor ?? 0}</div>
    </div>
  )
}

/**
 * Adicionais → Ponto do Flit (antiga "Importar Ponto"). O ponto chega todo dia
 * pela Edge Function `sync-flit` (migration 186); o upload do espelho PDF virou
 * reserva, recolhida e só para admin/adm.
 */
export function PontoFlitPage() {
  const { user } = useAuth()
  const isAdmin = user?.nivel_acesso === 'admin' || user?.nivel_acesso === 'adm'
  const podeVerFila = user ? podeCriarOcorrencia(user.nivel_acesso) : false
  const { carregando, migrationPendente, erro, modo, ultima, ultimaOk, status, recarregar } = usePontoFlit()
  const [sincronizando, setSincronizando] = useState(false)
  const [reservaAberta, setReservaAberta] = useState(false)
  const [nomes, setNomes] = useState<Map<string, string>>(new Map())

  const avisos = useMemo(() => (Array.isArray(ultima?.avisos) ? ultima!.avisos : []), [ultima])
  const difs = useMemo(() => diferencasPorTipo(ultima), [ultima])

  useEffect(() => {
    const ids = avisos.flatMap((a) => [a.colaborador_id ?? '', ...(a.colaboradores ?? [])]).filter(Boolean)
    if (ids.length === 0) return
    buscarNomesColaboradores(ids)
      .then(setNomes)
      .catch(() => setNomes(new Map()))
  }, [avisos])

  async function atualizarAgora() {
    setSincronizando(true)
    try {
      const r = await sincronizarFlit()
      toast.success(
        r.modo === 'gravar'
          ? `Flit sincronizado: ${r.gravados ?? 0} dia(s) gravados no calendário.`
          : `Flit lido em modo sombra: ${r.mudariam ?? 0} dia(s) mudariam no calendário (nada foi gravado).`
      )
    } catch (e) {
      toast.error(`Não foi possível sincronizar com o Flit: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setSincronizando(false)
      void recarregar()
    }
  }

  const selo = SELO[status]
  const ehSombra = (ultima?.modo ?? modo) === 'sombra'

  return (
    <AdicionaisShell>
      <PageHeader
        backTo="/adicionais/contratos"
        title="Ponto do Flit"
        description="O ponto do Flit chega sozinho todo dia de madrugada (até o dia anterior): preenche o calendário dos adicionais e manda as faltas e atestados para a fila de confirmação das Ocorrências."
      />

      {migrationPendente && (
        <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{MENSAGEM_MIGRATION_186} Enquanto isso, use a importação manual por PDF.</span>
        </div>
      )}
      {erro && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          Erro ao ler a sincronização do Flit: {erro}
        </div>
      )}

      {!migrationPendente && (
        <ModuleCard title="Sincronização com o Flit" icon={<RefreshCw className="h-4 w-4" />}>
          {carregando ? (
            <p className="text-sm text-muted-foreground">Carregando...</p>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <StatusBadge variant={selo.variante}>{selo.texto}</StatusBadge>
                {ultima && (
                  <span className="text-sm text-muted-foreground tabular-nums">
                    Última execução: {formatarDataHora(ultima.fim ?? ultima.inicio)} ({ultima.origem === 'cron' ? 'automática' : 'manual'})
                  </span>
                )}
                {ultimaOk?.ponto_ate && (
                  <span className="text-sm font-medium tabular-nums">Ponto do Flit até {formatarData(ultimaOk.ponto_ate)}</span>
                )}
                {isAdmin && (
                  <ModuleButton onClick={atualizarAgora} disabled={sincronizando || status === 'em_andamento'} className="ml-auto">
                    <RefreshCw className={`mr-2 h-4 w-4 ${sincronizando ? 'animate-spin' : ''}`} />
                    {sincronizando ? 'Atualizando...' : 'Atualizar agora'}
                  </ModuleButton>
                )}
              </div>

              <div
                className={`rounded-md border px-4 py-2 text-sm ${
                  modo === 'sombra' ? 'border-blue-200 bg-blue-50 text-blue-800' : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                }`}
              >
                {ROTULO_MODO_FLIT[modo]}
              </div>

              {ultima?.ok === false && ultima.erro && (
                <div className="rounded-md border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800">
                  Motivo da falha: {ultima.erro}. Nada foi gravado nessa execução.
                </div>
              )}

              {ultima && ultima.ok !== false && (
                <>
                  <div className="text-sm text-muted-foreground tabular-nums">
                    Período buscado: {formatarData(ultima.periodo_inicio)} a {formatarData(ultima.periodo_fim)} — {ultima.registros} registros
                    do Flit
                    {ultima.invalidos > 0 ? ` (${ultima.invalidos} ilegíveis)` : ''}
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                    <Numero rotulo="Colaboradores encontrados" valor={ultima.colaboradores_casados} />
                    <Numero rotulo="CPFs sem cadastro no CORH" valor={ultima.cpfs_nao_encontrados} destaque={ultima.cpfs_nao_encontrados > 0} />
                    <Numero rotulo={ehSombra ? 'Dias que mudariam' : 'Dias gravados'} valor={ehSombra ? ultima.mudariam : ultima.gravados} />
                    <Numero rotulo="Dias com substituto mantidos" valor={ultima.mantidos_substituto} />
                    <Numero rotulo="Dias sem vínculo (não gravados)" valor={ultima.sem_vinculo} />
                    <Numero rotulo="Dias para revisar" valor={ultima.em_revisao} destaque={ultima.em_revisao > 0} />
                    <Numero rotulo="Dias do calendário sem registro no Flit" valor={ultima.sem_registro_flit} />
                    <Numero rotulo="Novos na fila de faltas/atestados" valor={ultima.fila_novos} />
                    <Numero rotulo="Itens da fila que ficaram obsoletos" valor={ultima.fila_obsoletos} />
                  </div>

                  {difs.length > 0 && (
                    <div>
                      <div className="mb-1 text-[12px] font-semibold text-muted-foreground">
                        {ehSombra ? 'O que mudaria no calendário' : 'O que mudou no calendário'}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {difs.map(([par, qtd]) => (
                          <span key={par} className="rounded-full bg-slate-100 px-2.5 py-1 text-[12px] tabular-nums">
                            {par.replace('→', ' → ')}: {qtd}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {avisos.length > 0 && (
                    <div>
                      <div className="mb-1 text-[12px] font-semibold text-amber-800">Avisos para conferir ({avisos.length})</div>
                      <div className="max-h-80 overflow-auto rounded-md border border-border">
                        <table className="w-full min-w-[720px] text-sm">
                          <thead className="bg-muted/50 text-[11px] uppercase tracking-wide text-muted-foreground">
                            <tr>
                              <th className="px-3 py-2 text-left">Aviso</th>
                              <th className="px-3 py-2 text-left">Colaborador</th>
                              <th className="px-3 py-2 text-left">Dia</th>
                              <th className="px-3 py-2 text-left">Detalhe</th>
                            </tr>
                          </thead>
                          <tbody>
                            {avisos.map((a, i) => (
                              <tr key={i} className="border-t border-border hover:bg-accent/40">
                                <td className="px-3 py-2">{ROTULO_AVISO[a.tipo] ?? a.tipo}</td>
                                <td className="px-3 py-2">{a.colaborador_id
                                    ? nomes.get(a.colaborador_id) ?? '...'
                                    : a.colaboradores?.length
                                      ? a.colaboradores.map((id) => nomes.get(id) ?? '...').join(' / ')
                                      : '—'}</td>
                                <td className="px-3 py-2 tabular-nums">{a.data ? formatarData(a.data) : '—'}</td>
                                <td className="px-3 py-2 text-muted-foreground">
                                  {a.tipo === 'demitido_sem_substituto' && a.colaborador_id
                                    ? `${nomes.get(a.colaborador_id) ?? '...'} ${a.mensagem}`
                                    : a.mensagem}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </>
              )}

              {podeVerFila && (
                <Link to="/rh/faltas-flit" className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
                  <ClipboardList className="h-4 w-4" />
                  Ver a fila de faltas e atestados do Flit
                </Link>
              )}
            </div>
          )}
        </ModuleCard>
      )}

      {isAdmin && (
        <ModuleCard>
          <button
            type="button"
            onClick={() => setReservaAberta((v) => !v)}
            className="flex w-full items-center gap-2 text-left text-sm font-semibold"
            aria-expanded={reservaAberta}
          >
            {reservaAberta ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            Importação manual por PDF (reserva)
          </button>
          {reservaAberta && (
            <div className="mt-4 space-y-4">
              <p className="text-sm text-muted-foreground">
                Use só se o Flit ficar fora do ar. Exporte do Flit o relatório “CORH - Adicionais e Ocorrências” (PDF): o arquivo
                <strong> reseta o período</strong> ao estado do espelho (apaga substitutos e lançamentos manuais) e lança as ocorrências.
              </p>
              <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando...</p>}>
                <ImportacaoPdfReserva />
              </Suspense>
            </div>
          )}
        </ModuleCard>
      )}
    </AdicionaisShell>
  )
}
