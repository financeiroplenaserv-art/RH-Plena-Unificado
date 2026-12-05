import { useCallback, useEffect, useMemo, useState } from 'react'
import { Download, MailCheck, RefreshCw } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ModuleButton } from '@/components/layout/ModuleShell'
import { ConfirmDialog } from '@/components/corh/ConfirmDialog'
import { avaliarAgendas, type AvaliacaoAgenda } from '@/lib/vt/agendaComunicado'
import { RepositorioAgendaComunicado, hashArquivoAgenda } from '@/lib/vt/repositorioAgendaComunicado'
import { carregarComunicados } from '@/lib/vt/comunicadoVtDados'
import { baixarPdfComunicadosBytes, gerarPdfComunicadosEmLote } from '@/lib/vt/comunicadoVtPdf'
import { buscarNomesColaboradores } from '@/lib/vt/nomesColaboradores'
import { parteDoLote } from '@/lib/vt/partesLote'
import type { DiasEscalaVt } from '@/lib/vt/calendarioEscala'
import type { LoteCargaVT } from '@/lib/vt/contratosLoteCarga'

interface Props {
  open: boolean
  onOpenChange: (aberto: boolean) => void
  lote: LoteCargaVT
  nomes: ReadonlyMap<string, string>
  nomePosto: (departamentoId: string) => string
  marcasEmMemoria?: ReadonlyMap<string, DiasEscalaVt> | null
  podeGerenciar: boolean
}

type Filtro = 'pendentes' | 'sem_envio' | 'inalterada' | 'todas'
const ROTULO: Record<AvaliacaoAgenda['situacao'], string> = {
  sem_envio: 'Sem envio registrado',
  inalterada: 'Agenda igual à enviada',
  alterada: 'Agenda modificada',
  retirada: 'Retirada desta carga',
}

