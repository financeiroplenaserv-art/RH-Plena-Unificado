/**
 * Cartão em imagem (PNG) do aviso ao cliente — desenho aprovado pela gestora
 * em 12/12/2026 (vertical, fundo branco, cantos arredondados).
 *
 * Cabeçalho (logo + data), título azul, as duas fotos coloridas (ausente menor;
 * seta verde; substituto maior, com selo ✓ — 14/12/2026: ausente deixou de ser
 * preto e branco), o texto do
 * comunicado com os nomes em negrito, a ficha (Posto e Setor) e o rodapé.
 * Sem substituto: só a foto do ausente, colorida e centralizada.
 *
 * As fotos chegam como data URL (bucket privado → URL assinada → data URL);
 * nunca há link público. Sem foto: silhueta. A altura cresce com o texto
 * (nada é cortado). O desenho recebe a fábrica de canvas para também rodar
 * no Node (amostra com @napi-rs/canvas).
 */
import { normalizarFoco, FOCO_PADRAO } from '@/lib/ceu/quadro'
import type { FocoFotoQuadro } from '@/types/database'
import type { Comunicado, TrechoTexto } from './avisoCliente'

export const LARGURA_CARTAO = 840
const ESCALA = 2 // o mock tem 420 px de largura

const COR_AZUL = '#0F6CBD'
const COR_TEXTO = '#0C1730'
const COR_DATA = '#374151'
const COR_SUAVE = '#6b7280'
const COR_VERDE = '#16a34a'
const COR_LINHA = '#e5e7eb'
const COR_LINHA_FICHA = '#eef0f3'
const COR_AVATAR = '#c9d6e6'
const COR_SILHUETA = '#8aa3c2'
const FONTE = '"Segoe UI", Roboto, Arial, sans-serif'

const s = (n: number) => n * ESCALA

export interface DadosCartaoAviso {
  comunicado: Comunicado
  fotoAusenteDataUrl: string | null
  focoAusente?: FocoFotoQuadro | null
  fotoSubstitutoDataUrl: string | null
  focoSubstituto?: FocoFotoQuadro | null
  logoDataUrl: string | null
}

export interface Retangulo {
  x: number
  y: number
  w: number
  h: number
}

/**
 * Onde desenhar a foto dentro da caixa (coordenadas relativas à caixa),
 * reproduzindo `object-fit: cover; object-position: px% py%` +
 * `transform: scale(zoom)` com origem no ponto focal (regra do Quadro).
 */
export function retanguloFoto(
  imgW: number,
  imgH: number,
  caixaW: number,
  caixaH: number,
  foco?: FocoFotoQuadro | null,
): Retangulo {
  const f = normalizarFoco(foco) ?? FOCO_PADRAO
  const s0 = Math.max(caixaW / imgW, caixaH / imgH)
  const w0 = imgW * s0
  const h0 = imgH * s0
  const x0 = (caixaW - w0) * (f.px / 100)
  const y0 = (caixaH - h0) * (f.py / 100)
  const ox = caixaW * (f.px / 100)
  const oy = caixaH * (f.py / 100)
  return {
    x: ox + (x0 - ox) * f.zoom,
    y: oy + (y0 - oy) * f.zoom,
    w: w0 * f.zoom,
    h: h0 * f.zoom,
  }
}

/** Palavra de um parágrafo com o estilo dela (para quebra de linha com negrito). */
export interface PalavraTexto {
  texto: string
  negrito: boolean
  /** true = cola na palavra anterior, sem espaço (ex.: a vírgula depois de um nome em negrito). */
  colado?: boolean
}

/** Quebra trechos (com negrito) em palavras, preservando o estilo. */
export function palavrasDoParagrafo(trechos: TrechoTexto[]): PalavraTexto[] {
  const palavras: PalavraTexto[] = []
  let anteriorTerminaSemEspaco = false
  for (const t of trechos) {
    // Trecho que começa sem espaço logo após um trecho que termina sem espaço
    // (", profissional" depois do nome em negrito) cola na palavra anterior.
    const colaNoAnterior = palavras.length > 0 && anteriorTerminaSemEspaco && /^\S/.test(t.texto)
    t.texto.split(/\s+/).filter(Boolean).forEach((p, i) => {
      palavras.push(i === 0 && colaNoAnterior ? { texto: p, negrito: !!t.negrito, colado: true } : { texto: p, negrito: !!t.negrito })
    })
    if (t.texto.length > 0) anteriorTerminaSemEspaco = /\S$/.test(t.texto)
  }
  return palavras
}

