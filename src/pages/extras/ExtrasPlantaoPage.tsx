import { useEffect, useMemo, useState, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { MessageCircle, Save, X, RotateCcw } from 'lucide-react'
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

import { PageHeader } from '@/components/corh/PageHeader'
import { ModuleCard, ModuleButton } from '@/components/layout/ModuleShell'
import { nomeDepartamento, mascaraMoeda, mascaraMoedaInput, parseMoeda, hojeBrasil } from '@/lib/utils'
import type { Colaborador } from '@/types/database'
import type { Extra, TurnoExtra, CategoriaOcorrencia, MotivoExtra, ComunicacaoTipo } from '@/types/extras'
import { SUBSTITUTO_SEM_NOME } from '@/types/extras'
import { AvisoClienteDialog } from '@/components/extras/AvisoClienteDialog'
import { extraParaAviso, ofereceAvisoCliente, type ExtraAviso } from '@/lib/extras/avisoCliente'

const TURNOS: TurnoExtra[] = ['Dia', 'Manhã', 'Tarde', 'Noite', 'Noite anterior']
const CATEGORIAS: CategoriaOcorrencia[] = ['Limpeza', 'Portaria', 'Operacional', 'Zelador', 'Jardinagem', 'Medidas disciplinares', 'Outros']
const MOTIVOS: MotivoExtra[] = ['Afastamento INSS', 'Atestado', 'Cobertura férias extra faturadas', 'Extra faturado', 'Falta sem justificativa', 'Folga', 'Férias', 'Limpeza interna', 'Movimentação Operacional', 'Outros', 'Pedido de demissão', 'Reforço estratégico', 'Reforço faturado', 'Suspensão', 'Treinamento']
const COMUNICACOES: ComunicacaoTipo[] = ['WhatsApp', 'Email', 'Não se aplica']

const extraVazio = (): Omit<Extra, 'id' | 'created_at' | 'updated_at'> => ({
  data_ocorrencia: hojeBrasil(),
  turno: 'Dia',
  categoria: '' as CategoriaOcorrencia,
  posto: '',
  departamento_id: null,
  departamento_nome: null,
  colaborador_ausente_id: null,
  colaborador_ausente_nome: null,
  substituto_id: null,
  substituto_nome: null,
  motivo: '' as MotivoExtra,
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

export function ExtrasPlantaoPage() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { categorias, listar, listarCategorias, criar } = useExtras()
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

  const [form, setForm] = useState<Omit<Extra, 'id' | 'created_at' | 'updated_at'>>(extraVazio())
  const [ausenteNaoAplica, setAusenteNaoAplica] = useState(false)
  const [substitutoSemNome, setSubstitutoSemNome] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [valorInput, setValorInput] = useState(mascaraMoedaInput(String(form.valor)))
  // Último registro com falta salvo nesta sessão — oferece o aviso ao cliente
  // sem interromper a sequência de lançamentos do plantão.
  const [ultimoSalvo, setUltimoSalvo] = useState<ExtraAviso | null>(null)
  const [avisoAberto, setAvisoAberto] = useState(false)
  // Aberto sozinho logo depois de salvar = fechar exige declarar o motivo.
  // Aberto pelo botão (reenvio) = fechar livre.
  const [avisoObrigatorio, setAvisoObrigatorio] = useState(false)

  useEffect(() => {
    listar()
    listarCategorias()
    listarColaboradores()
    listarDepartamentos()
  }, [listar, listarCategorias, listarColaboradores, listarDepartamentos])

  useEffect(() => {
    setValorInput(mascaraMoeda(form.valor))
  }, [form.valor])

  const setField = <K extends keyof typeof form>(field: K, value: (typeof form)[K]) => {
    setForm(prev => ({ ...prev, [field]: value }))
  }

  const handleCategoriaValorChange = (categoriaId: string) => {
    const cat = categorias.find(c => c.id === categoriaId)
    setForm(prev => ({
      ...prev,
      categoria_valor_id: categoriaId,
      categoria_valor_nome: cat?.nome || null,
      valor: cat?.valor_padrao ?? prev.valor,
    }))
  }

  const handleAusenteChange = useCallback((colaborador: Colaborador | null) => {
    setForm(prev => ({
      ...prev,
      colaborador_ausente_id: colaborador?.id ? colaborador.id : null,
      colaborador_ausente_nome: colaborador?.nome_completo || null,
    }))
    setAusenteNaoAplica(!colaborador)
  }, [])

  const handleSubstitutoChange = useCallback((colaborador: Colaborador | null) => {
    setForm(prev => ({
      ...prev,
      substituto_id: colaborador?.id || null,
      substituto_nome: colaborador?.nome_completo || null,
    }))
    if (colaborador) setSubstitutoSemNome(false)
  }, [])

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

  const limparFormulario = () => {
    setForm(extraVazio())
    setAusenteNaoAplica(false)
    setSubstitutoSemNome(false)
    setValorInput(mascaraMoedaInput('0'))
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
    if (!form.substituto_id && !substitutoSemNome) {
      toast.error('Selecione o substituto ou marque "Não tem colaborador substituto"')
      return
    }

    setSalvando(true)
    const payload = { ...form }
    if (ausenteNaoAplica) {
      payload.colaborador_ausente_id = null
      payload.colaborador_ausente_nome = null
    }
    if (substitutoSemNome) {
      payload.substituto_id = null
      payload.substituto_nome = SUBSTITUTO_SEM_NOME
    }

    const criado = await criar(payload)
    setSalvando(false)

    if (criado) {
      toast.success('Registro salvo com sucesso')
      const paraAviso = ofereceAvisoCliente(criado) ? extraParaAviso(criado.id, criado) : null
      setUltimoSalvo(paraAviso)
      setAvisoObrigatorio(!!paraAviso)
      setAvisoAberto(!!paraAviso)
      limparFormulario()
    }
  }

  return (
    <div className="min-h-screen bg-background p-3 pb-8">
      <div className="mx-auto max-w-md space-y-4">
        <PageHeader backTo="/extras/lancamentos" title="Registro de Plantão" description="Faltas e substituições" />

        {ultimoSalvo && (
          <ModuleCard className="!p-4">
            <p className="text-sm text-muted-foreground">Registro salvo</p>
            <p className="font-medium">
              {ultimoSalvo.colaborador_ausente_nome || 'Falta'} — {ultimoSalvo.posto || ultimoSalvo.departamento_nome}
            </p>
            <ModuleButton type="button" className="mt-3 h-12 w-full text-base" onClick={() => { setAvisoObrigatorio(false); setAvisoAberto(true) }}>
              <MessageCircle className="w-5 h-5 mr-2" />
              Avisar cliente no WhatsApp
            </ModuleButton>
          </ModuleCard>
        )}

        <form onSubmit={handleSubmit}>
          <ModuleCard className="!p-4">
          <div className="space-y-5">
            <div className="space-y-2">
              <Label>Data da ocorrência</Label>
              <Input
                type="date"
                value={form.data_ocorrencia}
                onChange={e => setField('data_ocorrencia', e.target.value)}
                className="rounded-lg h-12 text-base"
                required
              />
            </div>

            <div className="space-y-2">
              <Label>Turno</Label>
              <Select value={form.turno} onValueChange={v => setField('turno', v as TurnoExtra)}>
                <SelectTrigger className="rounded-lg h-12 text-base">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TURNOS.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Categoria</Label>
              <Select value={form.categoria || 'null'} onValueChange={v => setField('categoria', v === 'null' ? '' as CategoriaOcorrencia : v as CategoriaOcorrencia)}>
                <SelectTrigger className="rounded-lg h-12 text-base">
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
                <SelectTrigger className="rounded-lg h-12 text-base">
                  <SelectValue placeholder="Selecione..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="null">Selecione...</SelectItem>
                  {departamentosUnicos.map(d => (
                    <SelectItem key={d.id} value={d.id}>{d.nome_curto || d.nome}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Colaborador ausente</Label>
                <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={ausenteNaoAplica}
                    onChange={e => handleToggleAusenteNaoAplica(e.target.checked)}
                    className="size-4 rounded border-input"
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

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Substituto</Label>
                <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={substitutoSemNome}
                    onChange={e => handleToggleSubstitutoSemNome(e.target.checked)}
                    className="size-4 rounded border-input"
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
              <Select value={form.motivo || 'null'} onValueChange={v => setField('motivo', v === 'null' ? '' as MotivoExtra : v as MotivoExtra)}>
                <SelectTrigger className="rounded-lg h-12 text-base">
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
                <SelectTrigger className="rounded-lg h-12 text-base">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="acordado">Valor acordado</SelectItem>
                  {categorias.map(c => <SelectItem key={c.id} value={c.id}>{c.nome}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Valor a pagar (R$)</Label>
              <Input
                type="text"
                inputMode="decimal"
                value={valorInput}
                onChange={e => {
                  const formatado = mascaraMoedaInput(e.target.value)
                  setValorInput(formatado)
                  setField('valor', parseMoeda(formatado))
                }}
                onBlur={() => setValorInput(mascaraMoedaInput(valorInput))}
                placeholder="R$ 0,00"
                className="rounded-lg h-12 text-base"
                required
              />
            </div>

            <div className="flex items-center gap-3 py-2">
              <input
                type="checkbox"
                id="extra_faturado"
                checked={form.extra_faturado}
                onChange={e => setField('extra_faturado', e.target.checked)}
                className="size-5 rounded border-input"
              />
              <Label htmlFor="extra_faturado" className="text-base">Extra faturado</Label>
            </div>
          </div>
        </ModuleCard>

        <ModuleCard className="mt-4 !p-4">
          <h3 className="mb-4 text-base font-semibold">Comunicação com o cliente</h3>
          <div className="space-y-5">
            <div className="space-y-2">
              <Label>Meio de comunicação</Label>
              <Select value={form.comunicacao_tipo || 'Não se aplica'} onValueChange={v => setField('comunicacao_tipo', v as ComunicacaoTipo)}>
                <SelectTrigger className="rounded-lg h-12 text-base">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {COMUNICACOES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Data</Label>
                <Input
                  type="date"
                  value={form.comunicacao_data || ''}
                  onChange={e => setField('comunicacao_data', e.target.value || null)}
                  className="rounded-lg h-12 text-base"
                />
              </div>

              <div className="space-y-2">
                <Label>Hora</Label>
                <Input
                  type="time"
                  value={form.comunicacao_hora || ''}
                  onChange={e => setField('comunicacao_hora', e.target.value || null)}
                  className="rounded-lg h-12 text-base"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Detalhes</Label>
              <Input
                value={form.comunicacao_detalhes || ''}
                onChange={e => setField('comunicacao_detalhes', e.target.value || null)}
                placeholder="Ex: Whats 7:15, email 17/06..."
                className="rounded-lg h-12 text-base"
              />
            </div>
          </div>
        </ModuleCard>

        <ModuleCard className="mt-4 !p-4">
          <div className="space-y-2">
            <Label>Observações</Label>
            <Input
              value={form.observacoes || ''}
              onChange={e => setField('observacoes', e.target.value || null)}
              placeholder="Informações adicionais"
              className="rounded-lg h-12 text-base"
            />
          </div>

          <div className="flex flex-col gap-3 mt-6">
            <ModuleButton type="submit" disabled={salvando} className="h-12 text-base">
              <Save className="w-5 h-5 mr-2" />
              {salvando ? 'Salvando...' : 'Salvar registro'}
            </ModuleButton>
            <ModuleButton type="button" variant="outline" onClick={limparFormulario} className="h-12 text-base">
              <RotateCcw className="w-5 h-5 mr-2" />
              Novo registro
            </ModuleButton>
            <ModuleButton type="button" variant="outline" onClick={() => navigate('/extras/lancamentos')} className="h-12 text-base">
              <X className="w-5 h-5 mr-2" />
              Voltar
            </ModuleButton>
          </div>
        </ModuleCard>
      </form>
    </div>

    <AvisoClienteDialog
      aberto={avisoAberto && !!ultimoSalvo}
      onOpenChange={setAvisoAberto}
      extra={ultimoSalvo}
      exigirDeclaracao={avisoObrigatorio}
      usuarioNome={user?.nome ?? ''}
    />
  </div>
  )
}
