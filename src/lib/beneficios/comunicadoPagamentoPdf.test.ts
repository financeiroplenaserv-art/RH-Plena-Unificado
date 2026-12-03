import { describe, it, expect } from 'vitest'
import { gerarPdfComunicadosPagamento, type DadosPessoaPdf } from './comunicadoPagamentoPdf'
import { periodoDoMes } from './comunicadoPagamento'

const dado = (id: string, nome: string): DadosPessoaPdf => ({
  pessoa: { id, nome, motivos: ['falta', 'outro'], outro: 'Pendência de documento', detalhe: '03/11' },
  cpf: '123.456.789-01',
  matricula: '000123',
  empresa: 'Plena EA',
  logo: null,
})

describe('PDF do comunicado de pagamento', () => {
  it('gera de verdade 1 página por pessoa', async () => {
    const bytes = await gerarPdfComunicadosPagamento(
      [dado('1', 'Maria da Silva'), dado('2', 'João Souza')],
      periodoDoMes('2026-11')
    )
    const texto = new TextDecoder('latin1').decode(bytes)
    expect(texto.startsWith('%PDF')).toBe(true)
    expect((texto.match(/\/Type\s*\/Page[^s]/g) ?? []).length).toBe(2)
  })
})
