import { describe, it, expect } from 'vitest'
import {
  saudacaoPorHora,
  diaMes,
  normalizarTelefoneWhatsApp,
  linkWhatsApp,
  opcoesDestinatario,
  montarMensagemAviso,
  temSubstituto,
  ofereceAvisoCliente,
  deveOferecerCorrecao,
  registroComunicacaoWhatsApp,
  registroComunicacaoEnvios,
  escolherModoEnvio,
  ehAparelhoMovel,
  nomeArquivoCartao,
  extrairTelefones,
  limparNomeContato,
  faltaDdd,
  montarComunicado,
  nomeCurtoPessoa,
  tempoDaFalta,
  diaMesAno,
  extraParaAviso,
  type DadosMensagemAviso,
} from './avisoCliente'

const base: DadosMensagemAviso = {
  saudacao: 'Bom dia',
  nomeContato: 'Carla',
  posto: 'ABAETÉ',
  dataOcorrencia: '2026-12-12',
  hoje: '2026-12-12',
  setor: 'Portaria',
  ausente: 'João da Silva',
  substituto: 'Pedro Souza',
}

describe('saudacaoPorHora', () => {
  it('divide o dia pelo horário de Brasília', () => {
    expect(saudacaoPorHora(5)).toBe('Bom dia')
    expect(saudacaoPorHora(11)).toBe('Bom dia')
    expect(saudacaoPorHora(12)).toBe('Boa tarde')
    expect(saudacaoPorHora(17)).toBe('Boa tarde')
    expect(saudacaoPorHora(18)).toBe('Boa noite')
    expect(saudacaoPorHora(23)).toBe('Boa noite')
    expect(saudacaoPorHora(0)).toBe('Bom dia')
    expect(saudacaoPorHora(2)).toBe('Bom dia')
    expect(saudacaoPorHora(4)).toBe('Bom dia')
  })
})

describe('diaMes', () => {
  it('formata sem passar por Date (sem bug de fuso)', () => {
    expect(diaMes('2026-12-01')).toBe('01/12')
  })
})

describe('normalizarTelefoneWhatsApp', () => {
  it('aceita máscaras comuns', () => {
    expect(normalizarTelefoneWhatsApp('(21) 98765-4321')).toBe('5521987654321')
    expect(normalizarTelefoneWhatsApp('21 98765 4321')).toBe('5521987654321')
    expect(normalizarTelefoneWhatsApp('+55 (21) 98765-4321')).toBe('5521987654321')
    expect(normalizarTelefoneWhatsApp('021987654321')).toBe('5521987654321')
    expect(normalizarTelefoneWhatsApp('(21) 2620-1234')).toBe('552126201234')
  })
  it('recusa números inválidos', () => {
    expect(normalizarTelefoneWhatsApp('')).toBeNull()
    expect(normalizarTelefoneWhatsApp(null)).toBeNull()
    expect(normalizarTelefoneWhatsApp('98765-4321')).toBeNull()
    expect(normalizarTelefoneWhatsApp('(21) 88765-4321')).toBeNull()
    expect(normalizarTelefoneWhatsApp('(10) 98765-4321')).toBeNull()
    expect(normalizarTelefoneWhatsApp('abc')).toBeNull()
  })
  it('monta o link wa.me com o texto codificado', () => {
    expect(linkWhatsApp('5521987654321', 'Olá *teste*')).toBe('https://wa.me/5521987654321?text=Ol%C3%A1%20*teste*')
  })
})

describe('opcoesDestinatario', () => {
  it('principal sempre, 2º só quando existe, e outra pessoa no fim', () => {
    const so1 = opcoesDestinatario({ nome_contato: 'Carla', telefone_contato: '21 99999-0000' })
    expect(so1.map(o => o.id)).toEqual(['principal', 'outro'])
    expect(so1[0]).toMatchObject({ nome: 'Carla', telefone: '(21) 99999-0000' })
    const dois = opcoesDestinatario({ nome_contato: 'Carla', telefone_contato: 'x', nome_contato_2: 'Rui', telefone_contato_2: '21 98888-0000' })
    expect(dois.map(o => o.id)).toEqual(['principal', 'secundario', 'outro'])
    expect(opcoesDestinatario(null).map(o => o.id)).toEqual(['principal', 'outro'])
  })
})

const texto = (ps: { texto: string; negrito?: boolean }[][]) =>
  ps.map(p => p.map(t => (t.negrito ? `**${t.texto}**` : t.texto)).join(''))