/**
 * Distribui as palavras em linhas que caibam na largura. `medir` devolve a
 * largura de uma palavra no estilo dela; `espaco` é a largura do espaço.
 * Palavra maior que a linha fica sozinha (nunca some).
 */
export function quebrarLinhas(
  palavras: PalavraTexto[],
  largura: number,
  medir: (p: PalavraTexto) => number,
  espaco: number,
): PalavraTexto[][] {
  const linhas: PalavraTexto[][] = []
  let atual: PalavraTexto[] = []
  let usada = 0
  for (const p of palavras) {
    const w = medir(p)
    const extra = atual.length > 0 ? (p.colado ? w : espaco + w) : w
    // Palavra colada nunca começa linha (a vírgula fica junto do nome).
    if (atual.length > 0 && !p.colado && usada + extra > largura) {
      linhas.push(atual)
      atual = [p]
      usada = w
    } else {
      atual.push(p)
      usada += extra
    }
  }
  if (atual.length > 0) linhas.push(atual)
  return linhas
}

// ------------------------------------------------------------------
// Desenho
// ------------------------------------------------------------------

/** Imagem já carregada (HTMLImageElement no navegador; Image do @napi-rs no Node). */
export interface ImagemCartao {
  width: number
  height: number
}

export interface ImagensCartao {
  fotoAusente: ImagemCartao | null
  fotoSubstituto: ImagemCartao | null
  logo: ImagemCartao | null
}

type Ctx = CanvasRenderingContext2D

function fonte(peso: number, tamanho: number) {
  return `${peso} ${s(tamanho)}px ${FONTE}`
}

function quebrarSimples(ctx: Ctx, texto: string, largura: number): string[] {
  return quebrarLinhas(
    palavrasDoParagrafo([{ texto }]),
    largura,
    p => ctx.measureText(p.texto).width,
    ctx.measureText(' ').width,
  ).map(l => l.map(p => p.texto).join(' '))
}

/** Largura do texto desenhado letra a letra com espaçamento. */
function larguraComEspacamento(ctx: Ctx, texto: string, espacamento: number): number {
  const larguras = [...texto].map(ch => ctx.measureText(ch).width)
  return larguras.reduce((a, b) => a + b, 0) + espacamento * Math.max(0, larguras.length - 1)
}

/**
 * Carinha triste amarela desenhada à mão (decisão da gestora, 14/12/2026):
 * emoji de texto muda conforme o computador e pode virar quadradinho.
 */
function desenharCarinhaTriste(ctx: Ctx, cx: number, cy: number, r: number) {
  ctx.save()
  ctx.fillStyle = '#FFC83D'
  caminhoCirculo(ctx, cx, cy, r)
  ctx.fill()
  ctx.strokeStyle = '#D99A00'
  ctx.lineWidth = Math.max(1, r * 0.12)
  ctx.stroke()
  ctx.fillStyle = '#5B3A00'
  caminhoCirculo(ctx, cx - r * 0.36, cy - r * 0.22, r * 0.13)
  ctx.fill()
  caminhoCirculo(ctx, cx + r * 0.36, cy - r * 0.22, r * 0.13)
  ctx.fill()
  // boca para baixo (arco com a curva para cima)
  ctx.strokeStyle = '#5B3A00'
  ctx.lineWidth = Math.max(1, r * 0.14)
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.arc(cx, cy + r * 0.62, r * 0.42, Math.PI * 1.2, Math.PI * 1.8)
  ctx.stroke()
  ctx.restore()
}

function textoComEspacamento(ctx: Ctx, texto: string, x: number, y: number, espacamento: number, alinhar: 'center' | 'left') {
  // letterSpacing nem sempre existe (Node/navegadores antigos): desenha letra a letra.
  const larguras = [...texto].map(ch => ctx.measureText(ch).width)
  const total = larguras.reduce((a, b) => a + b, 0) + espacamento * Math.max(0, larguras.length - 1)
  let cx = alinhar === 'center' ? x - total / 2 : x
  const alinhamentoAntes = ctx.textAlign
  ctx.textAlign = 'left'
  ;[...texto].forEach((ch, i) => {
    ctx.fillText(ch, cx, y)
    cx += larguras[i] + espacamento
  })
  ctx.textAlign = alinhamentoAntes
}

