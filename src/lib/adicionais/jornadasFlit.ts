// Integração diária Flit → CORH (sync-flit): lógica PURA.
//
// Substitui a leitura do PDF "CORH - Adicionais e Ocorrências" pela API do
// Flit (POST /jornadas). Mesmas regras do PDF (casamento só por CPF exato,
// grava só em quem tem vínculo cobrindo a data, nunca cria vínculo), com três
// mudanças decididas pela gestora em 09/12/2026 (docs/HANDOFF_09-12-2026_FLIT_API.md §9):
//   1. NÃO há reset do período: o calendário é RECONCILIADO dia a dia; linhas
//      com substituto são mantidas (o Flit nunca as sobrescreve) e viram aviso
//      quando o Flit muda o dia;
//   2. ocorrências NUNCA são criadas sozinhas: o sync monta uma FILA de faltas
//      e atestados (mesmo agrupamento do PDF) que o RH confirma com 1 clique;
//   3. modo sombra: grava só ponto_flit_dias, fila e log, sem tocar no calendário.
//
// O bloco entre os marcadores SYNC-FLIT é copiado VERBATIM para a Edge
// Function supabase/functions/sync-flit/index.ts por
// `node scripts/sincronizar-sync-flit.mjs` (deploy de arquivo único). Edite
// AQUI e rode o script — o teste "cópia na Edge Function sync-flit" falha se
// divergir. Dentro do bloco: sem imports; os nomes vindos de importacaoPonto
// existem na function porque a fatia SYNC-FLIT de lá também é copiada.
import {
  agruparFaltasAtestados,
  TIPO_OCORRENCIA_FALTA,
  type ClassificacaoDia,
  type DiaAgrupavel,
} from '@/lib/ocorrencias/importacaoPonto'

// >>> SYNC-FLIT: INÍCIO

// ===================== Constantes (documentadas) =====================

/** O Flit recusa (HTTP 500) depois de 10.000 registros (~323 pessoa-dia por
 *  dia): a busca é feita em faixas de no máximo 7 dias. */
export const FLIT_TAMANHO_FAIXA_DIAS = 7

/** Páginas de 100 registros por faixa; acima disso a faixa estouraria o
 *  limite do Flit — o sync aborta em vez de gravar dados cortados. */
export const FLIT_MAX_PAGINAS_POR_FAIXA = 100

/** Correções tardias da Mesa: enquanto ONTEM for um dos 6 primeiros dias do
 *  período novo (dia 20 a 25), o período ANTERIOR inteiro é buscado de novo. */
export const FLIT_DIAS_REBUSCA_PERIODO_ANTERIOR = 6

/** Trava de volume: a média de registros por dia buscado não pode cair abaixo
 *  de 70% da média da última execução bem-sucedida. A janela muda todo dia
 *  (cresce 1 dia), por isso a comparação é por dia e não pelo total bruto. */
export const FLIT_LIMITE_QUEDA_VOLUME = 0.7

/** Execução sem fim registrado há menos disto bloqueia outra (cron × botão). */
export const FLIT_MINUTOS_EXECUCAO_CONCORRENTE = 15

/** Quantos avisos detalhados vão para o log (o resto só conta). */
export const FLIT_MAX_AVISOS_LOG = 500

// ===================== Tipos =====================

export type StatusCalendarioFlit = 'trabalhou' | 'falta' | 'ferias' | 'afastado' | 'folga' | 'folga_substituicao'

export type ModoSyncFlit = 'sombra' | 'gravar'

/** Um dia do Flit já MINIMIZADO (LGPD): sem nome, PIS, horários ou histórico. */
export interface DiaFlit {
  cpf: string // 11 dígitos — só usado para casar; nunca é gravado
  data: string // ISO yyyy-mm-dd
  tipoRealizado: string | null
  tipoPrevisto: string | null
  temBatida: boolean
  editadoNoFlit: boolean // histórico não vazio (alguém mexeu no dia no Flit)
}

export interface DiaFlitResolvido extends Omit<DiaFlit, 'cpf'> {
  colaboradorId: string
  status: StatusCalendarioFlit | null // null = vai para revisão, não grava
  motivoRevisao: string | null
}

export interface IntervaloBuscaFlit {
  inicio: string
  fim: string
  periodoInicio: string
  periodoFim: string
}

export type TipoAvisoFlit =
  | 'substituto_mudou'
  | 'ocorrencia_confirmada_mudou'
  | 'revisao'
  | 'cpf_ambiguo'
  | 'registro_duplicado'
  | 'demitido_sem_substituto'

export interface AvisoFlit {
  tipo: TipoAvisoFlit
  mensagem: string
  colaborador_id?: string
  colaboradores?: string[]
  vinculo_id?: string
  data?: string
  de?: string | null
  para?: string | null
  item_fila_id?: string
  /** demitido_sem_substituto: quantos dias de trabalho ficaram sem lançamento */
  dias?: number
}

