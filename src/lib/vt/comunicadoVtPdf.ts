import type jsPDF from 'jspdf'
import { formatarData, hojeBrasil } from '@/lib/utils'
import { montarZip } from '@/lib/materiais/zipSimples'
import { nomesUnicos } from '@/lib/materiais/cartaLider'
import {
  nomePdfComunicados,
  nomeZipComunicados,
  reaisBR,
  ROTULO_DIA_COMUNICADO,
  type ComunicadoVt,
  type DiaComunicado,
} from '@/lib/vt/comunicadoVt'
import type { TipoDiaEscala } from '@/lib/vt/calendarioEscala'

// Desenho do comunicado de VT em PDF (jspdf), A4 retrato, SEMPRE 1 página:
// o Youk junta páginas soltas (lição dos recibos do CEU). Sem linha de
// assinatura (decisão da gestora). Gerado no navegador — o CPF não sai daqui.

async function getJsPDF() {
  const { default: JsPDF } = await import('jspdf')
  return JsPDF
}

let logoCache: string | null | undefined
async function logoPadrao(): Promise<string | null> {
  if (logoCache !== undefined) return logoCache
  try {
    const r = await fetch('/logo_plena_cab.jpg')
    if (!r.ok) throw new Error(String(r.status))
    const blob = await r.blob()
    logoCache = await new Promise<string>((ok, erro) => {
      const leitor = new FileReader()
      leitor.onload = () => ok(leitor.result as string)
      leitor.onerror = () => erro(leitor.error)
      leitor.readAsDataURL(blob)
    })
  } catch {
    logoCache = null
  }
  return logoCache
}

const ALTURA_LOGO_MM = 13
const LARGURA_MAX_LOGO_MM = 55
const DPI_LOGO = 200
const cacheLogoReduzido = new Map<string, Promise<string>>()

/**
 * Reduz o logo ao tamanho realmente usado no PDF (~200 dpi) e converte para
 * JPEG 0,85 com fundo branco — o comunicado abre no celular via Youk, então
 * tem que ser leve. Cache por logo (não refaz por página). Sem canvas (testes
 * em node/jsdom) ou em qualquer falha, devolve o logo original.
 */
export function reduzirLogoParaPdf(logo: string): Promise<string> {
  const guardado = cacheLogoReduzido.get(logo)
  if (guardado) return guardado
  const trabalho = (async () => {
    try {
      if (typeof document === 'undefined' || typeof Image === 'undefined') return logo
      const img = new Image()
      await new Promise<void>((ok, erro) => {
        img.onload = () => ok()
        img.onerror = () => erro(new Error('logo'))
        img.src = logo
      })
      if (!img.naturalWidth || !img.naturalHeight) return logo
      const mmParaPx = DPI_LOGO / 25.4
      const hAlvo = Math.round(ALTURA_LOGO_MM * mmParaPx)
      const wAlvo = Math.round(Math.min(LARGURA_MAX_LOGO_MM, (img.naturalWidth / img.naturalHeight) * ALTURA_LOGO_MM) * mmParaPx)
      if (img.naturalHeight <= hAlvo) return logo // já é pequeno: não amplia
      const canvas = document.createElement('canvas')
      canvas.width = wAlvo
      canvas.height = hAlvo
      const ctx = canvas.getContext('2d')
      if (!ctx) return logo
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, wAlvo, hAlvo)
      ctx.drawImage(img, 0, 0, wAlvo, hAlvo)
      const saida = canvas.toDataURL('image/jpeg', 0.85)
      return saida.startsWith('data:image/jpeg') && saida.length < logo.length ? saida : logo
    } catch {
      return logo
    }
  })()
  cacheLogoReduzido.set(logo, trabalho)
  return trabalho
}

/** Apelido estável do logo: o jsPDF guarda a imagem UMA vez no lote. */
function apelidoLogo(logo: string): string {
  let h = 5381
  const passo = Math.max(1, Math.floor(logo.length / 512))
  for (let i = 0; i < logo.length; i += passo) h = ((h * 33) ^ logo.charCodeAt(i)) >>> 0
  return `logo-${logo.length}-${h.toString(16)}`
}