function caminhoCirculo(ctx: Ctx, cx: number, cy: number, r: number) {
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.closePath()
}

function desenharSilhueta(ctx: Ctx, x: number, y: number, d: number) {
  // Mesmo desenho do mock (viewBox 100×100, ocupando 78%, encostado embaixo).
  const t = d * 0.78
  const ox = x + (d - t) / 2
  const oy = y + d - t
  const k = t / 100
  ctx.fillStyle = COR_SILHUETA
  caminhoCirculo(ctx, ox + 50 * k, oy + 36 * k, 20 * k)
  ctx.fill()
  ctx.beginPath()
  ctx.moveTo(ox + 10 * k, oy + 100 * k)
  ctx.bezierCurveTo(ox + 10 * k, oy + 70 * k, ox + 30 * k, oy + 62 * k, ox + 50 * k, oy + 62 * k)
  ctx.bezierCurveTo(ox + 70 * k, oy + 62 * k, ox + 90 * k, oy + 70 * k, ox + 90 * k, oy + 100 * k)
  ctx.closePath()
  ctx.fill()
}

/** Foto redonda (ou silhueta). `esmaecida` = preto e branco, mais clara. */
function desenharAvatar(
  ctx: Ctx,
  cx: number,
  cy: number,
  d: number,
  imagem: ImagemCartao | null,
  foco: FocoFotoQuadro | null | undefined,
  esmaecida: boolean,
) {
  const x = cx - d / 2
  const y = cy - d / 2
  ctx.save()
  caminhoCirculo(ctx, cx, cy, d / 2)
  ctx.clip()
  ctx.fillStyle = COR_AVATAR
  ctx.fillRect(x, y, d, d)
  if (imagem) {
    const f = normalizarFoco(foco) ?? FOCO_PADRAO
    if (f.zoom < 1) {
      const cover = retanguloFoto(imagem.width, imagem.height, d, d, { zoom: 1, px: 50, py: 50 })
      ctx.drawImage(imagem as CanvasImageSource, x + cover.x, y + cover.y, cover.w, cover.h)
      ctx.fillStyle = 'rgba(255,255,255,0.35)'
      ctx.fillRect(x, y, d, d)
    }
    const r = retanguloFoto(imagem.width, imagem.height, d, d, foco)
    ctx.drawImage(imagem as CanvasImageSource, x + r.x, y + r.y, r.w, r.h)
  } else {
    desenharSilhueta(ctx, x, y, d)
  }
  if (esmaecida) {
    // Preto e branco sem depender de ctx.filter: tira a saturação e clareia.
    ctx.globalCompositeOperation = 'saturation'
    ctx.fillStyle = '#808080'
    ctx.fillRect(x, y, d, d)
    ctx.globalCompositeOperation = 'source-over'
    ctx.fillStyle = 'rgba(255,255,255,0.2)'
    ctx.fillRect(x, y, d, d)
  }
  ctx.restore()
}

function desenharSelo(ctx: Ctx, cx: number, cy: number) {
  const r = s(16)
  ctx.fillStyle = '#ffffff'
  caminhoCirculo(ctx, cx, cy, r + s(3))
  ctx.fill()
  ctx.fillStyle = COR_VERDE
  caminhoCirculo(ctx, cx, cy, r)
  ctx.fill()
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = s(3.2)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(cx - s(6.5), cy + s(0.5))
  ctx.lineTo(cx - s(1.5), cy + s(5.5))
  ctx.lineTo(cx + s(7), cy - s(5))
  ctx.stroke()
}

