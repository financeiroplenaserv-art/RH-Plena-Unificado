import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { estruturaAusente } from '@/lib/materiais/erros'
import type { VtExclusaoCarga } from '@/types/vt'

/**
 * Pessoas tiradas da carga da competência (migration 180). Toda escrita termina em `.select('id')`
 * e confere a linha afetada (RLS bloqueada devolve 0 linhas sem erro). Sem a tabela, `ausente`
 * fica true e o resto da Carga continua funcionando.
 */
export function useVtExclusoesCarga(competencia: string, usuarioId: string) {
  const [exclusoes, setExclusoes] = useState<VtExclusaoCarga[]>([])
  const [ausente, setAusente] = useState(false)
  const [erroLeitura, setErroLeitura] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  // true depois da PRIMEIRA leitura (com ou sem erro) da competência atual — o rascunho automático
  // espera por isso para nunca calcular antes de saber quem foi tirado.
  const [carregadoDe, setCarregadoDe] = useState<string | null>(null)

  const recarregar = useCallback(async (): Promise<VtExclusaoCarga[]> => {
    const { data, error } = await supabase
      .from('vt_exclusoes_carga')
      .select('*')
      .eq('competencia', competencia)
    if (error) {
      if (estruturaAusente(error)) {
        setAusente(true)
        setErroLeitura(null)
        setExclusoes([])
        setCarregadoDe(competencia)
        return []
      }
      setErroLeitura(`Não foi possível ler quem foi tirado da carga: ${error.message}`)
      setCarregadoDe(competencia)
      return []
    }
    const lista = (data ?? []) as VtExclusaoCarga[]
    setAusente(false)
    setErroLeitura(null)
    setExclusoes(lista)
    setCarregadoDe(competencia)
    return lista
  }, [competencia])

  useEffect(() => {
    void recarregar()
  }, [recarregar])

  /** Tira a pessoa desta carga. Lança erro se a linha não foi gravada. */
  const tirar = useCallback(async (colaboradorId: string, motivo: string): Promise<VtExclusaoCarga[]> => {
    setSalvando(true)
    try {
      const { data, error } = await supabase
        .from('vt_exclusoes_carga')
        .insert({ colaborador_id: colaboradorId, competencia, motivo, excluido_por: usuarioId })
        .select('id')
      if (error) {
        if (estruturaAusente(error)) {
          setAusente(true)
          throw new Error('Falta aplicar a migration 180 (pessoas tiradas da carga).')
        }
        throw new Error(error.message)
      }
      if (!data || data.length !== 1) {
        throw new Error('A pessoa não foi tirada da carga (sem permissão?). Nada foi alterado.')
      }
      return await recarregar()
    } finally {
      setSalvando(false)
    }
  }, [competencia, usuarioId, recarregar])

  /** Devolve a pessoa à carga (apaga a exclusão). */
  const devolver = useCallback(async (exclusaoId: string): Promise<VtExclusaoCarga[]> => {
    setSalvando(true)
    try {
      const { data, error } = await supabase.from('vt_exclusoes_carga').delete().eq('id', exclusaoId).select('id')
      if (error) throw new Error(error.message)
      if (!data || data.length !== 1) throw new Error('A pessoa não foi devolvida à carga (sem permissão?).')
      return await recarregar()
    } finally {
      setSalvando(false)
    }
  }, [recarregar])

  return { exclusoes, ausente, erroLeitura, salvando, tirar, devolver, recarregar, carregado: carregadoDe === competencia }
}
