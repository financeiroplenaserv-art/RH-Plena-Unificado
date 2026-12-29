/* Documentos da chegada de um colaborador (pedido da gestora, 18/12/2026):
 *
 *  1. Carta de apresentação ao CLIENTE — já existia (informativoApresentacao.ts);
 *  2. Guia do COLABORADOR ("Informações gerais"): onde ir, quando começa, quem
 *     treina, escala/horário, telefones da empresa — folha A4 com assinatura;
 *  3. Aviso à EQUIPE INTERNA: a mensagem de WhatsApp "Começará amanhã ... o novo
 *     colaborador X, no posto Y, substituindo Z (Orientação: ...)".
 *
 * Os três saem dos MESMOS dados, preenchidos uma vez na janela "Documentos de
 * apresentação". Nada disso é gravado no cadastro do colaborador; só os
 * telefones da empresa e a lembrança "tutor/inspetor por posto" ficam em
 * configuracoes.documentos_admissao_config (editável — horários e nomes mudam).
 *
 * Lógica pura (sem DOM/Supabase), testada em documentosAdmissao.test.ts.
 */
import { escaparHtml } from '@/lib/ceu/crachas'
import type { GeneroTratamento } from '@/lib/ceu/informativoApresentacao'
import { parseDataLocal } from '@/lib/utils'

export const CHAVE_CONFIG_DOCUMENTOS = 'documentos_admissao_config'

// ---------- configuração (telefones e lembranças por posto) ----------

export interface ContatoGuia {
  /** "Escritório (das 9h às 18h)", "Mesa Operacional", "RH" */
  titulo: string
  telefones: string
  /** quem atende (opcional): "José Maciel" */
  responsavel: string
}

export interface InspetorGuia {
  nome: string
  /** "Inspetora", "Inspetor" — vai antes do nome */
  cargo: string
  telefone: string
}

export interface LembrancaPosto {
  tutor: string
  inspetor: string
}

export interface ConfigDocumentosAdmissao {
  contatos: ContatoGuia[]
  /** título da linha do inspetor no guia */
  tituloInspetoria: string
  inspetores: InspetorGuia[]
  /** linha em destaque no fim do quadro de telefones */
  atendimentoEscritorio: string
  /** último tutor/inspetor usado em cada posto (chave = departamento_id) */
  porPosto: Record<string, LembrancaPosto>
}

/** Valores do modelo em uso em dez/2026 (editáveis na própria janela). */
export const CONFIG_DOCUMENTOS_PADRAO: ConfigDocumentosAdmissao = {
  contatos: [
    { titulo: 'Escritório (das 9h às 18h)', telefones: '(21) 2621-0111 / 99493-8248', responsavel: '' },
    { titulo: 'Mesa Operacional', telefones: '(21) 97009-4960', responsavel: 'José Maciel' },
    { titulo: 'RH', telefones: '(21) 96403-1789', responsavel: 'Rosely' },
  ],
  tituloInspetoria: 'Operacional de Limpeza / Portaria',
  inspetores: [{ nome: 'Elaine Santarém', cargo: 'Inspetora', telefone: '(21) 97076-4808' }],
  atendimentoEscritorio: 'Atendimento no escritório somente às Quintas e Sextas-Feiras',
  porPosto: {},
}

const texto = (v: unknown): string => (typeof v === 'string' ? v : '')

/** Lê o JSON salvo tolerando lixo; o que faltar vem do padrão. */
export function normalizarConfigDocumentos(bruto: unknown): ConfigDocumentosAdmissao {
  const o = (bruto && typeof bruto === 'object' ? bruto : {}) as Record<string, unknown>
  const contatos = Array.isArray(o.contatos)
    ? o.contatos
        .map((c) => {
          const r = (c && typeof c === 'object' ? c : {}) as Record<string, unknown>
          return { titulo: texto(r.titulo), telefones: texto(r.telefones), responsavel: texto(r.responsavel) }
        })
        .filter((c) => c.titulo.trim() || c.telefones.trim())
    : CONFIG_DOCUMENTOS_PADRAO.contatos
  const inspetores = Array.isArray(o.inspetores)
    ? o.inspetores
        .map((c) => {
          const r = (c && typeof c === 'object' ? c : {}) as Record<string, unknown>
          return { nome: texto(r.nome), cargo: texto(r.cargo), telefone: texto(r.telefone) }
        })
        .filter((c) => c.nome.trim())
    : CONFIG_DOCUMENTOS_PADRAO.inspetores
  const porPosto: Record<string, LembrancaPosto> = {}
  if (o.porPosto && typeof o.porPosto === 'object') {
    for (const [id, v] of Object.entries(o.porPosto as Record<string, unknown>)) {
      const r = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
      porPosto[id] = { tutor: texto(r.tutor), inspetor: texto(r.inspetor) }
    }
  }
  return {
    contatos,
    tituloInspetoria: typeof o.tituloInspetoria === 'string' ? o.tituloInspetoria : CONFIG_DOCUMENTOS_PADRAO.tituloInspetoria,
    inspetores,
    atendimentoEscritorio:
      typeof o.atendimentoEscritorio === 'string' ? o.atendimentoEscritorio : CONFIG_DOCUMENTOS_PADRAO.atendimentoEscritorio,
    porPosto,
  }
}