function desenharSeta(ctx: Ctx, x: number, y: number, w: number, h: number) {
  // viewBox 170×90 do mock
  const k = Math.min(w / 170, h / 90)
  const ox = x + (w - 170 * k) / 2
  const oy = y + (h - 90 * k) / 2
  const P = (px: number, py: number): [number, number] => [ox + px * k, oy + py * k]
  ctx.save()
  ctx.strokeStyle = COR_VERDE
  ctx.lineWidth = 7 * k
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  // Pontilhado termina na BASE da ponta (nunca encosta nela).
  const c2: [number, number] = [108, 8]
  const base: [number, number] = [138, 44]
  ctx.setLineDash([2 * k, 14 * k])
  ctx.beginPath()
  ctx.moveTo(...P(10, 60))
  ctx.bezierCurveTo(...P(50, 5), ...P(...c2), ...P(...base))
  ctx.stroke()
  ctx.setLineDash([])
  // Ponta: triângulo cheio alinhado com a direção final da curva.
  const dx = base[0] - c2[0]
  const dy = base[1] - c2[1]
  const len = Math.hypot(dx, dy)
  const ux = dx / len
  const uy = dy / len
  const comp = 26 // comprimento da ponta
  const meia = 15 // meia largura da base
  const ponta: [number, number] = [base[0] + ux * comp, base[1] + uy * comp]
  const recuo: [number, number] = [base[0] - ux * 4, base[1] - uy * 4]
  ctx.fillStyle = COR_VERDE
  ctx.beginPath()
  ctx.moveTo(...P(...ponta))
  ctx.lineTo(...P(recuo[0] - uy * meia, recuo[1] + ux * meia))
  ctx.lineTo(...P(recuo[0] + uy * meia, recuo[1] - ux * meia))
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

function retanguloArredondado(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + w - r, y)
  ctx.arcTo(x + w, y, x + w, y + r, r)
  ctx.lineTo(x + w, y + h - r)
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r)
  ctx.lineTo(x + r, y + h)
  ctx.arcTo(x, y + h, x, y + h - r, r)
  ctx.lineTo(x, y + r)
  ctx.arcTo(x, y, x + r, y, r)
  ctx.closePath()
}

interface BlocoPessoa {
  rotulo: string
  nome: string
  corRotulo: string
  diametro: number
  /** Carinha triste depois do rótulo (só o ausente). */
  carinhaTriste?: boolean
}

/** Altura do bloco foto + rótulo + nome (nome pode quebrar em 2 linhas). */
function medirBlocoPessoa(ctx: Ctx, b: BlocoPessoa, largura: number): { altura: number; linhasNome: string[] } {
  ctx.font = fonte(700, 16)
  const linhasNome = quebrarSimples(ctx, b.nome, largura)
  return { altura: b.diametro + s(8) + s(16) + s(4) + linhasNome.length * s(21), linhasNome }
}

function desenharBlocoPessoa(
  ctx: Ctx,
  cx: number,
  topo: number,
  b: BlocoPessoa,
  linhasNome: string[],
  imagem: ImagemCartao | null,
  foco: FocoFotoQuadro | null | undefined,
  esmaecida: boolean,
  selo: boolean,
) {
  const cy = topo + b.diametro / 2
  desenharAvatar(ctx, cx, cy, b.diametro, imagem, foco, esmaecida)
  if (selo) desenharSelo(ctx, cx + b.diametro / 2 - s(10), topo + b.diametro - s(10))
  let y = topo + b.diametro + s(8)
  ctx.textBaseline = 'top'
  ctx.fillStyle = b.corRotulo
  ctx.font = fonte(400, 12)
  const rotulo = b.rotulo.toLocaleUpperCase('pt-BR')
  if (b.carinhaTriste) {
    // Rótulo + carinha centralizados juntos.
    const rCarinha = s(8)
    const vao = s(6)
    const larg = larguraComEspacamento(ctx, rotulo, s(1))
    const inicio = cx - (larg + vao + rCarinha * 2) / 2
    textoComEspacamento(ctx, rotulo, inicio, y, s(1), 'left')
    desenharCarinhaTriste(ctx, inicio + larg + vao + rCarinha, y + s(6.5), rCarinha)
  } else {
    textoComEspacamento(ctx, rotulo, cx, y, s(1), 'center')
  }
  y += s(16) + s(4)
  ctx.fillStyle = COR_TEXTO
  ctx.font = fonte(700, 16)
  ctx.textAlign = 'center'
  for (const l of linhasNome) {
    ctx.fillText(l, cx, y)
    y += s(21)
  }
  ctx.textAlign = 'left'
}

/**
 * Desenha o cartão no contexto e devolve a altura usada. Chamado duas vezes:
 * uma para medir (altura variável) e outra no canvas do tamanho certo.
 */
