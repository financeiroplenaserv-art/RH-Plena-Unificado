// Comunicado de Vale-Transporte ao colaborador (pedido da gestora, 28/11/2026).
// Um PDF por pessoa, enviado pelo Youk (que reconhece a pessoa pelo CPF no nome
// do arquivo). Lógica PURA: monta o conteúdo a partir do lote CONFIRMADO
// (snapshot) — nunca recalcula valor. O motor só é chamado para DESCREVER se a
// rota usou integração (BUN/BUI); o R$ exibido é sempre o gravado.
//
// LGPD: o CPF completo só vai para dentro do PDF e para o nome do arquivo,
// gerados no navegador. Nada aqui chama serviço externo.

import type { ItinerarioVT, PernaItinerarioVT } from '@/lib/vt/contratosTarifarios'
import type { LinhaLoteCargaVT, LoteCargaVT, TotalColaboradorLoteCargaVT } from '@/lib/vt/contratosLoteCarga'
import { montarCalendarioEscala, type DiasEscalaVt, type TipoDiaEscala } from '@/lib/vt/calendarioEscala'
import { dividirJaeRiocard, type DivisaoJaeRiocard } from '@/lib/vt/divisaoJae'
import { recalcularDiaDoItinerario } from '@/lib/vt/recalculoItinerario'
import { pernaMotorDeItinerario, situacaoBuDoCadastro } from '@/lib/vt/motor/adaptadorItinerario'
import type { ModalPerna, ResultadoSentidoMotor } from '@/lib/vt/motor/tipos'

// ---------------------------------------------------------------- formatos

export function reaisBR(centavos: number): string {
  return (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/\s+/g, ' ')
}

/** CPF sempre 000.000.000-00 (zeros à esquerda repostos — mesma regra do recibo do CEU). Sem CPF válido → null. */
export function cpfOnzeDigitos(cpf: string | number | null | undefined): string | null {
  const limpo = String(cpf ?? '').replace(/\D/g, '')
  if (limpo.length === 0 || limpo.length > 11) return null
  const onze = limpo.padStart(11, '0')
  if (/^0+$/.test(onze)) return null
  return onze
}

export function formatarCpfComunicado(cpf: string | number | null | undefined): string | null {
  const onze = cpfOnzeDigitos(cpf)
  return onze ? onze.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4') : null
}

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']

function dataBR(data: string): string {
  const [a, m, d] = data.split('-')
  return `${d}/${m}/${a}`
}

function semAcento(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '')
}