describe('nomes e datas do comunicado', () => {
  it('nome curto = primeiro + segundo nome, sem partículas', () => {
    expect(nomeCurtoPessoa('LUIZ FERNANDO DA SILVA')).toBe('Luiz Fernando')
    expect(nomeCurtoPessoa('maria da silva')).toBe('Maria Silva')
    expect(nomeCurtoPessoa('Pedro')).toBe('Pedro')
    expect(nomeCurtoPessoa('  ')).toBe('')
  })
  it('tempo da falta e data completa', () => {
    expect(tempoDaFalta('2026-12-12', '2026-12-12')).toBe('hoje')
    expect(tempoDaFalta('2026-12-15', '2026-12-12')).toBe('futuro')
    expect(tempoDaFalta('2026-12-10', '2026-12-12')).toBe('passado')
    expect(diaMesAno('2026-12-15')).toBe('15/12/2026')
  })
})

describe('montarComunicado', () => {
  it('texto neutro: nunca "colaborador"/"colaboradora" (o cadastro não guarda gênero)', () => {
    for (const dataOcorrencia of ['2026-12-12', '2026-12-10', '2026-12-20']) {
      for (const substituto of ['Lyvia Dutra', 'SEM NOME']) {
        const c = montarComunicado({ dataOcorrencia, hoje: '2026-12-12', ausente: 'Erica Almeida', substituto, posto: 'ADM PLENA', setor: 'Limpeza' })
        const tudo = c.paragrafos.flat().map(t => t.texto).join(' ').toLowerCase()
        expect(tudo).not.toMatch(/colaborador/)
      }
    }
  })

  const dados = { dataOcorrencia: '2026-12-12', hoje: '2026-12-12', ausente: 'LUIZ FERNANDO DA SILVA', substituto: 'CARLOS EDUARDO SOUZA', posto: 'ABAETÉ', setor: 'Limpeza' }

  it('hoje com substituto', () => {
    const c = montarComunicado(dados)
    expect(c.titulo).toBe('Comunicado de substituição')
    expect(c.rotuloData).toBe('Hoje, 12/12/2026')
    expect(c.rotuloAusente).toBe('Ausente hoje')
    expect(c.rotuloSubstituto).toBe('Quem cobre hoje')
    expect(texto(c.paragrafos)).toEqual([
      'Informamos que **Luiz Fernando**, da equipe do posto, precisou se ausentar hoje por motivo particular.',
      'Para assegurar a continuidade do atendimento, a Plena designou **Carlos Eduardo**, profissional da nossa equipe, que seguirá a rotina do posto com o mesmo padrão de qualidade.',
    ])
    expect(c.ficha).toEqual([{ rotulo: 'Posto', valor: 'ABAETÉ' }, { rotulo: 'Setor', valor: 'Limpeza' }])
    expect(c.rodape).toBe('Seguimos plenamente à disposição.')
  })

  it('futuro com substituto', () => {
    const c = montarComunicado({ ...dados, dataOcorrencia: '2026-12-15' })
    expect(c.titulo).toBe('Comunicado de substituição programada')
    expect(c.rotuloData).toBe('Dia 15/12/2026')
    expect(c.rotuloAusente).toBe('Ausente no dia')
    expect(c.rotuloSubstituto).toBe('Quem vai cobrir')
    expect(texto(c.paragrafos)[0]).toBe(
      'Informamos com antecedência que **Luiz Fernando**, da equipe do posto, precisará se ausentar no dia 15/12 por motivo particular.',
    )
    expect(texto(c.paragrafos)[1]).toContain('a Plena já designou **Carlos Eduardo**,')
  })

  it('passado com substituto', () => {
    const c = montarComunicado({ ...dados, dataOcorrencia: '2026-12-10' })
    expect(c.titulo).toBe('Comunicado de substituição')
    expect(c.rotuloData).toBe('Dia 10/12/2026')
    expect(c.rotuloAusente).toBe('Ausente em 10/12')
    expect(c.rotuloSubstituto).toBe('Quem cobriu')
    expect(texto(c.paragrafos)[0]).toBe('Informamos que **Luiz Fernando**, da equipe do posto, precisou se ausentar em 10/12 por motivo particular.')
    expect(texto(c.paragrafos)[1]).toContain('a Plena designou **Carlos Eduardo**,')
  })

  it('sem substituto: hoje/passado e futuro', () => {
    const hoje = montarComunicado({ ...dados, substituto: 'SEM NOME' })
    expect(hoje.titulo).toBe('Comunicado de ausência')
    expect(hoje.rotuloSubstituto).toBeNull()
    expect(hoje.substituto).toBeNull()
    expect(texto(hoje.paragrafos)[1]).toBe('Estamos providenciando a cobertura e avisaremos assim que estiver confirmada.')
    const fut = montarComunicado({ ...dados, substituto: null, dataOcorrencia: '2026-12-15' })
    expect(fut.titulo).toBe('Comunicado de ausência programada')
    expect(texto(fut.paragrafos)[1]).toBe(
      'A Plena já está organizando a cobertura do posto e informará o nome do substituto assim que estiver confirmado.',
    )
  })

  it('correção', () => {
    expect(montarComunicado({ ...dados, correcao: true }).titulo).toBe('Comunicado de substituição (correção)')
  })
})

