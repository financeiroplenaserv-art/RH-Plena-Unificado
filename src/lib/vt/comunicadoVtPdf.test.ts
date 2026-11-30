import { afterEach, describe, expect, it, vi } from 'vitest'
import { montarComunicadoVt } from './comunicadoVt'
import { gerarComunicadoPdf, gerarPdfComunicadosEmLote, baixarComunicadosPdfUnico, baixarComunicadosZip } from './comunicadoVtPdf'
import {
  ITIN_BUI,
  ITIN_NITEROI_BUN,
  ITIN_NITEROI_UM,
  LOTE_FICTICIO,
  TOTAL_ANA,
  TOTAL_JOAO,
  marcasPeriodo,
  nomePostoFicticio,
} from './comunicadoVtFixture'

// Gera o PDF de verdade (jsPDF no jsdom) e confere: 1 página A4 sempre.

const itinerarios = new Map([
  ['dec-ana-cascais', ITIN_NITEROI_BUN],
  ['dec-ana-evora', ITIN_NITEROI_UM],
  ['dec-joao-great', ITIN_BUI],
])
const colab = (id: string, nome: string, cpf: string, bu: string) => ({
  id, nome, cpf, matricula: '000123', empresaId: 'ea', empresaNome: 'PLENA EA', buSituacao: bu, buConsultadoEm: '2026-11-21',
})

function paginas(bytes: Uint8Array): number {
  const texto = new TextDecoder('latin1').decode(bytes)
  return (texto.match(/\/Type \/Page[^s]/g) ?? []).length
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('PDF do comunicado de VT', () => {
  it('Niterói com cobertura e intermunicipal saem em 1 página', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404 })))
    const ana = montarComunicadoVt({
      lote: LOTE_FICTICIO, periodo: { inicio: '2026-12-01', fim: '2026-12-15' }, total: TOTAL_ANA,
      colaborador: colab('ana', 'Ana Exemplo da Silva', '11122233344', 'Ativado'),
      marcas: marcasPeriodo([1, 3, 5, 7, 9, 11, 13, 15]), nomePosto: nomePostoFicticio, itinerarios,
    })
    const joao = montarComunicadoVt({
      lote: LOTE_FICTICIO, periodo: { inicio: '2026-12-01', fim: '2026-12-15' }, total: TOTAL_JOAO,
      colaborador: colab('joao', 'João Fictício Souza', '22233344455', 'Suspenso Setrans'),
      marcas: null, nomePosto: nomePostoFicticio, itinerarios,
    })
    for (const c of [ana, joao]) {
      const bytes = await gerarComunicadoPdf(c)
      expect(paginas(bytes)).toBe(1)
      const texto = new TextDecoder('latin1').decode(bytes)
      expect(texto).not.toMatch(/assinatura/i)
    }
  })

  it('mês inteiro com 3 postos ainda cabe em 1 página', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404 })))
    const linhas = Array.from({ length: 31 }, (_, i) => {
      const data = `2026-12-${String(i + 1).padStart(2, '0')}`
      const dep = ['dep-cascais', 'dep-evora', 'dep-great'][i % 3]
      return { ...LOTE_FICTICIO.linhas[0], id: `l${i}`, colaboradorId: 'ana', data, departamentoId: dep, decisaoTrajetoId: dep === 'dep-great' ? 'dec-joao-great' : 'dec-ana-cascais' }
    })
    const c = montarComunicadoVt({
      lote: { ...LOTE_FICTICIO, linhas }, periodo: { inicio: '2026-12-01', fim: '2026-12-31' }, total: TOTAL_ANA,
      colaborador: colab('ana', 'Ana Exemplo da Silva', '11122233344', 'Suspenso Setrans'),
      marcas: null, nomePosto: nomePostoFicticio, itinerarios,
    })
    expect(paginas(await gerarComunicadoPdf(c))).toBe(1)
  })

  it('zip com um PDF por pessoa e o nome comunicados-vt_<AAAA-MM>.zip', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404 })))
    const nomes: string[] = []
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { nomes.push(this.download) })
    const c = montarComunicadoVt({
      lote: LOTE_FICTICIO, periodo: { inicio: '2026-12-01', fim: '2026-12-15' }, total: TOTAL_JOAO,
      colaborador: colab('joao', 'João Fictício Souza', '22233344455', 'Ativado'), marcas: null, nomePosto: nomePostoFicticio, itinerarios,
    })
    await baixarComunicadosZip([c, c], '2026-12')
    expect(nomes).toEqual(['comunicados-vt_2026-12.zip'])
  })

  it('PDF único: N pessoas = N páginas, individual segue 1 página', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404 })))
    const mk = (id: string, nome: string, total: typeof TOTAL_ANA) => montarComunicadoVt({
      lote: LOTE_FICTICIO, periodo: { inicio: '2026-12-01', fim: '2026-12-15' }, total,
      colaborador: colab(id, nome, '11122233344', 'Ativado'), marcas: null, nomePosto: nomePostoFicticio, itinerarios,
    })
    const lista = [mk('ana', 'Ana Exemplo', TOTAL_ANA), mk('joao', 'João Fictício', TOTAL_JOAO), mk('ana', 'Ana Exemplo', TOTAL_ANA)]
    expect(paginas(await gerarPdfComunicadosEmLote(lista))).toBe(3)
    expect(paginas(await gerarPdfComunicadosEmLote(lista.slice(0, 1)))).toBe(1)
    expect(paginas(await gerarComunicadoPdf(lista[0]))).toBe(1)

    const nomes: string[] = []
    URL.createObjectURL = vi.fn(() => 'blob:x')
    URL.revokeObjectURL = vi.fn()
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { nomes.push(this.download) })
    await baixarComunicadosPdfUnico(lista, '2026-12')
    await baixarComunicadosPdfUnico(lista, '2026-12', 2)
    expect(nomes).toEqual(['comunicados-vt_2026-12.pdf', 'comunicados-vt_2026-12_parte2.pdf'])
  })
})
