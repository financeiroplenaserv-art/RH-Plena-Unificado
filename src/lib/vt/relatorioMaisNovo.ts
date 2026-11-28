// Trava "relatório antigo não sobrescreve o rascunho" (incidente de 28/11/2026): o relatório
// "Gestão de escalas" fica salvo no aparelho de cada pessoa. Quem tinha um arquivo ANTIGO no
// navegador clicou em "Recalcular rascunho" e o cálculo velho foi gravado por cima do rascunho que
// outra pessoa tinha feito 2 min antes com o arquivo novo. Aqui fica a decisão pura (testada):
// pode a tela gravar o rascunho/marcas, olhando o que o banco já tem para a competência?
//
// Importar um arquivo NOVO sempre é permitido: a importação nova tem `importadoEm` = agora, que é
// mais recente que qualquer coisa já gravada.

import { jsonCanonico, sha256Hex } from '@/lib/vt/loteConteudo'
import type { FonteLoteCargaVT } from '@/lib/vt/contratosLoteCarga'
import type { PessoaRelatorio } from '@/lib/vt/gestaoEscalasFlit'

/** O relatório que está aberto nesta tela. */
export interface RelatorioDaTela {
  nomeArquivo: string | null
  /** Instante REAL da importação (ISO). null = rascunho antigo do aparelho, sem a hora. */
  importadoEm: string | null
  /** SHA-256 do conteúdo parseado do relatório. null = desconhecido. */
  relatorioHash: string | null
}

export type AvaliacaoRelatorio =
  | { bloquear: false }
  | { bloquear: true; fonteBanco: FonteLoteCargaVT; motivo: 'banco_mais_novo' | 'hora_desconhecida' }

/** Hash estável do relatório parseado (mesmo arquivo = mesmo hash, independe de quando/quem importou). */
export async function hashDoRelatorio(pessoas: readonly PessoaRelatorio[]): Promise<string> {
  return sha256Hex(jsonCanonico(pessoas))
}

function instante(iso: string | null | undefined): number | null {
  if (!iso) return null
  const t = Date.parse(iso)
  return Number.isNaN(t) ? null : t
}

/**
 * Decide se o relatório da tela pode gravar sobre o lote que já está no banco.
 * - Banco sem lote/fonte → libera.
 * - Mesmo conteúdo (hash do relatório igual) → libera (ex.: recalcular depois de registrar cobertura).
 * - Lote antigo do banco SEM hash do relatório: o mesmo nome de arquivo conta como o mesmo relatório.
 * - Hora conhecida nos dois lados: bloqueia só se o banco for MAIS NOVO que a tela.
 * - Hora da tela desconhecida (rascunho antigo do aparelho): bloqueia se o banco tem outro relatório.
 */
export function avaliarRelatorioNaTela(tela: RelatorioDaTela, banco: FonteLoteCargaVT | null | undefined): AvaliacaoRelatorio {
  if (!banco) return { bloquear: false }
  const hashBanco = banco.relatorioHash ?? null

  if (hashBanco && tela.relatorioHash) {
    if (hashBanco === tela.relatorioHash) return { bloquear: false }
  } else if (!hashBanco && tela.nomeArquivo != null && tela.nomeArquivo === banco.nomeArquivo) {
    // Lote gravado antes desta trava: só o nome identifica o arquivo.
    return { bloquear: false }
  }

  const tTela = instante(tela.importadoEm)
  const tBanco = instante(banco.importadoEm)
  if (tTela == null) {
    // Sem hora na tela e com relatório diferente do banco: não dá para provar que é o mais novo.
    return { bloquear: true, fonteBanco: banco, motivo: 'hora_desconhecida' }
  }
  if (tBanco != null && tBanco > tTela) {
    return { bloquear: true, fonteBanco: banco, motivo: 'banco_mais_novo' }
  }
  return { bloquear: false }
}

/** Texto do banner âmbar (formatador de data injetado para o teste ficar determinístico). */
export function textoRelatorioMaisAntigo(fonteBanco: FonteLoteCargaVT, formatar: (iso: string) => string = (iso) => iso): string {
  const arquivo = fonteBanco.nomeArquivo ?? 'sem nome'
  const quando = fonteBanco.importadoEm ? `, importado em ${formatar(fonteBanco.importadoEm)}` : ''
  return (
    `O relatório aberto nesta tela é mais antigo que o que está no banco (arquivo ${arquivo}${quando}). ` +
    'Para recalcular, importe o arquivo mais recente.'
  )
}