describe('montarMensagemAviso', () => {
  it('curta quando o cartão vai junto', () => {
    expect(montarMensagemAviso(base)).toBe(
      'Bom dia, Prezado(a) Carla!\n\nSegue o comunicado de substituição da nossa equipe no ABAETÉ.\n\nSeguimos plenamente à disposição.\n*Plena Facilities*',
    )
    expect(montarMensagemAviso({ ...base, dataOcorrencia: '2026-12-15' })).toContain('Segue o comunicado de substituição programada da nossa equipe no ABAETÉ.')
    expect(montarMensagemAviso({ ...base, substituto: 'SEM NOME', saudacao: 'Boa noite' })).toContain(
      'Boa noite, Prezado(a) Carla!\n\nSegue o comunicado de ausência da nossa equipe no ABAETÉ.',
    )
    expect(montarMensagemAviso({ ...base, substituto: null, dataOcorrencia: '2026-12-15' })).toContain('Segue o comunicado de ausência programada')
  })

  it('correção curta', () => {
    expect(montarMensagemAviso({ ...base, correcao: true })).toContain(
      'Segue o comunicado corrigido da nossa equipe no ABAETÉ. Ele substitui o enviado anteriormente.',
    )
  })

  it('completa sem cartão (mesmas frases do cartão)', () => {
    expect(montarMensagemAviso({ ...base, comCartao: false })).toBe(
      [
        '*Comunicado de substituição*',
        '',
        'Bom dia, Prezado(a) Carla!',
        '',
        'Informamos que *João Silva*, da equipe do posto, precisou se ausentar hoje por motivo particular.',
        '',
        'Para assegurar a continuidade do atendimento, a Plena designou *Pedro Souza*, profissional da nossa equipe, que seguirá a rotina do posto com o mesmo padrão de qualidade.',
        '',
        '*Posto:* ABAETÉ',
        '*Setor:* Portaria',
        '',
        'Seguimos plenamente à disposição.',
        '*Plena Facilities*',
      ].join('\n'),
    )
    const corr = montarMensagemAviso({ ...base, comCartao: false, correcao: true, substituto: 'SEM NOME' })
    expect(corr).toContain('*Comunicado de ausência (correção)*')
    expect(corr).toContain('Este comunicado substitui o enviado anteriormente.')
    expect(corr).toContain('Estamos providenciando a cobertura')
  })

  it('sem nome do contato', () => {
    expect(montarMensagemAviso({ ...base, nomeContato: ' ' })).toContain('Bom dia, Prezado(a)!')
  })

  it('extraParaAviso leva o id do ausente (foto no cartão)', () => {
    const e = extraParaAviso('x', {
      data_ocorrencia: '2026-12-12', departamento_id: null, departamento_nome: null, posto: null, categoria: null, motivo: null,
      colaborador_ausente_nome: 'A', colaborador_ausente_id: 'aus1', substituto_id: null, substituto_nome: null, comunicacao_detalhes: null,
    })
    expect(e.colaborador_ausente_id).toBe('aus1')
  })
})

