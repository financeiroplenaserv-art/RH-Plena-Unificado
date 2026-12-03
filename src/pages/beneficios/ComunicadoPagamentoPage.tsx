import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, Copy, Download, ListPlus, Trash2, Users } from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/components/corh/PageHeader'
import { EmptyState } from '@/components/corh/EmptyState'
import { AutocompleteColaborador } from '@/components/AutocompleteColaborador'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Checkbox } from '@/components/ui/checkbox'
import { ModuleButton, ModuleCard } from '@/components/layout/ModuleShell'
import { hojeBrasil } from '@/lib/utils'
import {
  chaveRascunho,
  lerRascunho,
  mesPadraoPorData,
  mesValido,
  MOTIVOS_PAGAMENTO,
  periodoDoMes,
  serializarRascunho,
  textoDataPagamento,
  textoMural,
  textoPeriodo,
  validarPessoa,
  type MotivoPagamento,
  type PessoaComunicadoPagamento,
} from '@/lib/beneficios/comunicadoPagamento'
import { carregarDadosComunicadoPagamento, carregarListaDezembro2026 } from '@/lib/beneficios/comunicadoPagamentoDados'
import { baixarPdfComunicadosPagamento } from '@/lib/beneficios/comunicadoPagamentoPdf'
import { unirNaLista, ROTULO_CAUSA, type CasadoLista, type NaoCasadoLista } from '@/lib/beneficios/importarListaPagamento'
import { ImportarListaPagamentoDialog } from './ImportarListaPagamentoDialog'
import { BeneficiosShell } from './BeneficiosShell'

function lerStorage(mes: string): PessoaComunicadoPagamento[] {
  try {
    return lerRascunho(localStorage.getItem(chaveRascunho(mes))) ?? []
  } catch {
    return []
  }
}

function gravarStorage(mes: string, pessoas: PessoaComunicadoPagamento[]) {
  try {
    if (pessoas.length === 0) localStorage.removeItem(chaveRascunho(mes))
    else localStorage.setItem(chaveRascunho(mes), serializarRascunho(pessoas))
  } catch {
    /* sem armazenamento: segue sem rascunho */
  }
}

async function copiarTexto(texto: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(texto)
      return true
    }
  } catch {
    /* tenta o fallback */
  }
  try {
    const area = document.createElement('textarea')
    area.value = texto
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    return ok
  } catch {
    return false
  }
}

