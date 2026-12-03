import type jsPDF from 'jspdf'
import { formatarData, hojeBrasil } from '@/lib/utils'
import { apelidoLogo, formatoImagem, logoPadrao, reduzirLogoParaPdf } from './comunicadoPagamentoLogo'
import {
  nomeArquivoComunicadoPagamento,
  paragrafosComunicado,
  type PeriodoPagamento,
  type PessoaComunicadoPagamento,
} from './comunicadoPagamento'

// Comunicado de pagamento de salário em PDF (jspdf), A4 retrato, 1 página por
// pessoa, PDF único. Sem linha de assinatura (assinatura eletrônica pelo Youk).

export interface DadosPessoaPdf {
  pessoa: PessoaComunicadoPagamento
  /** Já formatado 000.000.000-00 */
  cpf: string
  matricula: string
  empresa: string
  /** Logo da empresa (data URL) ou null = logo Plena. */
  logo: string | null
}

const MARGEM = 20
const AZUL: [number, number, number] = [15, 108, 189]
const ALTURA_LOGO_MM = 13
const LARGURA_MAX_LOGO_MM = 55

/** Fontes padrão do PDF (WinAnsi): troca travessão e aspas curvas. */
const t = (s: string) => s.replace(/[—–]/g, '-').replace(/[“”]/g, '"').replace(/[‘’]/g, "'")

export function desenharPaginaPagamento(doc: jsPDF, d: DadosPessoaPdf, periodo: PeriodoPagamento, logo: string | null) {
  const largura = doc.internal.pageSize.getWidth()
  const altura = doc.internal.pageSize.getHeight()
  const util = largura - 2 * MARGEM
  const par = paragrafosComunicado(d.pessoa, periodo)
  let y = MARGEM

  if (logo) {
    try {
      const p = doc.getImageProperties(logo)
      const w = Math.min(LARGURA_MAX_LOGO_MM, (p.width / p.height) * ALTURA_LOGO_MM)
      doc.addImage(logo, formatoImagem(logo), MARGEM, y, w, ALTURA_LOGO_MM, apelidoLogo(logo), 'FAST')
    } catch {
      /* sem logo: segue */
    }
  }
  y += 22

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(16)
  doc.setTextColor(...AZUL)
  doc.text(t(par.titulo), MARGEM, y)
  y += 3.5
  doc.setDrawColor(...AZUL)
  doc.setLineWidth(0.6)
  doc.line(MARGEM, y, largura - MARGEM, y)
  y += 7
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10.5)
  doc.setTextColor(60)
  doc.text(t(par.periodo), MARGEM, y)
  y += 10

  // Identificação
  const campo = (rotulo: string, valor: string, x: number, yy: number) => {
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(80)
    doc.text(t(rotulo), x, yy)
    const w = doc.getTextWidth(t(rotulo)) + 1.5
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(25)
    doc.text(t(valor), x + w, yy)
  }
  doc.setFontSize(10.5)
  campo('Nome:', d.pessoa.nome, MARGEM, y)
  y += 6
  campo('CPF:', d.cpf, MARGEM, y)
  campo('Matrícula:', d.matricula || '-', MARGEM + util * 0.5, y)
  y += 6
  campo('Empresa:', d.empresa || '-', MARGEM, y)
  y += 12

  // Corpo
  doc.setFontSize(11.5)
  doc.setTextColor(30)
  const abertura = doc.splitTextToSize(t(par.abertura), util) as string[]
  doc.text(abertura, MARGEM, y)
  y += abertura.length * 6 + 3

  for (const motivo of par.motivos) {
    const linhas = doc.splitTextToSize(t(motivo), util - 8) as string[]
    doc.setFillColor(...AZUL)
    doc.circle(MARGEM + 3, y - 1.3, 0.9, 'F')
    doc.text(linhas, MARGEM + 8, y)
    y += linhas.length * 6 + 1.5
  }
  y += 5

  if (par.contato) {
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(30)
    const linhasContato = doc.splitTextToSize(t(par.contato), util) as string[]
    doc.text(linhasContato, MARGEM, y)
    y += linhasContato.length * 6 + 4
  }

  doc.setFont('helvetica', 'bold')
  doc.setTextColor(...AZUL)
  const fech = doc.splitTextToSize(t(par.fechamento), util) as string[]
  doc.text(fech, MARGEM, y)

  // Rodapé
  const yRodape = altura - MARGEM
  doc.setDrawColor(210)
  doc.setLineWidth(0.2)
  doc.line(MARGEM, yRodape - 4, largura - MARGEM, yRodape - 4)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7.5)
  doc.setTextColor(120)
  doc.text(t(`Gerado pelo CORH em ${formatarData(hojeBrasil())}.`), largura - MARGEM, yRodape, { align: 'right' })
}

/** PDF único: uma página A4 por pessoa, na ordem da lista. */
export async function gerarPdfComunicadosPagamento(lista: DadosPessoaPdf[], periodo: PeriodoPagamento): Promise<Uint8Array> {
  const { default: JsPDF } = await import('jspdf')
  const doc = new JsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true })
  const logoPad = lista.some(d => !d.logo) ? await logoPadrao() : null
  const logos = new Map<string | null, string | null>()
  for (const d of lista) {
    const bruto = d.logo ?? logoPad
    if (!logos.has(bruto)) logos.set(bruto, bruto ? await reduzirLogoParaPdf(bruto) : null)
  }
  lista.forEach((d, i) => {
    if (i > 0) doc.addPage('a4', 'portrait')
    desenharPaginaPagamento(doc, d, periodo, logos.get(d.logo ?? logoPad) ?? null)
  })
  return new Uint8Array(doc.output('arraybuffer'))
}

export async function baixarPdfComunicadosPagamento(lista: DadosPessoaPdf[], periodo: PeriodoPagamento): Promise<void> {
  const bytes = await gerarPdfComunicadosPagamento(lista, periodo)
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }))
  const a = document.createElement('a')
  a.href = url
  a.download = nomeArquivoComunicadoPagamento(periodo.mes)
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 2000)
}