/** Guarda tutor/inspetor do posto para preencher sozinho na próxima admissão. */
export function lembrarPosto(
  config: ConfigDocumentosAdmissao,
  postoId: string | null,
  lembranca: LembrancaPosto,
): ConfigDocumentosAdmissao {
  if (!postoId) return config
  const limpa = { tutor: lembranca.tutor.trim(), inspetor: lembranca.inspetor.trim() }
  const atual = config.porPosto[postoId]
  if (atual && atual.tutor === limpa.tutor && atual.inspetor === limpa.inspetor) return config
  return { ...config, porPosto: { ...config.porPosto, [postoId]: limpa } }
}

/** "Inspetora Elaine Santarém" (cargo opcional). */
export function rotuloInspetor(i: Pick<InspetorGuia, 'nome' | 'cargo'> | null | undefined): string {
  if (!i) return ''
  return [i.cargo.trim(), i.nome.trim()].filter(Boolean).join(' ')
}

// ---------- datas ----------

const DIAS_SEMANA = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado']

export function formatarDataBr(iso: string): string {
  if (!iso) return ''
  const d = parseDataLocal(iso)
  if (isNaN(d.getTime())) return iso
  return d.toLocaleDateString('pt-BR')
}

export function diaSemana(iso: string): string {
  const d = parseDataLocal(iso)
  return isNaN(d.getTime()) ? '' : DIAS_SEMANA[d.getDay()]
}