/** Fontes padrão do PDF (WinAnsi): troca travessão e aspas curvas. */
const t = (s: string) => s.replace(/[—–]/g, '-').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/−/g, '-')

const MARGEM = 14
const AZUL: [number, number, number] = [15, 108, 189]

const COR_DIA: Partial<Record<TipoDiaEscala, { fundo: [number, number, number]; texto: [number, number, number] }>> = {
  trabalho_vt: { fundo: [220, 245, 230], texto: [20, 110, 60] },
  treinamento: { fundo: [236, 228, 250], texto: [100, 60, 160] },
  trabalho_sem_vt: { fundo: [245, 245, 245], texto: [20, 110, 60] },
  folga: { fundo: [240, 242, 245], texto: [100, 110, 120] },
  ferias: { fundo: [222, 236, 252], texto: [15, 90, 170] },
  afastado: { fundo: [253, 236, 220], texto: [160, 80, 20] },
  atestado: { fundo: [253, 236, 220], texto: [160, 80, 20] },
}
const COR_NEUTRA = { fundo: [255, 255, 255] as [number, number, number], texto: [130, 130, 130] as [number, number, number] }

const SIGLA: Partial<Record<TipoDiaEscala, string>> = {
  trabalho_vt: 'Trabalho',
  treinamento: 'Treinamento',
  trabalho_sem_vt: 'Trab. sem VT',
  folga: 'Folga',
  ferias: 'Férias',
  afastado: 'Afastado',
  atestado: 'Atestado',
  outro: 'Outra marca',
}

const SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']

function formatoImagem(dataUrl: string): 'PNG' | 'JPEG' {
  return /^data:image\/png/i.test(dataUrl) ? 'PNG' : 'JPEG'
}

function secao(doc: jsPDF, titulo: string, y: number): number {
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10.5)
  doc.setTextColor(...AZUL)
  doc.text(t(titulo), MARGEM, y)
  doc.setTextColor(30)
  doc.setFont('helvetica', 'normal')
  return y + 5
}

function desenharDia(doc: jsPDF, d: DiaComunicado, x: number, y: number, w: number, h: number) {
  const cor = COR_DIA[d.tipo] ?? COR_NEUTRA
  doc.setFillColor(...cor.fundo)
  doc.setDrawColor(205, 210, 218)
  doc.setLineWidth(0.2)
  doc.rect(x, y, w, h, 'FD')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8.5)
  doc.setTextColor(40)
  doc.text(String(d.dia), x + 1.5, y + 3.8)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7)
  doc.setTextColor(...cor.texto)
  const sigla = SIGLA[d.tipo]
  if (sigla) doc.text(t(sigla), x + 1.5, y + 7.3)
  if (d.posto) {
    doc.setFontSize(5.8)
    const linhas = (doc.splitTextToSize(t(d.posto), w - 3) as string[]).slice(0, h >= 13 ? 2 : 1)
    doc.text(linhas, x + 1.5, y + 10.2)
  }
}

