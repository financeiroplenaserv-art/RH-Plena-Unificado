// Conferência e saída do arquivo de pedido Riocard (lógica pura + download).
// A conferência de integridade garante que nenhum centavo do lote some ou apareça: tudo que
// tem valor > 0 ou está num arquivo, ou está na lista "fora" (que a gestora confere).

import type { AbaExcel } from '@/lib/vt/excelImportacoes'
import type { RelatorioRiocard } from '@/lib/vt/importacaoRiocard'
import type { ResultadoPedidoRiocard, TotalPedidoRiocard } from '@/lib/vt/pedidoRiocard'
import type { DivisaoJaeRiocard } from '@/lib/vt/divisaoJae'

export const DIAS_RELATORIO_ANTIGO = 7

export interface ConferenciaPedidoRiocard {
  ok: boolean
  totalLoteCentavos: number
  totalArquivosCentavos: number
  totalForaComValorCentavos: number
  foraComValor: number
  /** Soma da parte Jaé (carregada à mão, fora do TXT). */
  totalJaeCentavos: number
  /** Quantas pessoas têm parte Jaé. */
  pessoasJae: number
}

/** Parte Riocard de uma pessoa: sem divisão informada, o valor inteiro (comportamento antigo). */
function parteRiocard(t: TotalPedidoRiocard, divisao?: ReadonlyMap<string, DivisaoJaeRiocard>): number {
  const d = divisao?.get(t.colaboradorId)
  return d ? d.riocardCentavos : Math.max(0, t.valorCentavos ?? 0)
}

/**
 * Integridade: Riocard (arquivos) + Riocard de quem fica fora + Jaé = total do lote. `totais` traz o
 * valor FINAL de cada pessoa; `divisao` (opcional) diz quanto é Jaé e quanto é Riocard.
 */
export function conferirIntegridadePedido(
  totais: readonly TotalPedidoRiocard[],
  resultado: ResultadoPedidoRiocard,
  divisao?: ReadonlyMap<string, DivisaoJaeRiocard>,
): ConferenciaPedidoRiocard {
  const porId = new Map(totais.map((t) => [t.colaboradorId, t]))
  const totalLoteCentavos = totais.reduce((s, t) => s + (t.valorCentavos && t.valorCentavos > 0 ? t.valorCentavos : 0), 0)
  const totalArquivosCentavos = resultado.arquivos.reduce((s, a) => s + a.totalCentavos, 0)
  const foraComValorLista = resultado.fora.filter((f) => {
    const t = porId.get(f.colaboradorId)
    return t ? parteRiocard(t, divisao) > 0 : false
  })
  const totalForaComValorCentavos = foraComValorLista.reduce((s, f) => s + parteRiocard(porId.get(f.colaboradorId)!, divisao), 0)
  const jae = totais.map((t) => divisao?.get(t.colaboradorId)?.jaeCentavos ?? 0)
  const totalJaeCentavos = jae.reduce((s, v) => s + v, 0)
  return {
    ok: totalArquivosCentavos + totalForaComValorCentavos + totalJaeCentavos === totalLoteCentavos,
    totalLoteCentavos,
    totalArquivosCentavos,
    totalForaComValorCentavos,
    foraComValor: foraComValorLista.length,
    totalJaeCentavos,
    pessoasJae: jae.filter((v) => v > 0).length,
  }
}

/** Dias entre a emissão do relatório (AAAA-MM-DD) e hoje (AAAA-MM-DD); null se a data não existe. */
export function diasDesdeEmissao(emitidoEm: string | null, hoje: string): number | null {
  if (!emitidoEm) return null
  const a = Date.parse(`${emitidoEm}T00:00:00Z`)
  const b = Date.parse(`${hoje}T00:00:00Z`)
  if (Number.isNaN(a) || Number.isNaN(b)) return null
  return Math.round((b - a) / 86_400_000)
}

export function relatorioRiocardAntigo(r: Pick<RelatorioRiocard, 'emitidoEm'>, hoje: string): boolean {
  const d = diasDesdeEmissao(r.emitidoEm, hoje)
  return d !== null && d > DIAS_RELATORIO_ANTIGO
}

const reais = (centavos: number) => Number((centavos / 100).toFixed(2))

/** Abas do Excel de conferência: o que vai em cada arquivo, quem fica fora e o que se carrega no Jaé. */
export function abasConferenciaPedidoRiocard(
  totais: readonly TotalPedidoRiocard[],
  resultado: ResultadoPedidoRiocard,
  divisao?: ReadonlyMap<string, DivisaoJaeRiocard>,
): AbaExcel[] {
  const porId = new Map(totais.map((t) => [t.colaboradorId, t]))
  const abas: AbaExcel[] = [
    {
      nome: 'No arquivo',
      linhas: [
        ['Matrícula Riocard', 'Nome', 'Valor (R$)', 'CNPJ da conta'],
        ...resultado.arquivos.flatMap((a) => a.itens.map((i) => [i.matriculaRiocard, i.nome, reais(i.valorCentavos), a.cnpj])),
      ],
    },
    {
      nome: 'Fora do arquivo',
      linhas: [
        ['Nome', 'Valor Riocard (R$)', 'Motivo'],
        ...resultado.fora.map((f) => {
          const t = porId.get(f.colaboradorId)
          return [f.nome, t ? reais(parteRiocard(t, divisao)) : '', f.motivo]
        }),
      ],
    },
  ]
  if (divisao) {
    const jae = totais
      .map((t) => ({ nome: t.nome, d: divisao.get(t.colaboradorId), total: t.valorCentavos ?? 0 }))
      .filter((x) => (x.d?.jaeCentavos ?? 0) > 0)
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
    abas.push({
      nome: 'Carregar no Jaé (manual)',
      linhas: [
        ['Nome', 'Valor no Jaé (R$)', 'Valor no Riocard (R$)', 'Total do lote (R$)'],
        ...jae.map((x) => [x.nome, reais(x.d!.jaeCentavos), reais(x.d!.riocardCentavos), reais(x.total)]),
      ],
    })
  }
  return abas
}

/** Baixa um texto puro (ASCII) sem BOM. */
export function baixarTextoPuro(nomeArquivo: string, conteudo: string) {
  const blob = new Blob([conteudo], { type: 'text/plain;charset=us-ascii' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nomeArquivo
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
