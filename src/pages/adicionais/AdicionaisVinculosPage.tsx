import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { formatarData, hojeBrasil, parseDataLocal } from '@/lib/utils'
import { Plus, Trash2, Search, Calendar, Copy, AlertTriangle, Pencil, X, Check } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useAdicionaisContratuais } from '@/hooks/useAdicionaisContratuais'
import { useFiltroPersistente } from '@/hooks/useFiltroPersistente'
import { useColaboradores } from '@/hooks/useColaboradores'
import { DepartamentoAutocomplete } from '@/components/DepartamentoAutocomplete'
import { useAuth } from '@/hooks/useAuth'
import { AdicionaisShell } from './AdicionaisShell'
import { ModuleCard, ModuleButton } from '@/components/layout/ModuleShell'
import { PageHeader } from '@/components/corh/PageHeader'
import { ConfirmDialog } from '@/components/corh/ConfirmDialog'
import { vinculosQueConflitam, diaAnterior } from '@/lib/adicionais/calculoAdicionais'
import { adicionaisEfetivos, temAdicionalNoVinculo } from '@/lib/adicionais/adicionaisDoVinculo'
import { planejarCopiaVinculos, type PreviaCopiaVinculos } from '@/lib/adicionais/copiarVinculos'
import { podeEditarVinculoAdicional } from '@/lib/permissoes'
import type { VinculoAdicional, AdicionalTipo } from '@/types/adicionais'