/** Dia seguinte (YYYY-MM-DD), em data local — padrão da data de início. */
export function diaSeguinte(iso: string): string {
  const d = parseDataLocal(iso)
  d.setDate(d.getDate() + 1)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

// ---------- dados comuns aos três documentos ----------

export interface DadosChegada {
  nomeCompleto: string
  funcao: string
  genero: GeneroTratamento
  /** nome do cliente/posto como aparece para o colaborador e a equipe */
  cliente: string
  endereco: string
  /** YYYY-MM-DD */
  dataInicio: string
  horario: string
  /** treinamento em data/horário diferente da escala normal (opcional) */
  horarioTreinamento?: string
  /** quem acompanha no posto ("Encarregada Lourene Morais") */
  tutor: string
  inspetor: InspetorGuia | null
  /** quem a pessoa substitui (opcional) */
  substituindo: string
}

/** Endereço do posto em uma linha: "Rua X, 450, Pendotiba, Niterói". */
export function enderecoDoPosto(d: {
  endereco?: string | null
  bairro?: string | null
  cidade?: string | null
}): string {
  return [d.endereco, d.bairro, d.cidade]
    .map((p) => (p ?? '').trim())
    .filter(Boolean)
    .join(', ')
}

// ---------- 3. aviso à equipe interna (WhatsApp) ----------

/**
 * "Começará amanhã 09/12/2026, no horário de 07:00 às 16:00h, o novo
 * colaborador ASG Fabiano Lopes Vieira, no CBO Barreto, substituindo Francisco
 * das Chagas Silva (Orientação: Encarregada Lourene Morais / Inspetora Elaine
 * Santarém)". Partes vazias somem; `hoje` (YYYY-MM-DD, Brasília) decide
 * "hoje"/"amanhã".
 */
export function textoAvisoEquipe(d: DadosChegada, hoje: string): string {
  const data = formatarDataBr(d.dataInicio)
  let quando: string
  if (!d.dataInicio) quando = 'Começará em breve'
  else if (d.dataInicio === hoje) quando = `Começa hoje, ${data}`
  else if (d.dataInicio === diaSeguinte(hoje)) quando = `Começará amanhã, ${data}`
  else if (d.dataInicio < hoje) quando = `Começou em ${data}`
  else quando = `Começará ${/^(sábado|domingo)$/.test(diaSemana(d.dataInicio)) ? 'no' : 'na'} ${diaSemana(d.dataInicio)}, ${data}`

  const novo =
    d.genero === 'feminino' ? 'a nova colaboradora' : d.genero === 'masculino' ? 'o novo colaborador' : 'o(a) novo(a) colaborador(a)'
  const quem = [d.funcao.trim(), d.nomeCompleto.trim()].filter(Boolean).join(' ')
  const partes = [quando]
  const horario = d.horario.trim()
  if (horario) partes.push(`no horário ${/^\d{1,2}(:\d{2}|h)/i.test(horario) ? 'de ' : ''}${horario}`)
  let frase = `${partes.join(', ')}, ${novo} ${quem}`
  if (d.cliente.trim()) frase += `, no ${d.cliente.trim()}`
  if (d.substituindo.trim()) frase += `, substituindo ${d.substituindo.trim()}`
  const treinamento = d.horarioTreinamento?.trim()
  if (treinamento) frase += `, com treinamento em ${treinamento}`
  const orientacao = [d.tutor.trim(), rotuloInspetor(d.inspetor)].filter(Boolean).join(' / ')
  if (orientacao) frase += ` (Orientação: ${orientacao})`
  return `${frase}.`
}

// ---------- 2. guia do colaborador (folha A4) ----------

export interface DadosGuia extends DadosChegada {
  /** razão social da empresa do colaborador ("PLENA EA FACILITIES SERVIÇOS LTDA.") */
  empresa: string
  logoDataUrl: string
  config: ConfigDocumentosAdmissao
}

/** "Seja bem-vindo(a)!" conforme o tratamento escolhido. */
export function boasVindas(genero: GeneroTratamento): string {
  return genero === 'feminino' ? 'Seja bem-vinda!' : genero === 'masculino' ? 'Seja bem-vindo!' : 'Seja bem-vindo(a)!'
}

/** "acompanhado" / "acompanhada" / "acompanhado(a)". */
function acompanhado(genero: GeneroTratamento): string {
  return genero === 'feminino' ? 'acompanhada' : genero === 'masculino' ? 'acompanhado' : 'acompanhado(a)'
}

const CSS_GUIA = `
  * { margin: 0; padding: 0; box-sizing: border-box; }
  @page { size: A4 portrait; margin: 0; }
  body {
    font-family: 'Segoe UI', system-ui, -apple-system, sans-serif;
    color: #0C1730;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .pagina { width: 210mm; height: 297mm; padding: 14mm 16mm 12mm; display: flex; flex-direction: column; }
  header { display: flex; align-items: center; gap: 6mm; }
  header img.logo { height: 16mm; }
  header .linha-vertical { width: 0.5mm; align-self: stretch; background: #0F6CBD; border-radius: 1mm; }
  header .sobre { font-size: 8pt; font-weight: 600; letter-spacing: 0.24em; text-transform: uppercase; color: #0F6CBD; }
  header h1 { font-size: 20pt; font-weight: 700; line-height: 1.15; }
  header .empresa { font-size: 9.5pt; color: #5a6b85; margin-top: 1mm; text-transform: uppercase; letter-spacing: 0.04em; }
  .faixa { height: 1.2mm; margin: 4mm 0 6mm; background: #0F6CBD; border-radius: 1mm; }
  .ola { font-size: 13pt; margin-bottom: 4mm; }
  .ola strong { color: #0F6CBD; }
  table.dados { width: 100%; border-collapse: collapse; font-size: 11.5pt; }
  table.dados th, table.dados td { border: 0.3mm solid #c9d6e6; padding: 2.6mm 3.5mm; vertical-align: top; text-align: left; }
  table.dados th { width: 50mm; background: #eef3f9; font-weight: 600; color: #24354d; }
  table.dados td { font-weight: 600; }
  .caixa { margin-top: 6mm; border: 0.4mm solid #0F6CBD; border-radius: 2.5mm; padding: 4.5mm 6mm; }
  .caixa h2 { font-size: 10pt; letter-spacing: 0.2em; text-transform: uppercase; color: #0F6CBD; text-align: center; margin-bottom: 3mm; }
  .caixa p { font-size: 11pt; line-height: 1.5; }
  .contatos-titulo { margin-top: 4mm; text-align: center; font-weight: 700; font-size: 11pt; }
  .contatos { margin-top: 2.5mm; display: grid; grid-template-columns: 1fr 1fr; gap: 3mm 6mm; }
  .contato { text-align: center; font-size: 10.5pt; line-height: 1.35; }
  .contato .t { color: #5a6b85; }
  .contato .n { font-weight: 700; }
  .destaque { margin-top: 4mm; text-align: center; font-size: 11.5pt; font-weight: 700; }
  .rodape { margin-top: auto; text-align: center; font-size: 11.5pt; line-height: 1.5; }
  .rodape strong { color: #0F6CBD; }
  .assinatura { margin-top: 12mm; display: flex; gap: 10mm; font-size: 11pt; }
  .assinatura div { flex: 1; border-top: 0.3mm solid #0C1730; padding-top: 1.5mm; text-align: center; }
  .assinatura div.data { flex: 0 0 45mm; }
`

/** Documento A4 do guia de boas-vindas (uma página, com assinatura). */
export function montarDocumentoGuia(d: DadosGuia): string {
  const e = (s: string) => escaparHtml(s.trim())
  const linhaData = d.dataInicio ? `${formatarDataBr(d.dataInicio)} (${diaSemana(d.dataInicio)})` : ''
  const linhas: [string, string][] = [
    ['Cliente', d.cliente],
    ['Endereço', d.endereco],
    ['Data de apresentação', linhaData],
    ['Orientador', d.tutor],
    ['Escala e horário de trabalho', d.horario],
  ]
  if (d.horarioTreinamento?.trim()) linhas.push(['Treinamento em horário diferente', d.horarioTreinamento])
  if (d.substituindo.trim()) linhas.push(['Substituindo', d.substituindo])
  const tabela = linhas
    .map(([rotulo, valor]) => `<tr><th>${escaparHtml(rotulo)}</th><td>${e(valor) || '&nbsp;'}</td></tr>`)
    .join('\n')

  const contatos = [...d.config.contatos.map((c) => ({ t: c.titulo, tel: c.telefones, resp: c.responsavel }))]
  if (d.inspetor) {
    // a linha do inspetor entra antes do RH (ordem do modelo em papel)
    const posRh = contatos.findIndex((c) => /^rh\b/i.test(c.t.trim()))
    const linha = { t: d.config.tituloInspetoria, tel: d.inspetor.telefone, resp: rotuloInspetor(d.inspetor) }
    if (posRh >= 0) contatos.splice(posRh, 0, linha)
    else contatos.push(linha)
  }
  const htmlContatos = contatos
    .filter((c) => c.t.trim() || c.tel.trim())
    .map(
      (c) =>
        `<div class="contato"><div class="t">${e(c.t)}</div><div class="n">${
          c.tel.trim() ? `${e(c.tel)}${c.resp.trim() ? ` (${e(c.resp)})` : ''}` : e(c.resp)
        }</div></div>`,
    )
    .join('\n')

  const primeiroNome = d.nomeCompleto.trim().split(/\s+/)[0] ?? ''
  const funcao = d.funcao.trim() ? ` — <strong>${e(d.funcao)}</strong>` : ''

  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<title>Informações gerais — ${e(d.nomeCompleto)}</title>
<style>${CSS_GUIA}</style>
</head>
<body>
  <div class="pagina">
    <header>
      <img class="logo" src="${escaparHtml(d.logoDataUrl)}" alt="Plena">
      <div class="linha-vertical"></div>
      <div>
        <div class="sobre">Informações gerais</div>
        <h1>Guia de boas-vindas</h1>
        <div class="empresa">${e(d.empresa)}</div>
      </div>
    </header>
    <div class="faixa"></div>
    <p class="ola">Olá, <strong>${e(primeiroNome)}</strong>${funcao}. Estas são as informações do seu novo posto de trabalho:</p>
    <table class="dados">
${tabela}
    </table>
    <div class="caixa">
      <h2>Período de experiência</h2>
      <p><strong>Neste período você será ${acompanhado(d.genero)} pela Supervisão e Inspetoria Operacional da empresa, junto com o RH.</strong>
      Vai receber todo o apoio e treinamento necessário para a melhor execução das suas tarefas.</p>
      <div class="contatos-titulo">Estamos à disposição nos seguintes telefones:</div>
      <div class="contatos">
${htmlContatos}
      </div>
      ${d.config.atendimentoEscritorio.trim() ? `<div class="destaque">${e(d.config.atendimentoEscritorio)}</div>` : ''}
    </div>
    <div class="rodape">
      Qualidade, apresentação pessoal e atendimento personalizado são os nossos diferenciais.<br>
      Vamos juntos cumprir esta missão. <strong>${boasVindas(d.genero)}</strong>
      <div class="assinatura">
        <div>Assinatura</div>
        <div class="data">Data</div>
      </div>
    </div>
  </div>
</body>
</html>
`
}
