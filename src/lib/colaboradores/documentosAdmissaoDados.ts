/* Leitura/gravação dos documentos de chegada do colaborador (ver documentosAdmissao.ts). */
import { supabase } from '@/lib/supabase'
import { safeJsonParse } from '@/lib/utils'
import {
  CHAVE_CONFIG_DOCUMENTOS,
  CONFIG_DOCUMENTOS_PADRAO,
  normalizarConfigDocumentos,
  type ConfigDocumentosAdmissao,
} from './documentosAdmissao'

/** Asset de public/ como data URL (o documento de impressão não busca nada da internet). */
export async function buscarDataUrlPublica(caminho: string): Promise<string> {
  const resp = await fetch(caminho)
  if (!resp.ok) throw new Error(`Falha ao ler ${caminho}`)
  const blob = await resp.blob()
  return await new Promise<string>((resolve, reject) => {
    const leitor = new FileReader()
    leitor.onload = () => resolve(leitor.result as string)
    leitor.onerror = () => reject(new Error(`Falha ao ler ${caminho}`))
    leitor.readAsDataURL(blob)
  })
}

export async function carregarConfigDocumentos(): Promise<ConfigDocumentosAdmissao> {
  const { data, error } = await supabase
    .from('configuracoes')
    .select('valor')
    .eq('chave', CHAVE_CONFIG_DOCUMENTOS)
    .maybeSingle()
  if (error) throw new Error('Erro ao carregar os telefones dos documentos: ' + error.message)
  if (!data?.valor) return CONFIG_DOCUMENTOS_PADRAO
  const bruto = typeof data.valor === 'string' ? safeJsonParse<unknown>(data.valor, null) : data.valor
  return normalizarConfigDocumentos(bruto)
}

/** Só editores (RLS de configuracoes) — confere a linha gravada, nunca finge sucesso. */
export async function salvarConfigDocumentos(config: ConfigDocumentosAdmissao): Promise<void> {
  const { data, error } = await supabase
    .from('configuracoes')
    .upsert(
      {
        chave: CHAVE_CONFIG_DOCUMENTOS,
        valor: JSON.stringify(config),
        descricao: 'Telefones e lembranças por posto dos documentos de apresentação/boas-vindas do colaborador',
      },
      { onConflict: 'chave' },
    )
    .select('chave')
  if (error) throw new Error('Erro ao salvar: ' + error.message)
  if (!data || data.length === 0) throw new Error('Sem permissão para salvar (perfil sem edição)')
}

export interface PostoCompleto {
  id: string
  nome: string
  nome_curto: string | null
  endereco: string | null
  bairro: string | null
  cidade: string | null
  empresa_id: string | null
}

export async function carregarPosto(id: string): Promise<PostoCompleto | null> {
  const { data, error } = await supabase
    .from('departamentos')
    .select('id, nome, nome_curto, endereco, bairro, cidade, empresa_id')
    .eq('id', id)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return (data as PostoCompleto | null) ?? null
}

export async function carregarNomeEmpresa(id: string | null): Promise<string> {
  if (!id) return ''
  const { data, error } = await supabase.from('empresas').select('nome').eq('id', id).maybeSingle()
  if (error) return ''
  return (data?.nome as string | undefined) ?? ''
}

/**
 * Turno mais recente da escala Flit (traz o horário) e regime do contrato do
 * vínculo mais recente — a mesma fonte do horário padrão do Quadro.
 */
export async function carregarTurnoERegime(colaboradorId: string): Promise<{ turno: string | null; regime: string | null }> {
  let turno: string | null = null
  let regime: string | null = null
  try {
    const corte = new Date(Date.now() - 120 * 864e5).toISOString().slice(0, 10)
    const { data } = await supabase
      .from('locais_trabalho_diario')
      .select('turno, data')
      .eq('colaborador_id', colaboradorId)
      .not('turno', 'is', null)
      .gte('data', corte)
      .order('data', { ascending: false })
      .limit(1)
    turno = (data?.[0]?.turno as string | undefined) ?? null
  } catch {
    // sem turno: o horário fica pelo regime (ou em branco para digitar)
  }
  try {
    const { data: vinculos } = await supabase
      .from('vinculos_adicionais')
      .select('contrato_id, data_fim')
      .eq('colaborador_id', colaboradorId)
      .order('data_fim', { ascending: false })
      .limit(1)
    const contratoId = vinculos?.[0]?.contrato_id as string | undefined
    if (contratoId) {
      const { data: contrato } = await supabase
        .from('contratos_adicionais')
        .select('regime_trabalho')
        .eq('id', contratoId)
        .maybeSingle()
      regime = (contrato?.regime_trabalho as string | undefined) ?? null
    }
  } catch {
    // sem vínculo/contrato: segue sem regime
  }
  return { turno, regime }
}
