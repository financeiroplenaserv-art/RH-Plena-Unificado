import { describe, it, expect } from 'vitest'
import {
  chaveRascunho,
  fraseContato,
  cpfComunicado,
  lerRascunho,
  mesPadraoPorData,
  nomeArquivoComunicadoPagamento,
  paragrafosComunicado,
  periodoDoMes,
  serializarRascunho,
  textoMural,
  validarPessoa,
  type PessoaComunicadoPagamento,
} from './comunicadoPagamento'

const pessoa = (o: Partial<PessoaComunicadoPagamento> = {}): PessoaComunicadoPagamento => ({
  id: 'a1', nome: 'Maria da Silva', motivos: ['falta'], outro: '', detalhe: '', ...o,
})
const PROIBIDAS = /san[cç][aã]o|sancao|puni|\bRH\b|\bDP\b/i
// No comunicado, "RH" só é permitido quando há advertência/suspensão.
const PROIBIDAS_COMUNICADO = /san[cç][aã]o|sancao|puni|\bDP\b/i

describe('período', () => {
  it('20 do mês anterior a 19 do mês', () => {
    expect(periodoDoMes('2026-11')).toEqual({ mes: '2026-11', inicio: '2026-10-20', fim: '2026-11-19' })
    expect(periodoDoMes('2026-01')).toEqual({ mes: '2026-01', inicio: '2025-12-20', fim: '2026-01-19' })
  })
  it('rejeita mês inválido', () => {
    expect(() => periodoDoMes('2026-13')).toThrow()
  })
  it('período padrão = o que terminou mais recentemente', () => {
    expect(mesPadraoPorData('2026-12-01')).toBe('2026-11')
    expect(mesPadraoPorData('2026-12-19')).toBe('2026-11')
    expect(mesPadraoPorData('2026-12-20')).toBe('2026-12')
    expect(mesPadraoPorData('2027-01-05')).toBe('2026-12')
  })
})

describe('textos', () => {
  const p = periodoDoMes('2026-11')
  it('mural igual ao padrão, sem nomes, quantidade nem termos proibidos', () => {
    const t = textoMural(p)
    expect(t).toBe(
      'Parabéns a todos que receberam o salário no 1º dia útil! Esse é o reconhecimento da Plena pela pontualidade e pelo compromisso de vocês no período de 20/10/2026 a 19/11/2026. Obrigado por fazerem a diferença!'
    )
    expect(t).not.toMatch(PROIBIDAS)
    const semDatas = t.replace(/\d{2}\/\d{2}\/\d{4}/g, '').replace('1º', '')
    expect(semDatas).not.toMatch(/\d/)
  })
  it('comunicado sem termos proibidos e com motivos', () => {
    const par = paragrafosComunicado(
      pessoa({ motivos: ['atrasos', 'outro'], outro: 'Pendência X', detalhe: '03/11 e 04/11' }), p)
    const tudo = [par.titulo, par.periodo, par.abertura, ...par.motivos, par.fechamento].join('\n')
    expect(tudo).not.toMatch(PROIBIDAS)
    expect(par.contato).toBe('Em caso de dúvida, fale com a Mesa Operacional.')
    expect(par.abertura).toContain('Olá, Maria.')
    expect(par.abertura).toContain('5º dia útil')
    expect(par.motivos).toEqual(['3 atrasos ou mais no período', 'Pendência X (03/11 e 04/11)'])
  })
  it('dezembro de 2026 usa a exceção de 04/12 sem mudar os demais meses', () => {
    const dezembro = paragrafosComunicado(pessoa(), periodoDoMes('2026-12'))
    expect(dezembro.abertura).toContain('será pago em 04/12/2026, como exceção neste mês.')
    expect(dezembro.abertura).not.toContain('5º dia útil')
    expect(paragrafosComunicado(pessoa(), p).abertura).toContain('será pago no 5º dia útil')
  })
  it('texto corporativo esclarece o prazo regular e a reavaliação', () => {
    const par = paragrafosComunicado(pessoa(), p)
    expect(par.abertura).toContain('Gostaríamos de esclarecer a data do seu próximo pagamento')
    expect(par.abertura).toContain('prazo regular adotado pela empresa')
    expect(par.abertura).toContain('não haverá atraso no pagamento')
    expect(par.abertura).toContain('antecipação concedida como reconhecimento')
    expect(par.fechamento).toBe('Uma nova avaliação será realizada no próximo período. Estamos à disposição para qualquer esclarecimento.')
  })
})

const SO_RH = new RegExp(String.fromCharCode(92) + 'bRH' + String.fromCharCode(92) + 'b')

