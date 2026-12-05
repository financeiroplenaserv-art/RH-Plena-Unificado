import { useEffect, useMemo, useState } from 'react'
import { ExternalLink, Route, Trash2, AlertTriangle, GitBranch } from 'lucide-react'
import { toast } from 'sonner'
import { Input } from '@/components/ui/input'
import { filtrarTrajetos, postosDistintos } from '@/lib/vt/ordenarPorNome'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { StatusBadge } from '@/components/corh/StatusBadge'
import { EmptyState } from '@/components/corh/EmptyState'
import { ConfirmDialog } from '@/components/corh/ConfirmDialog'
import { ModuleCard, ModuleButton } from '@/components/layout/ModuleShell'
import { DepartamentoAutocomplete } from '@/components/DepartamentoAutocomplete'
import { hojeBrasil } from '@/lib/utils'
import { LEGADO_TRAJETO_SOMENTE_LEITURA } from '@/lib/vt/modo'
import { bilhetesVigentes, custoDiaBilhetesCentavos, formatarCentavos, parseValorCentavos, textoValorReais } from '@/lib/vt/bilhetes'
import {
  custoDiaTrajetoCentavos,
  escopoSugerido,
  avisoBilheteIncompativel,
} from '@/lib/vt/trajetos'
import { avisoCidadeDivergeDoCep, enderecoSemRua, linkGoogleMapsTransito, precisaoDoEndereco, textoDestinoPosto, textoOrigemCasa } from '@/lib/vt/enderecos'
import { VtRevisaoRota } from '@/pages/vt/VtRevisaoRota'
import { ColunasTabela } from './ColunasTabela'
import { RepositorioItinerarioSupabase } from '@/lib/vt/repositorioItinerarioSupabase'
import type { DecisaoRotaResumo } from '@/lib/vt/rotasAConfirmar'
import { linhasOrcadasDoItinerario, type LinhasOrcadasVT } from '@/lib/vt/linhasOrcadas'
import { BuRiocardBadge } from '@/pages/vt/BuRiocardBadge'
import { ConsultaRiocardAcoes } from '@/pages/vt/ConsultaRiocardAcoes'
import { fatosCartaoDoCadastro } from '@/lib/vt/motor/adaptadorItinerario'
import type { InfoColaboradorTrajeto, NovoTrajetoVT, VtColaborador, VtDepartamento, VtTrajetoComDetalhes } from '@/hooks/useVt'
import type { PrecisaoOrigemVT, VtBilhete } from '@/types/vt'

// Aba Trajetos do VT (Fase 1): uma linha por par colaborador × posto. A
// precificação é por bilhete nomeado com valor diário (modelo de 21/10/2026,
// plano §2d; "combinação" virou "bilhete" — migration 156): bilhete 1
// obrigatório + bilhete 2 opcional, custo = soma. O trajeto só entra no
// cálculo depois de confirmado pelo RH — "importação nunca grava palpite"
// (AGENTS.md §12, plano §4). O escopo é informacional e não aparece como fato
// quando a cidade do posto está ausente.

interface LinhaTrajeto {
  chave: string
  colaboradorId: string
  nomeColaborador: string
  /** Status quando o colaborador NÃO está na lista de ativos (ex.: 'Afastado') — vira selo na linha. */
  statusColaborador: string | null
  departamentoId: string
  nomePosto: string
  /** Posto ATUAL do cadastro (lista de ativos) — compara com o posto do trajeto gravado para o aviso de mudança de posto. */
  cadastroDepartamentoId: string | null
  cadastroDepartamentoTexto: string | null
  enderecoCasa: string | null
  cidadeCasa: string | null
  cepCasa: string | null
  cpf: string | null
  enderecoPosto: string | null
  cidadePosto: string | null
  /** Situação do BU na Riocard (migration 167; null = não consultado ou colaborador fora da lista de ativos). */
  buAtivado: boolean | null
  buSituacao: string | null
  /** Data da consulta da Riocard (colaboradores.vt_bu_consultado_em). */
  buConsultadoEm: string | null
  /** Exceção da empresa "pagar tarifa cheia" (migration 174); false = integração presumida. */
  tarifaCheia: boolean
  tarifaCheiaMotivo: string | null
  trajeto: VtTrajetoComDetalhes | null // null = sugestão ainda não gravada
}

interface VtTrajetosTabProps {
  colaboradores: VtColaborador[]
  departamentos: VtDepartamento[]
  bilhetes: VtBilhete[]
  trajetos: VtTrajetoComDetalhes[]
  /** Nome/status dos colaboradores de trajeto fora da lista de ativos (afastados/inativos). */
  extrasTrajeto: Map<string, InfoColaboradorTrajeto>
  loading: boolean
  usuarioId: string
  podeGerenciar: boolean
  /** Mostra "Consultar na Riocard" + "Copiar CPF" (só com `colaborador.ver_cpf_completo`). */
  podeVerCpf?: boolean
  salvarTrajeto: (dados: NovoTrajetoVT, opcoes?: { desconfirmar?: boolean }) => Promise<string | null>
  confirmarTrajeto: (id: string, usuarioId: string) => Promise<boolean>
  removerTrajeto: (id: string) => Promise<boolean>
  recarregarTrajetos: () => Promise<boolean>
}

const NENHUM = '__nenhum__'

/**
 * Precisão da origem pelo endereço ATUAL do cadastro. A gravada no trajeto é a do
 * dia em que ele foi criado e não muda quando o endereço é corrigido (caso Alcemir,
 * 26/11/2026: o número chegou do e-Contador e o aviso "Endereço incompleto" seguia).
 */
