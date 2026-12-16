import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown, Database, FileSpreadsheet, FileText, RefreshCw } from 'lucide-react'
import { ordenarPorNome, proximoSentidoNome, type SentidoNome } from '@/lib/vt/ordenarPorNome'
import { VtArquivoRiocardDialog } from '@/pages/vt/VtArquivoRiocardDialog'
import { ColunasTabela } from './ColunasTabela'
import { buscarNomesColaboradores } from '@/lib/vt/nomesColaboradores'
import { ModuleButton, ModuleCard } from '@/components/layout/ModuleShell'
import { StatusBadge } from '@/components/corh/StatusBadge'
import { useVtLoteCarga } from '@/hooks/useVtLoteCarga'
import { carregarDominioLote } from '@/lib/vt/carregarDominioLote'
import { jsonCanonico, sha256Hex } from '@/lib/vt/loteConteudo'
import { RepositorioLoteCargaSupabase } from '@/lib/vt/repositorioLoteSupabase'
import { selecionarProntosLote } from '@/lib/vt/selecionarProntosLote'
import { baixarExcelLoteConfirmado } from '@/lib/vt/excelLote'
import { formatarCentavos } from '@/lib/vt/bilhetes'
import {
  resumoConferenciaCarga,
  type ItemConferenciaCarga,
} from '@/lib/vt/conferenciaSeis'
import type { DiaPlanejadoLoteVT } from '@/lib/vt/construirLote'
import type { VtColaborador, VtDepartamento } from '@/hooks/useVt'
import { supabase } from '@/lib/supabase'
import { competenciaAnterior } from '@/lib/vt/fechamento'
import { ajustesDoFechamentoAnterior, ajustesDosExtrasMensais, cargasDoLoteConfirmado, type FechamentoParaAjuste } from '@/lib/vt/pontesLote'
import { useVtExtrasMensais } from '@/hooks/useVtExtrasMensais'
import { centavosParaCampo, extrasDaParte, validarExtraMensal } from '@/lib/vt/extraMensal'
import { useVtExclusoesCarga } from '@/hooks/useVtExclusoesCarga'
import { removerExcluidosDaCarga, validarExclusaoCarga } from '@/lib/vt/exclusaoCarga'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { VtExclusaoCarga, VtExtraMensal } from '@/types/vt'
import type { FonteLoteCargaVT, LoteCargaVT } from '@/lib/vt/contratosLoteCarga'
import { avaliarRelatorioNaTela, textoRelatorioMaisAntigo } from '@/lib/vt/relatorioMaisNovo'
import { formatarDataHora, removerAcentos } from '@/lib/utils'
import type { CoberturaMesRelatorio } from '@/lib/vt/gestaoEscalasFlit'
import { avisoCargaParcial, bannerEstadoLote } from '@/lib/vt/estadoLote'
import type { EscalaRelatorioVt } from '@/lib/vt/calendarioEscala'
import { gravarEscalaDiasCompetencia } from '@/lib/vt/escalaDiasRepositorio'
import { VtEscalaColaboradorDialog } from '@/pages/vt/VtEscalaColaboradorDialog'
import { VtComunicadosDialog } from '@/pages/vt/VtComunicadosDialog'
import { VtAgendasReenvioDialog } from '@/pages/vt/VtAgendasReenvioDialog'
import { carregarComunicados } from '@/lib/vt/comunicadoVtDados'
import { baixarComunicadoPdf } from '@/lib/vt/comunicadoVtPdf'
import { diasDaParte, juntarCargasDasPartes, parteDoLote, proximaParte, rotuloParte, validarInicioDaParte } from '@/lib/vt/partesLote'

interface VtLoteCargaRealProps {
  /** Competência do relatório importado neste aparelho; null = ninguém importou aqui (vale o último lote do banco). */
  competencia: string | null
  /** Cobertura do mês no relatório importado (aviso de carga parcial). */
  cobertura?: CoberturaMesRelatorio | null
  /**
   * Contador que o pai incrementa a cada importação/recálculo do relatório: o rascunho é então
   * salvo NO BANCO automaticamente (antes só existia na tela de quem importou).
   */
  importacaoSeq?: number
  dias: DiaPlanejadoLoteVT[]
  /**
   * Marcas do relatório importado nesta tela (optantes casados). Gravadas em vt_escala_dias
   * (migration 178) junto com o salvamento automático do rascunho, para o pop-up da escala
   * abrir em qualquer computador.
   */
  escala?: EscalaRelatorioVt | null
  colaboradores: VtColaborador[]
  nomeArquivo: string | null
  usuarioId: string
  departamentos: VtDepartamento[]
  /**
   * Optantes que NÃO podem entrar na carga ainda, com o motivo (ex.: dias sem posto
   * identificado no relatório — sem isso esses dias sumiriam da conta e a pessoa
   * receberia a menos em silêncio).
   */
  bloqueios?: ReadonlyMap<string, string>
  /** `vt.gerenciar`: só quem gerencia lança/remove o extra do mês. */
  podeGerenciar?: boolean
  /**
   * Instante REAL da importação do relatório desta tela (28/11/2026). null/ausente = rascunho antigo
   * do aparelho, de hora desconhecida.
   */
  importadoEm?: string | null
  /** SHA-256 do relatório desta tela (identifica "o mesmo relatório"). */
  relatorioHash?: string | null
  /** Descarta o relatório desta tela (limpa o rascunho do aparelho) e volta a mostrar o lote do banco. */
  onDescartarRelatorio?: () => void
}