describe('gatilhos', () => {
  it('temSubstituto', () => {
    expect(temSubstituto('Pedro')).toBe(true)
    expect(temSubstituto('SEM NOME')).toBe(false)
    expect(temSubstituto(null)).toBe(false)
  })
  it('aviso só com ausente', () => {
    expect(ofereceAvisoCliente({ colaborador_ausente_id: 'a' })).toBe(true)
    expect(ofereceAvisoCliente({ colaborador_ausente_nome: 'Fulano' })).toBe(true)
    expect(ofereceAvisoCliente({})).toBe(false)
  })
  it('correção: comunicação registrada antes + substituto mudou', () => {
    const antes = { colaborador_ausente_id: 'a', substituto_id: 's1', substituto_nome: 'Pedro', comunicacao_tipo: 'WhatsApp' }
    expect(deveOferecerCorrecao(antes, { ...antes, substituto_id: 's2', substituto_nome: 'Ana' })).toBe(true)
    expect(deveOferecerCorrecao(antes, { ...antes, substituto_id: null, substituto_nome: 'SEM NOME' })).toBe(true)
    expect(deveOferecerCorrecao(antes, { ...antes })).toBe(false)
    expect(deveOferecerCorrecao({ ...antes, comunicacao_tipo: 'Não se aplica' }, { ...antes, substituto_id: 's2' })).toBe(false)
    expect(deveOferecerCorrecao(antes, { ...antes, colaborador_ausente_id: null, substituto_id: 's2' })).toBe(false)
  })
})

describe('registroComunicacaoWhatsApp', () => {
  it('usa data/hora recebidas (Brasília) e mantém detalhes escritos à mão', () => {
    const agora = new Date(2026, 11, 12, 7, 5)
    expect(registroComunicacaoWhatsApp(agora, null)).toEqual({
      comunicacao_tipo: 'WhatsApp',
      comunicacao_data: '2026-12-12',
      comunicacao_hora: '07:05',
      comunicacao_detalhes: 'Enviado',
    })
    expect(registroComunicacaoWhatsApp(agora, 'Whats 7:15').comunicacao_detalhes).toBe('Whats 7:15 · Enviado')
    expect(registroComunicacaoWhatsApp(agora, '', true).comunicacao_detalhes).toBe('Correção enviada')
  })
  it('só quem enviou e para quem; substitui o detalhe automático anterior (inclusive os textos antigos)', () => {
    const agora = new Date(2026, 11, 14, 10, 58)
    const para = { nome: 'Carla', telefone: '(21) 98765-4321' }
    expect(registroComunicacaoWhatsApp(agora, null, false, para, 'Ana').comunicacao_detalhes).toBe('Enviado por Ana para Carla')
    for (const antigo of [
      'Aviso NÃO enviado — motivo: x — declarado por Ana em 14/12/2026 10:00',
      'Aviso enviado pelo CORH a Rui — (21) 1',
      'Conversa aberta no CORH por Bia para Rui — (21) 1',
      'Enviado por Bia para Rui',
    ]) {
      expect(registroComunicacaoWhatsApp(agora, antigo, false, para, 'Ana').comunicacao_detalhes).toBe('Enviado por Ana para Carla')
    }
    expect(registroComunicacaoWhatsApp(agora, 'Enviado por Bia para Rui', true, para, 'Ana').comunicacao_detalhes).toBe(
      'Correção enviada por Ana para Carla',
    )
    // Sem nome do destinatário: o telefone; sem quem enviou: só "para".
    expect(registroComunicacaoWhatsApp(agora, null, false, { nome: '', telefone: '21 99111-2222' }).comunicacao_detalhes).toBe(
      'Enviado para 21 99111-2222',
    )
  })
})

describe('registroComunicacaoEnvios (envio em sequência)', () => {
  const agora = new Date(2026, 11, 14, 11, 0)
  const carla = { nome: 'Carla', telefone: '(21) 98765-4321', hora: '10:58' }
  const rui = { nome: 'Rui', telefone: '(21) 97777-0000', hora: '11:00' }
  it('com 1 envio, sem hora no detalhe (ela já está na hora da comunicação)', () => {
    const r = registroComunicacaoEnvios(agora, null, false, [carla], 'Ana')
    expect(r.comunicacao_detalhes).toBe('Enviado por Ana para Carla')
    expect(r.comunicacao_hora).toBe('11:00')
  })
  it('com vários, acumula todos com a hora de cada um', () => {
    const r = registroComunicacaoEnvios(agora, null, false, [carla, rui], 'Ana')
    expect(r.comunicacao_detalhes).toBe('Enviado por Ana para Carla às 10:58, Rui às 11:00')
    expect(r.comunicacao_data).toBe('2026-12-14')
    expect(r.comunicacao_hora).toBe('11:00')
  })
  it('correção, detalhe manual mantido e automático anterior substituído', () => {
    expect(registroComunicacaoEnvios(agora, 'Enviado por Ana para Carla', true, [carla, rui], 'Ana').comunicacao_detalhes).toBe(
      'Correção enviada por Ana para Carla às 10:58, Rui às 11:00',
    )
    expect(registroComunicacaoEnvios(agora, 'Whats 7:15', false, [carla, rui], 'Ana').comunicacao_detalhes).toBe(
      'Whats 7:15 · Enviado por Ana para Carla às 10:58, Rui às 11:00',
    )
  })
})

