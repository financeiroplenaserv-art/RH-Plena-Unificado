import { describe, it, expect } from 'vitest'
import { quemDeclarouNaoEnviado, registroAvisoNaoEnviado, textoMotivoNaoEnvio } from './avisoCliente'

describe('aviso não enviado', () => {
  it('monta o registro com data/hora de Brasília e o detalhe', () => {
    const r = registroAvisoNaoEnviado(new Date(2026, 11, 14, 9, 5), 'Posto sem contato/telefone errado', 'Maria Gestora')
    expect(r.comunicacao_tipo).toBe('Não enviado')
    expect(r.comunicacao_data).toBe('2026-12-14')
    expect(r.comunicacao_hora).toBe('09:05')
    expect(r.comunicacao_detalhes).toBe(
      'Aviso NÃO enviado — motivo: Posto sem contato/telefone errado — declarado por Maria Gestora em 14/12/2026 09:05',
    )
  })

  it('extrai quem declarou, mesmo com motivo contendo "em"', () => {
    const r = registroAvisoNaoEnviado(new Date(2026, 11, 14, 9, 5), 'Cliente em viagem', 'Ana Souza')
    expect(quemDeclarouNaoEnviado(r.comunicacao_detalhes)).toBe('Ana Souza')
    expect(quemDeclarouNaoEnviado('Enviado por Ana para Carla')).toBeNull()
    expect(quemDeclarouNaoEnviado(null)).toBeNull()
  })

  it('"Outro" exige texto; os demais usam o rótulo', () => {
    expect(textoMotivoNaoEnvio('outro', '  ')).toBeNull()
    expect(textoMotivoNaoEnvio('outro', ' Sem sinal ')).toBe('Sem sinal')
    expect(textoMotivoNaoEnvio('cliente_nao_quer', '')).toBe('Cliente não quer ser avisado')
  })
})