// ===================== Normalização e mapeamento =====================

export function normalizarCpfFlit(cpf: string | null | undefined): string {
  const digitos = (cpf || '').replace(/\D/g, '')
  return digitos ? digitos.padStart(11, '0') : ''
}

/** "Férias " → "ferias"; "Dia  Trabalhado" → "dia trabalhado". */
export function normalizarTipoFlit(tipo: string | null | undefined): string {
  return (tipo || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

/**
 * Tipo do Flit → status do calendário (decisões da gestora, 09/12/2026).
 * Abono, Jornada externa, Suspensão de contrato e QUALQUER tipo desconhecido
 * não entram aqui: não são gravados e vão para revisão.
 */
const MAPA_TIPO_FLIT: Record<string, StatusCalendarioFlit> = {
  'dia trabalhado': 'trabalhou',
  falta: 'falta',
  suspensao: 'falta',
  folga: 'folga',
  'falta bh': 'folga',
  feriado: 'folga', // o Flit TEM "Feriado" (fora da documentação) — 2ª comparação
  ferias: 'ferias',
  atestado: 'afastado',
  afastado: 'afastado',
}

export function mapearStatusFlit(
  realizado: string | null | undefined,
  previsto: string | null | undefined
): { status: StatusCalendarioFlit | null; motivoRevisao: string | null } {
  const r = normalizarTipoFlit(realizado)
  if (!r) return { status: null, motivoRevisao: 'Dia sem tipo de ocorrência no Flit' }
  // Atestado conta SEMPRE como atestado (afastado), mesmo com jornada prevista
  // Folga — decisão da gestora de 12/12/2026 (substitui a regra "folga" de 09/12).
  // O previsto fica na assinatura (chamadores existentes), mas não muda o status.
  void previsto
  const status = MAPA_TIPO_FLIT[r]
  if (status) return { status, motivoRevisao: null }
  return {
    status: null,
    motivoRevisao: `Tipo "${(realizado || '').trim()}" do Flit não é gravado automaticamente — conferir`,
  }
}

/**
 * Classificação do dia para o agrupamento de ocorrências — a MESMA do PDF
 * (classificarRealizado): Falta → falta; Atestado → atestado; Folga, Feriado
 * e Férias → não trabalhado (podem ficar entre dias de atestado); dia
 * trabalhado → trabalhado; Falta BH, Suspensão, Afastado e o resto → outro
 * (não geram ocorrência e quebram o atestado). Atestado conta SEMPRE como
 * atestado, mesmo com jornada prevista Folga (decisão da gestora, 12/12/2026),
 * coerente com o status 'afastado' gravado no calendário.
 */
export function classificacaoOcorrenciaFlit(
  realizado: string | null | undefined,
  previsto: string | null | undefined
): ClassificacaoDia {
  const r = normalizarTipoFlit(realizado)
  void previsto // não muda a classificação (atestado em folga prevista = atestado)
  if (r === 'falta') return 'falta'
  if (r === 'atestado') return 'atestado'
  if (r === 'folga' || r === 'feriado' || r === 'ferias') return 'nao_trabalhado'
  if (r === 'dia trabalhado') return 'trabalhado'
  return 'outro'
}

// ===================== Datas e janelas de busca =====================

function utcDeISO(iso: string): number {
  const [a, m, d] = iso.split('-').map(Number)
  return Date.UTC(a, m - 1, d)
}

export function somarDiasISO(iso: string, n: number): string {
  return new Date(utcDeISO(iso) + n * 86400000).toISOString().slice(0, 10)
}

export function diasEntreISO(inicio: string, fim: string): number {
  return Math.round((utcDeISO(fim) - utcDeISO(inicio)) / 86400000)
}

/** Ciclo de adicionais 20 → 19 que contém a data (mesma regra de limitesPeriodoAdicional). */
export function periodoAdicionalDoDia(iso: string): { inicio: string; fim: string } {
  const [a, m, d] = iso.split('-').map(Number)
  const anoIni = d >= 20 ? a : m === 1 ? a - 1 : a
  const mesIni = d >= 20 ? m : m === 1 ? 12 : m - 1
  const anoFim = mesIni === 12 ? anoIni + 1 : anoIni
  const mesFim = mesIni === 12 ? 1 : mesIni + 1
  const p = (n: number) => String(n).padStart(2, '0')
  return { inicio: `${anoIni}-${p(mesIni)}-20`, fim: `${anoFim}-${p(mesFim)}-19` }
}

/**
 * Janelas a buscar no dia `hoje` (data de Brasília). Sempre até ONTEM: o dia
 * corrente vem incompleto (robô do Flit lança falta que a Mesa ainda corrige)
 * e o Flit não devolve dias futuros. O período aberto é buscado INTEIRO todo
 * dia (correções tardias entram sozinhas) e, nos primeiros dias de um período
 * novo, também o período anterior inteiro.
 */
export function intervalosDoSync(hojeISO: string): IntervaloBuscaFlit[] {
  const ontem = somarDiasISO(hojeISO, -1)
  const atual = periodoAdicionalDoDia(ontem)
  const lista: IntervaloBuscaFlit[] = [
    { inicio: atual.inicio, fim: ontem, periodoInicio: atual.inicio, periodoFim: atual.fim },
  ]
  if (diasEntreISO(atual.inicio, ontem) < FLIT_DIAS_REBUSCA_PERIODO_ANTERIOR) {
    const anterior = periodoAdicionalDoDia(somarDiasISO(atual.inicio, -1))
    lista.unshift({ inicio: anterior.inicio, fim: anterior.fim, periodoInicio: anterior.inicio, periodoFim: anterior.fim })
  }
  return lista
}

/** Corta [inicio, fim] em faixas de até `tamanho` dias (limite de 10.000 registros do Flit). */
export function faixasDeBusca(inicio: string, fim: string, tamanho = FLIT_TAMANHO_FAIXA_DIAS): { inicio: string; fim: string }[] {
  const faixas: { inicio: string; fim: string }[] = []
  for (let cursor = inicio; cursor <= fim; cursor = somarDiasISO(cursor, tamanho)) {
    const fimFaixa = somarDiasISO(cursor, tamanho - 1)
    faixas.push({ inicio: cursor, fim: fimFaixa < fim ? fimFaixa : fim })
  }
  return faixas
}

export function totalDiasDosIntervalos(intervalos: { inicio: string; fim: string }[]): number {
  return intervalos.reduce((s, i) => s + diasEntreISO(i.inicio, i.fim) + 1, 0)
}

function dentroDeAlgum(data: string, intervalos: { inicio: string; fim: string }[]): boolean {
  return intervalos.some((i) => data >= i.inicio && data <= i.fim)
}

// ===================== Leitura da resposta do Flit =====================

type Objeto = Record<string, unknown>
const comoObjeto = (v: unknown): Objeto | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Objeto) : null)
const tipoDaJornada = (j: unknown): string | null => {
  const oc = comoObjeto(comoObjeto(j)?.ocorrencia)
  return typeof oc?.tipo === 'string' && oc.tipo.trim() ? oc.tipo.trim() : null
}

