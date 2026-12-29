import { describe, expect, it } from 'vitest'
import {
  CONFIG_DOCUMENTOS_PADRAO,
  boasVindas,
  diaSeguinte,
  enderecoDoPosto,
  lembrarPosto,
  montarDocumentoGuia,
  normalizarConfigDocumentos,
  textoAvisoEquipe,
  type DadosChegada,
} from './documentosAdmissao'

const elaine = { nome: 'Elaine Santarém', cargo: 'Inspetora', telefone: '(21) 97076-4808' }

const fabiano: DadosChegada = {
  nomeCompleto: 'Fabiano Lopes Vieira',
  funcao: 'ASG',
  genero: 'masculino',
  cliente: 'CBO Barreto',
  endereco: 'Rua João Batista da Costa, 450, Pendotiba, Niterói',
  dataInicio: '2026-12-09',
  horario: '07:00 às 16:00h (2ª a 6ª feira) e aos sábados de 07:00 às 11:00h',
  tutor: 'Encarregada Lourene Morais',
  inspetor: elaine,
  substituindo: 'Francisco das Chagas Silva',
}

describe('textoAvisoEquipe (mensagem do WhatsApp interno)', () => {
  it('reproduz o modelo: amanhã, horário, posto, substituto e orientação', () => {
    expect(textoAvisoEquipe(fabiano, '2026-12-08')).toBe(
      'Começará amanhã, 09/12/2026, no horário de 07:00 às 16:00h (2ª a 6ª feira) e aos sábados de 07:00 às 11:00h, ' +
        'o novo colaborador ASG Fabiano Lopes Vieira, no CBO Barreto, substituindo Francisco das Chagas Silva ' +
        '(Orientação: Encarregada Lourene Morais / Inspetora Elaine Santarém).',
    )
  })

  it('hoje, outro dia futuro e data passada', () => {
    expect(textoAvisoEquipe(fabiano, '2026-12-09')).toMatch(/^Começa hoje, 09\/12\/2026/)
    expect(textoAvisoEquipe(fabiano, '2026-12-05')).toMatch(/^Começará na quarta-feira, 09\/12\/2026/)
    expect(textoAvisoEquipe({ ...fabiano, dataInicio: '2026-12-12' }, '2026-12-05')).toMatch(/^Começará no sábado/)
    expect(textoAvisoEquipe(fabiano, '2026-12-10')).toMatch(/^Começou em 09\/12\/2026/)
  })

  it('feminino e neutro; partes vazias somem', () => {
    const t = textoAvisoEquipe(
      { ...fabiano, genero: 'feminino', substituindo: '', tutor: '', inspetor: null, horario: '' },
      '2026-12-08',
    )
    expect(t).toBe('Começará amanhã, 09/12/2026, a nova colaboradora ASG Fabiano Lopes Vieira, no CBO Barreto.')
    expect(textoAvisoEquipe({ ...fabiano, genero: 'neutro' }, '2026-12-08')).toContain('o(a) novo(a) colaborador(a)')
  })

  it('horário que não começa com número não ganha "de"', () => {
    expect(textoAvisoEquipe({ ...fabiano, horario: '12×36 diurno' }, '2026-12-08')).toContain('no horário 12×36 diurno,')
  })
})

