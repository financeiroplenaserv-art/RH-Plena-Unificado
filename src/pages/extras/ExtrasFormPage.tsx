import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { MessageCircle, Save, X } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { toast } from 'sonner'
import { useExtras } from '@/hooks/useExtras'
import { useAuth } from '@/hooks/useAuth'
import { useColaboradores } from '@/hooks/useColaboradores'
import { useDepartamentos } from '@/hooks/useDepartamentos'
import { AutocompleteColaborador } from '@/components/AutocompleteColaborador'
import { ExtrasShell } from './ExtrasShell'
import { ModuleCard, ModuleButton } from '@/components/layout/ModuleShell'
import { PageHeader } from '@/components/corh/PageHeader'
import { nomeDepartamento, mascaraMoeda, mascaraMoedaInput, parseMoeda, formatarData, valorNaLista, hojeBrasil } from '@/lib/utils'
import type { Colaborador } from '@/types/database'
import type { Extra, TurnoExtra, CategoriaOcorrencia, MotivoExtra, ComunicacaoTipo, StatusExtra } from '@/types/extras'
import { SUBSTITUTO_SEM_NOME } from '@/types/extras'
import { AvisoClienteDialog } from '@/components/extras/AvisoClienteDialog'
import {
  deveOferecerCorrecao,
  extraParaAviso,
  ofereceAvisoCliente,
  type ExtraAviso,
  type ExtraParaAviso,
  type RegistroComunicacao,
} from '@/lib/extras/avisoCliente'

const TURNOS: TurnoExtra[] = ['Dia', 'Manhã', 'Tarde', 'Noite', 'Noite anterior']
const CATEGORIAS: CategoriaOcorrencia[] = ['Limpeza', 'Portaria', 'Operacional', 'Zelador', 'Jardinagem', 'Medidas disciplinares', 'Outros']
const MOTIVOS: MotivoExtra[] = ['Afastamento INSS', 'Atestado', 'Cobertura férias extra faturadas', 'Extra faturado', 'Falta sem justificativa', 'Folga', 'Férias', 'Limpeza interna', 'Movimentação Operacional', 'Outros', 'Pedido de demissão', 'Reforço estratégico', 'Reforço faturado', 'Suspensão', 'Treinamento']
const COMUNICACOES: ComunicacaoTipo[] = ['WhatsApp', 'Email', 'Não se aplica']
const STATUS: StatusExtra[] = ['Pendente', 'Pago', 'Cancelado']

// No formulário, categoria/motivo usam '' como "não selecionado";
// a validação no submit garante valor válido antes de montar o payload.
type ExtraForm = Omit<Extra, 'id' | 'created_at' | 'updated_at' | 'categoria' | 'motivo'> & {
  categoria: CategoriaOcorrencia | ''
  motivo: MotivoExtra | ''
}

const extraVazio = (): ExtraForm => ({
  data_ocorrencia: hojeBrasil(),
  turno: 'Dia',
  categoria: '',
  posto: '',
  departamento_id: null,
  departamento_nome: null,
  colaborador_ausente_id: null,
  colaborador_ausente_nome: null,
  substituto_id: null,
  substituto_nome: null,
  motivo: '',
  extra_faturado: false,
  gera_extra: true,
  reforco_contratual: false,
  valor: 0,
  categoria_valor_id: null,
  categoria_valor_nome: null,
  comunicacao_tipo: 'Não se aplica',
  comunicacao_data: null,
  comunicacao_hora: null,
  comunicacao_detalhes: null,
  observacoes: null,
  status: 'Pendente',
  usuario_id: null,
  empresa_id: null,
})

