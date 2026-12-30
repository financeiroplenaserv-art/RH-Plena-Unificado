import { describe, expect, it } from 'vitest'
import {
  avisoCidadeDivergeDoCep,
  cepFormatado,
  cidadeDoCep,
  linkGoogleMapsTransito,
  normalizarEnderecoCasa,
  precisaoDoEndereco,
  textoDestinoPosto,
  textoOrigemCasa,
  ufDoCep,
} from '@/lib/vt/enderecos'

// Casos reais da POC (scripts/poc-vt-normalizar-enderecos.mjs, 21/10/2026).
describe('normalizarEnderecoCasa', () => {
  it('rua dupla grudada fica só a primeira; "0" vira sem número; bairro é a última parte limpa', () => {
    expect(normalizarEnderecoCasa('RUA JARDIM FIGUEIRA RUA B , 0, LT 59, CARAMUJO')).toEqual({
      rua: 'RUA JARDIM FIGUEIRA',
      numero: '',
      bairro: 'CARAMUJO',
    })
  })

  it('prefixo de logradouro repetido não vira somente "Rua" (caso Ricardo Marins)', () => {
    expect(normalizarEnderecoCasa('Rua Rua Maestro Vila Lobos, 52, Neves')).toEqual({
      rua: 'Rua Maestro Vila Lobos',
      numero: '52',
      bairro: 'Neves',
    })
    expect(normalizarEnderecoCasa('Rua Rua Rua Maestro Vila Lobos, 52, Neves')?.rua).toBe('Rua Maestro Vila Lobos')
  })

  it('complemento "53 FUNDOS" é descartado e o bairro vem do fim', () => {
    expect(normalizarEnderecoCasa('RUA AGOSTINHO CARDOSO DE ARAUJO, 0, 53 FUNDOS, PORTO VELHO')).toEqual({
      rua: 'RUA AGOSTINHO CARDOSO DE ARAUJO',
      numero: '',
      bairro: 'PORTO VELHO',
    })
  })

  it('"CS 3" é lixo; número válido permanece', () => {
    expect(normalizarEnderecoCasa('RUA ERNESTO FRANCA , 303, CS 3, MUTUA')).toEqual({
      rua: 'RUA ERNESTO FRANCA',
      numero: '303',
      bairro: 'MUTUA',
    })
  })

  it('endereço simples sem complemento', () => {
    expect(normalizarEnderecoCasa('TRAVESSA SANTO EXPEDITO, 43, BARRETO')).toEqual({
      rua: 'TRAVESSA SANTO EXPEDITO',
      numero: '43',
      bairro: 'BARRETO',
    })
  })

  it('"RUA W 18" não é rua dupla (o 18 não é prefixo de logradouro)', () => {
    expect(normalizarEnderecoCasa('RUA W 18, 255, LAGOMAR')).toEqual({
      rua: 'RUA W 18',
      numero: '255',
      bairro: 'LAGOMAR',
    })
  })

  it('S/N vira sem número', () => {
    expect(normalizarEnderecoCasa('RUA X, S/N, CENTRO')?.numero).toBe('')
    expect(normalizarEnderecoCasa('RUA X, s/n, CENTRO')?.numero).toBe('')
  })

  it('null e vazio retornam null', () => {
    expect(normalizarEnderecoCasa(null)).toBeNull()
    expect(normalizarEnderecoCasa('')).toBeNull()
    expect(normalizarEnderecoCasa(' , , ')).toBeNull()
  })

  it('bairro puramente numérico não vale; pega a parte anterior limpa', () => {
    expect(normalizarEnderecoCasa('RUA Y, 10, 45, INGA')?.bairro).toBe('INGA')
  })
})

describe('precisaoDoEndereco', () => {
  it('exato só com rua + número válido', () => {
    expect(precisaoDoEndereco('RUA ERNESTO FRANCA , 303, CS 3, MUTUA')).toBe('exato')
    expect(precisaoDoEndereco('TRAVESSA SANTO EXPEDITO, 43, BARRETO')).toBe('exato')
    expect(precisaoDoEndereco('RUA W 18, 255, LAGOMAR')).toBe('exato')
  })

  it('sem número válido (0/S/N) cai para bairro', () => {
    expect(precisaoDoEndereco('RUA JARDIM FIGUEIRA RUA B , 0, LT 59, CARAMUJO')).toBe('bairro')
    expect(precisaoDoEndereco('RUA AGOSTINHO CARDOSO DE ARAUJO, 0, 53 FUNDOS, PORTO VELHO')).toBe('bairro')
    expect(precisaoDoEndereco('RUA X, S/N, CENTRO')).toBe('bairro')
  })

  it('endereço nulo cai para bairro', () => {
    expect(precisaoDoEndereco(null)).toBe('bairro')
  })
})