describe('guia do colaborador', () => {
  const html = montarDocumentoGuia({
    ...fabiano,
    empresa: 'PLENA EA FACILITIES SERVIÇOS LTDA.',
    logoDataUrl: 'data:image/png;base64,LOGO',
    config: CONFIG_DOCUMENTOS_PADRAO,
  })

  it('traz a tabela do posto, os telefones, o inspetor e a assinatura', () => {
    expect(html).toContain('CBO Barreto')
    expect(html).toContain('Rua João Batista da Costa, 450')
    expect(html).toContain('09/12/2026 (quarta-feira)')
    expect(html).toContain('Orientador')
    expect(html).not.toContain('Tutor')
    expect(html).toContain('Encarregada Lourene Morais')
    expect(html).toContain('Substituindo')
    expect(html).toContain('(21) 2621-0111 / 99493-8248')
    expect(html).toContain('(21) 97076-4808 (Inspetora Elaine Santarém)')
    expect(html).toContain('Quintas e Sextas-Feiras')
    expect(html).toContain('Seja bem-vindo!')
    expect(html).toContain('PLENA EA FACILITIES SERVIÇOS LTDA.')
    expect(html).toContain('class="assinatura"')
    // inspetor entra antes do RH
    expect(html.indexOf('Inspetora Elaine')).toBeLessThan(html.indexOf('>RH<'))
  })

  it('escapa o que foi digitado', () => {
    const h = montarDocumentoGuia({
      ...fabiano,
      cliente: '<script>x</script>',
      empresa: 'X',
      logoDataUrl: 'data:image/png;base64,L',
      config: CONFIG_DOCUMENTOS_PADRAO,
    })
    expect(h).not.toContain('<script>x')
    expect(h).toContain('&lt;script&gt;')
  })

  it('inspetor sem telefone aparece só pelo nome e tratamento', () => {
    const h = montarDocumentoGuia({
      ...fabiano,
      inspetor: { nome: 'Carlos Mendes', cargo: 'Inspetor', telefone: '' },
      empresa: 'X',
      logoDataUrl: 'data:image/png;base64,L',
      config: CONFIG_DOCUMENTOS_PADRAO,
    })
    expect(h).toContain('Inspetor Carlos Mendes')
    expect(h).not.toContain('(Inspetor Carlos Mendes)')
  })

  it('sem substituto não mostra a linha; boas-vindas neutra', () => {
    const h = montarDocumentoGuia({
      ...fabiano,
      substituindo: '',
      genero: 'neutro',
      empresa: 'X',
      logoDataUrl: 'data:image/png;base64,L',
      config: CONFIG_DOCUMENTOS_PADRAO,
    })
    expect(h).not.toContain('Substituindo')
    expect(h).toContain(boasVindas('neutro'))
    expect(h).toContain('acompanhado(a)')
  })
})

describe('configuração', () => {
  it('JSON vazio/lixo cai no padrão', () => {
    expect(normalizarConfigDocumentos(null)).toEqual(CONFIG_DOCUMENTOS_PADRAO)
    expect(normalizarConfigDocumentos('x').contatos).toHaveLength(3)
  })

  it('lê o que foi salvo e descarta linhas vazias', () => {
    const c = normalizarConfigDocumentos({
      contatos: [{ titulo: 'RH', telefones: '1', responsavel: 'A' }, { titulo: '', telefones: '' }],
      inspetores: [{ nome: '' }, { nome: 'Bia', cargo: 'Inspetora', telefone: '2' }],
      porPosto: { p1: { tutor: 'T', inspetor: 'Bia' } },
    })
    expect(c.contatos).toEqual([{ titulo: 'RH', telefones: '1', responsavel: 'A' }])
    expect(c.inspetores.map((i) => i.nome)).toEqual(['Bia'])
    expect(c.porPosto.p1).toEqual({ tutor: 'T', inspetor: 'Bia' })
    expect(c.atendimentoEscritorio).toBe(CONFIG_DOCUMENTOS_PADRAO.atendimentoEscritorio)
  })

  it('lembrarPosto só muda quando há diferença', () => {
    const c1 = lembrarPosto(CONFIG_DOCUMENTOS_PADRAO, 'p1', { tutor: ' Lourene ', inspetor: 'Elaine Santarém' })
    expect(c1.porPosto.p1).toEqual({ tutor: 'Lourene', inspetor: 'Elaine Santarém' })
    expect(lembrarPosto(c1, 'p1', { tutor: 'Lourene', inspetor: 'Elaine Santarém' })).toBe(c1)
    expect(lembrarPosto(c1, null, { tutor: 'x', inspetor: '' })).toBe(c1)
  })
})

describe('utilitários', () => {
  it('diaSeguinte vira o mês e o ano', () => {
    expect(diaSeguinte('2026-12-31')).toBe('2027-01-01')
  })
  it('enderecoDoPosto junta só o que existe', () => {
    expect(enderecoDoPosto({ endereco: 'Rua A, 1', bairro: null, cidade: 'Niterói' })).toBe('Rua A, 1, Niterói')
  })
})