export function ExtrasFormPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { categorias, loading, listar, listarCategorias, buscarPorId, criar, atualizar, verificarDuplicado } = useExtras()
  const { listarResumido: listarColaboradores } = useColaboradores()
  const { departamentos, listar: listarDepartamentos } = useDepartamentos()

  const departamentosUnicos = useMemo(() => {
    const vistos = new Set<string>()
    return departamentos
      .filter(d => d.status === 'Ativo' && d.nome_curto && d.nome_curto.trim() !== '')
      .sort((a, b) => a.nome_curto.localeCompare(b.nome_curto))
      .filter(d => {
        const chave = d.nome_curto.toLowerCase().trim()
        if (vistos.has(chave)) return false
        vistos.add(chave)
        return true
      })
  }, [departamentos])

  const [form, setForm] = useState<ExtraForm>(extraVazio())
  const [ausenteNaoAplica, setAusenteNaoAplica] = useState(false)
  const [substitutoSemNome, setSubstitutoSemNome] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [valorInput, setValorInput] = useState(mascaraMoedaInput(String(form.valor)))
  // Aviso ao cliente no WhatsApp (12/12/2026). `voltarAoFechar`: aberto logo
  // depois de salvar — ao fechar, segue para a lista como antes.
  const [aviso, setAviso] = useState<{ extra: ExtraAviso; correcao: boolean; voltarAoFechar: boolean } | null>(null)
  // Como o lançamento estava gravado ao abrir a edição: detecta a troca de
  // substituto depois de um aviso já registrado (oferece a correção).
  const [original, setOriginal] = useState<ExtraParaAviso | null>(null)

  useEffect(() => {
    listar()
    listarCategorias()
    listarColaboradores()
    listarDepartamentos()
  }, [listar, listarCategorias, listarColaboradores, listarDepartamentos])

  useEffect(() => {
    setValorInput(mascaraMoeda(form.valor))
  }, [form.valor])

  useEffect(() => {
    if (id) {
      const carregar = async () => {
        const extra = await buscarPorId(id)
        if (extra) {
          setForm({
            data_ocorrencia: extra.data_ocorrencia,
            turno: extra.turno,
            categoria: extra.categoria,
            posto: extra.posto,
            departamento_id: extra.departamento_id,
            departamento_nome: extra.departamento_nome,
            colaborador_ausente_id: extra.colaborador_ausente_id,
            colaborador_ausente_nome: extra.colaborador_ausente_nome,
            substituto_id: extra.substituto_id,
            substituto_nome: extra.substituto_nome,
            motivo: extra.motivo,
            extra_faturado: extra.extra_faturado,
            gera_extra: extra.gera_extra ?? true,
            reforco_contratual: extra.reforco_contratual ?? false,
            valor: extra.valor,
            categoria_valor_id: extra.categoria_valor_id,
            categoria_valor_nome: extra.categoria_valor_nome,
            comunicacao_tipo: extra.comunicacao_tipo,
            comunicacao_data: extra.comunicacao_data,
            comunicacao_hora: extra.comunicacao_hora,
            comunicacao_detalhes: extra.comunicacao_detalhes,
            observacoes: extra.observacoes,
            status: extra.status,
            usuario_id: extra.usuario_id,
            empresa_id: extra.empresa_id,
          })
          setOriginal({
            colaborador_ausente_id: extra.colaborador_ausente_id,
            colaborador_ausente_nome: extra.colaborador_ausente_nome,
            substituto_id: extra.substituto_id,
            substituto_nome: extra.substituto_nome,
            comunicacao_tipo: extra.comunicacao_tipo,
          })
          setAusenteNaoAplica(!extra.colaborador_ausente_id)
          setSubstitutoSemNome(!extra.substituto_id && extra.substituto_nome === SUBSTITUTO_SEM_NOME)
        }
      }
      carregar()
    }
  }, [id, buscarPorId])

  const setField = <K extends keyof typeof form>(field: K, value: (typeof form)[K]) => {
    setForm(prev => ({ ...prev, [field]: value }))
  }

  const handleCategoriaValorChange = (categoriaId: string) => {
    const cat = categorias.find(c => c.id === categoriaId)
    setForm(prev => ({
      ...prev,
      categoria_valor_id: categoriaId,
      categoria_valor_nome: cat?.nome || null,
      // Com "Não gera extra" o valor fica 0 (sem pagamento) — a categoria
      // serve só para classificar, sem puxar o preço padrão para a tela.
      valor: prev.gera_extra ? (cat?.valor_padrao ?? prev.valor) : 0,
    }))
  }

  // "Gera extra = Não" (06/08/2026): o registro NÃO gera pagamento ao
  // colaborador — zera e TRAVA o valor (o submit também força valor 0, como
  // garantia). Não mexe na categoria (livre para classificar a falta) nem no
  // "Extra faturado": faturado é a COBRANÇA DO CLIENTE, independente do
  // pagamento — um faltista que já está na folha pode não receber pelo
  // serviço e mesmo assim ser faturado ao cliente. Com "Sim", R$ 0,00 é
  // permitido.
  const handleGeraExtra = (gera: boolean) => {
    setForm(prev => (gera ? { ...prev, gera_extra: true } : { ...prev, gera_extra: false, valor: 0 }))
  }

  const handleAusenteChange = (colaborador: Colaborador | null) => {
    setForm(prev => ({
      ...prev,
      colaborador_ausente_id: colaborador?.id ? colaborador.id : null,
      colaborador_ausente_nome: colaborador?.nome_completo || null,
    }))
    setAusenteNaoAplica(!colaborador)
  }

  const handleSubstitutoChange = (colaborador: Colaborador | null) => {
    setForm(prev => ({
      ...prev,
      substituto_id: colaborador?.id || null,
      substituto_nome: colaborador?.nome_completo || null,
    }))
    if (colaborador) setSubstitutoSemNome(false)
  }

  // "SEM NOME": falta registrada sem ninguém cobrindo — fica anotado nos
  // relatórios em vez de o campo sair em branco (parecendo esquecimento).
  const handleToggleSubstitutoSemNome = (checked: boolean) => {
    setSubstitutoSemNome(checked)
    if (checked) {
      setForm(prev => ({
        ...prev,
        substituto_id: null,
        substituto_nome: null,
      }))
    }
  }

  const handleToggleAusenteNaoAplica = (checked: boolean) => {
    setAusenteNaoAplica(checked)
    if (checked) {
      setForm(prev => ({
        ...prev,
        colaborador_ausente_id: null,
        colaborador_ausente_nome: null,
      }))
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.departamento_id) {
      toast.error('Selecione o departamento')
      return
    }
    if (!form.categoria) {
      toast.error('Selecione a categoria')
      return
    }
    if (!form.motivo) {
      toast.error('Selecione o motivo')
      return
    }
    // R$ 0,00 é permitido (decisão 06/08/2026) — ex.: falta sem pagamento
    // lançada com "Gera extra = Não" e "Valor acordado".
    if (form.valor == null || form.valor < 0) {
      toast.error('Informe um valor igual ou maior que zero')
      return
    }
    setSalvando(true)
    // categoria/motivo já foram validados acima (guards com early return),
    // então aqui o tipo já está estreitado para o union sem ''.
    const payload = { ...form, categoria: form.categoria, motivo: form.motivo }
    if (ausenteNaoAplica) {
      payload.colaborador_ausente_id = null
      payload.colaborador_ausente_nome = null
    }
    if (substitutoSemNome) {
      payload.substituto_id = null
      payload.substituto_nome = SUBSTITUTO_SEM_NOME
    }
    // "Não gera extra" grava sempre valor 0 (não há pagamento ao colaborador)
    // — evita registro sem pagamento exibindo valor na listagem (06/08/2026).
    // O "extra_faturado" NÃO é tocado: é cobrança do cliente, independente.
    if (!payload.gera_extra) {
      payload.valor = 0
    }

    if (!id) {
      // Regra (28/07/2026): "Gera extra = Sim" + ausente "Não se aplica" permite
      // vários lançamentos no mesmo cliente/data — equipe extra trabalhando sem
      // substituir ninguém (ex.: 3 colaboradores no mesmo serviço extra).
      const permiteDuplicidade = form.gera_extra && ausenteNaoAplica
      if (!permiteDuplicidade) {
        const duplicado = await verificarDuplicado(
          payload.data_ocorrencia,
          payload.departamento_id,
          payload.colaborador_ausente_id,
          payload.colaborador_ausente_nome
        )
        if (duplicado) {
          setSalvando(false)
          toast.error(
            `Já existe um extra lançado para ${payload.colaborador_ausente_nome || 'este colaborador'} no departamento ${payload.departamento_nome || ''} em ${formatarData(payload.data_ocorrencia)}. Verifique os lançamentos.`,
            { duration: 6000 }
          )
          return
        }
      }
    }

    if (!id) {
      const criado = await criar(payload)
      setSalvando(false)
      if (!criado) return
      if (ofereceAvisoCliente(criado)) {
        setAviso({ extra: extraParaAviso(criado.id, criado), correcao: false, voltarAoFechar: true })
        return
      }
      navigate('/extras/lancamentos')
      return
    }

    const sucesso = await atualizar(id, payload)
    setSalvando(false)
    if (!sucesso) return
    if (original && deveOferecerCorrecao(original, payload)) {
      setAviso({ extra: extraParaAviso(id, payload), correcao: true, voltarAoFechar: true })
      return
    }
    navigate('/extras/lancamentos')
  }

  // Reenvio pela edição: usa o que está na tela (substituto "SEM NOME" incluído).
  const formComoAviso = (): ExtraAviso | null => {
    if (!id || ausenteNaoAplica) return null
    const dados = {
      ...form,
      categoria: form.categoria || null,
      motivo: form.motivo || null,
      substituto_id: substitutoSemNome ? null : form.substituto_id,
      substituto_nome: substitutoSemNome ? SUBSTITUTO_SEM_NOME : form.substituto_nome,
    }
    return ofereceAvisoCliente(dados) ? extraParaAviso(id, dados) : null
  }
  const avisoReenvio = formComoAviso()

  // Registro gravado pelo dialog: espelha na tela para o "Atualizar" não
  // sobrescrever com os valores antigos, e passa a valer como "já avisado"
  // com o substituto atual (não oferece correção do que acabou de ser enviado).
  const aoRegistrarComunicacao = (registro: RegistroComunicacao) => {
    setForm(prev => ({ ...prev, ...registro }))
    if (aviso) {
      setOriginal(prev => ({
        ...(prev ?? {}),
        substituto_id: aviso.extra.substituto_id,
        substituto_nome: aviso.extra.substituto_nome,
        comunicacao_tipo: registro.comunicacao_tipo,
      }))
    }
  }

  const fecharAviso = (aberto: boolean) => {
    if (aberto) return
    const voltar = aviso?.voltarAoFechar
    setAviso(null)
    if (voltar) navigate('/extras/lancamentos')
  }

  return (
    <ExtrasShell>
      <PageHeader backTo="/extras/lancamentos" title={id ? 'Editar extra' : 'Novo extra'} description="Registre a ocorrência, substituição e valores" />

      <form onSubmit={handleSubmit}>
        <ModuleCard>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mb-4">
            <div className="space-y-2 md:col-span-2 lg:col-span-3">
              <Label>Gera extra para pagamento?</Label>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleGeraExtra(true)}
                  className={`rounded-lg border px-4 py-2 text-sm font-medium transition-colors ${
                    form.gera_extra
                      ? 'border-[#3B82F6] bg-blue-50 text-[#1E40AF]'
                      : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300'
                  }`}
                >
                  Sim
                </button>
                <button
                  type="button"
                  onClick={() => handleGeraExtra(false)}
                  className={`rounded-lg border px-4 py-2 text-sm font-medium transition-colors ${
                    !form.gera_extra
                      ? 'border-[#3B82F6] bg-blue-50 text-[#1E40AF]'
                      : 'border-slate-200 bg-white text-slate-500 hover:border-slate-300'
                  }`}
                >
                  Não
                </button>
              </div>
              {!form.gera_extra && (
                <p className="text-xs text-slate-500">
                  Não gera pagamento: aparece no relatório diário de WhatsApp, mas não entra no balanço nem nos recibos.
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label>Data da ocorrência</Label>
              <Input
                type="date"
                value={form.data_ocorrencia}
                onChange={e => setField('data_ocorrencia', e.target.value)}
                className="rounded-lg"
                required
              />
            </div>

            <div className="space-y-2">
              <Label>Turno</Label>
              <Select value={form.turno} onValueChange={v => { if (valorNaLista(TURNOS, v)) setField('turno', v) }}>
                <SelectTrigger className="rounded-lg">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TURNOS.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Categoria</Label>
              <Select value={form.categoria || 'null'} onValueChange={v => { if (v === 'null') setField('categoria', ''); else if (valorNaLista(CATEGORIAS, v)) setField('categoria', v) }}>
                <SelectTrigger className="rounded-lg">
                  <SelectValue placeholder="Selecione..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="null">Selecione...</SelectItem>
                  {CATEGORIAS.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Departamento</Label>
              <Select
                value={form.departamento_id || 'null'}
                onValueChange={v => {
                  const dept = departamentosUnicos.find(d => d.id === v)
                  setForm(prev => ({
                    ...prev,
                    departamento_id: v === 'null' ? null : v,
                    departamento_nome: dept ? nomeDepartamento(dept) : null,
                    posto: dept ? (dept.nome_curto || dept.nome) : '',
                    colaborador_ausente_id: null,
                    colaborador_ausente_nome: null,
                    substituto_id: null,
                    substituto_nome: null,
                  }))
                  setAusenteNaoAplica(false)
                  setSubstitutoSemNome(false)
                }}
              >
                <SelectTrigger className="rounded-lg">
                  <SelectValue placeholder="Selecione..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="null">Selecione...</SelectItem>
                  {/* Garante o departamento atual do extra como opção, mesmo que
                      ele não esteja na lista (carga assíncrona, inativado ou
                      filtrado). Sem isso, ao editar (ex.: trocar só o motivo) o
                      select caía em "Selecione..." e a validação barrou o save. */}
                  {form.departamento_id && !departamentosUnicos.some(d => d.id === form.departamento_id) && (
                    <SelectItem value={form.departamento_id}>
                      {form.departamento_nome || 'Departamento atual'}
                    </SelectItem>
                  )}
                  {departamentosUnicos.map(d => (
                    <SelectItem key={d.id} value={d.id}>{d.nome_curto || d.nome}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2 md:col-span-2">
              <div className="flex items-center justify-between">
                <Label>Colaborador ausente</Label>
                <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={ausenteNaoAplica}
                    onChange={e => handleToggleAusenteNaoAplica(e.target.checked)}
                    className="rounded border-input"
                  />
                  Não tem colaborador ausente
                </label>
              </div>
              {!ausenteNaoAplica ? (
                <AutocompleteColaborador
                  value={form.colaborador_ausente_id || undefined}
                  onChange={handleAusenteChange}
                  placeholder="Buscar colaborador ausente..."
                  departamentoId={form.departamento_id}
                  permitirNovo
                />
              ) : (
                <div className="rounded-lg border border-dashed border-border p-3 text-sm text-muted-foreground">
                  Não tem colaborador ausente
                </div>
              )}
            </div>

            <div className="space-y-2 md:col-span-2">
              <div className="flex items-center justify-between">
                <Label>Substituto</Label>
                <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={substitutoSemNome}
                    onChange={e => handleToggleSubstitutoSemNome(e.target.checked)}
                    className="rounded border-input"
                  />
                  Não tem colaborador substituto
                </label>
              </div>
              {!substitutoSemNome ? (
                <AutocompleteColaborador
                  value={form.substituto_id || undefined}
                  onChange={handleSubstitutoChange}
                  placeholder="Buscar substituto..."
                />
              ) : (
                <div className="rounded-lg border border-dashed border-border p-3 text-sm text-muted-foreground">
                  SEM NOME — ninguém substituiu
                </div>
              )}
            </div>

            <div className="space-y-2">
              <Label>Motivo</Label>
              <Select value={form.motivo || 'null'} onValueChange={v => { if (v === 'null') setField('motivo', ''); else if (valorNaLista(MOTIVOS, v)) setField('motivo', v) }}>
                <SelectTrigger className="rounded-lg">
                  <SelectValue placeholder="Selecione..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="null">Selecione...</SelectItem>
                  {MOTIVOS.map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Categoria de valor</Label>
              <Select
                value={form.categoria_valor_id || 'acordado'}
                onValueChange={handleCategoriaValorChange}
              >
                <SelectTrigger className="rounded-lg">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="acordado">Valor acordado</SelectItem>
                  {categorias.map(c => <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Valor (R$)</Label>
              <Input
                type="text"
                inputMode="decimal"
                value={valorInput}
                disabled={!form.gera_extra}
                onChange={e => {
                  const formatado = mascaraMoedaInput(e.target.value)
                  setValorInput(formatado)
                  setField('valor', parseMoeda(formatado))
                }}
                onBlur={() => setValorInput(mascaraMoedaInput(valorInput))}
                placeholder="R$ 0,00"
                className="rounded-lg"
                required
              />
            </div>

            <div className="flex items-center gap-6 md:col-span-3">
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="extra_faturado"
                  checked={form.extra_faturado}
                  onChange={e => setField('extra_faturado', e.target.checked)}
                  className="size-4 rounded border-input"
                />
                <Label htmlFor="extra_faturado">Extra faturado</Label>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="reforco_contratual"
                  checked={form.reforco_contratual}
                  onChange={e => setField('reforco_contratual', e.target.checked)}
                  className="size-4 rounded border-input"
                />
                <Label htmlFor="reforco_contratual">Reforço Contratual</Label>
              </div>
            </div>
          </div>
        </ModuleCard>

        <ModuleCard className="mt-4">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold">Comunicação com o cliente</h3>
            {avisoReenvio && (
              <ModuleButton
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setAviso({ extra: avisoReenvio, correcao: false, voltarAoFechar: false })}
              >
                <MessageCircle className="w-4 h-4 mr-2" />
                Avisar cliente no WhatsApp
              </ModuleButton>
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
            <div className="space-y-2">
              <Label>Meio de comunicação</Label>
              <Select value={form.comunicacao_tipo || 'Não se aplica'} onValueChange={v => { if (valorNaLista(COMUNICACOES, v)) setField('comunicacao_tipo', v) }}>
                <SelectTrigger className="rounded-lg">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {COMUNICACOES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                  {/* Só aparece quando já foi declarado pela janela do aviso; não dá para escolher à mão. */}
                  {form.comunicacao_tipo === 'Não enviado' && <SelectItem value="Não enviado">Não enviado</SelectItem>}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Data da comunicação</Label>
              <Input
                type="date"
                value={form.comunicacao_data || ''}
                onChange={e => setField('comunicacao_data', e.target.value || null)}
                className="rounded-lg"
              />
            </div>

            <div className="space-y-2">
              <Label>Hora da comunicação</Label>
              <Input
                type="time"
                value={form.comunicacao_hora || ''}
                onChange={e => setField('comunicacao_hora', e.target.value || null)}
                className="rounded-lg"
              />
            </div>

            <div className="space-y-2 md:col-span-3">
              <Label>Detalhes</Label>
              <Input
                value={form.comunicacao_detalhes || ''}
                onChange={e => setField('comunicacao_detalhes', e.target.value || null)}
                placeholder="Ex: Whats 7:15, email 17/06, previamente agendado..."
                className="rounded-lg"
              />
            </div>
          </div>
        </ModuleCard>

        <ModuleCard className="mt-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
            <div className="space-y-2">
              <Label>Status</Label>
              <Select value={form.status} onValueChange={v => { if (valorNaLista(STATUS, v)) setField('status', v) }}>
                <SelectTrigger className="rounded-lg">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {STATUS.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Observações</Label>
              <Input
                value={form.observacoes || ''}
                onChange={e => setField('observacoes', e.target.value || null)}
                placeholder="Informações adicionais"
                className="rounded-lg"
              />
            </div>
          </div>

          <div className="flex gap-2 mt-6">
            <ModuleButton type="submit" disabled={salvando || loading}>
              <Save className="w-4 h-4 mr-2" />
              {id ? 'Atualizar' : 'Salvar'}
            </ModuleButton>
            <ModuleButton type="button" variant="outline" onClick={() => navigate('/extras/lancamentos')}>
              <X className="w-4 h-4 mr-2" />
              Cancelar
            </ModuleButton>
          </div>
        </ModuleCard>
      </form>

      <AvisoClienteDialog
        aberto={!!aviso}
        onOpenChange={fecharAviso}
        extra={aviso?.extra ?? null}
        correcao={aviso?.correcao ?? false}
        onRegistrado={aoRegistrarComunicacao}
        exigirDeclaracao={aviso?.voltarAoFechar ?? false}
        usuarioNome={user?.nome ?? ''}
      />
    </ExtrasShell>
  )
}