function slug(s: string): string {
  return semAcento(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

/** Período do lote: primeiro e último dia com linha (em todas as pessoas). */
export function periodoDoLote(lote: Pick<LoteCargaVT, 'competencia' | 'linhas'>): { inicio: string; fim: string } {
  const datas = lote.linhas.map((l) => l.data).filter((d) => d.startsWith(lote.competencia)).sort()
  if (datas.length === 0) {
    const [a, m] = lote.competencia.split('-').map(Number)
    const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate()
    return { inicio: `${lote.competencia}-01`, fim: `${lote.competencia}-${String(ultimo).padStart(2, '0')}` }
  }
  return { inicio: datas[0], fim: datas[datas.length - 1] }
}

export function tituloComunicado(competencia: string, periodo: { inicio: string; fim: string }): string {
  const [a, m] = competencia.split('-').map(Number)
  const d1 = Number(periodo.inicio.slice(8, 10))
  const d2 = Number(periodo.fim.slice(8, 10))
  return `Comunicado de Vale-Transporte — ${MESES[m - 1]}/${a}, dias ${d1} a ${d2}`
}

/** `<primeiro-nome>-<ultimo-sobrenome>_<CPF 11>_vale-transporte_<dd-mm-aaaa>.pdf` (padrão do Youk). */
export function nomeArquivoComunicado(nome: string, cpf: string | number | null | undefined, ultimoDia: string): string | null {
  const onze = cpfOnzeDigitos(cpf)
  if (!onze) return null
  const partes = slug(nome).split('-').filter(Boolean)
  const pessoa = partes.length <= 1 ? (partes[0] ?? 'colaborador') : `${partes[0]}-${partes[partes.length - 1]}`
  const [a, m, d] = ultimoDia.split('-')
  return `${pessoa}_${onze}_vale-transporte_${d}-${m}-${a}.pdf`
}

export function nomePdfComunicados(competencia: string, parte = 1): string {
  return `comunicados-vt_${competencia.slice(0, 7)}${parte > 1 ? `_parte${parte}` : ''}.pdf`
}

export function nomeZipComunicados(competencia: string, parte = 1): string {
  return `comunicados-vt_${competencia.slice(0, 7)}${parte > 1 ? `_parte${parte}` : ''}.zip`
}

// ---------------------------------------------------------------- Bilhete Único

export function textoBuComunicado(situacao: string | null | undefined, consultadoEm: string | null | undefined): { titulo: string; texto: string } {
  const titulo = consultadoEm
    ? `Seu Bilhete Único (Riocard, consultado em ${dataBR(consultadoEm.slice(0, 10))})`
    : 'Seu Bilhete Único (Riocard)'
  const s = situacaoBuDoCadastro(situacao)
  let texto: string
  if (s === 'Ativado') texto = 'Ativado: está tudo certo.'
  else if (s === 'Suspenso Setrans') texto = 'Suspenso Setrans: regularize a situação do seu Bilhete Único com a Riocard. Sem isso, a integração pode não funcionar e você paga a diferença.'
  else if (s === 'Não possui BU') texto = 'Não possui Bilhete Único: regularize sua situação com a Riocard para ter a integração.'
  else if (s === 'Ativação Solicitada') texto = 'Ativação solicitada: a ativação está em andamento; acompanhe até ficar ativada.'
  else if (situacao && situacao.trim()) texto = `Situação "${situacao.trim()}": regularize a situação do seu Bilhete Único com a Riocard.`
  else texto = 'Não consultado: confira a situação do seu Bilhete Único com a Riocard.'
  return { titulo, texto }
}

export type TomBuComunicado = 'ok' | 'atencao' | 'alerta'

/**
 * Quadro do BU no PDF: frase simples (termo técnico entre parênteses), cor
 * (verde ativado / vermelho suspenso, sem BU, desativado / âmbar o resto) e
 * orientação. Nunca diz se o problema é BUI ou BUN, nem manda procurar o DP.
 */
export function quadroBuComunicado(situacao: string | null | undefined): { tom: TomBuComunicado; situacao: string; orientacao: string } {
  const s = situacaoBuDoCadastro(situacao)
  const regularize = 'Regularize a situação do seu Bilhete Único com a Riocard.'
  if (s === 'Ativado') return { tom: 'ok', situacao: 'OK - Ativado', orientacao: 'Está tudo certo.' }
  if (s === 'Suspenso Setrans')
    return { tom: 'alerta', situacao: 'Seu Bilhete Único está suspenso (Suspenso Setrans)', orientacao: `${regularize} Sem isso, a integração pode não funcionar e você paga a diferença.` }
  if (s === 'Não possui BU')
    return { tom: 'alerta', situacao: 'Você ainda não tem Bilhete Único (Não possui BU)', orientacao: `${regularize} Sem ele, você não tem a integração.` }
  if (s === 'Desativado')
    return { tom: 'alerta', situacao: 'Seu Bilhete Único está desativado (Desativado)', orientacao: regularize }
  if (s === 'Ativação Solicitada')
    return { tom: 'atencao', situacao: 'A ativação do seu Bilhete Único foi pedida e ainda não saiu (Ativação Solicitada)', orientacao: 'A ativação está em andamento; acompanhe até ficar ativada.' }
  if (situacao && situacao.trim()) return { tom: 'atencao', situacao: situacao.trim(), orientacao: regularize }
  return { tom: 'atencao', situacao: 'Não conseguimos consultar seu Bilhete Único', orientacao: 'Confira a situação do seu Bilhete Único com a Riocard.' }
}

// ---------------------------------------------------------------- conduções

const ROTULO_MODAL: Record<ModalPerna, string> = {
  onibus_municipal_niteroi: 'ônibus municipal de Niterói',
  onibus_municipal_sao_goncalo: 'ônibus municipal de São Gonçalo',
  onibus_municipal_rio: 'ônibus municipal do Rio',
  onibus_municipal_gratuito: 'ônibus municipal gratuito (Itaboraí/Maricá)',
  onibus_intermunicipal: 'ônibus intermunicipal',
  trem: 'trem',
  metro: 'metrô',
  barca: 'barca',
  vlt: 'VLT',
  brt: 'BRT',
  van: 'van',
  outro: 'outra condução',
}

/** Tipo da condução, SEM número de linha. */
export function rotuloConducao(perna: PernaItinerarioVT): string {
  return ROTULO_MODAL[pernaMotorDeItinerario(perna).perna.modal]
}

export type IntegracaoComunicado = 'bun' | 'bui'

export const TEXTO_INTEGRACAO: Record<IntegracaoComunicado, string> = {
  bun: 'integração do Bilhete Único de Niterói',
  bui: 'integração do Bilhete Único Intermunicipal',
}

function integracoesDoSentido(r: ResultadoSentidoMotor): IntegracaoComunicado[] {
  const saida: IntegracaoComunicado[] = []
  for (const p of r.explicacao) {
    if (p.regra.includes('(BUN)') && !saida.includes('bun')) saida.push('bun')
    if (p.regra.includes('integração BUI') && !saida.includes('bui')) saida.push('bui')
  }
  return saida
}

/**
 * Quais integrações o cálculo gravado usou, por sentido. Refaz o motor SÓ para a
 * descrição (mesmas pernas, mesma data e mesmo cartão do cálculo gravado); sem
 * `calculoMotor` não afirma integração nenhuma.
 */
export function integracoesDoItinerario(itinerario: ItinerarioVT): { ida: IntegracaoComunicado[]; volta: IntegracaoComunicado[] } {
  const r = recalcularDiaDoItinerario(itinerario)
  return r ? { ida: integracoesDoSentido(r.ida), volta: integracoesDoSentido(r.volta) } : { ida: [], volta: [] }
}

export interface SentidoComunicado {
  rotulo: 'Ida e volta' | 'Ida' | 'Volta'
  /** Ex.: "ônibus intermunicipal + ônibus municipal de Niterói (integração do Bilhete Único Intermunicipal)". */
  descricao: string
  integracoes: IntegracaoComunicado[]
}

export interface TrajetoComunicado {
  posto: string
  sentidos: SentidoComunicado[]
  idaCentavos: number | null
  voltaCentavos: number | null
  /** Custo do dia gravado no lote (pode haver mais de um valor se o preço mudou no mês). */
  custosDiaCentavos: number[]
  /** true = não achamos a rota gravada (o valor do dia continua o do lote). */
  semRota: boolean
}

function descricaoSentido(pernas: PernaItinerarioVT[], integracoes: IntegracaoComunicado[]): string {
  const base = pernas.map(rotuloConducao).join(' + ') || 'conduções não descritas'
  return integracoes.length > 0 ? `${base} (${integracoes.map((i) => TEXTO_INTEGRACAO[i]).join('; ')})` : base
}

export function trajetoDoItinerario(
  posto: string,
  itinerario: ItinerarioVT | null,
  custosDiaCentavos: number[],
): TrajetoComunicado {
  if (!itinerario || itinerario.pernas.length === 0) {
    return { posto, sentidos: [], idaCentavos: null, voltaCentavos: null, custosDiaCentavos, semRota: true }
  }
  const ida = itinerario.pernas.filter((p) => p.sentido === 'ida').sort((a, b) => a.sequencia - b.sequencia)
  const volta = itinerario.pernas.filter((p) => p.sentido === 'volta').sort((a, b) => a.sequencia - b.sequencia)
  const integ = integracoesDoItinerario(itinerario)
  const rotIda = ida.map(rotuloConducao)
  const rotVolta = volta.map(rotuloConducao)
  const iguais =
    ida.length > 0 &&
    (rotIda.join('|') === [...rotVolta].reverse().join('|') || rotIda.join('|') === rotVolta.join('|')) &&
    integ.ida.join('|') === integ.volta.join('|')
  const sentidos: SentidoComunicado[] = iguais
    ? [{ rotulo: 'Ida e volta', descricao: descricaoSentido(ida, integ.ida), integracoes: integ.ida }]
    : [
        ...(ida.length > 0 ? [{ rotulo: 'Ida' as const, descricao: descricaoSentido(ida, integ.ida), integracoes: integ.ida }] : []),
        ...(volta.length > 0 ? [{ rotulo: 'Volta' as const, descricao: descricaoSentido(volta, integ.volta), integracoes: integ.volta }] : []),
      ]
  return {
    posto,
    sentidos,
    idaCentavos: itinerario.calculoMotor?.idaCentavos ?? null,
    voltaCentavos: itinerario.calculoMotor?.voltaCentavos ?? null,
    custosDiaCentavos,
    semRota: false,
  }
}

// ---------------------------------------------------------------- calendário

export interface DiaComunicado {
  data: string
  dia: number
  tipo: TipoDiaEscala
  posto: string | null
}

export const ROTULO_DIA_COMUNICADO: Partial<Record<TipoDiaEscala, string>> = {
  trabalho_vt: 'Trabalho (gera VT)',
  treinamento: 'Treinamento (gera VT)',
  trabalho_sem_vt: 'Trabalho sem VT',
  folga: 'Folga',
  ferias: 'Férias',
  afastado: 'Afastado',
  atestado: 'Atestado',
  outro: 'Outra marca',
  sem_registro: 'Sem registro',
  fora_relatorio: 'Sem registro',
}

/** Semanas dom→sáb só com os dias do período. */
export function calendarioDoPeriodo(
  competencia: string,
  periodo: { inicio: string; fim: string },
  linhasPagas: readonly LinhaLoteCargaVT[],
  marcas: DiasEscalaVt | null,
  nomePosto: (id: string) => string,
): { semanas: (DiaComunicado | null)[][]; dias: DiaComunicado[] } {
  const cal = montarCalendarioEscala({ competencia, linhasPagas, marcas, nomePosto })
  const dias: DiaComunicado[] = cal.semanas
    .flat()
    .filter((c): c is NonNullable<typeof c> => !!c && c.data >= periodo.inicio && c.data <= periodo.fim)
    .map((c) => ({ data: c.data, dia: c.dia, tipo: c.tipo, posto: c.posto }))
  if (dias.length === 0) return { semanas: [], dias }
  const [a, m, d] = dias[0].data.split('-').map(Number)
  const inicioSemana = new Date(Date.UTC(a, m - 1, d)).getUTCDay()
  const celulas: (DiaComunicado | null)[] = [...Array.from({ length: inicioSemana }, () => null), ...dias]
  while (celulas.length % 7 !== 0) celulas.push(null)
  const semanas: (DiaComunicado | null)[][] = []
  for (let i = 0; i < celulas.length; i += 7) semanas.push(celulas.slice(i, i + 7))
  return { semanas, dias }
}

// ---------------------------------------------------------------- conta

export interface LinhaContaComunicado {
  texto: string
  valorCentavos: number | null
  destaque?: boolean
}

function grupoOrigem(o: LinhaLoteCargaVT['origemDia']): string {
  return o === 'cobertura' ? ', cobertura de férias' : o === 'treinamento' ? ', treinamento' : ''
}

export function linhasDaConta(
  linhasPagas: readonly LinhaLoteCargaVT[],
  total: TotalColaboradorLoteCargaVT,
  nomePosto: (id: string) => string,
  /** Parte Jaé × Riocard (só quando há Jaé: 29/11/2026). */
  divisao: DivisaoJaeRiocard | null = null,
): LinhaContaComunicado[] {
  const grupos = new Map<string, { posto: string; origem: string; custo: number | null; dias: number }>()
  for (const l of [...linhasPagas].sort((a, b) => a.data.localeCompare(b.data))) {
    const chave = `${l.departamentoId}|${l.custoDiaCentavos ?? 'null'}|${l.origemDia}`
    const g = grupos.get(chave) ?? { posto: nomePosto(l.departamentoId), origem: grupoOrigem(l.origemDia), custo: l.custoDiaCentavos, dias: 0 }
    g.dias += 1
    grupos.set(chave, g)
  }
  const saida: LinhaContaComunicado[] = [...grupos.values()].map((g) => ({
    texto: `${g.dias} ${g.dias === 1 ? 'dia' : 'dias'} × ${g.custo == null ? 'sem preço' : reaisBR(g.custo)} (${g.posto}${g.origem})`,
    valorCentavos: g.custo == null ? null : g.custo * g.dias,
  }))
  if (saida.length === 0) saida.push({ texto: 'Nenhum dia de trabalho com VT no período', valorCentavos: 0 })
  const extra = total.extraMensalCentavos ?? 0
  const ajusteFechamento = total.ajusteCentavos - extra
  if (ajusteFechamento < 0) saida.push({ texto: 'Desconto do fechamento do mês anterior (faltas)', valorCentavos: ajusteFechamento })
  if (ajusteFechamento > 0) saida.push({ texto: 'Crédito do fechamento do mês anterior', valorCentavos: ajusteFechamento })
  if (extra !== 0) {
    const noJae = (total.extraMensalJaeCentavos ?? 0) > 0 ? ' — no Jaé' : ''
    saida.push({ texto: `Extra do mês${total.extraMensalMotivo ? ` (${total.extraMensalMotivo})` : ''}${noJae}`, valorCentavos: extra })
  }
  if (divisao && divisao.jaeCentavos > 0) {
    // Parte do dia paga no Jaé (ônibus municipal do Rio fora de integração): carregada à parte.
    if (divisao.riocardCentavos > 0) {
      saida.push({ texto: 'Total do período (Riocard + Jaé)', valorCentavos: total.valorCentavos })
      saida.push({ texto: 'VALOR CARREGADO NO RIOCARD', valorCentavos: divisao.riocardCentavos, destaque: true })
    }
    saida.push({ texto: 'VALOR A CARREGAR NO JAÉ', valorCentavos: divisao.jaeCentavos, destaque: true })
  } else {
    saida.push({ texto: 'VALOR CARREGADO NO SEU CARTÃO', valorCentavos: total.valorCentavos, destaque: true })
  }
  return saida
}

/** Motivo do R$ 0,00 (a pessoa recebe o comunicado mesmo assim). */
export function motivoValorZero(total: TotalColaboradorLoteCargaVT, dias: readonly DiaComunicado[], temMarcas: boolean): string | null {
  if (total.valorCentavos !== 0) return null
  if (total.necessidadeCentavos > 0) return 'o desconto do fechamento do mês anterior cobriu o valor deste período'
  if ((total.extraMensalCentavos ?? 0) === 0 && dias.length > 0 && temMarcas) {
    const ferias = dias.filter((d) => d.tipo === 'ferias').length
    const afast = dias.filter((d) => d.tipo === 'afastado' || d.tipo === 'atestado').length
    if (ferias === dias.length) return 'férias em todo o período'
    if (afast === dias.length) return 'afastado/atestado no período'
    if (ferias + afast === dias.length) return 'férias e afastamento/atestado no período'
    if (ferias > 0 && afast === 0) return 'férias no período e nenhum outro dia de trabalho com VT'
    if (afast > 0 && ferias === 0) return 'afastado/atestado no período e nenhum outro dia de trabalho com VT'
    if (ferias > 0 && afast > 0) return 'férias e afastamento/atestado no período e nenhum outro dia de trabalho com VT'
  }
  return 'nenhum dia de trabalho com VT no período'
}

// ---------------------------------------------------------------- montagem

export interface ColaboradorComunicado {
  id: string
  nome: string
  cpf: string | null
  matricula: string | null
  empresaId: string | null
  empresaNome: string | null
  buSituacao: string | null
  buConsultadoEm: string | null
}

export interface EntradaComunicadoVt {
  lote: Pick<LoteCargaVT, 'competencia' | 'linhas' | 'status'>
  periodo: { inicio: string; fim: string }
  total: TotalColaboradorLoteCargaVT
  colaborador: ColaboradorComunicado
  /** Marcas de vt_escala_dias (null = só os dias pagos do lote). */
  marcas: DiasEscalaVt | null
  nomePosto: (departamentoId: string) => string
  /** decisaoTrajetoId → itinerário da rota confirmada (null = não encontrado). */
  itinerarios: ReadonlyMap<string, ItinerarioVT | null>
  /** Logo da empresa (data URL); null = logo padrão Plena. */
  logo?: string | null
}

export interface ComunicadoVt {
  titulo: string
  competencia: string
  periodo: { inicio: string; fim: string }
  nomeArquivo: string
  colaborador: { id?: string; nome: string; cpf: string; matricula: string; empresa: string }
  logo: string | null
  semanas: (DiaComunicado | null)[][]
  temMarcas: boolean
  tiposPresentes: TipoDiaEscala[]
  trajetos: TrajetoComunicado[]
  conta: LinhaContaComunicado[]
  /** Parte Jaé × Riocard; null = a pessoa não paga nada no Jaé neste lote. */
  divisao: DivisaoJaeRiocard | null
  /** Explicação curta ao colaborador quando há Jaé (null = nada a explicar). */
  notaJae: string | null
  motivoZero: string | null
  excedenteTruncadoCentavos: number
  usaIntegracao: boolean
  bu: { titulo: string; texto: string; tom: TomBuComunicado; situacao: string; orientacao: string }
}

export class ErroComunicado extends Error {}

export function montarComunicadoVt(e: EntradaComunicadoVt): ComunicadoVt {
  if (e.lote.status !== 'confirmado') throw new ErroComunicado('O comunicado só sai de lote CONFIRMADO.')
  const cpf = formatarCpfComunicado(e.colaborador.cpf)
  const nomeArquivo = nomeArquivoComunicado(e.colaborador.nome, e.colaborador.cpf, e.periodo.fim)
  if (!cpf || !nomeArquivo) throw new ErroComunicado(`${e.colaborador.nome}: sem CPF válido no cadastro — o Youk não reconhece a pessoa.`)

  const linhas = e.lote.linhas.filter((l) => l.colaboradorId === e.colaborador.id)
  const { semanas, dias } = calendarioDoPeriodo(e.lote.competencia, e.periodo, linhas, e.marcas, e.nomePosto)

  // Trajeto por posto do lote (na ordem do primeiro dia).
  const porPosto = new Map<string, LinhaLoteCargaVT[]>()
  for (const l of [...linhas].sort((a, b) => a.data.localeCompare(b.data))) {
    porPosto.set(l.departamentoId, [...(porPosto.get(l.departamentoId) ?? []), l])
  }
  const trajetos = [...porPosto].map(([depId, ls]) => {
    const decisaoId = [...ls].reverse().find((l) => l.decisaoTrajetoId)?.decisaoTrajetoId ?? null
    const custos = [...new Set(ls.map((l) => l.custoDiaCentavos).filter((c): c is number => c != null))]
    return trajetoDoItinerario(e.nomePosto(depId), decisaoId ? e.itinerarios.get(decisaoId) ?? null : null, custos)
  })

  const tipos = new Set(dias.map((d) => d.tipo))
  const calculada = dividirJaeRiocard(linhas, e.total.valorCentavos, e.itinerarios, e.total.extraMensalJaeCentavos ?? 0)
  const divisao = calculada.jaeCentavos > 0 ? calculada : null
  return {
    titulo: tituloComunicado(e.lote.competencia, e.periodo),
    competencia: e.lote.competencia,
    periodo: e.periodo,
    nomeArquivo,
    colaborador: {
      id: e.colaborador.id,
      nome: e.colaborador.nome,
      cpf,
      matricula: e.colaborador.matricula?.trim() || '—',
      empresa: e.colaborador.empresaNome?.trim() || '—',
    },
    logo: e.logo ?? null,
    semanas,
    temMarcas: !!e.marcas,
    tiposPresentes: (Object.keys(ROTULO_DIA_COMUNICADO) as TipoDiaEscala[]).filter((t) => tipos.has(t)),
    trajetos,
    conta: linhasDaConta(linhas, e.total, e.nomePosto, divisao),
    divisao,
    notaJae: divisao
      ? 'O ônibus municipal do Rio é pago no cartão Jaé, separado do Riocard: parte do seu VT vem no Riocard e parte no Jaé, como indicado acima.'
      : null,
    motivoZero: motivoValorZero(e.total, dias, !!e.marcas),
    excedenteTruncadoCentavos: e.total.excedenteTruncadoCentavos ?? 0,
    usaIntegracao: trajetos.some((t) => t.sentidos.some((s) => s.integracoes.length > 0)),
    bu: {
      ...textoBuComunicado(e.colaborador.buSituacao, e.colaborador.buConsultadoEm),
      ...quadroBuComunicado(e.colaborador.buSituacao),
    },
  }
}

/** Filtro da seleção do .zip (busca sem acento, sem caixa). */
export function filtrarPorBusca<T>(itens: readonly T[], nome: (t: T) => string, busca: string): T[] {
  const termo = semAcento(busca).toLowerCase().trim()
  if (!termo) return [...itens]
  return itens.filter((i) => semAcento(nome(i)).toLowerCase().includes(termo))
}