describe('frase de contato', () => {
  const p = periodoDoMes('2026-11')
  it('atrasos/falta -> Mesa Operacional (sem RH)', () => {
    expect(fraseContato(['atrasos'])).toBe('Em caso de dúvida, fale com a Mesa Operacional.')
    expect(fraseContato(['falta', 'atestado'])).toBe('Em caso de dúvida, fale com a Mesa Operacional.')
    expect(fraseContato(['atestado'])).toBe('Em caso de dúvida, fale com a Mesa Operacional.')
  })
  it('advertência/suspensão -> RH', () => {
    expect(fraseContato(['advertencia'])).toBe('Em caso de dúvida, fale com o RH.')
    expect(fraseContato(['suspensao'])).toBe('Em caso de dúvida, fale com o RH.')
  })
  it('os dois grupos citam só o que a pessoa tem', () => {
    expect(fraseContato(['falta', 'suspensao'])).toBe(
      'Em caso de dúvida, fale com a Mesa Operacional (faltas) ou com o RH (suspensão).')
    expect(fraseContato(['atrasos', 'falta', 'advertencia', 'suspensao'])).toBe(
      'Em caso de dúvida, fale com a Mesa Operacional (atrasos e faltas) ou com o RH (advertência e suspensão).')
  })
  it('assinatura e outro: sem frase; RH só com advertência/suspensão', () => {
    expect(fraseContato(['assinatura', 'outro'])).toBeNull()
    expect(fraseContato(['atestado', 'suspensao'])).toBe(
      'Em caso de dúvida, fale com a Mesa Operacional (atestado) ou com o RH (suspensão).')
    expect(fraseContato(['atestado', 'falta', 'advertencia'])).toBe(
      'Em caso de dúvida, fale com a Mesa Operacional (atestado e faltas) ou com o RH (advertência).')
    for (const m of ['atrasos', 'atestado', 'falta', 'assinatura', 'outro'] as const) {
      const par = paragrafosComunicado(pessoa({ motivos: [m] }), p)
      expect([par.abertura, ...par.motivos, par.contato ?? '', par.fechamento].join(' ')).not.toMatch(SO_RH)
    }
    const rh = paragrafosComunicado(pessoa({ motivos: ['suspensao'] }), p)
    expect(rh.contato).toContain('RH')
    expect([rh.abertura, rh.contato, rh.fechamento].join(' ')).not.toMatch(PROIBIDAS_COMUNICADO)
  })
})

describe('validação e rascunho', () => {
  it('exige motivo e texto de "outro"', () => {
    expect(validarPessoa(pessoa({ motivos: [] }))).toBeTruthy()
    expect(validarPessoa(pessoa({ motivos: ['outro'], outro: '  ' }))).toBeTruthy()
    expect(validarPessoa(pessoa())).toBeNull()
  })
  it('ida e volta do rascunho, sem CPF', () => {
    const txt = serializarRascunho([{ ...pessoa(), cpf: '12345678901' } as PessoaComunicadoPagamento])
    expect(txt).not.toContain('12345678901')
    expect(txt).not.toContain('cpf')
    expect(lerRascunho(txt)).toEqual([pessoa()])
  })
  it('formato inválido ignora tudo', () => {
    expect(lerRascunho(null)).toBeNull()
    expect(lerRascunho('{')).toBeNull()
    expect(lerRascunho(JSON.stringify({ versao: 2, pessoas: [] }))).toBeNull()
    expect(lerRascunho(JSON.stringify({ versao: 1, pessoas: [{ id: 'x', nome: 'n', motivos: ['zzz'], outro: '', detalhe: '' }] }))).toBeNull()
    expect(lerRascunho(JSON.stringify({ versao: 1, pessoas: [pessoa(), pessoa()] }))).toBeNull()
  })
  it('chave e nome do arquivo', () => {
    expect(chaveRascunho('2026-11')).toBe('corh:beneficios:comunicadoPagamento:2026-11')
    expect(nomeArquivoComunicadoPagamento('2026-11')).toBe('comunicado-pagamento_2026-11.pdf')
  })
})

describe('cpfComunicado', () => {
  it('normaliza com padStart', () => {
    expect(cpfComunicado('12345678901')).toBe('123.456.789-01')
    expect(cpfComunicado('1234567890')).toBe('012.345.678-90')
    expect(cpfComunicado(null)).toBeNull()
    expect(cpfComunicado('')).toBeNull()
    expect(cpfComunicado('123456789012')).toBeNull()
  })
})