describe('modo de envio', () => {
  it('escolhe pelo aparelho e pelo cartão', () => {
    expect(escolherModoEnvio({ ehCelular: true, podeCompartilharArquivo: true, temCartao: true })).toBe('compartilhar')
    expect(escolherModoEnvio({ ehCelular: true, podeCompartilharArquivo: false, temCartao: true })).toBe('copiar_e_abrir')
    expect(escolherModoEnvio({ ehCelular: false, podeCompartilharArquivo: true, temCartao: true })).toBe('copiar_e_abrir')
    expect(escolherModoEnvio({ ehCelular: true, podeCompartilharArquivo: true, temCartao: false })).toBe('so_texto')
  })
  it('detecta celular', () => {
    expect(ehAparelhoMovel('Mozilla/5.0 (Linux; Android 14)')).toBe(true)
    expect(ehAparelhoMovel('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe(false)
    expect(ehAparelhoMovel('Mozilla/5.0 (Macintosh; Intel Mac OS X)', 5)).toBe(true)
  })
  it('nome do arquivo sem acento', () => {
    expect(nomeArquivoCartao('ABAETÉ', '2026-12-12')).toBe('aviso-abaete-2026-12-12.png')
  })
})

describe('extrairTelefones', () => {
  it('caso real ABAETÉ: dois números sem DDD e um nome', () => {
    const t = extrairTelefones('978355709 / (96460-4375 SR. PAULO')
    expect(t).toEqual([
      { exibicao: '97835-5709', temDdd: false },
      { exibicao: '96460-4375', temDdd: false },
    ])
  })
  it('variações de máscara, DDD e 55', () => {
    expect(extrairTelefones('(21) 98765-4321')).toEqual([{ exibicao: '(21) 98765-4321', temDdd: true }])
    expect(extrairTelefones('+55 21 98765-4321')).toEqual([{ exibicao: '(21) 98765-4321', temDdd: true }])
    expect(extrairTelefones('5521987654321')).toEqual([{ exibicao: '(21) 98765-4321', temDdd: true }])
    expect(extrairTelefones('21 2620-1234 ramal')).toEqual([{ exibicao: '(21) 2620-1234', temDdd: true }])
    expect(extrairTelefones('3333-4444')).toEqual([{ exibicao: '3333-4444', temDdd: false }])
  })
  it('vários números no mesmo texto, sem repetir', () => {
    expect(extrairTelefones('21 98765-4321 21 97777-0000').map(t => t.exibicao)).toEqual(['(21) 98765-4321', '(21) 97777-0000'])
    expect(extrairTelefones('(21) 98765-4321 / 2620-1234; (21)98765-4321').map(t => t.exibicao)).toEqual([
      '(21) 98765-4321',
      '2620-1234',
    ])
    expect(extrairTelefones('Sr. Paulo (síndico) 12/12').length).toBe(0)
    expect(extrairTelefones(null)).toEqual([])
  })
  it('opcoesDestinatario preenche o 1º número e guarda todos', () => {
    const [principal] = opcoesDestinatario({ nome_contato: 'SR. PAULO', telefone_contato: '978355709 / (96460-4375 SR. PAULO' })
    expect(principal.telefone).toBe('97835-5709')
    expect(principal.telefones).toHaveLength(2)
  })
  it('faltaDdd', () => {
    expect(faltaDdd('97835-5709')).toBe(true)
    expect(faltaDdd('2620-1234')).toBe(true)
    expect(faltaDdd('(21) 98765-4321')).toBe(false)
  })
})

describe('limparNomeContato', () => {
  it('remove o que está entre parênteses e espaços extras', () => {
    expect(limparNomeContato('SR. RODRIGO KEZEN LEITE (SÍNDICO BLOCO 3)')).toBe('SR. RODRIGO KEZEN LEITE')
    expect(limparNomeContato('  Ana  (adm)  Souza ')).toBe('Ana Souza')
    expect(limparNomeContato('Carla (portaria')).toBe('Carla')
    expect(limparNomeContato(null)).toBe('')
  })
  it('opcoesDestinatario usa o nome limpo', () => {
    expect(opcoesDestinatario({ nome_contato: 'SR. RODRIGO KEZEN LEITE (SÍNDICO BLOCO 3)' })[0].nome).toBe('SR. RODRIGO KEZEN LEITE')
  })
})