/** Aviso resumido da conferência dos 6% (migration 183): lista só quando se pede ("ver quem"). */
function ListaConferenciaCarga({
  titulo,
  itens,
  destaque = false,
}: {
  titulo: string
  itens: ItemConferenciaCarga[]
  destaque?: boolean
}) {
  const [aberta, setAberta] = useState(false)
  return (
    <div
      role={destaque ? 'alert' : undefined}
      className={`rounded-lg border px-4 py-3 text-[13px] ${destaque ? 'border-red-200 bg-red-50 text-red-900' : 'border-amber-200 bg-amber-50 text-amber-900'}`}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="font-semibold">{titulo}</p>
        <button type="button" className="text-[12px] underline underline-offset-2" onClick={() => setAberta((v) => !v)}>
          {aberta ? 'esconder' : 'ver quem'}
        </button>
      </div>
      {aberta && (
        <ul className="mt-2 space-y-0.5">
          {itens.map((i) => (
            <li key={i.id} className="flex flex-wrap gap-x-3">
              <span className="font-medium">{i.nome}</span>
              <span className="text-[12px]">matrícula {i.matricula ?? '—'}</span>
              <span className="tabular-nums text-[12px]">{i.valorCentavos == null ? '—' : formatarCentavos(i.valorCentavos)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function valor(centavos: number | null) {
  return centavos == null ? '—' : formatarCentavos(centavos)
}

export function VtLoteCargaReal({ competencia: competenciaImportada, cobertura = null, importacaoSeq = 0, dias, escala = null, colaboradores, nomeArquivo, usuarioId, departamentos, bloqueios, podeGerenciar = false, importadoEm = null, relatorioHash = null, onDescartarRelatorio }: VtLoteCargaRealProps) {
  const repositorio = useMemo(() => new RepositorioLoteCargaSupabase(), [])
  // Sem relatório importado neste aparelho, mostra o último lote que existe no banco.
  const [competenciaDoBanco, setCompetenciaDoBanco] = useState<string | null>(null)
  const competencia = competenciaImportada ?? competenciaDoBanco ?? ''
  const [competenciaCarregada, setCompetenciaCarregada] = useState<string | null>(null)
  const [autoPendente, setAutoPendente] = useState(false)
  const autoTentadaRef = useRef<string | null>(null)
  const construindoRef = useRef(false)
  const [recalculoNaFila, setRecalculoNaFila] = useState(false)
  const { lote, divergencias, aprovacoes, loading, erro, carregar, construir, confirmar, aprovar, substituir } = useVtLoteCarga(repositorio, usuarioId)
  const [construindo, setConstruindo] = useState(false)
  const [exportando, setExportando] = useState(false)
  const [arquivoRiocardAberto, setArquivoRiocardAberto] = useState(false)
  const [erroExportacao, setErroExportacao] = useState<string | null>(null)
  const [pendentesIds, setPendentesIds] = useState<string[]>([])
  const [gravandoFechamento, setGravandoFechamento] = useState(false)
  const [situacaoFechamento, setSituacaoFechamento] = useState<{ ok: boolean; texto: string } | null>(null)
  const extrasMes = useVtExtrasMensais(competencia || '0000-00', usuarioId)
  const [extraPessoa, setExtraPessoa] = useState('')
  const [extraValor, setExtraValor] = useState('')
  const [extraMotivo, setExtraMotivo] = useState('')
  const [extraCartao, setExtraCartao] = useState<'riocard' | 'jae'>('riocard')
  const [extraMensagem, setExtraMensagem] = useState<{ ok: boolean; texto: string } | null>(null)
  const exclusoesMes = useVtExclusoesCarga(competencia || '0000-00', usuarioId)
  // Carga do mês em PARTES (migration 181; decisão de 29/11/2026): a 2ª parte é um lote separado.
  const [partes, setPartes] = useState<LoteCargaVT[]>([])
  const [partesAusente, setPartesAusente] = useState(false)
  const [parteVista, setParteVista] = useState<number | null>(null)
  const [inicioNovaParte, setInicioNovaParte] = useState('')
  const [erroNovaParte, setErroNovaParte] = useState<string | null>(null)
  const novaParteRef = useRef<{ parte: number; aPartirDe: string } | null>(null)
  const [tirarAberto, setTirarAberto] = useState(false)
  const [tirarPessoa, setTirarPessoa] = useState<string | null>(null)
  const [tirarBusca, setTirarBusca] = useState('')
  const [tirarMotivo, setTirarMotivo] = useState('')
  const [tirarErro, setTirarErro] = useState<string | null>(null)
  const [exclusaoMensagem, setExclusaoMensagem] = useState<{ ok: boolean; texto: string } | null>(null)
  const idsSemNome = useMemo(() => {
    const conhecidos = new Set(colaboradores.map(c => c.id))
    return [...new Set([
      ...(lote?.totaisPorColaborador ?? []).map(t => t.colaboradorId),
      ...divergencias.map(d => d.colaboradorId),
    ])].filter(id => !conhecidos.has(id)).sort()
  }, [colaboradores, divergencias, lote?.totaisPorColaborador])
  const [nomesBuscados, setNomesBuscados] = useState<ReadonlyMap<string, string>>(new Map())
  useEffect(() => {
    if (idsSemNome.length === 0) return
    let ativo = true
    void buscarNomesColaboradores(idsSemNome)
      .then(encontrados => { if (ativo) setNomesBuscados(encontrados) })
      .catch(() => { if (ativo) setNomesBuscados(new Map()) })
    return () => { ativo = false }
  }, [idsSemNome])
  const nomes = useMemo(() => {
    const mapa = new Map<string, string>(nomesBuscados)
    for (const c of colaboradores) mapa.set(c.id, c.nome_completo)
    for (const id of idsSemNome) {
      if (!mapa.has(id)) mapa.set(id, 'Nome não encontrado no cadastro')
    }
    return mapa
  }, [colaboradores, idsSemNome, nomesBuscados])
  const [escalaAberta, setEscalaAberta] = useState<string | null>(null)
  const [avisoEscala, setAvisoEscala] = useState<string | null>(null)
  const [comunicadosAberto, setComunicadosAberto] = useState(false)
  const [agendasAberto, setAgendasAberto] = useState(false)
  const [comunicadoGerando, setComunicadoGerando] = useState<string | null>(null)
  const [comunicadoErro, setComunicadoErro] = useState<string | null>(null)
  const nomePostoCurto = useMemo(() => {
    const porId = new Map(departamentos.map((d) => [d.id, d.nome_curto?.trim() || d.nome?.trim() || d.id]))
    return (id: string) => porId.get(id) ?? id
  }, [departamentos])
  const resumoSeis = useMemo(
    () => resumoConferenciaCarga(lote?.totaisPorColaborador ?? [], colaboradores),
    [lote, colaboradores],
  )
  const [sentidoNome, setSentidoNome] = useState<SentidoNome>('asc')
  const totaisOrdenados = useMemo(
    () => ordenarPorNome(lote?.totaisPorColaborador ?? [], (t) => nomes.get(t.colaboradorId) ?? t.colaboradorId, sentidoNome),
    [lote, nomes, sentidoNome],
  )
  const optantesIds = useMemo(
    () => colaboradores.filter((c) => c.vt_optante && !bloqueios?.has(c.id)).map((c) => c.id),
    [colaboradores, bloqueios],
  )

  useEffect(() => {
    if (competenciaImportada) return
    let ativo = true
    repositorio
      .competenciaMaisRecente()
      .then((c) => { if (ativo) setCompetenciaDoBanco(c) })
      .catch(() => { /* só informativo: sem isso a aba segue pedindo a importação */ })
    return () => { ativo = false }
  }, [competenciaImportada, repositorio])

  // Retificação em andamento: calcular a 2ª parte muda `parteVista` e recarregaria o lote CONFIRMADO por
  // cima do rascunho, sumindo com o quadro de aprovação (16/12/2026).
  const loteNaTelaRef = useRef<LoteCargaVT | null>(null)
  useEffect(() => { loteNaTelaRef.current = lote }, [lote])
  useEffect(() => {
    if (!competencia) return
    const naTela = loteNaTelaRef.current
    if (
      naTela?.status === 'rascunho' && naTela.loteSubstituidoId &&
      naTela.competencia === competencia && parteDoLote(naTela) === parteVista
    ) return
    let ativo = true
    void carregar(competencia, parteVista ?? undefined).then(() => { if (ativo) setCompetenciaCarregada(competencia) })
    return () => { ativo = false }
  }, [carregar, competencia, parteVista])

  // Última versão de cada parte da competência (para o card "Partes do mês" e a próxima parte).
  useEffect(() => {
    if (!competencia) return
    let ativo = true
    repositorio
      .listarPartes(competencia)
      .then((r) => { if (ativo) { setPartes(r.partes); setPartesAusente(r.ausente) } })
      .catch(() => { /* informativo: sem isso a aba segue funcionando só com a parte que carregou */ })
    return () => { ativo = false }
  }, [competencia, repositorio, lote?.id, lote?.status, lote?.versaoConteudo])

  const proxima = useMemo(() => proximaParte(partes), [partes])
  useEffect(() => {
    if (proxima) setInicioNovaParte((atual) => (atual && atual > proxima.ultimoDiaCoberto ? atual : proxima.aPartirDeSugerido))
  }, [proxima])

  // Fechamento do mês anterior → ajuste desta carga (faltou: desconta; trabalhou fora: credita).
  // Erro de leitura aborta: nunca calcular com ajuste 0 fingindo que não há fechamento.
  const lerAjustesAnteriores = async () => {
    const ids = optantesIds
    const fechamentos: FechamentoParaAjuste[] = []
    for (let i = 0; i < ids.length; i += 100) {
      const { data, error } = await supabase
        .from('vt_fechamentos')
        .select('id, colaborador_id, competencia, desconto_centavos, credito_centavos')
        .eq('competencia', competenciaAnterior(competencia))
        .in('colaborador_id', ids.slice(i, i + 100))
      if (error) throw new Error(`Não foi possível ler o fechamento do mês anterior: ${error.message}`)
      fechamentos.push(...((data ?? []) as FechamentoParaAjuste[]))
    }
    return ajustesDoFechamentoAnterior(fechamentos, new Date().toISOString())
  }

  // Lote confirmado → vt_cargas 'gravada' (formato que a aba Fechamento lê). Idempotente.
  const gravarParaFechamento = async (confirmado: LoteCargaVT) => {
    setGravandoFechamento(true)
    setSituacaoFechamento(null)
    try {
      const nomePosto = (id: string) => {
        const dep = departamentos.find((d) => d.id === id)
        return dep?.nome_curto?.trim() || dep?.nome?.trim() || id
      }
      // Sempre grava a soma de TODAS as partes confirmadas da competência (idempotente): a 2ª parte
      // junta dias/postos e valores à linha da 1ª, nunca soma sobre o que já está no banco.
      let confirmadasDaCompetencia: LoteCargaVT[] = [confirmado]
      try {
        const todas = await repositorio.listarPartes(confirmado.competencia)
        const outras = todas.partes.filter((p) => p.status === 'confirmado' && p.id !== confirmado.id)
        confirmadasDaCompetencia = [confirmado, ...outras]
      } catch { /* sem a lista, grava só a parte aberta (comportamento antigo) */ }
      const linhas = juntarCargasDasPartes(
        confirmadasDaCompetencia.map((p) =>
          cargasDoLoteConfirmado(p, nomePosto, usuarioId, p.confirmacao?.confirmadaEm ?? new Date().toISOString()),
        ),
      )
      let gravadas = 0
      for (let i = 0; i < linhas.length; i += 200) {
        const { data, error } = await supabase
          .from('vt_cargas')
          .upsert(linhas.slice(i, i + 200), { onConflict: 'colaborador_id,competencia' })
          .select('id')
        if (error) throw error
        gravadas += data?.length ?? 0
      }
      if (gravadas !== linhas.length) {
        throw new Error(`Só ${gravadas} de ${linhas.length} cargas foram gravadas; confira permissões.`)
      }
      setSituacaoFechamento({ ok: true, texto: `${gravadas} carga(s) gravada(s) — já aparecem na aba Fechamento.` })
    } catch (erro) {
      setSituacaoFechamento({
        ok: false,
        texto: `O lote está confirmado, mas a gravação para o Fechamento falhou: ${erro instanceof Error ? erro.message : 'erro desconhecido'}. Clique em "Gravar para o Fechamento" de novo.`,
      })
    } finally {
      setGravandoFechamento(false)
    }
  }

  // Trava "relatório antigo não sobrescreve o rascunho" (28/11/2026): antes de gravar o rascunho ou as
  // marcas, compara o relatório desta tela com o lote que está AGORA no banco (leitura fresca — o
  // lote em memória pode estar velho). Banco mais novo (ou de outro relatório, com a hora da tela
  // desconhecida) → não grava e mostra o banner. Mesmo relatório → grava normalmente.
  const relatorioDaTela = useMemo(
    () => ({ nomeArquivo, importadoEm, relatorioHash }),
    [nomeArquivo, importadoEm, relatorioHash],
  )
  const [bloqueioFresco, setBloqueioFresco] = useState<FonteLoteCargaVT | null>(null)
  useEffect(() => {
    // Relatório novo na tela (importação nova ou descarte): a conclusão anterior não vale mais.
    setBloqueioFresco(null)
  }, [importadoEm, relatorioHash, competenciaImportada])

  const avaliacaoCarregada = useMemo(() => {
    if (!competenciaImportada || dias.length === 0 || lote?.status !== 'rascunho' || lote.competencia !== competenciaImportada) {
      return null
    }
    const a = avaliarRelatorioNaTela(relatorioDaTela, lote.fonte)
    return a.bloquear ? a.fonteBanco : null
  }, [competenciaImportada, dias.length, lote, relatorioDaTela])
  const fonteBloqueante = bloqueioFresco ?? avaliacaoCarregada

  /** Lê o lote do banco agora e diz se este relatório pode gravar sobre ele. Lança se a leitura falhar. */
  const verificarRelatorioNoBanco = async (paraRetificacao = false): Promise<{ pode: boolean; fresco: LoteCargaVT | null }> => {
    const fresco = await repositorio.obterUltimoPorCompetencia(competenciaImportada ?? competencia)
    if (fresco && (fresco.status === 'rascunho' || paraRetificacao)) {
      const a = avaliarRelatorioNaTela(relatorioDaTela, fresco.fonte)
      if (a.bloquear) {
        setBloqueioFresco(a.fonteBanco)
        return { pode: false, fresco }
      }
    }
    setBloqueioFresco(null)
    return { pode: true, fresco }
  }

  const construirLote = async (
    extrasDoMes: readonly VtExtraMensal[] = extrasMes.extras,
    exclusoesDoMes: readonly VtExclusaoCarga[] = exclusoesMes.exclusoes,
    retificacao = false,
  ): Promise<'rodou' | 'fila' | 'bloqueado'> => {
    // Trava síncrona: o salvamento automático e o clique em "Construir" podem disparar no mesmo
    // instante (antes de o estado `construindo` chegar à tela) e criariam DOIS rascunhos da mesma
    // competência — o recarregamento mostraria o errado (achado em 28/11/2026). Quem chega no meio
    // NÃO é descartado: fica na fila e roda logo depois, já com o estado atualizado (ex.: extra
    // gravado durante o salvamento automático precisa entrar no rascunho).
    if (construindoRef.current) {
      setRecalculoNaFila(true)
      return 'fila'
    }
    construindoRef.current = true
    setConstruindo(true)
    try {
      const { pode, fresco } = await verificarRelatorioNoBanco(retificacao)
      if (!pode) return 'bloqueado'
      // Parte do mês: rascunho aberto mantém a sua; retificação mantém a parte confirmada;
      // senão vale a parte pedida em "Montar 2ª parte".
      const emRascunho = lote?.status === 'rascunho'
      const emRetificacao = retificacao && lote?.status === 'confirmado'
      const alvo = emRascunho || emRetificacao
        ? { parte: parteDoLote(lote!), aPartirDe: lote!.fonte.aPartirDe ?? null }
        : novaParteRef.current ?? { parte: 1, aPartirDe: null }
      if (!emRascunho && !emRetificacao && lote && !novaParteRef.current) return 'bloqueado'
      const diasDaCarga = diasDaParte(dias, alvo.aPartirDe)
      // Erro de leitura dos extras aborta: nunca calcular sem o extra fingindo que ele não existe.
      if (extrasMes.erroLeitura) throw new Error(extrasMes.erroLeitura)
      // Idem para quem foi tirado da carga: sem saber, a pessoa tirada voltaria ao lote em silêncio.
      if (exclusoesMes.erroLeitura) throw new Error(exclusoesMes.erroLeitura)
      // Fechamento do mês anterior e extra do mês entram SÓ na 1ª parte (já foram pagos nela).
      const ajustesFechamento = alvo.parte > 1 ? [] : await lerAjustesAnteriores()
      const dominio = await carregarDominioLote()
      const selecao = selecionarProntosLote({
        dias: diasDaCarga,
        colaboradorIds: removerExcluidosDaCarga(optantesIds, exclusoesDoMes),
        ...dominio,
      })
      setPendentesIds(selecao.pendentesIds)
      // Extra do mês só entra para quem está no lote: pendente/bloqueado não recebe SÓ o extra.
      const prontos = new Set(selecao.colaboradorIds)
      const ajustesAnteriores = [
        ...ajustesFechamento,
        // Extra do mês: cada parte leva só os extras lançados NELA (migration 188). O ajuste do
        // fechamento continua só na 1ª parte.
        ...ajustesDosExtrasMensais(extrasDaParte(extrasDoMes, alvo.parte).filter((e) => prontos.has(e.colaborador_id)), new Date().toISOString()),
      ]
      const conteudoHash = await sha256Hex(jsonCanonico({
        competencia,
        dias: selecao.dias,
        colaboradorIds: selecao.colaboradorIds,
        ...(alvo.parte > 1 ? { parte: alvo.parte } : {}),
      }))
      await construir({
        id: emRascunho ? lote!.id : crypto.randomUUID(),
        competencia,
        versaoCalculo: '4.0.0-vertical',
        versaoRegras: { fluxo: 'vertical-1' },
        fonte: {
          tipo: 'gestao_escalas_flit',
          nomeArquivo,
          conteudoHash,
          // Hora REAL da importação do relatório (não a do cálculo). Hora desconhecida: reaproveita a
          // do lote do banco quando é o mesmo relatório; sem lote, vale agora.
          importadoEm: importadoEm ?? fresco?.fonte.importadoEm ?? new Date().toISOString(),
          ...(relatorioHash ? { relatorioHash } : {}),
          ...(alvo.parte > 1 ? { parte: alvo.parte, aPartirDe: alvo.aPartirDe ?? undefined } : {}),
        },
        dias: selecao.dias,
        colaboradorIds: selecao.colaboradorIds,
        ...dominio,
        ajustesAnteriores,
        ...(emRetificacao ? { loteSubstituidoId: lote.id } : {}),
      })
      if (alvo.parte > 1) setParteVista(alvo.parte)
    } catch (erro) {
      setSituacaoFechamento({ ok: false, texto: erro instanceof Error ? erro.message : 'Erro ao construir o rascunho.' })
    } finally {
      construindoRef.current = false
      novaParteRef.current = null
      setConstruindo(false)
    }
    return 'rodou'
  }

  // Recálculo que chegou durante outro: roda no próximo render (closure com o lote e os extras novos).
  useEffect(() => {
    if (!recalculoNaFila || construindo || loading) return
    setRecalculoNaFila(false)
    void construirLote()
    // construirLote é recriado a cada render; as condições acima garantem o estado fresco.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recalculoNaFila, construindo, loading])

  // Marcas do relatório → vt_escala_dias (migration 178). Erro vira aviso visível; nunca bloqueia o rascunho.
  const gravarEscala = async () => {
    if (!escala || escala.competencia !== competenciaImportada) return
    try {
      // Marcas de um relatório mais antigo que o do banco também não sobrescrevem as mais novas.
      const { pode } = await verificarRelatorioNoBanco()
      if (!pode) return
      await gravarEscalaDiasCompetencia({
        competencia: escala.competencia,
        nomeArquivo: escala.nomeArquivo,
        usuarioId,
        porColaborador: escala.porColaborador,
        importadoEm,
        // Relatório que não começa no dia 1 (ex.: 2ª parte, 16 a 31): preserva as marcas dos dias anteriores.
        manterDiasAntesDe: cobertura?.primeiro && cobertura.primeiro > `${escala.competencia}-01` ? cobertura.primeiro : null,
      })
      setAvisoEscala(null)
    } catch (erro) {
      setAvisoEscala(
        `O rascunho segue normal, mas a escala detalhada não foi salva no sistema (o pop-up da escala só funciona neste computador): ${erro instanceof Error ? erro.message : 'erro desconhecido'}`,
      )
    }
  }

  const lancamentoTravado = lote?.status === 'confirmado'
  // Parte do mês em tela: o extra lançado aqui entra só nela (migration 188).
  const parteEmFoco = lote ? parteDoLote(lote) : 1
  const extrasEmFoco = extrasDaParte(extrasMes.extras, parteEmFoco)
  const faltaMigrationParte = parteEmFoco > 1 && !extrasMes.colunaParte

  // Salvamento automático do rascunho NO BANCO (28/11/2026): importar o relatório não pode deixar o
  // cálculo só na tela de quem importou. Dispara (a) a cada importação/recálculo (importacaoSeq) e
  // (b) uma vez por competência quando há relatório na tela e nada salvo no banco (ex.: restaurado
  // do aparelho). Nunca mexe em lote confirmado.
  useEffect(() => {
    if (importacaoSeq > 0) setAutoPendente(true)
  }, [importacaoSeq])

  useEffect(() => {
    if (!competenciaImportada || dias.length === 0 || competenciaCarregada !== competenciaImportada) return
    if (!lote && autoTentadaRef.current !== competenciaImportada) {
      autoTentadaRef.current = competenciaImportada
      setAutoPendente(true)
    }
  }, [competenciaImportada, competenciaCarregada, dias.length, lote])

  useEffect(() => {
    if (!autoPendente || !podeGerenciar) return
    if (!competenciaImportada || competenciaCarregada !== competenciaImportada) return
    if (loading || construindo || !extrasMes.carregado || extrasMes.erroLeitura || !exclusoesMes.carregado || exclusoesMes.erroLeitura) return
    setAutoPendente(false)
    // A escala detalhada é salva sempre (inclusive com lote confirmado: só serve para conferência),
    // salvo se o relatório desta tela for mais antigo que o do banco (trava de 28/11/2026).
    void gravarEscala()
    if (lote?.status === 'confirmado') return
    autoTentadaRef.current = competenciaImportada
    void construirLote()
    // construirLote é recriado a cada render; as condições acima já garantem o estado fresco.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPendente, podeGerenciar, competenciaImportada, competenciaCarregada, loading, construindo, extrasMes.carregado, extrasMes.erroLeitura, exclusoesMes.carregado, exclusoesMes.erroLeitura, lote])

  const banner = bannerEstadoLote({
    competencia,
    lote,
    carregado: competenciaCarregada === competencia,
    temRelatorioNaTela: !!competenciaImportada && dias.length > 0,
    formatarQuando: formatarDataHora,
  })
  const avisoParcial = avisoCargaParcial(competenciaImportada ? cobertura : null)

  const aplicarExtra = async (acao: () => Promise<VtExtraMensal[]>, textoOk: string) => {
    setExtraMensagem(null)
    try {
      const atualizados = await acao()
      // Rascunho existente (ou sendo salvo agora): recalcula para o extra entrar no total e no hash.
      if (lote?.status === 'rascunho' || construindoRef.current) {
        const rodou = await construirLote(atualizados)
        if (rodou === 'bloqueado') {
          setExtraMensagem({ ok: true, texto: `${textoOk} O rascunho NÃO foi recalculado: o relatório desta tela é mais antigo que o do banco.` })
        } else {
          setExtraMensagem({ ok: true, texto: rodou === 'rodou' ? `${textoOk} Rascunho recalculado.` : `${textoOk} O rascunho será recalculado em seguida.` })
        }
      } else {
        setExtraMensagem({ ok: true, texto: `${textoOk} Entra ao construir o rascunho.` })
      }
    } catch (erro) {
      setExtraMensagem({ ok: false, texto: erro instanceof Error ? erro.message : 'Erro ao gravar o extra.' })
    }
  }

  const salvarExtra = async () => {
    if (!extraPessoa) {
      setExtraMensagem({ ok: false, texto: 'Escolha a pessoa.' })
      return
    }
    const validado = validarExtraMensal(extraValor, extraMotivo)
    if (validado.ok === false) {
      setExtraMensagem({ ok: false, texto: validado.erro })
      return
    }
    await aplicarExtra(() => extrasMes.salvar(extraPessoa, validado.extra.valorCentavos, validado.extra.motivo, extraCartao, parteEmFoco), 'Extra gravado.')
    setExtraPessoa('')
    setExtraValor('')
    setExtraMotivo('')
    setExtraCartao('riocard')
  }

  const removerExtra = async (id: string) => {
    await aplicarExtra(() => extrasMes.remover(id), 'Extra removido.')
  }

  const editarExtra = (e: VtExtraMensal) => {
    setExtraPessoa(e.colaborador_id)
    setExtraValor(centavosParaCampo(e.valor_centavos))
    setExtraMotivo(e.motivo)
    setExtraCartao(e.cartao === 'jae' ? 'jae' : 'riocard')
    setExtraMensagem(null)
  }

  const montarProximaParte = async () => {
    if (!proxima) return
    setErroNovaParte(null)
    const valida = validarInicioDaParte(inicioNovaParte, competencia, proxima.ultimoDiaCoberto)
    if (valida.ok === false) {
      setErroNovaParte(valida.erro)
      return
    }
    if (!competenciaImportada || competenciaImportada !== competencia || diasDaParte(dias, inicioNovaParte).length === 0) {
      setErroNovaParte('Importe o relatório "Gestão de escalas" que traz os dias a partir dessa data.')
      return
    }
    novaParteRef.current = { parte: proxima.parte, aPartirDe: inicioNovaParte }
    const r = await construirLote()
    if (r === 'bloqueado') setErroNovaParte('Não montei a parte: o relatório desta tela é mais antigo que o do banco.')
  }

  const candidatosTirar = useMemo(() => {
    const q = removerAcentos(tirarBusca).toLowerCase().trim()
    return (lote?.totaisPorColaborador ?? [])
      .map((t) => ({ id: t.colaboradorId, nome: nomes.get(t.colaboradorId) ?? t.colaboradorId }))
      .filter((c) => !q || removerAcentos(c.nome).toLowerCase().includes(q))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
      .slice(0, 50)
  }, [lote, nomes, tirarBusca])

  const abrirTirar = () => {
    setTirarAberto(true)
    setTirarPessoa(null)
    setTirarBusca('')
    setTirarMotivo('')
    setTirarErro(null)
  }

  const aplicarExclusao = async (acao: () => Promise<VtExclusaoCarga[]>, textoOk: string) => {
    setExclusaoMensagem(null)
    try {
      const atualizadas = await acao()
      if (lote?.status === 'rascunho' || construindoRef.current) {
        const rodou = await construirLote(extrasMes.extras, atualizadas)
        setExclusaoMensagem({
          ok: true,
          texto: rodou === 'bloqueado'
            ? `${textoOk} O rascunho NÃO foi recalculado: o relatório desta tela é mais antigo que o do banco.`
            : rodou === 'rodou' ? `${textoOk} Rascunho recalculado.` : `${textoOk} O rascunho será recalculado em seguida.`,
        })
      } else {
        setExclusaoMensagem({ ok: true, texto: `${textoOk} Vale ao construir o rascunho.` })
      }
    } catch (erro) {
      setExclusaoMensagem({ ok: false, texto: erro instanceof Error ? erro.message : 'Erro ao gravar.' })
    }
  }

  const confirmarTirar = async () => {
    if (!tirarPessoa) {
      setTirarErro('Escolha a pessoa.')
      return
    }
    const validado = validarExclusaoCarga(tirarMotivo)
    if (validado.ok === false) {
      setTirarErro(validado.erro)
      return
    }
    const id = tirarPessoa
    setTirarAberto(false)
    setTirarPessoa(null)
    await aplicarExclusao(() => exclusoesMes.tirar(id, validado.motivo), `${nomes.get(id) ?? 'Pessoa'} foi tirada desta carga.`)
  }

  const devolverACarga = async (e: VtExclusaoCarga) => {
    await aplicarExclusao(() => exclusoesMes.devolver(e.id), `${nomes.get(e.colaborador_id) ?? 'Pessoa'} voltou para a carga.`)
  }

  const confirmarLote = async () => {
    const confirmado = await confirmar()
    if (confirmado) {
      await gravarParaFechamento(confirmado)
      await carregar(competencia)
    }
  }

  const divergenciasPendentes = divergencias.filter(d =>
    d.exigeAprovacao && !aprovacoes.some(a => a.colaboradorId === d.colaboradorId),
  )

  const aprovarDivergenciasRetificacao = async () => {
    for (const divergencia of divergenciasPendentes) await aprovar(divergencia)
  }

  const confirmarRetificacao = async () => {
    const confirmado = await substituir()
    if (confirmado) {
      await gravarParaFechamento(confirmado)
      await carregar(competencia, parteDoLote(confirmado))
    }
  }

  // Comunicado de VT de UMA pessoa (28/11/2026): sai só do lote confirmado (snapshot).
  const baixarComunicadoDe = async (colaboradorId: string) => {
    if (!lote || lote.status !== 'confirmado') return
    setComunicadoGerando(colaboradorId)
    setComunicadoErro(null)
    try {
      const marcas = escala?.competencia === lote.competencia ? escala.porColaborador : null
      const { comunicados, falhas } = await carregarComunicados(lote, [colaboradorId], nomePostoCurto, marcas)
      if (comunicados[0]) await baixarComunicadoPdf(comunicados[0])
      else setComunicadoErro(falhas[0]?.motivo ?? 'Não foi possível gerar o comunicado.')
    } catch (e) {
      setComunicadoErro(e instanceof Error ? e.message : 'Erro ao gerar o comunicado.')
    } finally {
      setComunicadoGerando(null)
    }
  }

  const exportarLote = async () => {
    if (!lote) return
    setExportando(true)
    setErroExportacao(null)
    try {
      await baixarExcelLoteConfirmado(repositorio, lote.id, nomes)
    } catch (erro) {
      setErroExportacao(erro instanceof Error ? erro.message : 'Erro ao exportar o lote.')
    } finally {
      setExportando(false)
    }
  }

  const etapaAtual = !lote ? 1 : lote.status === 'rascunho' ? (lote.valorCentavos == null ? 2 : 3) : 4

  return (
    <ModuleCard
      title={
        <>
          <Database className="size-4" />
          Carga do mês pelas rotas confirmadas
        </>
      }
      description={`Competência ${competencia || '—'}. O valor de cada dia vem da rota confirmada da pessoa para o posto daquele dia.`}
      className="border-emerald-200"
    >
      <div className="space-y-4">
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-[13px] text-emerald-900">
          <ol className="grid gap-2 sm:grid-cols-4" aria-label="Etapas da carga">
            {['Importar a escala', 'Resolver pendências', 'Confirmar a carga', 'Gerar arquivos'].map((rotulo, indice) => {
              const etapa = indice + 1
              return (
                <li key={rotulo} className={`flex items-center gap-2 rounded-md px-2 py-1.5 ${etapa === etapaAtual ? 'bg-white/80 font-semibold shadow-sm' : 'opacity-75'}`} aria-current={etapa === etapaAtual ? 'step' : undefined}>
                  <span className={`flex size-6 shrink-0 items-center justify-center rounded-full text-[12px] ${etapa < etapaAtual ? 'bg-emerald-600 text-white' : 'bg-emerald-100'}`}>{etapa < etapaAtual ? 'OK' : etapa}</span>
                  {rotulo}
                </li>
              )
            })}
          </ol>
          <p className="mt-2 text-[12px]">Somente dias com rota confirmada entram no cálculo. O fechamento do mês anterior entra como ajuste.</p>
        </div>

        {banner && (
          <div
            role="status"
            data-testid="estado-lote"
            className={`rounded-lg border px-4 py-3 text-[13px] ${
              banner.tom === 'verde'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : banner.tom === 'ambar'
                  ? 'border-amber-200 bg-amber-50 text-amber-900'
                  : 'border-red-200 bg-red-50 text-red-800'
            }`}
          >
            <p className="font-semibold">{banner.titulo}</p>
            <p className="mt-1">{banner.detalhe}</p>
          </div>
        )}
        {!competencia && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-800" data-testid="estado-lote">
            <p className="font-semibold">Nenhuma carga salva no banco</p>
            <p className="mt-1">Importe o relatório "Gestão de escalas" do mês acima: o rascunho é salvo no banco automaticamente.</p>
          </div>
        )}
        {fonteBloqueante && (
          <div role="alert" data-testid="relatorio-mais-antigo" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-900">
            <p className="font-semibold">Relatório desta tela é mais antigo que o do banco</p>
            <p className="mt-1">{textoRelatorioMaisAntigo(fonteBloqueante, formatarDataHora)}</p>
            {onDescartarRelatorio && (
              <ModuleButton size="sm" variant="outline" className="mt-2" onClick={onDescartarRelatorio}>
                Descartar o relatório desta tela
              </ModuleButton>
            )}
          </div>
        )}
        {avisoParcial && lote?.status !== 'confirmado' && (
          <div role="alert" data-testid="aviso-parcial" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-900">
            {avisoParcial}
          </div>
        )}

        {competencia && (partes.length > 1 || (proxima && podeGerenciar)) && (
          <div className="space-y-2 rounded-lg border border-border px-4 py-3" data-testid="partes-do-mes">
            <p className="text-[13px] font-semibold">Partes de {competencia}</p>
            <div className="flex flex-wrap gap-2">
              {partes.map((p) => {
                const n = parteDoLote(p)
                const ativa = lote ? parteDoLote(lote) === n : false
                return (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={ativa}
                    onClick={() => setParteVista(n)}
                    className={`rounded-md border px-3 py-1.5 text-left text-[12px] ${ativa ? 'border-primary bg-primary/10 font-semibold' : 'border-border hover:bg-accent/40'}`}
                  >
                    {rotuloParte(p)} · {p.status === 'confirmado' ? 'confirmada' : 'rascunho'}
                  </button>
                )
              })}
            </div>
            {partesAusente && proxima && (
              <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-800">
                Falta aplicar a migration 181 (carga do mês em partes). Sem ela só existe uma parte por mês; o resto da Carga funciona normalmente.
              </div>
            )}
            {!partesAusente && proxima && podeGerenciar && (
              <div className="space-y-2 border-t border-border pt-2">
                <p className="text-[12px] text-muted-foreground">
                  A parte confirmada vai até {proxima.ultimoDiaCoberto.split('-').reverse().join('/')}. A {proxima.parte}ª parte é um lote separado com os dias seguintes; o ajuste do fechamento NÃO se repete nela e o extra do mês da parte anterior também não (se precisar, lance um extra nesta parte). Importe antes o relatório "Gestão de escalas" com esses dias.
                </p>
                <div className="flex flex-wrap items-end gap-2">
                  <label className="text-[12px] font-medium" htmlFor="inicio-nova-parte">
                    A {proxima.parte}ª parte começa em
                    <input
                      id="inicio-nova-parte"
                      type="date"
                      className="ml-2 h-9 rounded-md border border-border bg-background px-2 text-sm"
                      value={inicioNovaParte}
                      min={proxima.aPartirDeSugerido}
                      onChange={(ev) => setInicioNovaParte(ev.target.value)}
                    />
                  </label>
                  <ModuleButton size="sm" disabled={loading || construindo || dias.length === 0} onClick={() => void montarProximaParte()}>
                    Montar {proxima.parte}ª parte
                  </ModuleButton>
                </div>
                {erroNovaParte && <p role="alert" className="text-[13px] text-red-800">{erroNovaParte}</p>}
              </div>
            )}
          </div>
        )}
        {lote && parteDoLote(lote) > 1 && (
          <div data-testid="titulo-parte" className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-[13px] text-blue-900">
            <p className="font-semibold">{competencia} — {rotuloParte(lote)}</p>
            <p className="mt-1">
              {partes.some((p) => parteDoLote(p) < parteDoLote(lote) && p.status === 'confirmado')
                ? 'A parte anterior já está confirmada. Esta carga tem só os dias seguintes, sem o ajuste do fechamento e só com os extras lançados nesta parte.'
                : 'Esta carga tem só os dias seguintes à parte anterior.'}
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          {lote?.status !== 'confirmado' && (
            <ModuleButton
              size="sm"
              variant={lote ? 'outline' : undefined}
              disabled={loading || construindo || !competenciaImportada || dias.length === 0 || !!fonteBloqueante}
              title={fonteBloqueante ? 'Bloqueado: o relatório desta tela é mais antigo que o do banco. Importe o arquivo mais recente.' : undefined}
              onClick={() => void construirLote()}
            >
              <RefreshCw className="size-4" />
              {construindo ? 'Construindo...' : lote ? 'Recalcular rascunho' : 'Construir rascunho'}
            </ModuleButton>
          )}
          {lote?.status !== 'confirmado' && lote && (
            <span className="text-[12px] text-muted-foreground" data-testid="ajuda-recalcular">
              Use depois de registrar cobertura, confirmar rota ou lançar extra — recalcula com o relatório aberto nesta tela.
            </span>
          )}
          {lote?.status === 'rascunho' && (
            <ModuleButton
              size="sm"
              disabled={loading || lote.valorCentavos == null}
              onClick={() => {
                if (avisoParcial && !window.confirm('O relatório não traz o mês inteiro. Confirmar fecha esta competência com a carga PARCIAL. Confirmar mesmo assim?')) return
                void confirmarLote()
              }}
            >
              Confirmar lote
            </ModuleButton>
          )}
          {lote?.status === 'confirmado' && podeGerenciar && (
            <ModuleButton
              size="sm"
              variant="outline"
              disabled={loading || construindo || !competenciaImportada || dias.length === 0 || !!fonteBloqueante}
              onClick={() => void construirLote(extrasMes.extras, exclusoesMes.exclusoes, true)}
            >
              <RefreshCw className="size-4" />
              {construindo ? 'Recalculando...' : 'Recalcular para retificação'}
            </ModuleButton>
          )}
          {lote?.status === 'confirmado' && (
            <>
              <ModuleButton size="sm" variant="outline" disabled={gravandoFechamento} onClick={() => void gravarParaFechamento(lote)}>
                {gravandoFechamento ? 'Gravando...' : 'Gravar para o Fechamento'}
              </ModuleButton>
              <div className="w-full rounded-lg border border-border bg-muted/20 p-3">
                <p className="mb-2 text-[12px] font-semibold text-muted-foreground">Arquivos e comunicados</p>
                <div className="flex flex-wrap items-center gap-2">
                  <ModuleButton size="sm" variant="outline" onClick={() => setAgendasAberto(true)}>
                    <FileText className="size-4" />
                    Agendas a reenviar
                  </ModuleButton>
                  <ModuleButton size="sm" variant="outline" disabled={exportando} onClick={() => void exportarLote()}>
                    <FileSpreadsheet className="size-4" />
                    {exportando ? 'Gerando...' : 'Baixar Excel do lote'}
                  </ModuleButton>
                  <ModuleButton size="sm" variant="outline" onClick={() => setComunicadosAberto(true)}>
                    <FileText className="size-4" />
                    Comunicados aos colaboradores (PDF)
                  </ModuleButton>
                  <ModuleButton size="sm" variant="outline" disabled={!podeGerenciar} onClick={() => setArquivoRiocardAberto(true)}>
                    <FileText className="size-4" />
                    Arquivo Riocard
                  </ModuleButton>
                </div>
              </div>
            </>
          )}
          {loading && <span className="text-[13px] text-muted-foreground">Processando...</span>}
        </div>

        {lote?.status === 'rascunho' && lote.loteSubstituidoId && (
          <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-900" data-testid="retificacao-carga">
            <p className="font-semibold">Retificação da carga: revise as divergências antes de substituir o lote confirmado</p>
            <ul className="max-h-48 space-y-1 overflow-y-auto list-disc pl-5">
              {divergencias.filter(d => d.exigeAprovacao).map(d => (
                <li key={d.colaboradorId}>
                  {nomes.get(d.colaboradorId) ?? d.colaboradorId}: {d.camposAlterados.join(', ')}
                  {aprovacoes.some(a => a.colaboradorId === d.colaboradorId) ? ' — aprovada' : ''}
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2">
              {divergenciasPendentes.length > 0 && (
                <ModuleButton size="sm" variant="outline" disabled={loading} onClick={() => void aprovarDivergenciasRetificacao()}>
                  Aprovar {divergenciasPendentes.length} divergência(s)
                </ModuleButton>
              )}
              <ModuleButton size="sm" disabled={loading || divergenciasPendentes.length > 0} onClick={() => void confirmarRetificacao()}>
                Confirmar substituição
              </ModuleButton>
            </div>
          </div>
        )}

        {erro && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-800">
            {erro}
          </div>
        )}
        {avisoEscala && (
          <div role="alert" data-testid="aviso-escala" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-900">
            {avisoEscala}
          </div>
        )}
        {situacaoFechamento && (
          <div
            role={situacaoFechamento.ok ? 'status' : 'alert'}
            className={`rounded-lg border px-4 py-3 text-[13px] ${situacaoFechamento.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-800'}`}
          >
            {situacaoFechamento.texto}
          </div>
        )}
        {comunicadoErro && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-800">
            Comunicado: {comunicadoErro}
          </div>
        )}
        {erroExportacao && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-800">
            {erroExportacao}
          </div>
        )}

        {bloqueios && bloqueios.size > 0 && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-800">
            <p className="font-semibold">Fora da carga por problema no relatório (resolva e importe de novo)</p>
            <ul className="mt-1 list-disc pl-5">
              {[...bloqueios].map(([id, motivo]) => <li key={id}>{nomes.get(id) ?? id}: {motivo}</li>)}
            </ul>
          </div>
        )}

        {pendentesIds.length > 0 && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-800">
            <p className="font-semibold">Fora da carga: falta rota confirmada para algum posto do mês (resolva na aba Rotas a confirmar e recalcule)</p>
            <ul className="mt-1 list-disc pl-5">
              {pendentesIds.map((id) => <li key={id}>{nomes.get(id) ?? id}</li>)}
            </ul>
          </div>
        )}

        {resumoSeis.disponivel && (resumoSeis.semConferencia.length > 0 || resumoSeis.conferidasSemSeis.length > 0) && (
          <div className="space-y-2" data-testid="aviso-conferencia-seis">
            {resumoSeis.conferidasSemSeis.length > 0 && (
              <ListaConferenciaCarga
                destaque
                titulo={`${resumoSeis.conferidasSemSeis.length} ${resumoSeis.conferidasSemSeis.length === 1 ? 'pessoa na carga conferida SEM 6%' : 'pessoas na carga conferidas SEM 6%'} (não deveriam receber)`}
                itens={resumoSeis.conferidasSemSeis}
              />
            )}
            {resumoSeis.semConferencia.length > 0 && (
              <ListaConferenciaCarga
                titulo={`${resumoSeis.semConferencia.length} ${resumoSeis.semConferencia.length === 1 ? 'pessoa na carga sem conferência' : 'pessoas na carga sem conferência'} dos 6% no Alterdata`}
                itens={resumoSeis.semConferencia}
              />
            )}
          </div>
        )}

        <div className="space-y-3 rounded-lg border border-border px-4 py-3" data-testid="extras-mes">
          <div>
            <p className="text-[13px] font-semibold">Extra no mês (R$)</p>
            <p className="text-[12px] text-muted-foreground">
              Valor TOTAL (não por dia), com motivo, só para {competencia}{parteEmFoco > 1 ? ` — ${parteEmFoco}ª parte (entra só nesta parte)` : ''}. No mês seguinte começa vazio. Não é descontado nem creditado pelo Fechamento. {extrasMes.colunaCartao ? 'Escolha onde é carregado: Riocard (padrão) ou Jaé (deslocamentos entre contratos durante o dia).' : ''}
            </p>
          </div>
          {extrasMes.ausente && (
            <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-800">
              Falta aplicar a migration 176 (extras do mês). O resto da Carga funciona normalmente.
            </div>
          )}
          {extrasMes.erroLeitura && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800">{extrasMes.erroLeitura}</div>
          )}
          {!extrasMes.ausente && faltaMigrationParte && (
            <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-800">
              Falta aplicar a migration 188 para lançar extra nesta parte do mês. O resto da Carga funciona normalmente.
            </div>
          )}
          {!extrasMes.ausente && extrasEmFoco.length > 0 && (
            <ul className="space-y-1 text-[13px]">
              {extrasEmFoco.map((e) => {
                const noLote = !lote || lote.totaisPorColaborador.some((t) => t.colaboradorId === e.colaborador_id)
                return (
                  <li key={e.id} className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{nomes.get(e.colaborador_id) ?? e.colaborador_id}</span>
                    <span className="tabular-nums">{formatarCentavos(e.valor_centavos)}</span>
                    {e.cartao === 'jae' && <span className="rounded bg-violet-100 px-1.5 text-[11px] font-semibold text-violet-800">Pago no Jaé</span>}
                    <span className="text-muted-foreground">— {e.motivo}</span>
                    {!noLote && exclusoesMes.exclusoes.some((x) => x.colaborador_id === e.colaborador_id) && (
                      <span className="text-amber-700">(pessoa tirada desta carga: o extra não entra)</span>
                    )}
                    {!noLote && !exclusoesMes.exclusoes.some((x) => x.colaborador_id === e.colaborador_id) && <span className="text-amber-700">(fora deste lote: não entra até resolver a pendência da pessoa)</span>}
                    {podeGerenciar && !lancamentoTravado && (
                      <>
                        <button type="button" className="text-primary underline" onClick={() => editarExtra(e)}>Editar</button>
                        <button type="button" className="text-red-700 underline" disabled={extrasMes.salvando} onClick={() => void removerExtra(e.id)}>Remover</button>
                      </>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
          {podeGerenciar && !extrasMes.ausente && !lancamentoTravado && !faltaMigrationParte && (
            <div className={`grid gap-2 ${extrasMes.colunaCartao ? 'md:grid-cols-[2fr_1fr_1fr_3fr_auto]' : 'md:grid-cols-[2fr_1fr_3fr_auto]'}`}>
              <select
                aria-label="Pessoa do extra"
                className="h-9 rounded-md border border-border bg-background px-2 text-sm"
                value={extraPessoa}
                onChange={(ev) => setExtraPessoa(ev.target.value)}
              >
                <option value="">Pessoa...</option>
                {colaboradores.filter((c) => c.vt_optante).sort((a, b) => a.nome_completo.localeCompare(b.nome_completo, 'pt-BR')).map((c) => (
                  <option key={c.id} value={c.id}>{c.nome_completo}</option>
                ))}
              </select>
              <input
                aria-label="Extra no mês (R$)"
                className="h-9 rounded-md border border-border bg-background px-2 text-sm"
                placeholder="Valor (ex.: 15,00)"
                inputMode="decimal"
                value={extraValor}
                onChange={(ev) => setExtraValor(ev.target.value)}
              />
              {extrasMes.colunaCartao && (
                <select
                  aria-label="Extra pago em"
                  className="h-9 rounded-md border border-border bg-background px-2 text-sm"
                  value={extraCartao}
                  onChange={(ev) => setExtraCartao(ev.target.value === 'jae' ? 'jae' : 'riocard')}
                >
                  <option value="riocard">Pago em: Riocard</option>
                  <option value="jae">Pago em: Jaé</option>
                </select>
              )}
              <input
                aria-label="Motivo do extra"
                className="h-9 rounded-md border border-border bg-background px-2 text-sm"
                placeholder="Motivo (obrigatório)"
                value={extraMotivo}
                onChange={(ev) => setExtraMotivo(ev.target.value)}
              />
              <ModuleButton size="sm" disabled={extrasMes.salvando} onClick={() => void salvarExtra()}>
                {extrasMes.salvando ? 'Gravando...' : 'Gravar extra'}
              </ModuleButton>
            </div>
          )}
          {lancamentoTravado && (
            <p className="text-[12px] text-muted-foreground">Lote confirmado: o extra não pode mais ser alterado nesta parte.</p>
          )}
          {extraMensagem && (
            <p role={extraMensagem.ok ? 'status' : 'alert'} className={`text-[13px] ${extraMensagem.ok ? 'text-emerald-800' : 'text-red-800'}`}>{extraMensagem.texto}</p>
          )}
        </div>

        <div className="space-y-2 rounded-lg border border-border px-4 py-3" data-testid="tiradas-carga">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
            <p className="text-[13px] font-semibold">Tiradas desta carga</p>
            <p className="text-[12px] text-muted-foreground">
              Pessoa tirada só de {competencia || '—'} (ex.: já recebeu, vai sair). Sai do lote, do Excel, do Arquivo Riocard e do Fechamento; no mês seguinte volta ao normal.
            </p>
            </div>
            {podeGerenciar && !lancamentoTravado && !exclusoesMes.ausente && lote && (
              <button type="button" className="whitespace-nowrap text-[12px] text-red-700 underline" disabled={exclusoesMes.salvando} onClick={abrirTirar}>
                Tirar alguém desta carga
              </button>
            )}
          </div>
          {exclusoesMes.ausente && (
            <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[13px] text-amber-800">
              Falta aplicar a migration 180 (pessoas tiradas da carga). O resto da Carga funciona normalmente.
            </div>
          )}
          {exclusoesMes.erroLeitura && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-800">{exclusoesMes.erroLeitura}</div>
          )}
          {!exclusoesMes.ausente && exclusoesMes.exclusoes.length === 0 && (
            <p className="text-[13px] text-muted-foreground">Ninguém foi tirado desta carga.</p>
          )}
          {!exclusoesMes.ausente && exclusoesMes.exclusoes.length > 0 && (
            <ul className="space-y-1 text-[13px]">
              {exclusoesMes.exclusoes.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{nomes.get(e.colaborador_id) ?? e.colaborador_id}</span>
                  <span className="text-muted-foreground">— {e.motivo}</span>
                  <span className="text-[12px] text-muted-foreground">
                    por {e.excluido_por ? (nomes.get(e.excluido_por) ?? 'usuário ' + e.excluido_por.slice(0, 8)) : 'desconhecido'} em {formatarDataHora(e.excluido_em)}
                  </span>
                  {podeGerenciar && !lancamentoTravado && (
                    <button type="button" className="text-primary underline" disabled={exclusoesMes.salvando} onClick={() => void devolverACarga(e)}>
                      Devolver à carga
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {lancamentoTravado && exclusoesMes.exclusoes.length > 0 && (
            <p className="text-[12px] text-muted-foreground">Lote confirmado: não dá mais para tirar nem devolver ninguém nesta competência.</p>
          )}
          {exclusaoMensagem && (
            <p role={exclusaoMensagem.ok ? 'status' : 'alert'} className={`text-[13px] ${exclusaoMensagem.ok ? 'text-emerald-800' : 'text-red-800'}`}>{exclusaoMensagem.texto}</p>
          )}
        </div>

        {lote && (
          <>
            <div className={`rounded-lg border px-4 py-3 text-[13px] ${lote.status === 'confirmado' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-blue-200 bg-blue-50 text-blue-800'}`}>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge variant={lote.status === 'confirmado' ? 'success' : 'info'}>{lote.status === 'confirmado' ? 'Confirmado' : 'Rascunho'}</StatusBadge>
                <span className="font-semibold">{lote.linhas.length} dia(s) · total {valor(lote.valorCentavos)}</span>
              </div>
              {lote.confirmacao && <p className="mt-1 text-[12px]">Confirmado em {formatarDataHora(lote.confirmacao.confirmadaEm)}</p>}
              <details className="mt-2 text-[12px]">
                <summary className="cursor-pointer select-none">Detalhes técnicos</summary>
                <p className="mt-1 break-all">versão {lote.versaoConteudo} · ID: {lote.id}</p>
                <p className="mt-1 break-all opacity-80" title={lote.conteudoHash}>SHA-256: {lote.conteudoHash}</p>
              </details>
            </div>

            {lote.pendencias.length > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-800">
                <p className="font-semibold">Pendências do lote</p>
                <ul className="mt-1 list-disc pl-5">
                  {lote.pendencias.map((pendencia) => (
                    <li key={pendencia.id}>
                      {pendencia.colaboradorId ? `${nomes.get(pendencia.colaboradorId) ?? pendencia.colaboradorId}: ` : ''}{pendencia.mensagem}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full min-w-[1000px] table-fixed text-sm">
                <ColunasTabela larguras={lote.status === 'confirmado' ? ['27%', '11%', '14%', '10%', '13%', '11%', '14%'] : ['32%', '13%', '16%', '11%', '14%', '14%']} />
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-left text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    <th
                      className="px-4 py-2.5"
                      aria-sort={sentidoNome === 'asc' ? 'ascending' : sentidoNome === 'desc' ? 'descending' : 'none'}
                    >
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 uppercase tracking-wide"
                        onClick={() => setSentidoNome(proximoSentidoNome(sentidoNome))}
                        title="Ordenar por nome (A→Z, Z→A, ordem original)"
                      >
                        Colaborador
                        {sentidoNome === 'asc' ? <ArrowUp className="size-3" /> : sentidoNome === 'desc' ? <ArrowDown className="size-3" /> : <ArrowUpDown className="size-3 opacity-50" />}
                      </button>
                    </th>
                    <th className="px-4 py-2.5">Situação</th>
                    <th className="px-4 py-2.5 text-right">Valor dos dias</th>
                    <th className="px-4 py-2.5 text-right">Ajuste</th>
                    <th className="px-4 py-2.5 text-right">Extra no mês</th>
                    <th className="px-4 py-2.5 text-right">Valor final</th>
                    {lote.status === 'confirmado' && <th className="px-4 py-2.5"><span className="sr-only">Comunicado</span></th>}
                  </tr>
                </thead>
                <tbody>
                  {totaisOrdenados.map((total) => (
                    <tr key={total.colaboradorId} className="border-b border-border last:border-0 hover:bg-accent/40">
                      <td className="px-4 py-2.5 font-medium">
                        <button
                          type="button"
                          className="text-left text-primary underline-offset-2 hover:underline focus-visible:underline"
                          onClick={() => setEscalaAberta(total.colaboradorId)}
                          aria-label={`Ver a escala de ${nomes.get(total.colaboradorId) ?? total.colaboradorId}`}
                          title="Ver a escala do mês"
                        >
                          {nomes.get(total.colaboradorId) ?? total.colaboradorId}
                        </button>
                      </td>
                      <td className="px-4 py-2.5">
                        <StatusBadge variant={total.status === 'completo' ? 'success' : 'warning'}>{total.status === 'completo' ? 'Pronto' : 'Pendente'}</StatusBadge>
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{formatarCentavos(total.necessidadeCentavos)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{formatarCentavos(total.ajusteCentavos - (total.extraMensalCentavos ?? 0))}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums" title={total.extraMensalMotivo}>
                        {total.extraMensalCentavos ? formatarCentavos(total.extraMensalCentavos) : '—'}
                        {(total.extraMensalJaeCentavos ?? 0) > 0 && (
                          <span className="block text-[11px] text-violet-700">pago no Jaé</span>
                        )}
                        {total.extraMensalCentavos && total.necessidadeCentavos === 0 && (
                          <span className="block text-[11px] text-amber-700">só extra, sem dias de trabalho</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{valor(total.valorCentavos)}</td>
                      {lote.status === 'confirmado' && (
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            className="whitespace-nowrap text-[12px] text-primary underline"
                            aria-label={`Comunicado (PDF) de ${nomes.get(total.colaboradorId) ?? total.colaboradorId}`}
                            disabled={comunicadoGerando != null}
                            onClick={() => void baixarComunicadoDe(total.colaboradorId)}
                          >
                            {comunicadoGerando === total.colaboradorId ? 'Gerando...' : 'Comunicado (PDF)'}
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
      {lote && escalaAberta && (() => {
        const total = lote.totaisPorColaborador.find((t) => t.colaboradorId === escalaAberta)
        if (!total) return null
        return (
          <VtEscalaColaboradorDialog
            open
            onOpenChange={(aberto) => { if (!aberto) setEscalaAberta(null) }}
            colaboradorId={escalaAberta}
            nome={nomes.get(escalaAberta) ?? escalaAberta}
            competencia={lote.competencia}
            linhas={lote.linhas.filter((l) => l.colaboradorId === escalaAberta)}
            total={total}
            nomePosto={nomePostoCurto}
            marcasEmMemoria={escala?.competencia === lote.competencia ? escala.porColaborador.get(escalaAberta) ?? null : null}
          />
        )
      })()}
      <Dialog open={tirarAberto} onOpenChange={(aberto) => { if (!aberto) { setTirarAberto(false); setTirarPessoa(null) } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tirar alguém desta carga</DialogTitle>
            <DialogDescription>
              Só vale para {competencia}. A pessoa sai do lote, do Excel, do Arquivo Riocard e do Fechamento deste mês, e o extra do mês dela também não entra. O motivo e quem tirou ficam registrados.
            </DialogDescription>
          </DialogHeader>
          {tirarPessoa ? (
            <p className="text-[13px]">
              Pessoa: <strong>{nomes.get(tirarPessoa) ?? tirarPessoa}</strong>{' '}
              <button type="button" className="text-primary underline" onClick={() => setTirarPessoa(null)}>trocar</button>
            </p>
          ) : (
            <div className="space-y-2">
              <label className="block text-[13px] font-medium" htmlFor="busca-tirar-carga">Pessoa do lote</label>
              <input
                id="busca-tirar-carga"
                className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
                placeholder="Digite parte do nome"
                value={tirarBusca}
                onChange={(ev) => setTirarBusca(ev.target.value)}
              />
              <ul className="max-h-48 overflow-y-auto rounded-md border border-border text-[13px]">
                {candidatosTirar.length === 0 && <li className="px-2 py-1.5 text-muted-foreground">Ninguém encontrado no lote.</li>}
                {candidatosTirar.map((c) => (
                  <li key={c.id}>
                    <button type="button" className="w-full px-2 py-1.5 text-left hover:bg-accent/40" onClick={() => { setTirarPessoa(c.id); setTirarErro(null) }}>
                      {c.nome}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <label className="block text-[13px] font-medium" htmlFor="motivo-tirar-carga">Motivo (obrigatório)</label>
          <input
            id="motivo-tirar-carga"
            className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
            placeholder="Ex.: já recebeu o VT por fora"
            value={tirarMotivo}
            onChange={(ev) => setTirarMotivo(ev.target.value)}
          />
          {tirarErro && <p role="alert" className="text-[13px] text-red-800">{tirarErro}</p>}
          <DialogFooter>
            <ModuleButton size="sm" variant="outline" onClick={() => setTirarAberto(false)}>Cancelar</ModuleButton>
            <ModuleButton size="sm" onClick={() => void confirmarTirar()}>Tirar da carga</ModuleButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {lote?.status === 'confirmado' && agendasAberto && (
        <VtAgendasReenvioDialog
          open={agendasAberto}
          onOpenChange={setAgendasAberto}
          lote={lote}
          nomes={nomes}
          nomePosto={nomePostoCurto}
          marcasEmMemoria={escala?.competencia === lote.competencia ? escala.porColaborador : null}
          podeGerenciar={podeGerenciar}
        />
      )}
      {lote?.status === 'confirmado' && comunicadosAberto && (
        <VtComunicadosDialog
          open
          onOpenChange={setComunicadosAberto}
          lote={lote}
          nomes={nomes}
          nomePosto={nomePostoCurto}
          marcasEmMemoria={escala?.competencia === lote.competencia ? escala.porColaborador : null}
        />
      )}
      {lote?.status === 'confirmado' && podeGerenciar && (
        <VtArquivoRiocardDialog open={arquivoRiocardAberto} onOpenChange={setArquivoRiocardAberto} lote={lote} nomes={nomes} />
      )}
    </ModuleCard>
  )
}