export function desenharCartao(ctx: Ctx, dados: DadosCartaoAviso, imagens: ImagensCartao, altura: number): number {
  const c = dados.comunicado
  const W = LARGURA_CARTAO
  const padX = s(26)
  const larguraUtil = W - padX * 2

  // Fundo branco com cantos arredondados (o resto fica transparente).
  ctx.clearRect(0, 0, W, altura)
  ctx.fillStyle = '#ffffff'
  retanguloArredondado(ctx, 0, 0, W, altura, s(20))
  ctx.fill()

  ctx.textBaseline = 'top'
  let y = s(24)

  // Cabeçalho: logo à esquerda, data à direita
  const alturaCab = s(28)
  if (imagens.logo) {
    const lw = Math.min(s(190), (imagens.logo.width / imagens.logo.height) * alturaCab)
    const lh = (imagens.logo.height / imagens.logo.width) * lw
    ctx.drawImage(imagens.logo as CanvasImageSource, padX, y + (alturaCab - lh) / 2, lw, lh)
  } else {
    ctx.font = fonte(800, 20)
    ctx.fillStyle = COR_AZUL
    ctx.textBaseline = 'middle'
    ctx.fillText('plena', padX, y + alturaCab / 2)
    const wPlena = ctx.measureText('plena').width
    ctx.font = fonte(600, 20)
    ctx.fillStyle = '#0aa0e2'
    ctx.fillText(' facilities', padX + wPlena, y + alturaCab / 2)
  }
  ctx.font = fonte(600, 15)
  ctx.fillStyle = COR_DATA
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'right'
  ctx.fillText(c.rotuloData, W - padX, y + alturaCab / 2)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  y += alturaCab + s(16)

  // Título
  ctx.font = fonte(700, 21)
  ctx.fillStyle = COR_AZUL
  ctx.textAlign = 'center'
  for (const l of quebrarSimples(ctx, c.titulo, larguraUtil)) {
    ctx.fillText(l, W / 2, y)
    y += s(27)
  }
  ctx.textAlign = 'left'
  y += s(16)

  // Fotos
  const temSub = !!c.substituto && !!c.rotuloSubstituto
  if (temSub) {
    const largColuna = s(145)
    const largSeta = s(72)
    const gap = s(4)
    const totalW = largColuna * 2 + largSeta + gap * 2
    const xIni = (W - totalW) / 2
    const cxAus = xIni + largColuna / 2
    const cxSub = xIni + largColuna + gap + largSeta + gap + largColuna / 2
    const bAus: BlocoPessoa = { rotulo: c.rotuloAusente, nome: c.ausente, corRotulo: COR_SUAVE, diametro: s(92), carinhaTriste: true }
    const bSub: BlocoPessoa = { rotulo: c.rotuloSubstituto ?? '', nome: c.substituto ?? '', corRotulo: COR_VERDE, diametro: s(120) }
    const mAus = medirBlocoPessoa(ctx, bAus, largColuna)
    const mSub = medirBlocoPessoa(ctx, bSub, largColuna)
    const alturaTroca = Math.max(mAus.altura, mSub.altura)
    const topoAus = y + (alturaTroca - mAus.altura) / 2
    const topoSub = y + (alturaTroca - mSub.altura) / 2
    // Ausente colorido também (decisão da gestora, 14/12/2026): só menor que o substituto.
    desenharBlocoPessoa(ctx, cxAus, topoAus, bAus, mAus.linhasNome, imagens.fotoAusente, dados.focoAusente, false, false)
    desenharSeta(ctx, xIni + largColuna + gap, y + alturaTroca / 2 - s(20), largSeta, s(40))
    desenharBlocoPessoa(ctx, cxSub, topoSub, bSub, mSub.linhasNome, imagens.fotoSubstituto, dados.focoSubstituto, false, true)
    y += alturaTroca
  } else {
    const bAus: BlocoPessoa = { rotulo: c.rotuloAusente, nome: c.ausente, corRotulo: COR_SUAVE, diametro: s(120), carinhaTriste: true }
    const m = medirBlocoPessoa(ctx, bAus, s(200))
    desenharBlocoPessoa(ctx, W / 2, y, bAus, m.linhasNome, imagens.fotoAusente, dados.focoAusente, false, false)
    y += m.altura
  }

  // Texto do comunicado (nomes em negrito)
  y += s(14)
  const tam = 16
  const alturaLinha = s(tam * 1.55)
  const medirPalavra = (p: PalavraTexto) => {
    ctx.font = fonte(p.negrito ? 700 : 400, tam)
    return ctx.measureText(p.texto).width
  }
  ctx.font = fonte(400, tam)
  const espaco = ctx.measureText(' ').width
  c.paragrafos.forEach((paragrafo, i) => {
    if (i > 0) y += s(8)
    for (const linha of quebrarLinhas(palavrasDoParagrafo(paragrafo), larguraUtil, medirPalavra, espaco)) {
      let x = padX
      ctx.fillStyle = COR_TEXTO
      linha.forEach((p, j) => {
        ctx.font = fonte(p.negrito ? 700 : 400, tam)
        ctx.fillText(p.texto, x, y + (alturaLinha - s(tam)) / 2)
        x += ctx.measureText(p.texto).width + (j < linha.length - 1 && !linha[j + 1].colado ? espaco : 0)
      })
      y += alturaLinha
    }
  })

  // Linha fina
  y += s(12)
  ctx.fillStyle = COR_LINHA
  ctx.fillRect(padX, y, larguraUtil, Math.max(1, s(1)))
  y += s(1) + s(4)

  // Ficha: Posto e Setor
  c.ficha.forEach((f, i) => {
    const alturaLinhaFicha = s(8) * 2 + s(20)
    const meio = y + alturaLinhaFicha / 2
    ctx.textBaseline = 'middle'
    ctx.font = fonte(400, 14)
    ctx.fillStyle = COR_SUAVE
    ctx.fillText(f.rotulo, padX + s(2), meio)
    ctx.font = fonte(700, 15)
    ctx.fillStyle = COR_TEXTO
    ctx.textAlign = 'right'
    const maxValor = larguraUtil - s(80)
    let valor = f.valor
    while (valor.length > 1 && ctx.measureText(valor).width > maxValor) valor = valor.slice(0, -1)
    if (valor !== f.valor) valor = `${valor.slice(0, -1)}…`
    ctx.fillText(valor, W - padX - s(2), meio)
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    y += alturaLinhaFicha
    if (i < c.ficha.length - 1) {
      ctx.fillStyle = COR_LINHA_FICHA
      ctx.fillRect(padX, y, larguraUtil, Math.max(1, s(1)))
      y += s(1)
    }
  })

  // Rodapé
  y += s(12)
  ctx.font = fonte(400, 14)
  ctx.fillStyle = COR_SUAVE
  ctx.textAlign = 'center'
  ctx.fillText(c.rodape, W / 2, y)
  ctx.textAlign = 'left'
  y += s(20)

  return y + s(20)
}