describe('textoOrigemCasa', () => {
  it('exato: rua, número, bairro, cidade', () => {
    expect(textoOrigemCasa('RUA ERNESTO FRANCA , 303, CS 3, MUTUA', 'Niterói')).toBe(
      'RUA ERNESTO FRANCA, 303, MUTUA, Niterói',
    )
  })

  it('sem número: rua, bairro, cidade', () => {
    expect(textoOrigemCasa('RUA JARDIM FIGUEIRA RUA B , 0, LT 59, CARAMUJO', 'Niterói')).toBe(
      'RUA JARDIM FIGUEIRA, CARAMUJO, Niterói',
    )
  })

  it('prefixo repetido: envia a rua completa ao Google (caso Ricardo Marins)', () => {
    expect(textoOrigemCasa('Rua Rua Maestro Vila Lobos, 52, Neves', 'São Gonçalo', '24426-280')).toBe(
      'Rua Maestro Vila Lobos, 52, Neves, São Gonçalo - RJ, 24426-280',
    )
  })

  it('sem endereço: só a cidade', () => {
    expect(textoOrigemCasa(null, 'Niterói')).toBe('Niterói')
    expect(textoOrigemCasa(null, null)).toBe('')
  })

  it('com CEP: acrescenta UF da faixa do CEP e o CEP (caso Spar Inoã, 24/10/2026)', () => {
    expect(textoOrigemCasa('RUA SETE , 10, QD B , SPAR INOA', 'Maricá', '24944236')).toBe(
      'RUA SETE, 10, SPAR INOA, Maricá - RJ, 24944-236',
    )
  })

  it('CEP inválido é ignorado', () => {
    expect(textoOrigemCasa('RUA X, 1, CENTRO', 'Niterói', '123')).toBe('RUA X, 1, CENTRO, Niterói')
  })
})

describe('ufDoCep / cepFormatado', () => {
  it('UF pela faixa do CEP', () => {
    expect(ufDoCep('24470-640')).toBe('RJ')
    expect(ufDoCep('01310-100')).toBe('SP')
    expect(ufDoCep('29000-000')).toBe('ES')
    expect(ufDoCep('')).toBeNull()
    expect(ufDoCep('00000-000')).toBeNull()
  })

  it('formata e rejeita CEP inválido', () => {
    expect(cepFormatado('24470640')).toBe('24470-640')
    expect(cepFormatado('2447064')).toBeNull()
    expect(cepFormatado(null)).toBeNull()
  })
})

describe('textoDestinoPosto', () => {
  it('endereço + cidade - UF, CEP', () => {
    expect(
      textoDestinoPosto({ endereco: 'RUA X, 1', cidade: 'Niterói', cep: '24020-000', nome_curto: 'P', nome: 'POSTO' }),
    ).toBe('RUA X, 1, Niterói - RJ, 24020-000')
  })

  it('sem endereço nem cidade: nome do posto', () => {
    expect(textoDestinoPosto({ endereco: null, cidade: null, cep: null, nome_curto: 'P', nome: 'POSTO' })).toBe('P')
  })
})

describe('linkGoogleMapsTransito', () => {
  it('monta o link de rotas em modo transporte público', () => {
    const link = linkGoogleMapsTransito('CARAMUJO, Niterói', 'RUA X, 1, CENTRO, Niterói')
    expect(link).toBe(
      'https://www.google.com/maps/dir/?api=1&origin=CARAMUJO%2C%20Niter%C3%B3i' +
        '&destination=RUA%20X%2C%201%2C%20CENTRO%2C%20Niter%C3%B3i&travelmode=transit',
    )
  })
})

describe('cidadeDoCep / avisoCidadeDivergeDoCep (CEP × cidade — casos Thiago e José Orlando, 02/11/2026)', () => {
  it('município pelas faixas da região de operação', () => {
    expect(cidadeDoCep('24315-060')).toBe('NITEROI') // Ititioca
    expect(cidadeDoCep('24365-278')).toBe('NITEROI') // São Francisco
    expect(cidadeDoCep('24750-235')).toBe('SAO GONCALO') // Tribobó
    expect(cidadeDoCep('24435-000')).toBe('SAO GONCALO') // Jardim Catarina
    expect(cidadeDoCep('24944-236')).toBe('MARICA') // Spar Inoã
    expect(cidadeDoCep('22071-900')).toBe('RIO DE JANEIRO')
    expect(cidadeDoCep('27910-000')).toBe('MACAE')
  })

  it('fora da região mapeada ou inválido: null (sem palpite)', () => {
    expect(cidadeDoCep('30130-000')).toBeNull() // Belo Horizonte
    expect(cidadeDoCep('00000-000')).toBeNull()
    expect(cidadeDoCep(null)).toBeNull()
  })

  it('cidade confere com o CEP: sem aviso', () => {
    expect(avisoCidadeDivergeDoCep('Niterói', '24315-060')).toBeNull()
    expect(avisoCidadeDivergeDoCep('São Gonçalo', '24750-235')).toBeNull()
  })

  it('cidade diverge do CEP: aviso nomeando as duas', () => {
    const aviso = avisoCidadeDivergeDoCep('Niterói', '24750-235')
    expect(aviso).toContain('Sao goncalo')
    expect(aviso).toContain('Niterói')
  })

  it('sem cidade ou sem CEP mapeado: sem aviso', () => {
    expect(avisoCidadeDivergeDoCep(null, '24315-060')).toBeNull()
    expect(avisoCidadeDivergeDoCep('Niterói', '30130-000')).toBeNull()
  })
})

describe('enderecoSemRua (aviso "Endereço incompleto")', () => {
  it('só avisa sem rua; número 0, S/N ou vazio não é erro', async () => {
    const { enderecoSemRua } = await import('@/lib/vt/enderecos')
    expect(enderecoSemRua(null)).toBe(true)
    expect(enderecoSemRua('  ')).toBe(true)
    expect(enderecoSemRua('RUA X, 0, CENTRO')).toBe(false)
    expect(enderecoSemRua('RUA X, S/N, CENTRO')).toBe(false)
    expect(enderecoSemRua('RUA X')).toBe(false)
  })
})
