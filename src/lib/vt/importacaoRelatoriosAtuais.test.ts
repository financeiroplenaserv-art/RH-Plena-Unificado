import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { getPdfjsLib } from '@/lib/pdfPosicional'
import type { PaginaPDF } from '@/lib/ocorrencias/importacaoPonto'
import { calcularPreviaOptantes, extrairRelatorioAlterdata } from '@/lib/vt/importacaoAlterdata'

const arquivos = [
  'relação de distribuição vt ea.PDF',
  'relação de distribuição vt tech.PDF',
  'não beneficiário ea.PDF',
  'não beneficiário tech.PDF',
]
const cadastro = 'dados-locais/alterdata_optantes_atuais_2026-12-30/colaboradores.json'
const existem = [...arquivos.map((nome) => `dados-locais/${nome}`), cadastro].every(existsSync)

async function paginas(nome: string): Promise<PaginaPDF[]> {
  const lib = await getPdfjsLib()
  const pdf = await lib.getDocument({ data: new Uint8Array(readFileSync(`dados-locais/${nome}`)) }).promise
  const out: PaginaPDF[] = []
  for (let p = 1; p <= pdf.numPages; p++) {
    const c = await (await pdf.getPage(p)).getTextContent()
    out.push({
      numero: p,
      itens: c.items
        .filter((x) => 'str' in x)
        .map((x) => ({ x: (x as { transform: number[] }).transform[4], y: (x as { transform: number[] }).transform[5], texto: (x as { str: string }).str })),
    })
  }
  return out
}

async function registros(nome: string) {
  return extrairRelatorioAlterdata(await paginas(nome)).registros
}

describe.skipIf(!existem)('importação dos relatórios atuais do Alterdata', () => {
  it.each([
    ['relação de distribuição vt ea.PDF', 'desconta', 229],
    ['relação de distribuição vt tech.PDF', 'desconta', 6],
    ['não beneficiário ea.PDF', 'nao_beneficiario', 64],
    ['não beneficiário tech.PDF', 'nao_beneficiario', 4],
  ] as const)('%s', async (nome, tipo, quantidade) => {
    const r = extrairRelatorioAlterdata(await paginas(nome))
    expect(r.tipo).toBe(tipo)
    expect(r.registros).toHaveLength(quantidade)
    expect(r.registros.every((p) => p.nome && p.cpf)).toBe(true)
  }, 60000)

  it('monta a prévia completa contra o cadastro atual', async () => {
    const desconta = [...await registros(arquivos[0]), ...await registros(arquivos[1])]
    const nao = [...await registros(arquivos[2]), ...await registros(arquivos[3])]
    const colaboradores = JSON.parse(readFileSync(cadastro, 'utf8'))
    const previa = calcularPreviaOptantes(desconta, nao, colaboradores)
    expect({
      virarOptante: previa.virarOptante.length,
      deixarDeSerOptante: previa.deixarDeSerOptante.length,
      semMudanca: previa.semMudanca.length,
      descontoSemBeneficio: previa.descontoSemBeneficio.length,
      divergencias: previa.divergenciasConferencia.length,
      conflitos: previa.conflitos.length,
      naoEncontradosDesconta: previa.naoEncontradosDesconta.length,
      naoEncontradosNao: previa.naoEncontradosNaoBeneficiario.length,
      fora: previa.foraDosRelatorios.length,
    }).toEqual({
      virarOptante: 0,
      deixarDeSerOptante: 0,
      semMudanca: 296,
      descontoSemBeneficio: 5,
      divergencias: 1,
      conflitos: 0,
      naoEncontradosDesconta: 1,
      naoEncontradosNao: 0,
      fora: 28,
    })
  }, 60000)
})
