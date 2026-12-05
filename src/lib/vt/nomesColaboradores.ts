import { supabase } from '@/lib/supabase'

export async function buscarNomesColaboradores(ids: readonly string[]): Promise<Map<string, string>> {
  const nomes = new Map<string, string>()
  const unicos = [...new Set(ids)]
  for (let i = 0; i < unicos.length; i += 100) {
    const { data, error } = await supabase
      .from('colaboradores')
      .select('id, nome_completo')
      .in('id', unicos.slice(i, i + 100))
    if (error) throw new Error(`Não foi possível identificar os colaboradores: ${error.message}`)
    for (const c of (data ?? []) as { id: string; nome_completo: string }[]) {
      nomes.set(c.id, c.nome_completo)
    }
  }
  return nomes
}