export function ComunicadoPagamentoPage() {
  const [mes, setMes] = useState(() => mesPadraoPorData(hojeBrasil()))
  const [pessoas, setPessoas] = useState<PessoaComunicadoPagamento[]>(() => lerStorage(mesPadraoPorData(hojeBrasil())))
  const [chaveBusca, setChaveBusca] = useState(0)
  const [gerando, setGerando] = useState(false)
  const [importando, setImportando] = useState(false)
  const [naoCasados, setNaoCasados] = useState<NaoCasadoLista[]>([])
  const cargasDezembroTentadas = useRef(new Set<string>())

  const periodo = useMemo(() => periodoDoMes(mesValido(mes) ? mes : mesPadraoPorData(hojeBrasil())), [mes])
  const [mural, setMural] = useState(() => textoMural(periodo))
  const [muralEditado, setMuralEditado] = useState(false)

  useEffect(() => {
    if (!muralEditado) setMural(textoMural(periodo))
  }, [periodo, muralEditado])

  useEffect(() => {
    if (mes !== '2026-12' || pessoas.length > 0 || cargasDezembroTentadas.current.has(mes)) return
    cargasDezembroTentadas.current.add(mes)
    let ativo = true
    void carregarListaDezembro2026()
      .then(({ pessoas: importadas, naoCasados: pendentes }) => {
        if (!ativo) return
        setPessoas(atuais => {
          const novas = [...atuais]
          for (const pessoa of importadas) {
            if (!novas.some(p => p.id === pessoa.id)) novas.push(pessoa)
          }
          gravarStorage(mes, novas)
          return novas
        })
        setNaoCasados(pendentes)
        if (importadas.length > 0) toast.success(`Lista de 04/12 carregada: ${importadas.length} pessoa(s)`)
        if (pendentes.length > 0) toast.warning(`${pendentes.length} nome(s) não foram lançados: adicione à mão`)
      })
      .catch(error => {
        if (ativo) toast.error(error instanceof Error ? error.message : 'Não foi possível carregar a lista de 04/12')
      })
    return () => {
      ativo = false
    }
  }, [mes, pessoas.length])

  const trocarMes = (novo: string) => {
    if (!mesValido(novo)) return
    setMes(novo)
    setPessoas(lerStorage(novo))
    setMuralEditado(false)
  }

  const atualizar = (proximas: PessoaComunicadoPagamento[]) => {
    setPessoas(proximas)
    gravarStorage(periodo.mes, proximas)
  }

  const alterar = (id: string, parcial: Partial<PessoaComunicadoPagamento>) =>
    atualizar(pessoas.map(p => (p.id === id ? { ...p, ...parcial } : p)))

  const alternarMotivo = (p: PessoaComunicadoPagamento, motivo: MotivoPagamento, marcado: boolean) =>
    alterar(p.id, { motivos: marcado ? [...p.motivos, motivo] : p.motivos.filter(m => m !== motivo) })

  const adicionar = (colab: { id: string; nome_completo: string } | null) => {
    if (!colab) return
    if (pessoas.some(p => p.id === colab.id)) {
      toast.warning(`${colab.nome_completo} já está na lista`)
    } else {
      atualizar([...pessoas, { id: colab.id, nome: colab.nome_completo, motivos: [], outro: '', detalhe: '' }])
    }
    setChaveBusca(k => k + 1)
  }

  const lancarImportados = (casados: CasadoLista[], pendentes: NaoCasadoLista[]) => {
    const { lista, jaEstavam } = unirNaLista(pessoas, casados)
    atualizar(lista)
    setNaoCasados(pendentes)
    toast.success(`${casados.length} pessoa(s) lançada(s)${jaEstavam.size ? ` (${jaEstavam.size} já estavam na lista)` : ''}`)
    if (pendentes.length > 0) toast.warning(`${pendentes.length} nome(s) não foram lançados: adicione à mão`)
  }

  const erros = pessoas.map(p => validarPessoa(p))
  const temPendencia = erros.some(Boolean)

  const copiarMural = async () => {
    if (await copiarTexto(mural)) toast.success('Mensagem copiada')
    else toast.error('Não foi possível copiar. Selecione o texto e copie manualmente.')
  }

  const baixar = async () => {
    setGerando(true)
    try {
      const { dados, semCpf } = await carregarDadosComunicadoPagamento(pessoas)
      if (semCpf.length > 0) toast.warning(`Sem CPF válido, ficaram fora do PDF: ${semCpf.join(', ')}`)
      if (dados.length === 0) {
        toast.error('Nenhum comunicado pôde ser gerado')
        return
      }
      await baixarPdfComunicadosPagamento(dados, periodo)
      toast.success(`PDF gerado com ${dados.length} comunicado(s)`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao gerar o PDF')
    } finally {
      setGerando(false)
    }
  }

  return (
    <BeneficiosShell>
      <PageHeader
        backTo="/vr/projetos"
        title="Comunicado de pagamento"
        description={`Avise quem recebe o salário ${textoDataPagamento(mes)} e explique por que a antecipação não aconteceu`}
      >
        <ModuleButton onClick={baixar} disabled={pessoas.length === 0 || temPendencia || gerando}>
          <Download className="w-4 h-4" />
          {gerando ? 'Gerando...' : 'Baixar comunicados (PDF)'}
        </ModuleButton>
      </PageHeader>

      <ModuleCard title="Período de apuração" icon={<CalendarDays className="w-4 h-4" />}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="w-full sm:w-56">
            <Label htmlFor="mes-comunicado">Mês de referência</Label>
            <Input
              id="mes-comunicado"
              type="month"
              value={mes}
              onChange={e => trocarMes(e.target.value)}
              className="mt-1"
            />
          </div>
          <p className="text-sm tabular-nums text-slate-700">
            Período: <span className="font-medium">{textoPeriodo(periodo)}</span>
          </p>
        </div>
      </ModuleCard>

      <ImportarListaPagamentoDialog
        open={importando}
        onOpenChange={setImportando}
        idsAtuais={new Set(pessoas.map(p => p.id))}
        onLancar={lancarImportados}
      />

      <ModuleCard
        title={`Quem recebe ${textoDataPagamento(mes)}`}
        description="Adicione manualmente e marque o(s) motivo(s) de cada pessoa."
        icon={<Users className="w-4 h-4" />}
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="w-full max-w-md">
          <AutocompleteColaborador
            key={chaveBusca}
            onChange={adicionar}
            somenteAtivos
            placeholder="Buscar colaborador ativo por nome ou matrícula..."
          />
        </div>
          <ModuleButton variant="outline" onClick={() => setImportando(true)}>
            <ListPlus className="w-4 h-4" />
            Importar lista
          </ModuleButton>
        </div>

        {naoCasados.length > 0 && (
          <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <p className="font-medium">Não lançados na importação (adicione à mão)</p>
            <ul className="mt-1 space-y-0.5">
              {naoCasados.map(n => (
                <li key={n.nome}>{n.linha} — {ROTULO_CAUSA[n.causa]}</li>
              ))}
            </ul>
          </div>
        )}

        {pessoas.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              icon={<Users className="w-6 h-6" />}
              title="Nenhuma pessoa na lista"
              description="Busque um colaborador acima para incluí-lo no comunicado."
            />
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {pessoas.map((p, i) => (
              <div key={p.id} className="rounded-lg border border-slate-200 p-3">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium text-slate-900">{p.nome}</p>
                  <ModuleButton
                    variant="ghost"
                    size="sm"
                    onClick={() => atualizar(pessoas.filter(x => x.id !== p.id))}
                    aria-label={`Remover ${p.nome}`}
                  >
                    <Trash2 className="w-4 h-4" />
                    Remover
                  </ModuleButton>
                </div>
                <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {MOTIVOS_PAGAMENTO.map(m => (
                    <label key={m.id} className="flex items-center gap-2 text-sm text-slate-700">
                      <Checkbox
                        checked={p.motivos.includes(m.id)}
                        onCheckedChange={marcado => alternarMotivo(p, m.id, marcado)}
                      />
                      {m.rotulo}
                    </label>
                  ))}
                </div>
                {p.motivos.includes('outro') && (
                  <div className="mt-2">
                    <Label htmlFor={`outro-${p.id}`}>Outro motivo</Label>
                    <Input
                      id={`outro-${p.id}`}
                      value={p.outro}
                      onChange={e => alterar(p.id, { outro: e.target.value })}
                      className="mt-1"
                    />
                  </div>
                )}
                <div className="mt-2">
                  <Label htmlFor={`detalhe-${p.id}`}>Detalhe (opcional)</Label>
                  <Input
                    id={`detalhe-${p.id}`}
                    value={p.detalhe}
                    onChange={e => alterar(p.id, { detalhe: e.target.value })}
                    placeholder="Ex.: datas das ocorrências"
                    className="mt-1"
                  />
                </div>
                {erros[i] && <p className="mt-2 text-xs text-amber-700">{erros[i]}</p>}
              </div>
            ))}
          </div>
        )}
      </ModuleCard>

      <ModuleCard title="Mensagem do mural" description="Texto para quem recebeu no 1º dia útil. Pode editar antes de copiar.">
        <Textarea
          value={mural}
          onChange={e => {
            setMural(e.target.value)
            setMuralEditado(true)
          }}
          rows={4}
          aria-label="Mensagem do mural"
        />
        <div className="mt-3">
          <ModuleButton variant="outline" onClick={copiarMural}>
            <Copy className="w-4 h-4" />
            Copiar mensagem do mural
          </ModuleButton>
        </div>
      </ModuleCard>
    </BeneficiosShell>
  )
}