export function AdicionaisVinculosPage() {
  const { user } = useAuth()
  const perfil = user?.nivel_acesso
  const podeEditar = perfil ? podeEditarVinculoAdicional(perfil) : false

  const {
    contratos,
    vinculos,
    erroVinculos,
    loading,
    copiarVinculosPeriodo,
    listarContratos,
    listarVinculos,
    criarVinculo,
    atualizarVinculo,
    corrigirVinculosExistentes,
    removerVinculo,
  } = useAdicionaisContratuais()
  const { colaboradores, listarResumido: listarColaboradores } = useColaboradores()

  const [colaboradorId, setColaboradorId] = useState('')
  const [contratoId, setContratoId] = useState('')
  const [dataInicio, setDataInicio] = useState('')
  const [dataFim, setDataFim] = useState('')
  const [busca, setBusca] = useFiltroPersistente('adicionais.vinculos.busca', '')
  const [departamentoFiltro, setDepartamentoFiltro] = useFiltroPersistente<string>('adicionais.vinculos.departamento', 'todos')
  const [adicionalFiltro, setAdicionalFiltro] = useFiltroPersistente<string>('adicionais.vinculos.adicional', 'todos')
  const [confirmarExclusao, setConfirmarExclusao] = useState<string | null>(null)
  const [modalCopiar, setModalCopiar] = useState(false)
  const [previaCopia, setPreviaCopia] = useState<PreviaCopiaVinculos | null>(null)
  const [copiando, setCopiando] = useState(false)
  const [editandoVinculo, setEditandoVinculo] = useState<VinculoAdicional | null>(null)
  const [editContratoId, setEditContratoId] = useState('')
  const [editDataInicio, setEditDataInicio] = useState('')
  const [editDataFim, setEditDataFim] = useState('')
  const [editAdicionais, setEditAdicionais] = useState<AdicionalTipo[]>([])
  const [editHerdarContrato, setEditHerdarContrato] = useState(true)
  // Novo vínculo em posto já ocupado: pergunta se encerra o anterior (02/10/2026)
  const [conflitoPosto, setConflitoPosto] = useState<{
    dados: Parameters<typeof criarVinculo>[0]
    ocupantes: VinculoAdicional[]
    encerraveis: VinculoAdicional[]
    vagas: number
    contratoNome: string
  } | null>(null)
  const [encerrarIds, setEncerrarIds] = useState<Set<string>>(new Set())
  const [salvandoNovo, setSalvandoNovo] = useState(false)

  useEffect(() => {
    listarContratos()
    listarVinculos()
    listarColaboradores()
  }, [listarContratos, listarVinculos, listarColaboradores])

  // Corrige automaticamente vínculos criados sem nome/matricula/contrato_nome
  useEffect(() => {
    if (contratos.length > 0 && colaboradores.length > 0 && vinculos.length > 0) {
      const precisaCorrecao = vinculos.some(
        v => !v.colaborador_nome || !v.colaborador_matricula || !v.contrato_nome
      )
      if (precisaCorrecao) {
        corrigirVinculosExistentes(contratos, colaboradores)
      }
    }
  }, [contratos, colaboradores, vinculos, corrigirVinculosExistentes])

  const mapContrato = useMemo(() => {
    const m = new Map<string, string>()
    ;(contratos || []).forEach(c => m.set(c.id, c.nome))
    return m
  }, [contratos])

  const mapColaborador = useMemo(() => {
    const m = new Map<string, { nome: string; matricula: string }>()
    ;(colaboradores || []).forEach(c => m.set(c.id, { nome: c.nome_completo, matricula: c.matricula }))
    return m
  }, [colaboradores])

  const montarVinculoCompleto = useCallback((dados: { contrato_id: string; colaborador_id: string; data_inicio: string; data_fim: string }) => {
    const contrato = contratos.find(c => c.id === dados.contrato_id)
    const colaborador = colaboradores.find(c => c.id === dados.colaborador_id)
    return {
      ...dados,
      contrato_nome: contrato?.nome,
      colaborador_nome: colaborador?.nome_completo,
      colaborador_matricula: colaborador?.matricula,
      adicionais: null,
    }
  }, [contratos, colaboradores])

  const vinculosFiltrados = useMemo(() => {
    if (!Array.isArray(vinculos)) return []
    let lista = vinculos
    if (departamentoFiltro !== 'todos') {
      lista = lista.filter(v => {
        const contrato = contratos.find(c => c.id === v.contrato_id)
        return contrato?.departamento_id === departamentoFiltro
      })
    }
    if (adicionalFiltro !== 'todos') {
      // Filtra pelos adicionais do próprio vínculo (ele pode ter um subconjunto
      // dos adicionais do contrato); vínculo antigo sem lista cai no contrato.
      lista = lista.filter(v =>
        temAdicionalNoVinculo(v, contratos.find(c => c.id === v.contrato_id), adicionalFiltro as AdicionalTipo)
      )
    }
    const termo = busca.trim().toLowerCase()
    if (!termo) return lista
    return lista.filter(v => {
      const col = mapColaborador.get(v.colaborador_id)
      return (
        col?.nome.toLowerCase().includes(termo) ||
        col?.matricula.toLowerCase().includes(termo) ||
        mapContrato.get(v.contrato_id)?.toLowerCase().includes(termo)
      )
    })
  }, [vinculos, busca, mapColaborador, mapContrato, departamentoFiltro, adicionalFiltro, contratos])

  const limparFormularioNovo = () => {
    setColaboradorId('')
    setContratoId('')
    setDataInicio('')
    setDataFim('')
  }

  /** Cria o vínculo; antes, encerra em D−1 os vínculos escolhidos. Nunca finge sucesso. */
  const gravarNovoVinculo = async (dados: Parameters<typeof criarVinculo>[0], encerrar: VinculoAdicional[]) => {
    setSalvandoNovo(true)
    try {
      const fimAnterior = diaAnterior(dados.data_inicio)
      for (const v of encerrar) {
        // atualizarVinculo termina em .select('id') e devolve false se nada foi gravado
        const ok = await atualizarVinculo(v.id, { data_fim: fimAnterior })
        if (!ok) {
          const nome = mapColaborador.get(v.colaborador_id)?.nome || v.colaborador_nome || 'colaborador'
          toast.error(`Não foi possível encerrar o vínculo de ${nome} — o novo vínculo NÃO foi criado. Verifique e tente novamente.`)
          return
        }
      }
      const criado = await criarVinculo(dados)
      if (criado) limparFormularioNovo()
      else if (encerrar.length > 0) {
        toast.warning(`Atenção: o vínculo anterior já foi encerrado em ${formatarData(fimAnterior)}, mas o novo não foi criado.`)
      }
    } finally {
      setSalvandoNovo(false)
    }
  }

  const handleSalvar = async () => {
    if (!colaboradorId || !contratoId || !dataInicio || !dataFim) return
    if (dataFim < dataInicio) {
      toast.error('A data final deve ser igual ou posterior à data inicial')
      return
    }
    const dados = montarVinculoCompleto({
      contrato_id: contratoId,
      colaborador_id: colaboradorId,
      data_inicio: dataInicio,
      data_fim: dataFim,
    })
    // Posto já ocupado em D (vagas do contrato)? Pergunta antes — nunca encerra sozinho.
    const contrato = contratos.find(c => c.id === contratoId)
    const doContrato = (vinculos || []).filter(v => v.contrato_id === contratoId)
    const encerraveis = vinculosQueConflitam(dados, doContrato, contrato?.quantidade_colaboradores)
    if (encerraveis.length > 0) {
      const ocupantes = doContrato.filter(v =>
        v.data_inicio <= dataInicio && (!v.data_fim || v.data_fim >= dataInicio) && v.colaborador_id !== colaboradorId
      )
      setEncerrarIds(new Set(encerraveis.length === 1 ? [encerraveis[0].id] : []))
      setConflitoPosto({
        dados,
        ocupantes,
        encerraveis,
        vagas: contrato?.quantidade_colaboradores || 0,
        contratoNome: contrato?.nome || 'selecionado',
      })
      return
    }
    await gravarNovoVinculo(dados, [])
  }

  const handleCorrigirVinculos = async () => {
    await corrigirVinculosExistentes(contratos, colaboradores)
  }

  const handleExcluir = async (id: string) => {
    await removerVinculo(id)
    setConfirmarExclusao(null)
  }

  const handleAbrirEdicao = (v: VinculoAdicional) => {
    const contrato = contratos.find(c => c.id === v.contrato_id)
    setEditandoVinculo(v)
    setEditContratoId(v.contrato_id)
    setEditDataInicio(v.data_inicio)
    setEditDataFim(v.data_fim)
    setEditAdicionais(v.adicionais ?? Object.entries(adicionaisEfetivos(v, contrato)).filter(([, ativo]) => ativo).map(([tipo]) => tipo as AdicionalTipo))
    setEditHerdarContrato(v.adicionais == null)
  }

  const handleFecharEdicao = () => {
    setEditandoVinculo(null)
    setEditContratoId('')
    setEditDataInicio('')
    setEditDataFim('')
    setEditAdicionais([])
    setEditHerdarContrato(true)
  }

  const handleSalvarEdicao = async () => {
    if (!editandoVinculo || !editContratoId || !editDataInicio || !editDataFim) return
    if (editDataFim < editDataInicio) {
      toast.error('A data final deve ser igual ou posterior à data inicial')
      return
    }
    const contrato = contratos.find(c => c.id === editContratoId)
    const adicionaisAtivos: AdicionalTipo[] = editAdicionais.filter(a =>
      ['insalubridade', 'noturno', 'periculosidade', 'feriado', 'intrajornada'].includes(a)
    )

    const salvo = await atualizarVinculo(editandoVinculo.id, {
      contrato_id: editContratoId,
      contrato_nome: contrato?.nome,
      adicionais: editHerdarContrato ? null : adicionaisAtivos,
      data_inicio: editDataInicio,
      data_fim: editDataFim,
    })
    if (salvo) handleFecharEdicao()
  }

  const toggleAdicionalEdicao = (adicional: AdicionalTipo) => {
    setEditAdicionais(prev =>
      prev.includes(adicional)
        ? prev.filter(a => a !== adicional)
        : [...prev, adicional]
    )
  }

  const abrirModalCopia = () => {
    if (erroVinculos) {
      toast.error(`Não é seguro copiar com a lista incompleta: ${erroVinculos}`)
      return
    }
    const previa = planejarCopiaVinculos(vinculos, parseDataLocal(hojeBrasil()))
    if (previa.itens.length === 0) {
      toast.info('Nenhum vínculo ativo no período anterior para copiar.')
      return
    }
    setPreviaCopia(previa)
    setModalCopiar(true)
  }

  const alternarSelecaoCopia = (origemId: string) => {
    setPreviaCopia(atual => atual ? {
      ...atual,
      itens: atual.itens.map(item => item.origem.id === origemId && item.situacao !== 'ja_existe' && item.situacao !== 'invalido'
        ? { ...item, selecionado: !item.selecionado }
        : item),
    } : atual)
  }

  const handleCopiarPeriodoAnterior = async () => {
    if (!previaCopia) return
    const fonteIds = previaCopia.itens.filter(item => item.selecionado).map(item => item.origem.id)
    if (fonteIds.length === 0) return
    setCopiando(true)
    try {
      const resultado = await copiarVinculosPeriodo(hojeBrasil(), fonteIds)
      if (!resultado) return
      const criados = Number(resultado.criados ?? 0)
      const ignorados = Number(resultado.ignorados ?? 0)
      toast.success(`${criados} vínculo(s) copiado(s) para o período atual.${ignorados > 0 ? ` ${ignorados} já existente(s) ignorado(s).` : ''}`)
      setModalCopiar(false)
      setPreviaCopia(null)
    } finally {
      setCopiando(false)
    }
  }

  const colaboradoresOptions = useMemo(() => {
    if (!Array.isArray(colaboradores)) return []
    return colaboradores
      .slice()
      .sort((a, b) => a.nome_completo.localeCompare(b.nome_completo))
  }, [colaboradores])

  return (
    <AdicionaisShell>
      <PageHeader backTo="/adicionais/contratos" title="Vínculos" description="Relacione colaboradores aos contratos e períodos de atuação">
        {podeEditar && (
          <>
            <ModuleButton variant="outline" onClick={handleCorrigirVinculos}>
              Corrigir vínculos
            </ModuleButton>
            <ModuleButton variant="outline" onClick={abrirModalCopia} disabled={loading}>
              <Copy className="w-4 h-4 mr-2" />
              Copiar do período anterior
            </ModuleButton>
          </>
        )}
      </PageHeader>

      {podeEditar && (
      <ModuleCard title="Novo vínculo">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
          <div className="space-y-2">
            <Label style={{ color: '#1F2937' }}>Colaborador</Label>
            <Select value={colaboradorId} onValueChange={setColaboradorId}>
              <SelectTrigger className="rounded-lg">
                <SelectValue placeholder="Selecione..." />
              </SelectTrigger>
              <SelectContent>
                {colaboradoresOptions.map(c => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.nome_completo} ({c.matricula})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label style={{ color: '#1F2937' }}>Contrato</Label>
            <Select value={contratoId} onValueChange={setContratoId}>
              <SelectTrigger className="rounded-lg">
                <SelectValue placeholder="Selecione..." />
              </SelectTrigger>
              <SelectContent>
                {contratos.map(c => (
                  <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label style={{ color: '#1F2937' }}>Início</Label>
            <Input type="date" value={dataInicio} onChange={e => setDataInicio(e.target.value)} className="rounded-lg" />
          </div>
          <div className="space-y-2">
            <Label style={{ color: '#1F2937' }}>Fim</Label>
            <Input type="date" value={dataFim} onChange={e => setDataFim(e.target.value)} className="rounded-lg" />
          </div>
        </div>
        <ModuleButton
          onClick={handleSalvar}
          disabled={!colaboradorId || !contratoId || !dataInicio || !dataFim || loading || salvandoNovo || colaboradores.length === 0 || contratos.length === 0}
        >
          <Plus className="w-4 h-4 mr-2" />
          Adicionar vínculo
        </ModuleButton>
      </ModuleCard>
      )}

      <ModuleCard title="Vínculos cadastrados">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
          <div>
            <Label style={{ color: '#1F2937' }}>Departamento</Label>
            <DepartamentoAutocomplete
              value={departamentoFiltro}
              onChange={setDepartamentoFiltro}
              mode="id"
              placeholder="Buscar departamento..."
            />
          </div>
          <div>
            <Label style={{ color: '#1F2937' }}>Adicional</Label>
            <Select value={adicionalFiltro} onValueChange={setAdicionalFiltro}>
              <SelectTrigger className="rounded-lg">
                <SelectValue placeholder="Todos" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todos</SelectItem>
                <SelectItem value="noturno">Noturno</SelectItem>
                <SelectItem value="periculosidade">Periculosidade</SelectItem>
                <SelectItem value="insalubridade">Insalubridade</SelectItem>
                <SelectItem value="intrajornada">Intrajornada</SelectItem>
                <SelectItem value="feriado">Feriado</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="relative">
            <Label style={{ color: '#1F2937' }}>Buscar</Label>
            <Search className="absolute left-3 top-[calc(50%+10px)] -translate-y-1/2 w-4 h-4" style={{ color: '#94A3B8' }} />
            <Input
              placeholder="Buscar por colaborador, matrícula ou contrato..."
              value={busca}
              onChange={e => setBusca(e.target.value)}
              className="pl-10 rounded-lg"
            />
          </div>
        </div>

        {vinculosFiltrados.length === 0 ? (
          <p className="text-center py-8" style={{ color: '#94A3B8' }}>Nenhum vínculo cadastrado.</p>
        ) : (
          <div className="border rounded-xl overflow-hidden" style={{ borderColor: '#F1F5F9' }}>
            <Table>
              <TableHeader style={{ backgroundColor: '#F8FAFC' }}>
                <TableRow>
                  <TableHead style={{ color: '#1F2937' }}>Colaborador</TableHead>
                  <TableHead style={{ color: '#1F2937' }}>Contrato</TableHead>
                  <TableHead style={{ color: '#1F2937' }}>Período</TableHead>
                  <TableHead className="w-20"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {vinculosFiltrados.map(v => {
                  const col = mapColaborador.get(v.colaborador_id)
                  return (
                    <TableRow key={v.id} className="hover:bg-slate-50">
                      <TableCell style={{ color: '#1F2937' }}>
                        <div className="font-medium">{col?.nome || '—'}</div>
                        <div className="text-xs" style={{ color: '#94A3B8' }}>{col?.matricula}</div>
                      </TableCell>
                      <TableCell style={{ color: '#64748B' }}>{mapContrato.get(v.contrato_id) || '—'}</TableCell>
                      <TableCell style={{ color: '#64748B' }}>
                        <div className="flex items-center gap-1">
                          <Calendar className="w-3.5 h-3.5" />
                          {v.data_inicio} até {v.data_fim}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1">
                          <button
                            className="p-1.5 rounded-md hover:bg-slate-100"
                            style={{ color: '#1F2937' }}
                            onClick={() => handleAbrirEdicao(v)}
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            className="p-1.5 rounded-md hover:bg-red-50 text-red-600"
                            onClick={() => setConfirmarExclusao(v.id)}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </ModuleCard>

      <Dialog open={!!editandoVinculo} onOpenChange={() => handleFecharEdicao()}>
        <DialogContent className="sm:max-w-md rounded-xl bg-white text-slate-900 border-slate-200">
          <DialogHeader>
            <DialogTitle className="text-base" style={{ color: '#1F2937' }}>Editar vínculo</DialogTitle>
            <DialogDescription className="text-xs" style={{ color: '#94A3B8' }}>
              {editandoVinculo && (
                <>
                  Colaborador: <strong>{mapColaborador.get(editandoVinculo.colaborador_id)?.nome || editandoVinculo.colaborador_nome || '—'}</strong>
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label style={{ color: '#1F2937' }}>Contrato</Label>
              <Select value={editContratoId} onValueChange={setEditContratoId}>
                <SelectTrigger className="rounded-lg">
                  <SelectValue placeholder="Selecione..." />
                </SelectTrigger>
                <SelectContent>
                  {contratos.map(c => (
                    <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label style={{ color: '#1F2937' }}>Adicionais deste vínculo</Label>
              <label className="flex items-center gap-2 text-sm cursor-pointer" style={{ color: '#1F2937' }}>
                <input
                  type="checkbox"
                  checked={editHerdarContrato}
                  onChange={e => setEditHerdarContrato(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300"
                />
                Herdar os adicionais do contrato
              </label>
              {!editHerdarContrato && (
              <div className="flex flex-wrap gap-3">
                {(['insalubridade', 'noturno', 'periculosidade', 'feriado', 'intrajornada'] satisfies AdicionalTipo[]).map(a => (
                  <label key={a} className="flex items-center gap-2 text-sm cursor-pointer" style={{ color: '#1F2937' }}>
                    <input
                      type="checkbox"
                      checked={editAdicionais.includes(a)}
                      onChange={() => toggleAdicionalEdicao(a)}
                      className="w-4 h-4 rounded border-slate-300"
                    />
                    {a === 'insalubridade' && 'Insalubridade'}
                    {a === 'noturno' && 'Noturno'}
                    {a === 'periculosidade' && 'Periculosidade'}
                    {a === 'feriado' && 'Feriado'}
                    {a === 'intrajornada' && 'Intradiurna'}
                  </label>
                ))}
              </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label style={{ color: '#1F2937' }}>Início</Label>
                <Input type="date" value={editDataInicio} onChange={e => setEditDataInicio(e.target.value)} className="rounded-lg" />
              </div>
              <div className="space-y-2">
                <Label style={{ color: '#1F2937' }}>Fim</Label>
                <Input type="date" value={editDataFim} onChange={e => setEditDataFim(e.target.value)} className="rounded-lg" />
              </div>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <ModuleButton variant="outline" size="sm" onClick={handleFecharEdicao}>
              <X className="w-4 h-4 mr-2" />
              Cancelar
            </ModuleButton>
            {podeEditar && (
              <ModuleButton size="sm" onClick={handleSalvarEdicao} disabled={!editContratoId || !editDataInicio || !editDataFim}>
                <Check className="w-4 h-4 mr-2" />
                Salvar
              </ModuleButton>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!confirmarExclusao} onOpenChange={() => setConfirmarExclusao(null)}>
        <DialogContent className="sm:max-w-sm rounded-xl">
          <DialogHeader>
            <DialogTitle className="text-base" style={{ color: '#1F2937' }}>Excluir vínculo?</DialogTitle>
            <DialogDescription className="text-xs" style={{ color: '#94A3B8' }}>
              O histórico de calendário deste vínculo também será removido.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <ModuleButton variant="outline" size="sm" onClick={() => setConfirmarExclusao(null)}>
              Cancelar
            </ModuleButton>
            <ModuleButton variant="danger" size="sm" onClick={() => confirmarExclusao && handleExcluir(confirmarExclusao)}>
              Excluir
            </ModuleButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={modalCopiar} onOpenChange={aberto => { if (!copiando) { setModalCopiar(aberto); if (!aberto) setPreviaCopia(null) } }}>
        <DialogContent className="sm:max-w-2xl rounded-xl">
          <DialogHeader>
            <DialogTitle className="text-base" style={{ color: '#1F2937' }}>Copiar do período anterior</DialogTitle>
            <DialogDescription className="text-xs" style={{ color: '#94A3B8' }}>
              {previaCopia && `${formatarData(previaCopia.periodoAnterior.inicio)} a ${formatarData(previaCopia.periodoAnterior.fim)} → ${formatarData(previaCopia.periodoAtual.inicio)} a ${formatarData(previaCopia.periodoAtual.fim)}. Revise antes de gravar.`}
            </DialogDescription>
          </DialogHeader>
          {previaCopia && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2 text-center text-xs">
                <div className="rounded-lg bg-emerald-50 p-2 text-emerald-800"><strong>{previaCopia.itens.filter(i => i.situacao === 'novo').length}</strong> novo(s)</div>
                <div className="rounded-lg bg-slate-50 p-2 text-slate-700"><strong>{previaCopia.itens.filter(i => i.situacao === 'ja_existe').length}</strong> já existente(s)</div>
                <div className="rounded-lg bg-amber-50 p-2 text-amber-800"><strong>{previaCopia.itens.filter(i => i.situacao === 'sobreposto').length}</strong> sobreposto(s)</div>
              </div>
              <p className="text-xs" style={{ color: '#64748B' }}>
                Vínculos repetidos de colaborador e contrato são preservados. Sobreposições ficam desmarcadas por padrão e só entram se você optar.
              </p>
              <div className="max-h-80 space-y-2 overflow-y-auto rounded-lg border p-2">
                {previaCopia.itens.filter(item => item.situacao === 'novo' || item.situacao === 'sobreposto').map(item => (
                  <label key={item.origem.id} className={`flex items-start gap-3 rounded-lg border p-2 text-sm ${item.situacao === 'sobreposto' ? 'border-amber-200 bg-amber-50' : 'border-slate-200'}`}>
                    <input
                      type="checkbox"
                      checked={item.selecionado}
                      onChange={() => alternarSelecaoCopia(item.origem.id)}
                      disabled={copiando}
                      className="mt-1 h-4 w-4 rounded border-slate-300"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium" style={{ color: '#1F2937' }}>
                        {mapColaborador.get(item.origem.colaborador_id)?.nome || item.origem.colaborador_nome || '—'} · {mapContrato.get(item.origem.contrato_id) || item.origem.contrato_nome || '—'}
                      </span>
                      <span className="block text-xs tabular-nums" style={{ color: '#64748B' }}>
                        {formatarData(item.data_inicio)} a {formatarData(item.data_fim)}
                        {item.situacao === 'sobreposto' && ' · sobrepõe um vínculo com datas diferentes'}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </div>
          )}
          <DialogFooter className="gap-2">
            <ModuleButton variant="outline" size="sm" onClick={() => { setModalCopiar(false); setPreviaCopia(null) }} disabled={copiando}>
              Cancelar
            </ModuleButton>
            <ModuleButton size="sm" onClick={handleCopiarPeriodoAnterior} disabled={copiando || !previaCopia?.itens.some(item => item.selecionado)}>
              {copiando ? 'Copiando...' : `Copiar ${previaCopia?.itens.filter(item => item.selecionado).length ?? 0} vínculo(s)`}
            </ModuleButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* Novo vínculo em posto já ocupado (decisão da gestão, 02/10/2026):
          pergunta se encerra o vínculo anterior em D−1 — nunca encerra sozinho */}
      <ConfirmDialog
        open={!!conflitoPosto}
        onOpenChange={aberto => { if (!aberto) setConflitoPosto(null) }}
        icon={<AlertTriangle className="w-6 h-6 text-amber-600" />}
        iconClassName="bg-amber-50"
        title="Posto já ocupado"
        description={conflitoPosto ? (() => {
          const nomeDe = (v: VinculoAdicional) => mapColaborador.get(v.colaborador_id)?.nome || v.colaborador_nome || '—'
          const vagasTxt = conflitoPosto.vagas > 0
            ? `tem ${conflitoPosto.vagas} vaga${conflitoPosto.vagas === 1 ? '' : 's'} e já está ocupado`
            : 'já está ocupado'
          const D = formatarData(conflitoPosto.dados.data_inicio)
          const fim = formatarData(diaAnterior(conflitoPosto.dados.data_inicio))
          const ocupantes = conflitoPosto.ocupantes.map(nomeDe).join(', ')
          return conflitoPosto.encerraveis.length === 1
            ? `O posto ${conflitoPosto.contratoNome} ${vagasTxt} por ${ocupantes} em ${D}. Deseja encerrar o vínculo de ${nomeDe(conflitoPosto.encerraveis[0])} em ${fim}?`
            : `O posto ${conflitoPosto.contratoNome} ${vagasTxt} por ${ocupantes} em ${D}. Escolha qual(is) vínculo(s) encerrar em ${fim}:`
        })() : ''}
        confirmLabel="Encerrar e salvar"
        confirmDisabled={encerrarIds.size === 0 || salvandoNovo}
        onConfirm={() => {
          if (!conflitoPosto) return
          const encerrar = conflitoPosto.encerraveis.filter(v => encerrarIds.has(v.id))
          const dados = conflitoPosto.dados
          setConflitoPosto(null)
          void gravarNovoVinculo(dados, encerrar)
        }}
        secondaryLabel="Salvar sem encerrar"
        onSecondary={() => {
          if (!conflitoPosto) return
          const dados = conflitoPosto.dados
          setConflitoPosto(null)
          void gravarNovoVinculo(dados, [])
        }}
      >
        {conflitoPosto && conflitoPosto.encerraveis.length > 1 && (
          <div className="space-y-2 px-1">
            {conflitoPosto.encerraveis.map(v => (
              <label key={v.id} className="flex items-center gap-2 text-sm cursor-pointer" style={{ color: '#1F2937' }}>
                <input
                  type="checkbox"
                  checked={encerrarIds.has(v.id)}
                  onChange={e => setEncerrarIds(prev => {
                    const novo = new Set(prev)
                    if (e.target.checked) novo.add(v.id)
                    else novo.delete(v.id)
                    return novo
                  })}
                />
                <span>
                  {mapColaborador.get(v.colaborador_id)?.nome || v.colaborador_nome || '—'}
                  <span className="ml-1 text-xs tabular-nums" style={{ color: '#64748B' }}>
                    ({formatarData(v.data_inicio)} até {v.data_fim ? formatarData(v.data_fim) : 'em aberto'})
                  </span>
                </span>
              </label>
            ))}
          </div>
        )}
      </ConfirmDialog>
    </AdicionaisShell>
  )
}