/**
 * Extrai os dias de UMA página de /jornadas ({ jornadas: { [cnpj]: [...] } })
 * já minimizados. Registro sem CPF ou com data inválida é contado e ignorado.
 */
export function extrairDiasDaPagina(pagina: unknown): { dias: DiaFlit[]; invalidos: number } {
  const dias: DiaFlit[] = []
  let invalidos = 0
  const jornadas = comoObjeto(comoObjeto(pagina)?.jornadas)
  if (!jornadas) return { dias, invalidos }
  for (const lista of Object.values(jornadas)) {
    if (!Array.isArray(lista)) continue
    for (const bruto of lista) {
      const r = comoObjeto(bruto)
      const cpf = normalizarCpfFlit(String(comoObjeto(r?.colaborador)?.documento ?? ''))
      const data = typeof r?.data === 'string' ? r.data.slice(0, 10) : ''
      if (!r || cpf.length !== 11 || !/^\d{4}-\d{2}-\d{2}$/.test(data)) {
        invalidos++
        continue
      }
      const realizada = comoObjeto(r.jornada_realizada)
      const periodos = Array.isArray(realizada?.periodos) ? realizada.periodos : []
      dias.push({
        cpf,
        data,
        tipoRealizado: tipoDaJornada(realizada),
        tipoPrevisto: tipoDaJornada(r.jornada_prevista),
        temBatida: periodos.some((p) => {
          const per = comoObjeto(p)
          return !!(comoObjeto(per?.entrada)?.data_hora || comoObjeto(per?.saida)?.data_hora)
        }),
        editadoNoFlit: Array.isArray(r.historico) && r.historico.length > 0,
      })
    }
  }
  return { dias, invalidos }
}

/**
 * Mesmo CPF + data mais de uma vez (ex.: pessoa nas duas empresas no mesmo
 * dia): registros idênticos no tipo viram um só; tipos DIFERENTES não são
 * decididos por palpite — o dia vai para revisão (tipoRealizado = null).
 */