/** Altura máxima usada só para a passada de medição. */
const ALTURA_MEDICAO = 4000

/** Gera o cartão com qualquer fábrica de canvas (navegador ou Node). */
export function gerarCartaoComCanvas<C extends { width: number; height: number; getContext(t: '2d'): unknown }>(
  criarCanvas: (w: number, h: number) => C,
  dados: DadosCartaoAviso,
  imagens: ImagensCartao,
): C {
  const medidor = criarCanvas(LARGURA_CARTAO, ALTURA_MEDICAO)
  const ctxMedidor = medidor.getContext('2d') as Ctx | null
  if (!ctxMedidor) throw new Error('Este navegador não gera imagens')
  const altura = Math.ceil(desenharCartao(ctxMedidor, dados, imagens, ALTURA_MEDICAO))
  const canvas = criarCanvas(LARGURA_CARTAO, altura)
  const ctx = canvas.getContext('2d') as Ctx | null
  if (!ctx) throw new Error('Este navegador não gera imagens')
  desenharCartao(ctx, dados, imagens, altura)
  return canvas
}

// width/height de uma <img> fora do documento = tamanho natural da imagem.
function carregarImagem(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Não foi possível ler a imagem'))
    img.src = src
  })
}

const carregarOuNulo = (src: string | null) => (src ? carregarImagem(src).catch(() => null) : Promise.resolve(null))

/** Navegador: desenha o cartão e devolve o PNG. Foto/logo ilegível vira silhueta/texto. */
export async function gerarCartaoAviso(dados: DadosCartaoAviso): Promise<Blob> {
  const [fotoAusente, fotoSubstituto, logo] = await Promise.all([
    carregarOuNulo(dados.fotoAusenteDataUrl),
    carregarOuNulo(dados.fotoSubstitutoDataUrl),
    carregarOuNulo(dados.logoDataUrl),
  ])
  const canvas = gerarCartaoComCanvas(
    (w, h) => {
      const el = document.createElement('canvas')
      el.width = w
      el.height = h
      return el
    },
    dados,
    {
      fotoAusente,
      fotoSubstituto,
      logo,
    },
  )
  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Falha ao gerar o cartão'))), 'image/png')
  })
}
