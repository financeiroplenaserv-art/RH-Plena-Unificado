import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, Check, ClipboardList, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { supabase } from '@/lib/supabase'
import { RhShell } from './RhShell'
import { ModuleCard, ModuleButton } from '@/components/layout/ModuleShell'
import { PageHeader } from '@/components/corh/PageHeader'
import { StatusBadge } from '@/components/corh/StatusBadge'
import { EmptyState } from '@/components/corh/EmptyState'
import { ConfirmDialog } from '@/components/corh/ConfirmDialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useAuth } from '@/hooks/useAuth'
import { estruturaAusente } from '@/lib/materiais/erros'
import { MENSAGEM_MIGRATION_186 } from '@/lib/adicionais/pontoFlitStatus'
import {
  ROTULO_STATUS_FILA,
  TEXTO_CONFIRMADA_MUDOU,
  confirmarItensEmLote,
  idsConfirmadasQueMudaram,
  payloadOcorrenciaDaFila,
  podeDecidirFilaFlit,
  textoResumoLote,
  type LinhaPontoMudanca,
  type ResultadoConfirmacaoFila,
  type ResumoLoteFila,
} from '@/lib/ocorrencias/filaFlit'
import { formatarData } from '@/lib/utils'
import type { ColaboradorResumo } from '@/lib/ocorrencias/importacaoPonto'
import type { Ocorrencia } from '@/types/database'
import type { PontoFlitFilaItem, StatusItemFilaFlit } from '@/types/pontoFlit'

type FiltroStatus = StatusItemFilaFlit | 'todos'

const VARIANTE: Record<StatusItemFilaFlit, 'warning' | 'success' | 'neutral' | 'info'> = {
  pendente: 'warning',
  confirmada: 'success',
  descartada: 'neutral',
  obsoleta: 'info',
}

const PAGINA = 1000