export function VtAgendasReenvioDialog({ open, onOpenChange, lote, nomes, nomePosto, marcasEmMemoria, podeGerenciar }: Props) {
  const repositorio = useMemo(() => new RepositorioAgendaComunicado(), [])
  const [avaliacoes, setAvaliacoes] = useState<AvaliacaoAgenda[]>([])
  const [nomesBuscados, setNomesBuscados] = useState<ReadonlyMap<string, string>>(new Map())
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set())
  const [filtro, setFiltro] = useState<Filtro>('pendentes')
  const [carregando, setCarregando] = useState(false)
  const [gerando, setGerando] = useState(false)
  const [confirmarEnvio, setConfirmarEnvio] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [mensagem, setMensagem] = useState<string | null>(null)

  const carregar = useCallback(async () => {
    setCarregando(true)
    setErro(null)
    try {
      const { porColaborador, ausente } = await repositorio.listarUltimos(lote.competencia, parteDoLote(lote))
      if (ausente) throw new Error('Falta aplicar a migration 185 (histórico de comunicados).')
      const anteriores = new Map([...porColaborador].map(([id, envio]) => [id, envio.snapshot]))
      const novas = avaliarAgendas(lote, anteriores, nomePosto)
      setAvaliacoes(novas)
      setSelecionados(new Set(novas.filter(a => a.situacao === 'alterada' || a.situacao === 'retirada').map(a => a.colaboradorId)))

      const faltantes = novas.map(a => a.colaboradorId).filter(id => !nomes.has(id))
      if (faltantes.length > 0) {
        try {
          setNomesBuscados(await buscarNomesColaboradores(faltantes))
        } catch {
          setNomesBuscados(new Map())
          setErro('Alguns nomes não puderam ser carregados. Use o botão de recarregar para tentar novamente.')
        }
      } else {
        setNomesBuscados(new Map())
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao comparar as agendas.')
    } finally {
      setCarregando(false)
    }
  }, [lote, nomePosto, nomes, repositorio])

  useEffect(() => {
    if (open) void carregar()
  }, [open, carregar])

  const nomeDe = useCallback((id: string) => nomes.get(id) ?? nomesBuscados.get(id) ?? 'Nome não encontrado no cadastro', [nomes, nomesBuscados])
  const visiveis = useMemo(() => avaliacoes
    .filter(a => filtro === 'todas' || (filtro === 'pendentes' ? a.situacao !== 'inalterada' : a.situacao === filtro))
    .sort((a, b) => nomeDe(a.colaboradorId).localeCompare(nomeDe(b.colaboradorId), 'pt-BR')),
  [avaliacoes, filtro, nomeDe])
  const pendentes = avaliacoes.filter(a => a.situacao === 'alterada' || a.situacao === 'retirada')
  const semEnvio = avaliacoes.filter(a => a.situacao === 'sem_envio')
  const idsMarcados = avaliacoes.filter(a => selecionados.has(a.colaboradorId) && a.situacao !== 'inalterada').map(a => a.colaboradorId)

  const alternar = (id: string) => setSelecionados(atual => {
    const novo = new Set(atual)
    if (novo.has(id)) novo.delete(id)
    else novo.add(id)
    return novo
  })

  const selecionarSemEnvio = () => setSelecionados(atual => new Set([
    ...atual,
    ...semEnvio.map(a => a.colaboradorId),
  ]))

  const registrarManual = async () => {
    if (idsMarcados.length === 0) return
    setConfirmarEnvio(false)
    setGerando(true)
    setErro(null)
    setMensagem(null)
    try {
      const resultado = await repositorio.registrar(lote, idsMarcados, 'registro_manual', null)
      setMensagem(`Envio registrado como revisão ${resultado.revisao}. A comparação passa a usar essa versão.`)
      await carregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao registrar o envio.')
    } finally {
      setGerando(false)
    }
  }

  const baixarRetificacao = async () => {
    if (idsMarcados.length === 0) return
    setGerando(true)
    setErro(null)
    setMensagem(null)
    try {
      const { comunicados, falhas } = await carregarComunicados(lote, idsMarcados, nomePosto, marcasEmMemoria, { incluirRetiradas: true })
      if (comunicados.length === 0) throw new Error(falhas.map(f => `${f.nome}: ${f.motivo}`).join('; ') || 'Nenhuma página gerada.')
      const bytes = await gerarPdfComunicadosEmLote(comunicados)
      const hash = await hashArquivoAgenda(bytes)
      const idsGerados = comunicados.map(c => c.colaborador.id).filter((id): id is string => !!id)
      const resultado = await repositorio.registrar(lote, idsGerados, 'comunicado', hash)
      baixarPdfComunicadosBytes(bytes, resultado.arquivo_nome)
      const falhaTexto = falhas.length > 0 ? ` ${falhas.length} pessoa(s) ficaram de fora: ${falhas.map(f => `${f.nome} (${f.motivo})`).join('; ')}.` : ''
      setMensagem(`Arquivo ${resultado.arquivo_nome} gerado e registrado como revisão ${resultado.revisao}.${falhaTexto}`)
      await carregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao gerar a retificação.')
    } finally {
      setGerando(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Agendas a reenviar</DialogTitle>
          <DialogDescription>
            Somente agendas alteradas ou retiradas precisam de retificação. Na primeira utilização, registre quem já recebeu o comunicado atual para formar a linha de comparação.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2 text-[13px]">
          <span className="rounded-md bg-amber-50 px-2 py-1 text-amber-800">{pendentes.length} a reenviar</span>
          <span className="rounded-md bg-slate-100 px-2 py-1 text-slate-700">{semEnvio.length} sem envio registrado</span>
          <select aria-label="Filtrar agendas" className="ml-auto h-9 rounded-md border border-border bg-background px-2" value={filtro} onChange={e => setFiltro(e.target.value as Filtro)}>
            <option value="pendentes">Alteradas e sem envio</option>
            <option value="sem_envio">Só sem envio registrado</option>
            <option value="inalterada">Só inalteradas</option>
            <option value="todas">Todas</option>
          </select>
          <ModuleButton size="sm" variant="ghost" disabled={carregando} onClick={() => void carregar()} aria-label="Recarregar comparação">
            <RefreshCw className="size-4" />
          </ModuleButton>
        </div>

        {podeGerenciar && (semEnvio.length > 0 || idsMarcados.length > 0) && (
          <div className="flex flex-wrap items-center gap-2">
            {semEnvio.length > 0 && (
              <ModuleButton size="sm" variant="outline" disabled={carregando || gerando} onClick={selecionarSemEnvio}>
                Selecionar sem envio ({semEnvio.length})
              </ModuleButton>
            )}
            {idsMarcados.length > 0 && (
              <ModuleButton size="sm" variant="ghost" disabled={gerando} onClick={() => setSelecionados(new Set())}>
                Limpar seleção
              </ModuleButton>
            )}
          </div>
        )}

        {carregando && <p className="text-[13px] text-muted-foreground">Comparando agendas...</p>}
        {erro && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800">{erro}</p>}
        {mensagem && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[13px] text-emerald-800">{mensagem}</p>}

        <ul className="max-h-[48vh] space-y-2 overflow-y-auto rounded-lg border border-border p-2" data-testid="lista-agendas">
          {visiveis.map(a => (
            <li key={a.colaboradorId} className="rounded-lg border border-border px-3 py-2">
              <div className="flex items-start gap-2">
                {a.situacao !== 'inalterada' ? (
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={selecionados.has(a.colaboradorId)}
                    disabled={!podeGerenciar || gerando}
                    onChange={() => alternar(a.colaboradorId)}
                    aria-label={`Incluir ${nomeDe(a.colaboradorId)}`}
                  />
                ) : <span className="w-3" />}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{nomeDe(a.colaboradorId)}</span>
                    <span className={`text-[12px] ${a.situacao === 'inalterada' ? 'text-emerald-700' : a.situacao === 'sem_envio' ? 'text-slate-600' : 'font-semibold text-amber-800'}`}>
                      {ROTULO[a.situacao]}
                    </span>
                  </div>
                  <ul className="mt-1 list-disc pl-5 text-[12px] text-muted-foreground">
                    {a.motivos.slice(0, 8).map((m, i) => <li key={`${a.colaboradorId}-${i}`}>{m}</li>)}
                    {a.motivos.length > 8 && <li>+ {a.motivos.length - 8} outra(s) alteração(ões)</li>}
                  </ul>
                </div>
              </div>
            </li>
          ))}
          {!carregando && visiveis.length === 0 && <li className="px-2 py-3 text-[13px] text-muted-foreground">Nenhuma agenda nesta situação.</li>}
        </ul>

        <DialogFooter className="gap-2">
          <ModuleButton size="sm" variant="outline" onClick={() => onOpenChange(false)}>Fechar</ModuleButton>
          <ModuleButton size="sm" variant="outline" disabled={!podeGerenciar || gerando || idsMarcados.length === 0} onClick={() => setConfirmarEnvio(true)}>
            <MailCheck className="size-4" />
            {`Marcar como enviada (${idsMarcados.length})`}
          </ModuleButton>
          <ModuleButton size="sm" disabled={!podeGerenciar || gerando || idsMarcados.length === 0} onClick={() => void baixarRetificacao()}>
            <Download className="size-4" />
            {gerando ? 'Gerando...' : `Baixar retificação PDF (${idsMarcados.length})`}
          </ModuleButton>
        </DialogFooter>
      </DialogContent>

      <ConfirmDialog
        open={confirmarEnvio}
        onOpenChange={setConfirmarEnvio}
        icon={<MailCheck className="size-6 text-primary" />}
        iconClassName="bg-primary/10"
        title="Registrar envio já realizado?"
        description={`Confirme somente se os comunicados atuais de ${idsMarcados.length} pessoa(s) já foram enviados por outro caminho. Nenhum PDF será gerado e nada será enviado agora.`}
        confirmLabel="Sim, registrar envio"
        onConfirm={() => void registrarManual()}
      />
    </Dialog>
  )
}