export function deduplicarDiasFlit(dias: DiaFlit[]): { dias: DiaFlit[]; conflitos: { cpf: string; data: string }[] } {
  const porChave = new Map<string, DiaFlit>()
  const conflitos = new Map<string, { cpf: string; data: string }>()
  for (const d of dias) {
    const chave = `${d.cpf}|${d.data}`
    const atual = porChave.get(chave)
    if (!atual) {
      porChave.set(chave, { ...d })
      continue
    }
    const mesmoTipo = normalizarTipoFlit(atual.tipoRealizado) === normalizarTipoFlit(d.tipoRealizado)
    if (mesmoTipo) {
      atual.temBatida = atual.temBatida || d.temBatida
      atual.editadoNoFlit = atual.editadoNoFlit || d.editadoNoFlit
    } else {
      conflitos.set(chave, { cpf: d.cpf, data: d.data })
    }
  }
  for (const c of conflitos.values()) {
    const d = porChave.get(`${c.cpf}|${c.data}`)!
    d.tipoRealizado = null
  }
  return { dias: [...porChave.values()], conflitos: [...conflitos.values()] }
}

// ===================== Trava de volume =====================

/**
 * Retorna a mensagem de erro (e o sync NÃO grava nada) quando o volume é
 * suspeito; null quando está tudo bem. Sem execução anterior bem-sucedida, só
 * a regra "zero registros" vale.
 */
export function verificarVolumeFlit(
  atual: { registros: number; dias: number },
  anterior: { registros: number; dias: number } | null
): string | null {
  if (atual.dias > 0 && atual.registros === 0) return 'O Flit não devolveu nenhum registro para o período — nada foi gravado.'
  if (!anterior || anterior.dias <= 0 || anterior.registros <= 0 || atual.dias <= 0) return null
  const mediaAtual = atual.registros / atual.dias
  const mediaAnterior = anterior.registros / anterior.dias
  if (mediaAtual < mediaAnterior * FLIT_LIMITE_QUEDA_VOLUME) {
    return (
      `Volume do Flit muito abaixo do normal: ${mediaAtual.toFixed(0)} registros/dia contra ` +
      `${mediaAnterior.toFixed(0)} na última execução bem-sucedida (mínimo ${Math.round(FLIT_LIMITE_QUEDA_VOLUME * 100)}%) — nada foi gravado.`
    )
  }
  return null
}

// ===================== Casamento por CPF =====================

export interface ColaboradorCpfFlit {
  id: string
  cpf: string | null
  status?: string | null
  data_demissao?: string | null
}

// ===================== Demitidos (decisão da gestora, 12/12/2026) =====================
// O Flit continua escalando o demitido e lança Falta nos dias seguintes à
// demissão. Para os dias DEPOIS de colaboradores.data_demissao (o próprio dia
// da demissão conta como antes):
// - o Flit diz Folga ou Feriado (realizado Folga/Feriado ou previsto Folga)
//   → grava 'folga' (Falta BH NÃO: segue como dia de trabalho);
// - demais dias → NÃO grava nada no calendário (o dia fica livre para o
//   substituto na mesma linha do vínculo) e gera UM aviso por pessoa;
// - a fila de faltas/atestados ignora esses dias (pendentes viram obsoletos).

/** colaborador_id → data de demissão (AAAA-MM-DD); só quem tem data válida. */
export function indexarDemissoesFlit(lista: { id: string; data_demissao?: string | null }[]): Map<string, string> {
  const mapa = new Map<string, string>()
  for (const c of lista) {
    const data = (c.data_demissao || '').slice(0, 10)
    if (/^\d{4}-\d{2}-\d{2}$/.test(data)) mapa.set(c.id, data)
  }
  return mapa
}

/** Dia DEPOIS da data de demissão do colaborador (o dia da demissão não conta). */
export function diaAposDemissao(colaboradorId: string, data: string, demissoes?: Map<string, string>): boolean {
  const demissao = demissoes?.get(colaboradorId)
  return !!demissao && data > demissao
}

/** Para o demitido, o Flit diz Folga: tipo realizado Folga ou Feriado, ou jornada prevista Folga. */
export function diaDeFolgaDoDemitido(realizado: string | null | undefined, previsto: string | null | undefined): boolean {
  const r = normalizarTipoFlit(realizado)
  return r === 'folga' || r === 'feriado' || normalizarTipoFlit(previsto) === 'folga'
}

