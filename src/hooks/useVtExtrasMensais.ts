import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { estruturaAusente } from '@/lib/materiais/erros'
import type { VtExtraMensal } from '@/types/vt'

/**
 * "Extra no mês (R$)" da competência (migration 176). Toda escrita termina em `.select('id')`
 * e confere a linha afetada (RLS bloqueada devolve 0 linhas sem erro). Sem a tabela, `ausente`
 * fica true e o resto da Carga continua funcionando.
 */
export function useVtExtrasMensais(competencia: string, usuarioId: string) {
  const [extras, setExtras] = useState<VtExtraMensal[]>([])
  const [ausente, setAusente] = useState(false)
  // Migration 182 (coluna `cartao`): sem ela, tudo é Riocard e o seletor "Pago em" some.
  const [colunaCartao, setColunaCartao] = useState(false)
  // Migration 188 (coluna `parte`): sem ela só existe extra na 1ª parte do mês.
  const [colunaParte, setColunaParte] = useState(false)
  const [erroLeitura, setErroLeitura] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  // true depois da PRIMEIRA leitura (com ou sem erro) da competência atual — o rascunho automático
  // da Carga espera por isso para nunca calcular antes de saber se há extras.
  const [carregadoDe, setCarregadoDe] = useState<string | null>(null)

  const recarregar = useCallback(async (): Promise<VtExtraMensal[]> => {
    // Sonda da coluna da migration 182: qualquer falha = sem a coluna (nunca quebra a leitura).
    try {
      const sonda = await supabase.from('vt_extras_mensais').select('cartao').limit(1)
      setColunaCartao(!sonda.error)
    } catch {
      setColunaCartao(false)
    }
    try {
      const sonda = await supabase.from('vt_extras_mensais').select('parte').limit(1)
      setColunaParte(!sonda.error)
    } catch {
      setColunaParte(false)
    }
    const { data, error } = await supabase
      .from('vt_extras_mensais')
      .select('*')
      .eq('competencia', competencia)
    if (error) {
      if (estruturaAusente(error)) {
        setAusente(true)
        setErroLeitura(null)
        setExtras([])
        setCarregadoDe(competencia)
        return []
      }
      setErroLeitura(`Não foi possível ler os extras do mês: ${error.message}`)
      setCarregadoDe(competencia)
      return []
    }
    const lista = (data ?? []) as VtExtraMensal[]
    setAusente(false)
    setErroLeitura(null)
    setExtras(lista)
    setCarregadoDe(competencia)
    return lista
  }, [competencia])

  useEffect(() => {
    void recarregar()
  }, [recarregar])

  /**
   * Grava (cria ou atualiza) o extra da pessoa NA PARTE do mês informada (padrão 1ª). Lança erro se a
   * linha não foi afetada.
   */
  const salvar = useCallback(async (colaboradorId: string, valorCentavos: number, motivo: string, cartao: 'riocard' | 'jae' = 'riocard', parte = 1): Promise<VtExtraMensal[]> => {
    setSalvando(true)
    try {
      const existente = extras.find((e) => e.colaborador_id === colaboradorId && (e.parte ?? 1) === parte)
      const agora = new Date().toISOString()
      if (cartao === 'jae' && !colunaCartao) throw new Error('Falta aplicar a migration 182 (extra pago no Jaé).')
      if (parte > 1 && !colunaParte) throw new Error('Falta aplicar a migration 188 (extra na 2ª parte do mês).')
      // Só manda `cartao`/`parte` quando a coluna existe (sem elas o extra segue funcionando na 1ª parte, no Riocard).
      const campoCartao = {
        ...(colunaCartao ? { cartao } : {}),
        ...(colunaParte ? { parte } : {}),
      }
      const resposta = existente
        ? await supabase
          .from('vt_extras_mensais')
          .update({ valor_centavos: valorCentavos, motivo, ...campoCartao, atualizado_por: usuarioId, atualizado_em: agora })
          .eq('id', existente.id)
          .select('id')
        : await supabase
          .from('vt_extras_mensais')
          .insert({ colaborador_id: colaboradorId, competencia, valor_centavos: valorCentavos, motivo, ...campoCartao, criado_por: usuarioId, atualizado_por: usuarioId })
          .select('id')
      if (resposta.error) {
        if (estruturaAusente(resposta.error)) {
          setAusente(true)
          throw new Error('Falta aplicar a migration 176 (extras do mês).')
        }
        throw new Error(resposta.error.message)
      }
      if (!resposta.data || resposta.data.length !== 1) {
        throw new Error('O extra não foi gravado (sem permissão?). Nada foi alterado.')
      }
      return await recarregar()
    } finally {
      setSalvando(false)
    }
  }, [extras, competencia, usuarioId, recarregar, colunaCartao, colunaParte])

  const remover = useCallback(async (extraId: string): Promise<VtExtraMensal[]> => {
    setSalvando(true)
    try {
      const { data, error } = await supabase.from('vt_extras_mensais').delete().eq('id', extraId).select('id')
      if (error) throw new Error(error.message)
      if (!data || data.length !== 1) throw new Error('O extra não foi removido (sem permissão?).')
      return await recarregar()
    } finally {
      setSalvando(false)
    }
  }, [recarregar])

  return { extras, ausente, colunaCartao, colunaParte, erroLeitura, salvando, salvar, remover, recarregar, carregado: carregadoDe === competencia }
}