/** Desenha UMA página de comunicado na página atual do `doc` (sem criar página). */
export function desenharPaginaComunicado(doc: jsPDF, c: ComunicadoVt, logo: string | null) {
  const largura = doc.internal.pageSize.getWidth()
  const util = largura - 2 * MARGEM
  let y = MARGEM

  // Cabeçalho
  if (logo) {
    try {
      const p = doc.getImageProperties(logo)
      const h = ALTURA_LOGO_MM
      const w = Math.min(LARGURA_MAX_LOGO_MM, (p.width / p.height) * h)
      doc.addImage(logo, formatoImagem(logo), MARGEM, y, w, h, apelidoLogo(logo), 'FAST')
    } catch {
      /* sem logo: segue */
    }
  }
  y += 18
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(13.5)
  doc.setTextColor(...AZUL)
  doc.text(doc.splitTextToSize(t(c.titulo), util) as string[], MARGEM, y)
  y += 3
  doc.setDrawColor(...AZUL)
  doc.setLineWidth(0.5)
  doc.line(MARGEM, y, largura - MARGEM, y)
  y += 6

  // Dados
  doc.setFontSize(9.5)
  const campo = (rotulo: string, valor: string, x: number, yy: number) => {
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(80)
    doc.text(t(rotulo), x, yy)
    const w = doc.getTextWidth(t(rotulo)) + 1.5
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(25)
    doc.text(t(valor), x + w, yy)
  }
  campo('Nome:', c.colaborador.nome, MARGEM, y)
  campo('CPF:', c.colaborador.cpf, MARGEM + util * 0.68, y)
  y += 5
  campo('Matrícula:', c.colaborador.matricula, MARGEM, y)
  campo('Empresa:', c.colaborador.empresa, MARGEM + util * 0.32, y)
  y += 7

  // Sua escala
  y = secao(doc, 'Sua escala', y)
  const semanas = c.semanas.length
  const h = semanas <= 3 ? 15 : semanas <= 5 ? 13 : 11
  const w = util / 7
  doc.setFontSize(7.5)
  doc.setTextColor(90)
  SEMANA.forEach((s, i) => doc.text(t(s), MARGEM + i * w + w / 2, y, { align: 'center' }))
  y += 1.5
  c.semanas.forEach((semana) => {
    semana.forEach((d, i) => {
      if (d) desenharDia(doc, d, MARGEM + i * w, y, w, h)
    })
    y += h
  })
  y += 3.5
  doc.setFontSize(7.5)
  doc.setTextColor(90)
  const legenda = c.temMarcas
    ? c.tiposPresentes.map((tp) => ROTULO_DIA_COMUNICADO[tp]).filter(Boolean).join(' · ')
    : 'Mostramos só os dias de trabalho que geram VT.'
  doc.text(t(`Legenda: ${legenda}. Embaixo do dia de trabalho, o posto.`), MARGEM, y)
  y += 7

  // Seu trajeto
  y = secao(doc, 'Seu trajeto', y)
  doc.setFontSize(9.5)
  if (c.trajetos.length === 0) {
    doc.text(t('Nenhum dia de trabalho com VT no período.'), MARGEM, y)
    y += 5
  }
  for (const tr of c.trajetos) {
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(25)
    doc.text(t(tr.posto), MARGEM, y)
    y += 4.3
    doc.setFont('helvetica', 'normal')
    if (tr.semRota) {
      doc.text(t('Trajeto confirmado pela empresa (detalhe das conduções não disponível).'), MARGEM + 3, y)
      y += 4.3
    }
    for (const s of tr.sentidos) {
      const linhas = doc.splitTextToSize(t(`${s.rotulo}: ${s.descricao}`), util - 3) as string[]
      doc.text(linhas, MARGEM + 3, y)
      y += linhas.length * 4.1
    }
    const valores: string[] = []
    if (tr.idaCentavos != null) valores.push(`ida ${reaisBR(tr.idaCentavos)}`)
    if (tr.voltaCentavos != null) valores.push(`volta ${reaisBR(tr.voltaCentavos)}`)
    const dia = tr.custosDiaCentavos.map(reaisBR).join(' / ')
    doc.setTextColor(60)
    if (valores.length) {
      doc.text(t(`Por viagem: ${valores.join(', ')}.`), MARGEM + 3, y)
      y += 4.6
    }
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(11)
    doc.setTextColor(...AZUL)
    doc.text(t(`Por dia: ${dia || '—'}`), MARGEM + 3, y)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9.5)
    doc.setTextColor(25)
    y += 1
    y += 5.2
  }
  if (c.usaIntegracao) {
    doc.setFontSize(8)
    doc.setTextColor(80)
    const nota = doc.splitTextToSize(
      t('O valor já considera a integração do Bilhete Único: pegando a segunda condução dentro do prazo, a passagem sai com desconto. Use sempre o cartão do VT.'),
      util,
    ) as string[]
    doc.text(nota, MARGEM, y)
    y += nota.length * 3.6 + 1.5
  }
  y += 2

  // Como chegamos ao valor
  y = secao(doc, 'Como chegamos ao valor', y)
  doc.setFontSize(9)
  for (const l of c.conta) {
    if (l.destaque) {
      y += 3
      doc.setFillColor(232, 242, 252)
      doc.setDrawColor(...AZUL)
      doc.setLineWidth(0.3)
      doc.rect(MARGEM, y - 5, util, 8, 'FD')
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(11.5)
      doc.setTextColor(...AZUL)
    }
    const texto = doc.splitTextToSize(t(l.texto), util - 35) as string[]
    doc.text(texto, MARGEM + (l.destaque ? 2 : 0), y)
    doc.text(t(l.valorCentavos == null ? '—' : reaisBR(l.valorCentavos)), largura - MARGEM - (l.destaque ? 2 : 0), y, { align: 'right' })
    y += texto.length * 4.2 + (l.destaque ? 5 : 0.6)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9)
    doc.setTextColor(25)
  }
  if (c.notaJae) {
    doc.setFontSize(8)
    doc.setTextColor(80)
    const linhas = doc.splitTextToSize(t(c.notaJae), util) as string[]
    doc.text(linhas, MARGEM, y + 1)
    y += linhas.length * 3.6 + 1.5
    doc.setTextColor(25)
    doc.setFontSize(9)
  }
  if (c.motivoZero) {
    doc.setTextColor(120, 70, 0)
    const linhas = doc.splitTextToSize(t(`Neste período o valor é R$ 0,00: ${c.motivoZero}.`), util) as string[]
    doc.text(linhas, MARGEM, y)
    y += linhas.length * 4.2
    doc.setTextColor(25)
  }
  if (c.excedenteTruncadoCentavos > 0) {
    doc.setFontSize(8)
    doc.setTextColor(90)
    const linhas = doc.splitTextToSize(
      t(`O desconto do mês anterior passou do valor deste período em ${reaisBR(c.excedenteTruncadoCentavos)}; essa diferença não é levada para o próximo mês.`),
      util,
    ) as string[]
    doc.text(linhas, MARGEM, y)
    y += linhas.length * 3.6
    doc.setTextColor(25)
  }
  y += 4

  // Bilhete Único: quadro em destaque (verde = ativado; âmbar = precisa regularizar)
  {
    const ok = c.bu.tom === 'ok'
    const paleta = {
      ok: { fundo: [226, 246, 234], borda: [30, 140, 80], texto: [15, 95, 52] },
      atencao: { fundo: [255, 243, 214], borda: [214, 140, 10], texto: [130, 70, 0] },
      alerta: { fundo: [253, 228, 228], borda: [200, 40, 40], texto: [150, 20, 20] },
    } as const
    const cor = paleta[c.bu.tom]
    const situacao = c.bu.situacao
    const orientacao = c.bu.orientacao
    const consulta = /consultado em ([\d/]+)/.exec(c.bu.titulo)?.[1]
    const larg = util - 8
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(13)
    const linhasSit = doc.splitTextToSize(t(ok ? situacao : `${c.bu.tom === 'alerta' ? 'ATENÇÃO: ' : ''}${situacao}`), larg) as string[]
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(10)
    const linhasOrient = orientacao ? (doc.splitTextToSize(t(orientacao), larg) as string[]) : []
    const alturaCaixa = 12.5 + linhasSit.length * 6 + linhasOrient.length * 4.8 + 1.5
    doc.setFillColor(...(cor.fundo as unknown as [number, number, number]))
    doc.setDrawColor(...(cor.borda as unknown as [number, number, number]))
    doc.setLineWidth(0.7)
    doc.roundedRect(MARGEM, y, util, alturaCaixa, 2, 2, 'FD')
    let yy = y + 6
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9)
    doc.setTextColor(...(cor.texto as unknown as [number, number, number]))
    doc.text(t('SEU BILHETE ÚNICO (RIOCARD)'), MARGEM + 4, yy)
    if (consulta) {
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(8)
      doc.text(t(`consultado em ${consulta}`), largura - MARGEM - 4, yy, { align: 'right' })
    }
    yy += 7.5
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(13)
    doc.text(linhasSit, MARGEM + 4, yy)
    yy += linhasSit.length * 6
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(10)
    doc.setTextColor(40)
    if (linhasOrient.length) doc.text(linhasOrient, MARGEM + 4, yy)
    doc.setTextColor(25)
    y += alturaCaixa + 5
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10)
    doc.setTextColor(...AZUL)
    doc.text(t('Dica: use sempre o cartão do VT e carregue antes de viajar.'), MARGEM, y)
    doc.setTextColor(25)
    y += 6
  }

  // Rodapé
  const altura = doc.internal.pageSize.getHeight()
  const yRodape = Math.max(y + 2, altura - MARGEM - 4)
  doc.setDrawColor(210)
  doc.setLineWidth(0.2)
  doc.line(MARGEM, yRodape - 4, largura - MARGEM, yRodape - 4)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10)
  doc.setTextColor(...AZUL)
  doc.text(t('Dúvidas sobre o cartão: dirija-se à Riocard.'), MARGEM, yRodape)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.5)
  doc.setTextColor(120)
  doc.text(t(`Gerado pelo CORH em ${formatarData(hojeBrasil())}.`), largura - MARGEM, yRodape, { align: 'right' })
}