/** "2026-11-26" → "26/11" */
function diaMesISO(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`
}

export function indexarColaboradoresPorCpf(lista: ColaboradorCpfFlit[]): Map<string, ColaboradorCpfFlit[]> {
  const indice = new Map<string, ColaboradorCpfFlit[]>()
  for (const c of lista) {
    const cpf = normalizarCpfFlit(c.cpf)
    if (cpf.length !== 11) continue
    if (!indice.has(cpf)) indice.set(cpf, [])
    indice.get(cpf)!.push(c)
  }
  return indice
}

/**
 * Só CPF exato (11 dígitos). Em CPF duplicado no cadastro vale o único Ativo
 * (mesma regra do PDF); dois Ativos, ou vários sem nenhum Ativo, é ambíguo —
 * não grava por palpite.
 */
export function resolverColaboradorFlit(
  cpf: string,
  indice: Map<string, ColaboradorCpfFlit[]>
): { colaboradorId: string | null; situacao: 'ok' | 'nao_encontrado' | 'ambiguo'; candidatos: string[] } {
  const candidatos = indice.get(normalizarCpfFlit(cpf)) ?? []
  if (candidatos.length === 0) return { colaboradorId: null, situacao: 'nao_encontrado', candidatos: [] }
  if (candidatos.length === 1) return { colaboradorId: candidatos[0].id, situacao: 'ok', candidatos: [candidatos[0].id] }
  const ativos = candidatos.filter((c) => c.status === 'Ativo')
  if (ativos.length === 1) return { colaboradorId: ativos[0].id, situacao: 'ok', candidatos: candidatos.map((c) => c.id) }
  return { colaboradorId: null, situacao: 'ambiguo', candidatos: candidatos.map((c) => c.id) }
}

export interface ResolucaoDiasFlit {
  resolvidos: DiaFlitResolvido[]
  cpfsNaoEncontrados: number // pessoas (não dias) do Flit sem cadastro no CORH
  diasNaoEncontrados: number
  ambiguos: { candidatos: string[] }[]
}

export function resolverDiasFlit(dias: DiaFlit[], indice: Map<string, ColaboradorCpfFlit[]>): ResolucaoDiasFlit {
  const resolvidos: DiaFlitResolvido[] = []
  const naoEncontrados = new Set<string>()
  const ambiguos = new Map<string, string[]>()
  let diasNaoEncontrados = 0
  for (const d of dias) {
    const r = resolverColaboradorFlit(d.cpf, indice)
    if (!r.colaboradorId) {
      if (r.situacao === 'ambiguo') ambiguos.set(d.cpf, r.candidatos)
      else naoEncontrados.add(d.cpf)
      diasNaoEncontrados++
      continue
    }
    const { status, motivoRevisao } = mapearStatusFlit(d.tipoRealizado, d.tipoPrevisto)
    resolvidos.push({
      colaboradorId: r.colaboradorId,
      data: d.data,
      tipoRealizado: d.tipoRealizado,
      tipoPrevisto: d.tipoPrevisto,
      temBatida: d.temBatida,
      editadoNoFlit: d.editadoNoFlit,
      status,
      motivoRevisao: d.tipoRealizado === null && motivoRevisao ? 'Registro duplicado ou sem tipo no Flit — conferir' : motivoRevisao,
    })
  }
  return {
    resolvidos,
    cpfsNaoEncontrados: naoEncontrados.size,
    diasNaoEncontrados,
    ambiguos: [...ambiguos.values()].map((candidatos) => ({ candidatos })),
  }
}

// ===================== ponto_flit_dias =====================

export interface LinhaPontoFlit {
  colaborador_id: string
  data: string
  tipo_realizado: string | null
  tipo_previsto: string | null
  tem_batida: boolean
  editado_no_flit: boolean
  status_mapeado: string | null
  tipo_anterior: string | null
  mudou_em: string | null
}

/**
 * Linhas de ponto_flit_dias a gravar (upsert colaborador×data). Só o que é
 * novo ou mudou; quando o TIPO realizado muda, guarda o anterior e o instante.
 * Linhas que o Flit deixou de devolver não são apagadas (histórico).
 */
export function planejarPontoFlitDias(
  resolvidos: DiaFlitResolvido[],
  atuais: LinhaPontoFlit[],
  agoraISO: string
): { gravar: LinhaPontoFlit[]; mudancasTipo: { colaborador_id: string; data: string; de: string | null; para: string | null }[] } {
  const mapa = new Map(atuais.map((l) => [`${l.colaborador_id}|${l.data}`, l]))
  const gravar: LinhaPontoFlit[] = []
  const mudancasTipo: { colaborador_id: string; data: string; de: string | null; para: string | null }[] = []
  for (const d of resolvidos) {
    const atual = mapa.get(`${d.colaboradorId}|${d.data}`)
    const base = {
      colaborador_id: d.colaboradorId,
      data: d.data,
      tipo_realizado: d.tipoRealizado,
      tipo_previsto: d.tipoPrevisto,
      tem_batida: d.temBatida,
      editado_no_flit: d.editadoNoFlit,
      status_mapeado: d.status,
    }
    if (!atual) {
      gravar.push({ ...base, tipo_anterior: null, mudou_em: null })
      continue
    }
    const tipoMudou = (atual.tipo_realizado ?? null) !== (d.tipoRealizado ?? null)
    const igual =
      !tipoMudou &&
      (atual.tipo_previsto ?? null) === (d.tipoPrevisto ?? null) &&
      atual.tem_batida === d.temBatida &&
      atual.editado_no_flit === d.editadoNoFlit &&
      (atual.status_mapeado ?? null) === (d.status ?? null)
    if (igual) continue
    if (tipoMudou) {
      mudancasTipo.push({ colaborador_id: d.colaboradorId, data: d.data, de: atual.tipo_realizado, para: d.tipoRealizado })
      gravar.push({ ...base, tipo_anterior: atual.tipo_realizado, mudou_em: agoraISO })
    } else {
      gravar.push({ ...base, tipo_anterior: atual.tipo_anterior, mudou_em: atual.mudou_em })
    }
  }
  return { gravar, mudancasTipo }
}

// ===================== Reconciliação do calendário =====================

export interface VinculoFlit {
  id: string
  colaborador_id: string
  data_inicio: string
  data_fim: string | null
}

export interface LinhaCalendarioFlit {
  vinculo_id: string
  data: string
  status: string
  substituto_colaborador_id: string | null
  substituto_sem_adicional: boolean | null
}

export interface UpsertCalendarioFlit {
  vinculo_id: string
  data: string
  status: StatusCalendarioFlit
  // intrajornada NÃO vai no upsert: linha nova recebe o default (false) e a
  // existente fica como está — o sync só mexe no status.
}

export interface ResultadoReconciliacaoCalendario {
  upserts: UpsertCalendarioFlit[]
  iguais: number
  novos: number
  alterados: number
  mantidosSubstituto: number
  semVinculo: number // pessoa-dia casados sem vínculo cobrindo a data (não grava)
  emRevisao: number // pessoa-dia com tipo não gravável
  semRegistroNoFlit: number // linhas do calendário sem dado do Flit (mantidas, nunca apagadas)
  posDemissaoNaoGravados: number // pessoa-dia de trabalho depois da demissão (não grava)
  diferencasPorTipo: Record<string, number> // "folga→falta", "(vazio)→trabalhou"
  avisos: AvisoFlit[]
}

/** Linha decidida por pessoa: substituto lançado (inclui o controle interno). */
export function linhaTemSubstituto(l: Pick<LinhaCalendarioFlit, 'status' | 'substituto_colaborador_id' | 'substituto_sem_adicional'>): boolean {
  return !!l.substituto_colaborador_id || l.status === 'folga_substituicao' || l.substituto_sem_adicional === true
}

/** Status gravado e status do Flit dizem a mesma coisa? (folga com substituição ≈ folga) */
export function statusEquivalente(gravado: string, flit: StatusCalendarioFlit): boolean {
  return gravado === flit || (gravado === 'folga_substituicao' && flit === 'folga')
}

/**
 * Reconcilia o calendário com o Flit SEM reset:
 * - dia do Flit em vínculo que cobre a data → insere ou atualiza o status;
 * - linha com substituto → NUNCA é tocada; se o Flit diz outra coisa, aviso;
 * - tipo não gravável → não toca a linha; conta para revisão;
 * - linhas do calendário que o Flit não trouxe (dentro da janela) → mantidas
 *   e contadas (decisão conservadora: a sincronização nunca apaga dia);
 * - dias fora das janelas (inclusive depois de ontem) → nunca são tocados;
 * - demitido, dia DEPOIS da demissão: Folga → grava 'folga'; o resto não é
 *   gravado e vira UM aviso por pessoa (dias sem substituto lançado).
 *   Feriado conta como Folga; Falta BH, não.
 */
export function reconciliarCalendarioFlit(params: {
  dias: DiaFlitResolvido[]
  vinculos: VinculoFlit[]
  calendario: LinhaCalendarioFlit[]
  intervalos: { inicio: string; fim: string }[]
  demissoes?: Map<string, string>
}): ResultadoReconciliacaoCalendario {
  const { dias, vinculos, calendario, intervalos, demissoes } = params
  const vinculosPorColab = new Map<string, VinculoFlit[]>()
  for (const v of vinculos) {
    if (!vinculosPorColab.has(v.colaborador_id)) vinculosPorColab.set(v.colaborador_id, [])
    vinculosPorColab.get(v.colaborador_id)!.push(v)
  }
  const colabDoVinculo = new Map(vinculos.map((v) => [v.id, v.colaborador_id]))
  const linhas = new Map(calendario.map((l) => [`${l.vinculo_id}|${l.data}`, l]))

  const r: ResultadoReconciliacaoCalendario = {
    upserts: [],
    iguais: 0,
    novos: 0,
    alterados: 0,
    mantidosSubstituto: 0,
    semVinculo: 0,
    emRevisao: 0,
    semRegistroNoFlit: 0,
    posDemissaoNaoGravados: 0,
    diferencasPorTipo: {},
    avisos: [],
  }
  const somarDiferenca = (de: string | null, para: string) => {
    const chave = `${de ?? '(vazio)'}→${para}`
    r.diferencasPorTipo[chave] = (r.diferencasPorTipo[chave] ?? 0) + 1
  }
  // demitido → datas de trabalho depois da demissão ainda sem substituto
  const semSubstitutoDoDemitido = new Map<string, Set<string>>()

  const comFlit = new Set<string>()
  for (const d of dias) {
    if (!dentroDeAlgum(d.data, intervalos)) continue
    comFlit.add(`${d.colaboradorId}|${d.data}`)
    const doDia = (vinculosPorColab.get(d.colaboradorId) ?? []).filter(
      (v) => v.data_inicio <= d.data && (v.data_fim === null || v.data_fim >= d.data)
    )
    if (doDia.length === 0) {
      r.semVinculo++
      continue
    }
    let status = d.status
    if (diaAposDemissao(d.colaboradorId, d.data, demissoes)) {
      if (diaDeFolgaDoDemitido(d.tipoRealizado, d.tipoPrevisto)) {
        status = 'folga'
      } else {
        // Dia em que trabalharia: não grava (fica livre para o substituto).
        r.posDemissaoNaoGravados++
        const temSubstituto = doDia.some((v) => {
          const l = linhas.get(`${v.id}|${d.data}`)
          return !!l && linhaTemSubstituto(l)
        })
        if (!temSubstituto) {
          if (!semSubstitutoDoDemitido.has(d.colaboradorId)) semSubstitutoDoDemitido.set(d.colaboradorId, new Set())
          semSubstitutoDoDemitido.get(d.colaboradorId)!.add(d.data)
        }
        continue
      }
    }
    if (status === null) {
      r.emRevisao++
      r.avisos.push({
        tipo: 'revisao',
        colaborador_id: d.colaboradorId,
        data: d.data,
        de: null,
        para: d.tipoRealizado,
        mensagem: d.motivoRevisao ?? 'Dia do Flit não gravado — conferir',
      })
      continue
    }
    // Colaborador com 2+ vínculos na data: grava em todos (mesma regra do PDF)
    for (const v of doDia) {
      const atual = linhas.get(`${v.id}|${d.data}`)
      if (atual && linhaTemSubstituto(atual)) {
        r.mantidosSubstituto++
        if (!statusEquivalente(atual.status, status)) {
          r.avisos.push({
            tipo: 'substituto_mudou',
            colaborador_id: d.colaboradorId,
            vinculo_id: v.id,
            data: d.data,
            de: atual.status,
            para: status,
            mensagem: `O Flit mudou um dia que já tem substituto (CORH: ${atual.status}; Flit: ${status}). O substituto foi mantido — confira o calendário.`,
          })
        }
        continue
      }
      if (atual && atual.status === status) {
        r.iguais++
        continue
      }
      if (atual) r.alterados++
      else r.novos++
      somarDiferenca(atual?.status ?? null, status)
      r.upserts.push({ vinculo_id: v.id, data: d.data, status: status })
    }
  }

  for (const l of calendario) {
    if (!dentroDeAlgum(l.data, intervalos)) continue
    const colab = colabDoVinculo.get(l.vinculo_id)
    if (!colab || comFlit.has(`${colab}|${l.data}`)) continue
    if (!linhaTemSubstituto(l)) r.semRegistroNoFlit++
  }

  // UM aviso por demitido, no topo (é o que pede ação da Mesa)
  const avisosDemitidos: AvisoFlit[] = []
  for (const [colaboradorId, datas] of semSubstitutoDoDemitido) {
    const ordenadas = [...datas].sort()
    const demissao = demissoes!.get(colaboradorId)!
    const n = ordenadas.length
    avisosDemitidos.push({
      tipo: 'demitido_sem_substituto',
      colaborador_id: colaboradorId,
      data: ordenadas[0],
      de: demissao,
      para: null,
      dias: n,
      mensagem:
        `demitido(a) em ${diaMesISO(demissao)} — ${n} ${n === 1 ? 'dia' : 'dias'} de trabalho sem lançamento ` +
        `a partir de ${diaMesISO(ordenadas[0])}: lance o substituto`,
    })
  }
  r.avisos.unshift(...avisosDemitidos)
  return r
}

// ===================== Fila de faltas e atestados =====================

export type StatusItemFila = 'pendente' | 'confirmada' | 'descartada' | 'obsoleta'

export interface ItemFilaPlanejado {
  colaborador_id: string
  natureza: 'falta' | 'atestado'
  tipo: string
  data_inicio: string
  data_fim: string
  dias: number
  chave: string
}

export interface ItemFilaAtual {
  id: string
  colaborador_id: string
  tipo: string
  data_inicio: string
  data_fim: string
  status: StatusItemFila
  chave: string
  ocorrencia_id: string | null
}

/** Chave estável do item: mesma pessoa, tipo e período = mesmo item. */
export function chaveItemFila(colaboradorId: string, tipo: string, inicio: string, fim: string): string {
  return `${colaboradorId}|${tipo}|${inicio}|${fim}`
}

const naturezaDoTipo = (tipo: string): 'falta' | 'atestado' => (tipo === TIPO_OCORRENCIA_FALTA ? 'falta' : 'atestado')

/**
 * Agrupa os dias de cada colaborador com a MESMA regra do PDF
 * (agruparFaltasAtestados). Dias DEPOIS da demissão são ignorados.
 */
export function montarFilaFlit(dias: DiaFlitResolvido[], demissoes?: Map<string, string>): ItemFilaPlanejado[] {
  const porColab = new Map<string, DiaAgrupavel[]>()
  for (const d of dias) {
    if (diaAposDemissao(d.colaboradorId, d.data, demissoes)) continue
    if (!porColab.has(d.colaboradorId)) porColab.set(d.colaboradorId, [])
    porColab.get(d.colaboradorId)!.push({
      data: d.data,
      classificacao: classificacaoOcorrenciaFlit(d.tipoRealizado, d.tipoPrevisto),
      justificativa: '',
    })
  }
  const itens: ItemFilaPlanejado[] = []
  for (const [colaboradorId, lista] of porColab) {
    for (const g of agruparFaltasAtestados(lista)) {
      itens.push({
        colaborador_id: colaboradorId,
        natureza: g.natureza,
        tipo: g.tipo,
        data_inicio: g.dataInicio,
        data_fim: g.dataFim,
        dias: g.dias,
        chave: chaveItemFila(colaboradorId, g.tipo, g.dataInicio, g.dataFim),
      })
    }
  }
  return itens.sort((a, b) => a.data_inicio.localeCompare(b.data_inicio) || a.colaborador_id.localeCompare(b.colaborador_id))
}

/**
 * Compara a fila planejada com a gravada:
 * - item novo → inserir como pendente; item obsoleto que voltou → reativar;
 * - pendente que o Flit não sustenta mais (ex.: falta virou atestado, falta
 *   de 1 dia virou de 2) → obsoleta;
 * - confirmada que o Flit não sustenta mais → mantém e AVISA (dia já decidido);
 * - descartada nunca volta sozinha.
 * Grupos podem começar antes da janela buscada (ficariam cortados): item que
 * começa no 1º dia da janela e continua um item gravado que já vinha de antes
 * não é criado, e itens que começam antes da janela nunca ficam obsoletos.
 * Demitido: pendente que começa DEPOIS da demissão vira obsoleto (mesmo fora
 * da janela) e confirmada nesses dias não gera aviso (não foi o Flit que mudou;
 * confirmadas nunca são mexidas).
 */
export function reconciliarFilaFlit(
  planejados: ItemFilaPlanejado[],
  atuais: ItemFilaAtual[],
  intervalos: { inicio: string; fim: string }[],
  demissoes?: Map<string, string>
): { inserir: ItemFilaPlanejado[]; reativar: string[]; obsoletar: string[]; avisos: AvisoFlit[] } {
  const inicioBusca = intervalos.reduce((m, i) => (i.inicio < m ? i.inicio : m), intervalos[0]?.inicio ?? '9999-12-31')
  const fimBusca = intervalos.reduce((m, i) => (i.fim > m ? i.fim : m), intervalos[0]?.fim ?? '0000-01-01')
  const porChave = new Map(atuais.map((a) => [a.chave, a]))
  const planejadosChave = new Set(planejados.map((p) => p.chave))
  const inserir: ItemFilaPlanejado[] = []
  const reativar: string[] = []
  const obsoletar: string[] = []
  const avisos: AvisoFlit[] = []

  for (const p of planejados) {
    const existente = porChave.get(p.chave)
    if (existente) {
      if (existente.status === 'obsoleta') reativar.push(existente.id)
      continue
    }
    if (p.data_inicio === inicioBusca) {
      const continuacao = atuais.some(
        (a) =>
          a.status !== 'obsoleta' &&
          a.colaborador_id === p.colaborador_id &&
          naturezaDoTipo(a.tipo) === p.natureza &&
          a.data_inicio < inicioBusca &&
          a.data_fim >= somarDiasISO(inicioBusca, -1)
      )
      if (continuacao) continue
    }
    inserir.push(p)
  }

  for (const a of atuais) {
    if (planejadosChave.has(a.chave)) continue
    if (diaAposDemissao(a.colaborador_id, a.data_inicio, demissoes)) {
      if (a.status === 'pendente') obsoletar.push(a.id)
      continue
    }
    if (a.data_inicio < inicioBusca || a.data_fim > fimBusca) continue
    if (a.status === 'pendente') obsoletar.push(a.id)
    else if (a.status === 'confirmada') {
      avisos.push({
        tipo: 'ocorrencia_confirmada_mudou',
        colaborador_id: a.colaborador_id,
        data: a.data_inicio,
        item_fila_id: a.id,
        mensagem: `O Flit mudou os dias de uma ocorrência já confirmada (${a.tipo}, ${a.data_inicio} a ${a.data_fim}) — confira a ocorrência.`,
      })
    }
  }
  return { inserir, reativar, obsoletar, avisos }
}
// <<< SYNC-FLIT: FIM