function precisaoAtual(linha: LinhaTrajeto): PrecisaoOrigemVT {
  if (linha.enderecoCasa?.trim()) return precisaoDoEndereco(linha.enderecoCasa)
  return linha.trajeto?.precisao_origem ?? 'bairro'
}

export function VtTrajetosTab({
  colaboradores,
  departamentos,
  bilhetes,
  trajetos,
  extrasTrajeto,
  loading,
  usuarioId,
  podeGerenciar,
  podeVerCpf = false,
  salvarTrajeto,
  confirmarTrajeto,
  removerTrajeto,
  recarregarTrajetos,
}: VtTrajetosTabProps) {
  const podeEditarLegado = podeGerenciar && !LEGADO_TRAJETO_SOMENTE_LEITURA
  const hoje = hojeBrasil()
  // Edições por linha: bilhetes + valor extra (texto do input, "2,00").
  const [edicoes, setEdicoes] = useState<Record<string, { b1: string; b2: string; extra: string }>>({})
  // Visibilidade do 2º bilhete por linha (poucos colaboradores usam — não
  // ocupa a tela de todo mundo). Padrão: visível só quando o trajeto gravado
  // já tem bilhete_2_id (dado gravado nunca é escondido).
  const [mostrarB2, setMostrarB2] = useState<Record<string, boolean>>({})
  const [editandoComposicao, setEditandoComposicao] = useState<Record<string, boolean>>({})
  const [dialogAberto, setDialogAberto] = useState(false)
  const [excluindo, setExcluindo] = useState<LinhaTrajeto | null>(null)
  const [novoColaboradorId, setNovoColaboradorId] = useState('')
  const [novoDepartamentoId, setNovoDepartamentoId] = useState('')
  const [novoB1, setNovoB1] = useState('')
  const [novoB2, setNovoB2] = useState('')
  const [novoExtra, setNovoExtra] = useState('')
  const [temB2, setTemB2] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [revisando, setRevisando] = useState<LinhaTrajeto | null>(null)
  const [mostrarHistorico, setMostrarHistorico] = useState(false)
  const [filtroNome, setFiltroNome] = useState('')
  const [filtroPosto, setFiltroPosto] = useState('')
  // Linhas orçadas (evidência salva) por trajeto, carregadas em lote.
  const [linhasOrcadas, setLinhasOrcadas] = useState<Map<string, LinhasOrcadasVT>>(new Map())
  const [situacaoEvidencias, setSituacaoEvidencias] = useState<'carregando' | 'pronta' | 'erro'>('carregando')
  const [resumoDecisoes, setResumoDecisoes] = useState<Map<string, DecisaoRotaResumo>>(new Map())
  // Confirmada = revisão de rota mais recente confirmada com itinerário e preço; sem revisão, vale o trajeto legado.
  const linhaConfirmada = (linha: { trajeto?: { id: string; status: string } | null }) => {
    const revisao = linha.trajeto ? resumoDecisoes.get(linha.trajeto.id) : undefined
    return revisao
      ? revisao.status === 'confirmada' && !!revisao.itinerarioId && revisao.custoDiarioCentavos != null
      : linha.trajeto?.status === 'confirmado'
  }
  const chaveTrajetos = useMemo(() => trajetos.map((t) => t.id).sort().join(','), [trajetos])
  // Revisar a rota grava uma revisão nova sem mudar os ids dos trajetos: ao
  // fechar a revisão, recarrega as linhas orçadas (senão a tela mostra a
  // evidência anterior até recarregar a página).
  const [versaoEvidencias, setVersaoEvidencias] = useState(0)
  const fecharRevisao = () => {
    setRevisando(null)
    setVersaoEvidencias((v) => v + 1)
  }
  useEffect(() => {
    let ativo = true
    const ids = chaveTrajetos ? chaveTrajetos.split(',') : []
    if (ids.length === 0) {
      setLinhasOrcadas(new Map())
      setSituacaoEvidencias('pronta')
      return
    }
    setSituacaoEvidencias('carregando')
    const repositorio = new RepositorioItinerarioSupabase()
    // Situação e preço da revisão de rota mais recente: valem sobre o trajeto
    // legado (que fica 'sugerido' e sem bilhete quando nasce pela revisão).
    repositorio
      .buscarResumoDecisoesPorTrajetos(ids)
      .then((resumos) => { if (ativo) setResumoDecisoes(resumos) })
      .catch((erro) => {
        console.error('Erro ao carregar a situação das rotas revisadas', erro)
        if (ativo) setResumoDecisoes(new Map())
      })
    repositorio
      .buscarEvidenciasPorTrajetos(ids)
      .then((evidencias) => {
        if (!ativo) return
        const mapa = new Map<string, LinhasOrcadasVT>()
        for (const [trajetoId, evidencia] of evidencias) {
          const linhas = linhasOrcadasDoItinerario(evidencia.itinerario)
          if (linhas) mapa.set(trajetoId, linhas)
        }
        setLinhasOrcadas(mapa)
        setSituacaoEvidencias('pronta')
      })
      .catch((erro) => {
        console.error('Erro ao carregar as linhas orçadas dos trajetos', erro)
        if (ativo) {
          setLinhasOrcadas(new Map())
          setSituacaoEvidencias('erro')
        }
      })
    return () => {
      ativo = false
    }
  }, [chaveTrajetos, versaoEvidencias])

  // Opções dos selects: os vigentes hoje. Bilhete referenciado por trajeto
  // gravado que saiu de vigor continua aparecendo (selo "vigência antiga")
  // para o select não ficar vazio — trocar por um vigente atualiza o custo.
  const vigentes = useMemo(() => bilhetesVigentes(bilhetes, hoje), [bilhetes, hoje])

  const nomePosto = (depId: string, nomeTexto?: string | null) =>
    departamentos.find((d) => d.id === depId)?.nome_curto?.trim() ||
    departamentos.find((d) => d.id === depId)?.nome.trim() ||
    nomeTexto?.trim() ||
    '—'

  const linhas = useMemo<LinhaTrajeto[]>(() => {
    const porChave = new Map<string, LinhaTrajeto>()
    for (const t of trajetos) {
      const colab = t.colaborador ?? colaboradores.find((c) => c.id === t.colaborador_id) ?? null
      // Cadastro atual (lista de ativos) — base do aviso de mudança de posto.
      // O embed t.colaborador não traz departamento_id.
      const cadastro = colaboradores.find((c) => c.id === t.colaborador_id) ?? null
      const extra = colab ? null : (extrasTrajeto.get(t.colaborador_id) ?? null)
      const dep = t.departamento ?? departamentos.find((d) => d.id === t.departamento_id) ?? null
      porChave.set(`${t.colaborador_id}|${t.departamento_id}`, {
        chave: t.id,
        colaboradorId: t.colaborador_id,
        nomeColaborador: colab?.nome_completo ?? extra?.nome_completo ?? '—',
        statusColaborador: colab ? null : (extra?.status ?? null),
        departamentoId: t.departamento_id,
        nomePosto: dep ? nomePosto(dep.id, dep.nome) : '—',
        cadastroDepartamentoId: cadastro?.departamento_id ?? null,
        cadastroDepartamentoTexto: cadastro?.departamento ?? null,
        enderecoCasa: colab?.endereco ?? null,
        cidadeCasa: colab?.cidade ?? null,
        cepCasa: colab?.cep ?? null,
        cpf: cadastro?.cpf ?? null,
        enderecoPosto: dep?.endereco ?? null,
        cidadePosto: dep?.cidade ?? null,
        buAtivado: colab?.vt_bu_ativado ?? null,
        buSituacao: colab?.vt_bu_situacao ?? null,
        buConsultadoEm: cadastro?.vt_bu_consultado_em ?? null,
        tarifaCheia: cadastro?.vt_tarifa_cheia === true,
        tarifaCheiaMotivo: cadastro?.vt_tarifa_cheia_motivo ?? null,
        trajeto: t,
      })
    }
    // Sugestão padrão: optante × posto atual do cadastro. NÃO lê
    // locais_trabalho_diario (mapeamento local→departamento é fuzzy —
    // descoberta por escala fica para a Fase 2).
    for (const c of colaboradores) {
      if (!c.vt_optante || !c.departamento_id) continue
      const chavePar = `${c.id}|${c.departamento_id}`
      if (porChave.has(chavePar)) continue
      const dep = departamentos.find((d) => d.id === c.departamento_id) ?? null
      porChave.set(chavePar, {
        chave: `sug:${chavePar}`,
        colaboradorId: c.id,
        nomeColaborador: c.nome_completo,
        statusColaborador: null,
        departamentoId: c.departamento_id,
        nomePosto: dep ? nomePosto(dep.id, c.departamento) : (c.departamento ?? '—'),
        cadastroDepartamentoId: c.departamento_id,
        cadastroDepartamentoTexto: c.departamento,
        enderecoCasa: c.endereco,
        cidadeCasa: c.cidade,
        cepCasa: c.cep ?? null,
        cpf: c.cpf ?? null,
        enderecoPosto: dep?.endereco ?? null,
        cidadePosto: dep?.cidade ?? null,
        buAtivado: c.vt_bu_ativado ?? null,
        buSituacao: c.vt_bu_situacao ?? null,
        buConsultadoEm: c.vt_bu_consultado_em ?? null,
        tarifaCheia: c.vt_tarifa_cheia === true,
        tarifaCheiaMotivo: c.vt_tarifa_cheia_motivo ?? null,
        trajeto: null,
      })
    }
    return Array.from(porChave.values())
      .filter((linha) => mostrarHistorico || linha.statusColaborador !== 'Inativo' && linha.statusColaborador !== 'Afastado')
      .sort((a, b) => a.nomeColaborador.localeCompare(b.nomeColaborador, 'pt-BR')
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trajetos, colaboradores, departamentos, extrasTrajeto, mostrarHistorico])

  const postosDaTabela = useMemo(() => postosDistintos(linhas), [linhas])
  const linhasVisiveis = useMemo(
    () => filtrarTrajetos(linhas, { nome: filtroNome, posto: filtroPosto }),
    [linhas, filtroNome, filtroPosto],
  )

  const valoresDa = (linha: LinhaTrajeto) =>
    edicoes[linha.chave] ?? {
      b1: linha.trajeto?.bilhete_id ?? '',
      b2: linha.trajeto?.bilhete_2_id ?? '',
      extra: textoValorReais(linha.trajeto?.valor_extra_centavos),
    }

  /** Opções do select da linha: vigentes + os referenciados pelo trajeto (antigos). */
  const opcoesDa = (linha: LinhaTrajeto): { id: string; nome: string; antigo: boolean }[] => {
    const base = vigentes.map((b) => ({ id: b.id, nome: b.nome, antigo: false }))
    const valores = valoresDa(linha)
    for (const id of [valores.b1, valores.b2]) {
      if (id && !base.some((o) => o.id === id)) {
        const ref = bilhetes.find((b) => b.id === id)
        if (ref) base.push({ id: ref.id, nome: ref.nome, antigo: true })
      }
    }
    return base
  }

  /** Extra da linha em centavos: o texto do input; vazio = 0; texto inválido cai no valor gravado. */
  const extraDaLinha = (linha: LinhaTrajeto, valores: { extra: string }): number => {
    const texto = valores.extra.trim()
    if (!texto) return 0
    return parseValorCentavos(texto) ?? (linha.trajeto?.valor_extra_centavos ?? 0)
  }

  const dadosDaLinha = (linha: LinhaTrajeto, valores: { b1: string; b2: string; extra: string }): NovoTrajetoVT => ({
    colaborador_id: linha.colaboradorId,
    departamento_id: linha.departamentoId,
    bilhete_id: valores.b1,
    bilhete_2_id: valores.b2 || null,
    escopo: linha.trajeto?.escopo ?? escopoSugerido(linha.cidadeCasa, linha.cidadePosto),
    precisao_origem: precisaoAtual(linha),
    valor_extra_centavos: extraDaLinha(linha, valores),
    observacao: linha.trajeto?.observacao ?? null,
  })

  // Trajeto já gravado: salva na troca do bilhete (mesmo padrão de antes).
  // Sugestões (ainda não gravadas) só persistem no "Confirmar".
  // Troca de bilhete em trajeto CONFIRMADO exige reconfirmação (o preço muda):
  // o UPDATE grava desconfirmar — a linha volta a "A confirmar".
  const editar = (linha: LinhaTrajeto, parcial: Partial<{ b1: string; b2: string }>) => {
    const valores = { ...valoresDa(linha), ...parcial }
    // O 2º nunca repete o 1º (CHECK bilhete_2_id <> bilhete_id).
    if (valores.b1 && valores.b1 === valores.b2) valores.b2 = ''
    setEdicoes((atual) => ({ ...atual, [linha.chave]: valores }))
    if (linha.trajeto && podeEditarLegado && valores.b1) {
      const t = linha.trajeto
      const bilheteMudou = t.bilhete_id !== valores.b1 || (t.bilhete_2_id ?? '') !== valores.b2
      salvarTrajeto(dadosDaLinha(linha, valores), {
        desconfirmar: t.status === 'confirmado' && bilheteMudou,
      }).then((id) => {
        if (id) recarregarTrajetos()
      })
    }
  }

  // Valor extra manual (migration 166 — decisão da gestora, 27/10/2026): a
  // digitação só edita o estado; a gravação é no blur, com a MESMA regra do
  // bilhete — trajeto confirmado com extra alterado volta a "A confirmar".
  const editarExtra = (linha: LinhaTrajeto, texto: string) => {
    setEdicoes((atual) => ({ ...atual, [linha.chave]: { ...valoresDa(linha), extra: texto } }))
  }

  const salvarExtra = (linha: LinhaTrajeto) => {
    const valores = valoresDa(linha)
    const texto = valores.extra.trim()
    const extraCent = texto === '' ? 0 : parseValorCentavos(texto)
    if (extraCent == null) {
      toast.error('Valor extra inválido — use por exemplo 2,00')
      return
    }
    if (extraCent > 100000) {
      toast.error('Valor extra acima do teto de R$ 1.000,00 por dia')
      return
    }
    // Normaliza a exibição ("2" → "2,00").
    setEdicoes((atual) => ({ ...atual, [linha.chave]: { ...valores, extra: textoValorReais(extraCent) } }))
    if (!linha.trajeto || !podeEditarLegado || !valores.b1) return
    const t = linha.trajeto
    if ((t.valor_extra_centavos ?? 0) === extraCent) return
    salvarTrajeto(dadosDaLinha(linha, { ...valores, extra: textoValorReais(extraCent) }), {
      desconfirmar: t.status === 'confirmado',
    }).then((id) => {
      if (id) recarregarTrajetos()
    })
  }

  const confirmar = async (linha: LinhaTrajeto) => {
    if (LEGADO_TRAJETO_SOMENTE_LEITURA) return
    const valores = valoresDa(linha)
    if (!linha.trajeto && !valores.b1) return
    const textoExtra = valores.extra.trim()
    if (textoExtra && parseValorCentavos(textoExtra) == null) {
      toast.error('Valor extra inválido — use por exemplo 2,00')
      return
    }
    setSalvando(true)
    if (linha.trajeto) {
      await confirmarTrajeto(linha.trajeto.id, usuarioId)
    } else {
      const id = await salvarTrajeto(dadosDaLinha(linha, valores))
      if (id) await confirmarTrajeto(id, usuarioId)
    }
    await recarregarTrajetos()
    setSalvando(false)
  }

  const abrirRota = (linha: LinhaTrajeto) => {
    const origem = textoOrigemCasa(linha.enderecoCasa, linha.cidadeCasa, linha.cepCasa)
    const dep = departamentos.find((d) => d.id === linha.departamentoId)
    const destino = dep
      ? textoDestinoPosto(dep)
      : [linha.enderecoPosto, linha.cidadePosto].filter(Boolean).join(', ') || linha.nomePosto
    window.open(linkGoogleMapsTransito(origem, destino), '_blank', 'noopener,noreferrer')
  }

  const custoDaLinha = (linha: LinhaTrajeto): number | null => {
    if (linha.trajeto && !edicoes[linha.chave]) {
      return custoDiaTrajetoCentavos(linha.trajeto, bilhetes, hoje)
    }
    const valores = valoresDa(linha)
    const b1 = vigentes.find((b) => b.id === valores.b1)
    if (!b1) return null
    const b2 = valores.b2 ? (vigentes.find((b) => b.id === valores.b2) ?? null) : null
    if (valores.b2 && !b2) return null
    return custoDiaBilhetesCentavos(b1, b2) + extraDaLinha(linha, valores)
  }

  const optantes = useMemo(() => colaboradores.filter((c) => c.vt_optante), [colaboradores])

  const salvarNovo = async () => {
    if (LEGADO_TRAJETO_SOMENTE_LEITURA) return
    const colab = colaboradores.find((c) => c.id === novoColaboradorId)
    if (!colab || !novoDepartamentoId || !novoB1) return
    const textoExtra = novoExtra.trim()
    const extraCent = textoExtra === '' ? 0 : parseValorCentavos(textoExtra)
    if (extraCent == null) {
      toast.error('Valor extra inválido — use por exemplo 2,00')
      return
    }
    if (extraCent > 100000) {
      toast.error('Valor extra acima do teto de R$ 1.000,00 por dia')
      return
    }
    const dep = departamentos.find((d) => d.id === novoDepartamentoId)
    setSalvando(true)
    const id = await salvarTrajeto({
      colaborador_id: colab.id,
      departamento_id: novoDepartamentoId,
      bilhete_id: novoB1,
      bilhete_2_id: novoB2 || null,
      escopo: escopoSugerido(colab.cidade, dep?.cidade ?? null),
      precisao_origem: precisaoDoEndereco(colab.endereco),
      valor_extra_centavos: extraCent,
    })
    setSalvando(false)
    if (id) {
      await recarregarTrajetos()
      setDialogAberto(false)
      setNovoColaboradorId('')
      setNovoDepartamentoId('')
      setNovoB1('')
      setNovoB2('')
      setNovoExtra('')
      setTemB2(false)
      toast.success('Trajeto adicionado — confira a rota e confirme')
    }
  }

  const confirmarExclusao = async () => {
    if (LEGADO_TRAJETO_SOMENTE_LEITURA || !excluindo?.trajeto) return
    const ok = await removerTrajeto(excluindo.trajeto.id)
    if (ok) await recarregarTrajetos()
    setExcluindo(null)
  }

  const selectBilhete = (
    linha: LinhaTrajeto,
    campo: 'b1' | 'b2',
    valor: string,
    opcoes: { id: string; nome: string; antigo: boolean }[]
  ) => (
    <Select
      value={campo === 'b2' ? valor || NENHUM : valor}
      disabled={!podeEditarLegado || salvando}
      onValueChange={(v) => {
        editar(linha, { [campo]: v === NENHUM ? '' : v })
        // "Nenhum" no 2º recolhe o select — volta ao estado simples da linha.
        if (campo === 'b2' && v === NENHUM) {
          setMostrarB2((atual) => ({ ...atual, [linha.chave]: false }))
        }
      }}
    >
      <SelectTrigger className="h-8 w-52 text-[13px]">
        <SelectValue placeholder={campo === 'b1' ? 'Escolha o bilhete' : 'Nenhum'} />
      </SelectTrigger>
      <SelectContent>
        {campo === 'b2' && <SelectItem value={NENHUM}>Nenhum</SelectItem>}
        {opcoes
          .filter((o) => campo === 'b2' && o.id === valoresDa(linha).b1 ? false : true)
          .map((o) => (
            <SelectItem key={o.id} value={o.id}>
              {o.nome}
              {o.antigo ? ' (vigência antiga)' : ''}
            </SelectItem>
          ))}
      </SelectContent>
    </Select>
  )

  return (
    <div className="space-y-4">
      <ModuleCard>
        <p className="text-[13px] text-muted-foreground">
          Abra a rota no Google Maps e confira o trajeto real. Use <strong>Editar composição</strong> para
          escolher um ou dois bilhetes e, se necessário, um valor extra. Depois confirme o trajeto:
          somente os <strong>confirmados pelo RH</strong> entram no custo do dia.
        </p>
      </ModuleCard>

      <ModuleCard
        title="Trajetos casa → posto"
        description={`${linhas.filter(linhaConfirmada).length} confirmados de ${linhas.length} pares`}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-[13px] text-muted-foreground">
            <input
              type="checkbox"
              className="size-4"
              checked={mostrarHistorico}
              onChange={(event) => setMostrarHistorico(event.target.checked)}
            />
            Mostrar histórico, afastados e inativos
          </label>
          {podeEditarLegado && (
            <ModuleButton size="sm" onClick={() => setDialogAberto(true)}>
              <Route className="size-4" />
              Adicionar trajeto
            </ModuleButton>
          )}
        </div>
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <div className="min-w-[200px] flex-1">
            <label htmlFor="vt-trajetos-busca" className="mb-1 block text-[12px] text-muted-foreground">Colaborador</label>
            <Input
              id="vt-trajetos-busca"
              value={filtroNome}
              onChange={(event) => setFiltroNome(event.target.value)}
              placeholder="Buscar por nome"
              className="h-9"
            />
          </div>
          <div className="w-56">
            <label className="mb-1 block text-[12px] text-muted-foreground">Departamento</label>
            <Select value={filtroPosto || NENHUM} onValueChange={(v) => setFiltroPosto(v === NENHUM ? '' : v)}>
              <SelectTrigger className="h-9" aria-label="Departamento">
                <SelectValue placeholder="Todos" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NENHUM}>Todos</SelectItem>
                {postosDaTabela.map((p) => (
                  <SelectItem key={p} value={p}>{p}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <p className="pb-2 text-[13px] text-muted-foreground tabular-nums" data-testid="contagem-trajetos">
            {linhasVisiveis.length} de {linhas.length} trajetos
          </p>
        </div>
        {linhas.length === 0 ? (
          <EmptyState
            icon={<Route className="size-6" />}
            description={
              loading
                ? 'Carregando trajetos...'
                : 'Nenhum trajeto. Marque os optantes na aba Colaboradores.'
            }
          />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[1100px] table-fixed text-sm">
              <ColunasTabela larguras={['20%', '17%', '22%', '12%', '9%', '10%', '10%']} />
              <thead>
                <tr className="border-b border-border bg-muted/40 text-left text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  <th className="px-3 py-3">Colaborador</th>
                  <th className="px-3 py-3">Posto</th>
                  <th className="px-3 py-3">Bilhete</th>
                  <th className="whitespace-nowrap px-3 py-3">BU na Riocard</th>
                  <th className="whitespace-nowrap px-3 py-3 text-right">Custo/dia</th>
                  <th className="whitespace-nowrap px-3 py-3">Status</th>
                  <th className="whitespace-nowrap px-3 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody>
                {linhasVisiveis.map((linha) => {
                  const valores = valoresDa(linha)
                  const opcoes = opcoesDa(linha)
                  const orcado = linha.trajeto ? linhasOrcadas.get(linha.trajeto.id) ?? null : null
                  const revisao = linha.trajeto ? resumoDecisoes.get(linha.trajeto.id) ?? null : null
                  // Rota revisada com preço: o custo e a situação são os da revisão (o legado fica só para quem não tem).
                  const custoRevisado = revisao?.custoDiarioCentavos ?? null
                  const custo = custoRevisado ?? custoDaLinha(linha)
                  const extraLinha = custoRevisado != null ? 0 : extraDaLinha(linha, valores)
                  // Só sem RUA: número "0"/vazio não é erro (decisão da gestora, 28/11/2026).
                  const enderecoIncompleto = linha.enderecoCasa?.trim()
                    ? enderecoSemRua(linha.enderecoCasa)
                    : precisaoAtual(linha) === 'bairro'
                  const confirmado = linhaConfirmada(linha)
                  const b2Visivel = mostrarB2[linha.chave] ?? !!valores.b2
                  const emEdicao = editandoComposicao[linha.chave] ?? false
                  // Mudança de posto: trajeto GRAVADO para um posto diferente
                  // do cadastro atual — a mesma pessoa aparece 2× (esta linha
                  // + a sugestão do posto novo). Só aviso, nunca bloqueia.
                  const postoMudou =
                    !!linha.trajeto &&
                    !!linha.cadastroDepartamentoId &&
                    linha.cadastroDepartamentoId !== linha.departamentoId
                  const nomePostoAtual = postoMudou
                    ? nomePosto(linha.cadastroDepartamentoId!, linha.cadastroDepartamentoTexto)
                    : null
                  // Aviso de consistência bilhete × cidades (decisão da gestora,
                  // 24/10/2026): só aviso, nunca bloqueia.
                  const avisoBilhete = avisoBilheteIncompativel(
                    linha.cidadeCasa,
                    linha.cidadePosto,
                    [valores.b1, valores.b2].map((id) => bilhetes.find((b) => b.id === id)?.nome),
                  )
                  // CEP × cidade cadastrada (02/11/2026 — casos Thiago e José
                  // Orlando: cidade errada no cadastro derruba o bilhete).
                  const avisoCep = avisoCidadeDivergeDoCep(linha.cidadeCasa, linha.cepCasa)
                  return (
                    <tr key={linha.chave} className="border-b border-border last:border-0 hover:bg-accent/40">
                      <td className="px-3 py-2.5 align-top font-medium text-foreground">
                        <span className="inline-flex flex-wrap items-center gap-2">
                          {linha.nomeColaborador}
                          {linha.statusColaborador && (
                            <StatusBadge variant="warning" dot={false}>
                              {linha.statusColaborador}
                            </StatusBadge>
                          )}
                        </span>
                        {enderecoIncompleto && (
                          <p
                            className="mt-1 flex items-center gap-1 text-[11px] font-medium text-amber-600"
                            title="O endereço de casa não tem rua; a rota pode sair imprecisa. Corrigir na Alterdata."
                          >
                            <AlertTriangle className="size-3 shrink-0" />
                            Endereço incompleto
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-2.5 align-top text-muted-foreground">
                        {linha.nomePosto}
                        <p className={`mt-1 text-[11px] ${linha.cidadePosto?.trim() ? 'text-muted-foreground' : 'font-medium text-amber-600'}`}>
                          {linha.cidadePosto?.trim()
                            ? `Cidade: ${linha.cidadePosto.trim()}`
                            : 'Cidade do posto não informada — necessária para revisar o trajeto.'}
                        </p>
                        {nomePostoAtual && (
                          <p className="mt-1 flex items-start gap-1 text-[11px] font-medium text-amber-600">
                            <AlertTriangle className="mt-0.5 size-3 shrink-0" />
                            Também trabalha em {nomePostoAtual} (posto atual do cadastro). Esta rota
                            continua valendo para os dias neste posto (ex.: cobertura).
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-2.5 align-top">
                        <div className="flex flex-col gap-1.5">
                          {podeEditarLegado && emEdicao ? (
                            <>
                              <div className="flex items-center gap-1.5">
                                {selectBilhete(linha, 'b1', valores.b1, opcoes)}
                                {!b2Visivel && (
                                  <button
                                    type="button"
                                    className="shrink-0 rounded-md px-1.5 py-1 text-[11px] font-semibold text-muted-foreground hover:bg-accent hover:text-primary"
                                    title="Adicionar segundo bilhete — poucos colaboradores usam"
                                    onClick={() =>
                                      setMostrarB2((atual) => ({ ...atual, [linha.chave]: true }))
                                    }
                                  >
                                    + 2º bilhete
                                  </button>
                                )}
                              </div>
                              {b2Visivel && selectBilhete(linha, 'b2', valores.b2, opcoes)}
                              <div className="flex items-center gap-1.5">
                                <label
                                  htmlFor={`extra-${linha.chave}`}
                                  className="text-[11px] text-muted-foreground"
                                  title="Valor manual a mais por dia (ex.: acordo pontual) — soma ao custo do dia"
                                >
                                  Extra/dia R$
                                </label>
                                <Input
                                  id={`extra-${linha.chave}`}
                                  className="h-7 w-20 text-[12px] tabular-nums"
                                  inputMode="decimal"
                                  placeholder="0,00"
                                  value={valores.extra}
                                  disabled={salvando}
                                  onChange={(e) => editarExtra(linha, e.target.value)}
                                  onBlur={() => salvarExtra(linha)}
                                />
                              </div>
                              <ModuleButton
                                size="sm"
                                variant="ghost"
                                onClick={() => setEditandoComposicao((atual) => ({ ...atual, [linha.chave]: false }))}
                              >
                                Concluir edição
                              </ModuleButton>
                            </>
                          ) : (
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-medium text-foreground" title={orcado ? 'Linhas do itinerário salvo (revisão com Google)' : undefined}>
                                {orcado
                                  ? orcado.texto
                                  : revisao?.itinerarioId
                                    ? situacaoEvidencias === 'carregando'
                                      ? 'Carregando itinerário...'
                                      : 'Itinerário salvo — linhas indisponíveis'
                                    : valores.b1
                                      ? bilhetes.find((bilhete) => bilhete.id === valores.b1)?.nome ?? 'Bilhete não encontrado'
                                      : 'Rota ainda não cadastrada para este posto'}
                              </span>
                              {orcado && orcado.valorDiaCentavos !== null && custoRevisado == null && (
                                <span className="text-muted-foreground" title="Valor do dia calculado pelo motor para as linhas orçadas">
                                  {formatarCentavos(orcado.valorDiaCentavos)}/dia
                                </span>
                              )}
                              {!orcado && valores.b2 && (
                                <span className="text-muted-foreground">
                                  + {bilhetes.find((bilhete) => bilhete.id === valores.b2)?.nome ?? 'Bilhete não encontrado'}
                                </span>
                              )}
                              {podeEditarLegado && (
                                <ModuleButton
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => setEditandoComposicao((atual) => ({ ...atual, [linha.chave]: true }))}
                                >
                                  Editar composição
                                </ModuleButton>
                              )}
                            </div>
                          )}
                          {avisoCep && (
                            <p className="flex items-start gap-1 text-[11px] font-medium text-amber-600">
                              <AlertTriangle className="mt-0.5 size-3 shrink-0" />
                              {avisoCep}
                            </p>
                          )}
                          {avisoBilhete && (
                            <p className="flex items-start gap-1 text-[11px] font-medium text-amber-600">
                              <AlertTriangle className="mt-0.5 size-3 shrink-0" />
                              {avisoBilhete}
                            </p>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 align-top whitespace-nowrap">
                        <BuRiocardBadge situacao={linha.buSituacao} ativado={linha.buAtivado} />
                        {podeVerCpf && <ConsultaRiocardAcoes cpf={linha.cpf} nome={linha.nomeColaborador} />}
                      </td>
                      <td className="px-3 py-2.5 text-right align-top whitespace-nowrap tabular-nums">
                        {custo == null ? '—' : formatarCentavos(custo)}
                        {custo != null && extraLinha > 0 && (
                          <div className="text-[11px] font-normal text-muted-foreground">
                            {formatarCentavos(custo - extraLinha)} + {formatarCentavos(extraLinha)} extra
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 align-top whitespace-nowrap">
                        {linha.trajeto ? (
                          <StatusBadge variant={confirmado ? 'success' : 'warning'}>
                            {confirmado ? 'Confirmado pelo RH' : 'A confirmar'}
                          </StatusBadge>
                        ) : (
                          <span title="O sistema montou do cadastro; confirme para valer ou ignore.">
                            <StatusBadge variant="neutral" dot={false}>
                              Não gravada
                            </StatusBadge>
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 align-top">
                        <div className="flex items-center justify-end gap-2">
                          {podeGerenciar && linha.trajeto && (
                            <button
                              type="button"
                              className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-border text-primary hover:bg-accent"
                              title="Revisar itinerário"
                              aria-label="Revisar itinerário"
                              onClick={() => setRevisando(linha)}
                            >
                              <GitBranch className="h-5 w-5" />
                            </button>
                          )}
                          <button
                            type="button"
                            className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-border text-primary hover:bg-accent"
                            title="Abrir no Google Maps"
                            aria-label="Abrir no Google Maps"
                            onClick={() => abrirRota(linha)}
                          >
                            <ExternalLink className="h-5 w-5" />
                          </button>
                          {podeEditarLegado && !confirmado && (
                            <ModuleButton
                              size="sm"
                              variant="outline"
                              disabled={salvando || (!linha.trajeto && !valores.b1)}
                              onClick={() => confirmar(linha)}
                            >
                              Confirmar
                            </ModuleButton>
                          )}
                          {podeEditarLegado && linha.trajeto && (
                            <button
                              type="button"
                              className="inline-flex h-9 w-9 items-center justify-center rounded-md text-red-600 hover:bg-red-50"
                              title="Excluir trajeto"
                              aria-label="Excluir trajeto"
                              onClick={() => setExcluindo(linha)}
                            >
                              <Trash2 className="h-5 w-5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </ModuleCard>

      {revisando?.trajeto && (
        <Dialog open={!!revisando} onOpenChange={(aberto) => { if (!aberto) fecharRevisao() }}>
          <DialogContent className="max-h-[90vh] max-w-6xl overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Revisar itinerário — {revisando.nomeColaborador}</DialogTitle>
              <DialogDescription>
                Casa → {revisando.nomePosto}. Se a decisão atual estiver confirmada, uma nova revisão será criada somente ao salvar.
              </DialogDescription>
            </DialogHeader>
            <VtRevisaoRota
              contextoReal={{
                trajetoLegadoId: revisando.trajeto.id,
                colaboradorId: revisando.colaboradorId,
                departamentoId: revisando.departamentoId,
                usuarioId,
                origem: textoOrigemCasa(revisando.enderecoCasa, revisando.cidadeCasa, revisando.cepCasa),
                destino: (() => {
                  const dep = departamentos.find((item) => item.id === revisando.departamentoId)
                  return dep
                    ? textoDestinoPosto(dep)
                    : [revisando.enderecoPosto, revisando.cidadePosto].filter(Boolean).join(', ') || revisando.nomePosto
                })(),
                departamentosApoio: departamentos,
                municipioOrigem: revisando.cidadeCasa ?? 'desconhecida',
                municipioDestino: revisando.cidadePosto ?? 'desconhecida',
                precisao: precisaoAtual(revisando) === 'exato' ? 'exata' : 'bairro',
                cartao: fatosCartaoDoCadastro(revisando.buSituacao, revisando.buConsultadoEm, {
                  tarifaCheia: revisando.tarifaCheia,
                  motivo: revisando.tarifaCheiaMotivo,
                }),
                onFechar: fecharRevisao,
              }}
            />
          </DialogContent>
        </Dialog>
      )}

      <Dialog open={dialogAberto} onOpenChange={setDialogAberto}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Adicionar trajeto</DialogTitle>
            <DialogDescription>
              Par extra de colaborador optante × posto (ex.: cobertura em outro contrato).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Colaborador (optante)</Label>
              <Select value={novoColaboradorId} onValueChange={setNovoColaboradorId}>
                <SelectTrigger>
                  <SelectValue placeholder="Escolha o colaborador" />
                </SelectTrigger>
                <SelectContent>
                  {optantes.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.nome_completo} — {nomePosto(c.departamento_id ?? '', c.departamento)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Posto</Label>
              <DepartamentoAutocomplete
                value={novoDepartamentoId}
                onChange={setNovoDepartamentoId}
                clearValue=""
                clearLabel="Selecione o posto"
                placeholder="Buscar posto..."
              />
            </div>
            <div className="space-y-1.5">
              <Label>Bilhete 1</Label>
              <Select
                value={novoB1}
                onValueChange={(v) => {
                  setNovoB1(v)
                  if (v === novoB2) setNovoB2('')
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Obrigatório" />
                </SelectTrigger>
                <SelectContent>
                  {vigentes.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.nome} ({formatarCentavos(b.valor_diario_centavos)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="vt-tem-b2"
                checked={temB2}
                onCheckedChange={(marcado) => {
                  setTemB2(marcado === true)
                  if (!marcado) setNovoB2('')
                }}
              />
              <Label htmlFor="vt-tem-b2" className="cursor-pointer text-muted-foreground">
                Tem segundo bilhete (poucos colaboradores usam)
              </Label>
            </div>
            {temB2 && (
              <div className="space-y-1.5">
                <Label>Bilhete 2</Label>
                <Select value={novoB2 || NENHUM} onValueChange={(v) => setNovoB2(v === NENHUM ? '' : v)}>
                  <SelectTrigger>
                    <SelectValue placeholder="Nenhum" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NENHUM}>Nenhum</SelectItem>
                    {vigentes
                      .filter((b) => b.id !== novoB1)
                      .map((b) => (
                        <SelectItem key={b.id} value={b.id}>
                          {b.nome} ({formatarCentavos(b.valor_diario_centavos)})
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="vt-novo-extra">Valor extra por dia (R$, opcional)</Label>
              <Input
                id="vt-novo-extra"
                value={novoExtra}
                onChange={(e) => setNovoExtra(e.target.value)}
                placeholder="Ex.: 2,00"
                inputMode="decimal"
              />
            </div>
          </div>
          <DialogFooter>
            <ModuleButton variant="outline" onClick={() => setDialogAberto(false)} disabled={salvando}>
              Cancelar
            </ModuleButton>
            <ModuleButton
              onClick={salvarNovo}
              disabled={!novoColaboradorId || !novoDepartamentoId || !novoB1 || salvando}
            >
              {salvando ? 'Salvando...' : 'Adicionar'}
            </ModuleButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!excluindo}
        onOpenChange={() => setExcluindo(null)}
        icon={<Trash2 className="size-6 text-red-600" />}
        iconClassName="bg-red-50"
        title="Excluir trajeto?"
        description={
          excluindo
            ? `O trajeto ${excluindo.nomeColaborador} → ${excluindo.nomePosto} será removido e sai do cálculo do custo do dia.`
            : ''
        }
        confirmLabel="Sim, excluir"
        onConfirm={confirmarExclusao}
        destructive
      />
    </div>
  )
}