/** PDF de um comunicado (bytes). Sempre 1 página. */
export async function gerarComunicadoPdf(c: ComunicadoVt): Promise<Uint8Array> {
  const JsPDF = await getJsPDF()
  const bruto = c.logo ?? (await logoPadrao())
  const logo = bruto ? await reduzirLogoParaPdf(bruto) : null
  const doc = new JsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true })
  desenharPaginaComunicado(doc, c, logo)
  return new Uint8Array(doc.output('arraybuffer'))
}

/**
 * PDF ÚNICO com todos os comunicados: uma página A4 por pessoa, na ordem da
 * lista — o Youk separa por página e identifica pelo CPF impresso em cada uma
 * (mesmo padrão dos recibos em lote do CEU).
 */
export async function gerarPdfComunicadosEmLote(lista: ComunicadoVt[]): Promise<Uint8Array> {
  const JsPDF = await getJsPDF()
  const doc = new JsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true })
  const logoPad = lista.some((c) => !c.logo) ? await logoPadrao() : null
  const logos = new Map<string | null, string | null>()
  for (const c of lista) {
    const bruto = c.logo ?? logoPad
    if (!logos.has(bruto)) logos.set(bruto, bruto ? await reduzirLogoParaPdf(bruto) : null)
  }
  lista.forEach((c, i) => {
    if (i > 0) doc.addPage('a4', 'portrait')
    desenharPaginaComunicado(doc, c, logos.get(c.logo ?? logoPad) ?? null)
  })
  return new Uint8Array(doc.output('arraybuffer'))
}