function normalizar(t: string): string {
  return t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

/**
 * Ocorrências → Faltas e atestados do Flit (migration 186). O sync diário põe
 * aqui cada falta/atestado do Flit; nada vira ocorrência sem um clique humano.
 * Confirmar = vincula a ocorrência que já existe (mesmo colaborador, tipo e
 * data) ou cria a ocorrência com a mesma regra da importação do PDF.
 */
export function FaltasAtestadosFlitPage() {
  const { user } = useAuth()
  const podeDecidir = podeDecidirFilaFlit(user?.nivel_acesso)
  const [filtro, setFiltro] = useState<FiltroStatus>('pendente')
  const [busca, setBusca] = useState('')
  const [itens, setItens] = useState<PontoFlitFilaItem[]>([])
  const [colabs, setColabs] = useState<Map<string, ColaboradorResumo>>(new Map())
  const [carregando, setCarregando] = useState(true)
  const [migrationPendente, setMigrationPendente] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [processando, setProcessando] = useState<string | null>(null)
  const [descartando, setDescartando] = useState<PontoFlitFilaItem | null>(null)
  const [motivo, setMotivo] = useState('')
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set())
  const [progresso, setProgresso] = useState<{ feitos: number; total: number } | null>(null)
  const [resumoLote, setResumoLote] = useState<ResumoLoteFila | null>(null)
  const [alteradas, setAlteradas] = useState<Set<string>>(new Set())

  const carregar = useCallback(async () => {
    setCarregando(true)
    setErro(null)
    try {
      const todos: PontoFlitFilaItem[] = []
      for (let de = 0; ; de += PAGINA) {
        let q = supabase.from('ponto_flit_fila').select('*').order('data_inicio', { ascending: false }).order('id').range(de, de + PAGINA - 1)
        if (filtro !== 'todos') q = q.eq('status', filtro)
        const { data, error } = await q
        if (error) {
          if (estruturaAusente(error)) {
            setMigrationPendente(true)
            setItens([])
            return
          }
          throw error
        }
        todos.push(...((data ?? []) as PontoFlitFilaItem[]))
        if (!data || data.length < PAGINA) break
      }
      setMigrationPendente(false)
      const ids = [...new Set(todos.map((i) => i.colaborador_id))]
      const mapa = new Map<string, ColaboradorResumo>()
      for (let i = 0; i < ids.length; i += 100) {
        const { data, error } = await supabase
          .from('colaboradores')
          .select('id, nome_completo, empresa_id, status')
          .in('id', ids.slice(i, i + 100))
        if (error) throw error
        for (const c of (data ?? []) as Omit<ColaboradorResumo, 'cpf'>[]) mapa.set(c.id, { ...c, cpf: null })
      }
      setItens(todos)
      setColabs(mapa)
    } catch (e) {
      setErro(e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e))
    } finally {
      setCarregando(false)
    }
  }, [filtro])

  useEffect(() => {
    void carregar()
  }, [carregar])

  /**
   * Confirmadas que o Flit mudou DEPOIS da confirmação (ponto_flit_dias.mudou_em
   * > decidido_em). ponto_flit_dias é is_editor(): para financeiro/inspetoria a
   * leitura volta vazia ou com erro — o destaque some, sem quebrar a tela.
   */
  const carregarAlteradas = useCallback(async () => {
    try {
      const linhas: LinhaPontoMudanca[] = []
      for (let de = 0; ; de += PAGINA) {
        const { data, error } = await supabase
          .from('ponto_flit_dias')
          .select('colaborador_id, data, tipo_realizado, tipo_previsto, mudou_em')
          .not('mudou_em', 'is', null)
          .order('id')
          .range(de, de + PAGINA - 1)
        if (error) return setAlteradas(new Set())
        linhas.push(...((data ?? []) as LinhaPontoMudanca[]))
        if (!data || data.length < PAGINA) break
      }
      const ids = [...new Set(linhas.map((l) => l.colaborador_id))]
      const confirmadas: PontoFlitFilaItem[] = []
      for (let i = 0; i < ids.length; i += 100) {
        const { data, error } = await supabase
          .from('ponto_flit_fila')
          .select('id, colaborador_id, natureza, data_inicio, data_fim, status, decidido_em')
          .eq('status', 'confirmada')
          .in('colaborador_id', ids.slice(i, i + 100))
        if (error) return setAlteradas(new Set())
        confirmadas.push(...((data ?? []) as PontoFlitFilaItem[]))
      }
      setAlteradas(idsConfirmadasQueMudaram(confirmadas, linhas))
    } catch {
      setAlteradas(new Set())
    }
  }, [])

  useEffect(() => {
    void carregarAlteradas()
  }, [carregarAlteradas])

  const visiveis = useMemo(() => {
    const termo = normalizar(busca.trim())
    const lista = termo ? itens.filter((i) => normalizar(colabs.get(i.colaborador_id)?.nome_completo ?? '').includes(termo)) : itens
    // Confirmadas que o Flit mudou vêm primeiro (pedem revisão)
    return alteradas.size === 0 ? lista : [...lista].sort((a, b) => Number(alteradas.has(b.id)) - Number(alteradas.has(a.id)))
  }, [itens, colabs, busca, alteradas])

  const pendentesVisiveis = useMemo(() => visiveis.filter((i) => i.status === 'pendente'), [visiveis])
  const qtdSelecionados = pendentesVisiveis.filter((i) => selecionados.has(i.id)).length
  const todosMarcados = pendentesVisiveis.length > 0 && qtdSelecionados === pendentesVisiveis.length

  function alternarSelecao(id: string) {
    setSelecionados((atual) => {
      const novo = new Set(atual)
      if (novo.has(id)) novo.delete(id)
      else novo.add(id)
      return novo
    })
  }

  function alternarTodos() {
    setSelecionados(todosMarcados ? new Set() : new Set(pendentesVisiveis.map((i) => i.id)))
  }

  /**
   * Confirma UM item, de forma idempotente: se a ocorrência já existe (mesmo
   * colaborador, tipo e data — ex.: lançada pelo PDF), só vincula; senão cria
   * com a regra do PDF. Depois a RPC confere e marca o item. Lança erro.
   */
  async function confirmarItem(item: PontoFlitFilaItem): Promise<ResultadoConfirmacaoFila> {
    if (!user) throw new Error('Usuário não autenticado')
    const colab = colabs.get(item.colaborador_id)
    if (!colab) throw new Error('Colaborador não encontrado no cadastro.')
    const { data: existentes, error: erroBusca } = await supabase
      .from('ocorrencias')
      .select('id')
      .eq('colaborador_id', item.colaborador_id)
      .eq('tipo_ocorrencia', item.tipo)
      .eq('data_ocorrencia', item.data_inicio)
      .limit(1)
    if (erroBusca) throw erroBusca
    let ocorrenciaId = (existentes ?? [])[0]?.id as string | undefined
    let resultado: ResultadoConfirmacaoFila = 'vinculada'
    if (!ocorrenciaId) {
      const { data: inseridas, error: erroInsert } = await supabase
        .from('ocorrencias')
        .insert(payloadOcorrenciaDaFila(item, colab, user.id) as Partial<Ocorrencia>)
        .select('id')
      if (erroInsert) throw erroInsert
      ocorrenciaId = (inseridas ?? [])[0]?.id as string | undefined
      if (!ocorrenciaId) throw new Error('A ocorrência não foi gravada (sem permissão?).')
      resultado = 'criada'
    }
    const { error: erroRpc } = await supabase.rpc('flit_confirmar_item_fila', { p_id: item.id, p_ocorrencia_id: ocorrenciaId })
    if (erroRpc) throw erroRpc
    return resultado
  }

  async function confirmar(item: PontoFlitFilaItem) {
    setProcessando(item.id)
    try {
      const r = await confirmarItem(item)
      toast.success(r === 'criada' ? 'Ocorrência criada e item confirmado.' : 'A ocorrência já existia — item confirmado e vinculado a ela.')
      await carregar()
    } catch (e) {
      toast.error(`Não foi possível confirmar: ${e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e)}`)
    } finally {
      setProcessando(null)
    }
  }

  /** "Confirmar selecionados": um a um, sem abortar o lote por um erro. */
  async function confirmarSelecionados() {
    const alvo = visiveis.filter((i) => i.status === 'pendente' && selecionados.has(i.id))
    if (alvo.length === 0) return
    setProcessando('lote')
    setResumoLote(null)
    try {
      const resumo = await confirmarItensEmLote(alvo, confirmarItem, (feitos, total) => setProgresso({ feitos, total }))
      setResumoLote(resumo)
      if (resumo.erros.length > 0) toast.warning(textoResumoLote(resumo))
      else toast.success(textoResumoLote(resumo))
      setSelecionados(new Set(resumo.erros.map((e) => e.itemId)))
      await carregar()
    } finally {
      setProgresso(null)
      setProcessando(null)
    }
  }

  async function descartar() {
    if (!descartando || !motivo.trim()) return
    const item = descartando
    setProcessando(item.id)
    try {
      const { error } = await supabase.rpc('flit_descartar_item_fila', { p_id: item.id, p_motivo: motivo.trim() })
      if (error) throw error
      toast.success('Item descartado.')
      setDescartando(null)
      setMotivo('')
      await carregar()
    } catch (e) {
      toast.error(`Não foi possível descartar: ${e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e)}`)
    } finally {
      setProcessando(null)
    }
  }

  return (
    <RhShell>
      <PageHeader
        backTo="/rh/ocorrencias"
        title="Faltas e atestados do Flit"
        description="O sync diário do Flit coloca aqui cada falta e atestado. Nada vira ocorrência sozinho: confirme (cria ou vincula a ocorrência) ou descarte com o motivo."
      />

      {migrationPendente && (
        <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{MENSAGEM_MIGRATION_186}</span>
        </div>
      )}
      {erro && <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">Erro ao carregar a fila: {erro}</div>}
      {alteradas.size > 0 && !migrationPendente && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span className="font-medium">
            {alteradas.size === 1 ? '1 ocorrência confirmada' : `${alteradas.size} ocorrências confirmadas`}: {TEXTO_CONFIRMADA_MUDOU}.
          </span>
          {filtro !== 'confirmada' && filtro !== 'todos' && (
            <ModuleButton size="sm" variant="outline" className="ml-auto" onClick={() => setFiltro('confirmada')}>
              Mostrar
            </ModuleButton>
          )}
        </div>
      )}
      {!podeDecidir && !migrationPendente && (
        <div className="rounded-md border border-blue-200 bg-blue-50 px-4 py-2 text-sm text-blue-800">
          Seu perfil pode consultar a fila, mas quem confirma ou descarta são admin, gestor, RH, DP, mesa, financeiro e inspetoria.
        </div>
      )}

      {!migrationPendente && (
        <ModuleCard>
          <div className="mb-4 flex flex-wrap items-end gap-3">
            <div className="w-56">
              <label className="mb-1 block text-[12px] font-medium text-muted-foreground">Situação</label>
              <Select value={filtro} onValueChange={(v) => setFiltro(v as FiltroStatus)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pendente">Pendentes</SelectItem>
                  <SelectItem value="confirmada">Confirmadas</SelectItem>
                  <SelectItem value="descartada">Descartadas</SelectItem>
                  <SelectItem value="obsoleta">Obsoletas (o Flit mudou)</SelectItem>
                  <SelectItem value="todos">Todas</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="w-72">
              <label className="mb-1 block text-[12px] font-medium text-muted-foreground">Colaborador</label>
              <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar pelo nome" />
            </div>
            <span className="ml-auto text-sm text-muted-foreground tabular-nums">{visiveis.length} item(ns)</span>
            {podeDecidir && (
              <ModuleButton onClick={confirmarSelecionados} disabled={qtdSelecionados === 0 || processando !== null}>
                <Check className="mr-1 h-4 w-4" />
                {progresso
                  ? `Confirmando ${progresso.feitos} de ${progresso.total}...`
                  : `Confirmar selecionados (${qtdSelecionados})`}
              </ModuleButton>
            )}
          </div>

          {resumoLote && (
            <div
              className={`mb-4 rounded-md border px-4 py-2 text-sm ${
                resumoLote.erros.length > 0 ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-emerald-200 bg-emerald-50 text-emerald-800'
              }`}
            >
              <p className="font-medium">{textoResumoLote(resumoLote)}</p>
              {resumoLote.erros.length > 0 && (
                <>
                  <p className="mt-1">Os itens com erro continuam pendentes e selecionados — confira e tente de novo:</p>
                  <ul className="mt-1 list-disc pl-5">
                    {resumoLote.erros.map((e) => {
                      const item = itens.find((i) => i.id === e.itemId)
                      const nome = item ? colabs.get(item.colaborador_id)?.nome_completo ?? '—' : '—'
                      return (
                        <li key={e.itemId}>
                          {nome}
                          {item ? ` (${formatarData(item.data_inicio)})` : ''}: {e.mensagem}
                        </li>
                      )
                    })}
                  </ul>
                </>
              )}
            </div>
          )}

          {carregando ? (
            <p className="text-sm text-muted-foreground">Carregando...</p>
          ) : visiveis.length === 0 ? (
            <EmptyState icon={<ClipboardList className="h-5 w-5" />} description="Nenhum item nesta situação." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead className="text-[11px] uppercase tracking-wide text-muted-foreground">
                  <tr className="border-b border-border">
                    {podeDecidir && (
                      <th className="w-10 px-3 py-2">
                        <input
                          type="checkbox"
                          aria-label="Selecionar todos os pendentes"
                          className="size-4 accent-primary"
                          checked={todosMarcados}
                          onChange={alternarTodos}
                          disabled={pendentesVisiveis.length === 0 || processando !== null}
                        />
                      </th>
                    )}
                    <th className="px-3 py-2 text-left">Colaborador</th>
                    <th className="px-3 py-2 text-left">Tipo</th>
                    <th className="px-3 py-2 text-left">Período</th>
                    <th className="px-3 py-2 text-right">Dias</th>
                    <th className="px-3 py-2 text-left">Situação</th>
                    <th className="px-3 py-2 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {visiveis.map((i) => (
                    <tr
                      key={i.id}
                      className={`border-b border-border hover:bg-accent/40 ${alteradas.has(i.id) ? 'bg-amber-50' : ''}`}
                    >
                      {podeDecidir && (
                        <td className="px-3 py-2">
                          {i.status === 'pendente' && (
                            <input
                              type="checkbox"
                              aria-label={`Selecionar ${colabs.get(i.colaborador_id)?.nome_completo ?? 'item'}`}
                              className="size-4 accent-primary"
                              checked={selecionados.has(i.id)}
                              onChange={() => alternarSelecao(i.id)}
                              disabled={processando !== null}
                            />
                          )}
                        </td>
                      )}
                      <td className="px-3 py-2">{colabs.get(i.colaborador_id)?.nome_completo ?? '—'}</td>
                      <td className="px-3 py-2">{i.tipo}</td>
                      <td className="px-3 py-2 tabular-nums">
                        {i.data_inicio === i.data_fim ? formatarData(i.data_inicio) : `${formatarData(i.data_inicio)} a ${formatarData(i.data_fim)}`}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{i.dias}</td>
                      <td className="px-3 py-2">
                        <StatusBadge variant={VARIANTE[i.status]}>{ROTULO_STATUS_FILA[i.status]}</StatusBadge>
                        {i.status === 'descartada' && i.motivo_descarte && (
                          <div className="mt-1 text-[11px] text-muted-foreground">Motivo: {i.motivo_descarte}</div>
                        )}
                        {i.status === 'confirmada' && alteradas.has(i.id) && (
                          <div className="mt-1 flex items-start gap-1 text-[12px] font-medium text-amber-800">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                            <span>{TEXTO_CONFIRMADA_MUDOU}</span>
                          </div>
                        )}
                        {i.status === 'obsoleta' && (
                          <div className="mt-1 text-[11px] text-muted-foreground">O Flit não confirma mais este período (mudou o tipo ou os dias).</div>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <div className="flex justify-end gap-2">
                          {i.ocorrencia_id && (
                            <Link to={`/rh/ocorrencias/${i.ocorrencia_id}`} className="text-sm font-medium text-primary hover:underline">
                              Ver ocorrência
                            </Link>
                          )}
                          {podeDecidir && i.status === 'pendente' && (
                            <ModuleButton size="sm" onClick={() => confirmar(i)} disabled={processando !== null}>
                              <Check className="mr-1 h-4 w-4" />
                              {processando === i.id ? 'Confirmando...' : 'Confirmar'}
                            </ModuleButton>
                          )}
                          {podeDecidir && (i.status === 'pendente' || i.status === 'obsoleta') && (
                            <ModuleButton
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setDescartando(i)
                                setMotivo('')
                              }}
                              disabled={processando !== null}
                            >
                              <Trash2 className="mr-1 h-4 w-4" />
                              Descartar
                            </ModuleButton>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </ModuleCard>
      )}

      <ConfirmDialog
        open={!!descartando}
        onOpenChange={(aberto) => {
          if (!aberto) setDescartando(null)
        }}
        icon={<Trash2 className="h-5 w-5" />}
        title="Descartar este item?"
        description="Nenhuma ocorrência será criada. O motivo fica registrado na fila."
        confirmLabel="Descartar"
        destructive
        onConfirm={descartar}
        confirmDisabled={!motivo.trim() || processando !== null}
      >
        <label className="mb-1 block text-[12px] font-medium text-muted-foreground">Motivo (obrigatório)</label>
        <Textarea value={motivo} onChange={(e) => setMotivo(e.target.value)} rows={3} placeholder="Ex.: falta já lançada à mão; erro de marcação no Flit" />
      </ConfirmDialog>
    </RhShell>
  )
}