function baixarBlob(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nome
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export async function baixarComunicadoPdf(c: ComunicadoVt): Promise<void> {
  const bytes = await gerarComunicadoPdf(c)
  baixarBlob(new Blob([bytes as BlobPart], { type: 'application/pdf' }), c.nomeArquivo)
}

export function baixarPdfComunicadosBytes(bytes: Uint8Array, nomeArquivo: string): void {
  baixarBlob(new Blob([bytes as BlobPart], { type: 'application/pdf' }), nomeArquivo)
}

/** Um PDF único (uma página por pessoa) `comunicados-vt_<AAAA-MM>.pdf`. */
export async function baixarComunicadosPdfUnico(comunicados: ComunicadoVt[], competencia: string, parte = 1): Promise<void> {
  const bytes = await gerarPdfComunicadosEmLote(comunicados)
  baixarBlob(new Blob([bytes as BlobPart], { type: 'application/pdf' }), nomePdfComunicados(competencia, parte))
}

export async function gerarZipComunicados(comunicados: ComunicadoVt[]): Promise<Uint8Array> {
  const nomes = nomesUnicos(comunicados.map((c) => c.nomeArquivo))
  const arquivos = []
  for (let i = 0; i < comunicados.length; i++) {
    arquivos.push({ nome: nomes[i], dados: await gerarComunicadoPdf(comunicados[i]) })
  }
  return montarZip(arquivos)
}

export function baixarZipComunicadosBytes(bytes: Uint8Array, nomeArquivo: string): void {
  baixarBlob(new Blob([bytes as BlobPart], { type: 'application/zip' }), nomeArquivo)
}

/** Um PDF por pessoa num .zip `comunicados-vt_<AAAA-MM>.zip`. */
export async function baixarComunicadosZip(comunicados: ComunicadoVt[], competencia: string, parte = 1): Promise<void> {
  const bytes = await gerarZipComunicados(comunicados)
  baixarZipComunicadosBytes(bytes, nomeZipComunicados(competencia, parte))
}
