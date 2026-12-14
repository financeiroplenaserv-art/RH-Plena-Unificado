/**
 * Leitura e gravação do aviso ao cliente (Extras). Isolado da lógica pura
 * (avisoCliente.ts) para os testes do dialog poderem simular o banco.
 */
import { supabase } from '@/lib/supabase'
import { nomeCurtoDepartamentoFuzzy, type DepartamentoFuzzy } from '@/lib/departamentos'
import { carregarConfigCracha, carregarFotoDataUrl } from '@/lib/ceu/crachasDados'
import { logoDaEmpresa } from '@/lib/ceu/crachas'
import { lerArquivoComoDataUrl } from '@/lib/ceu/crachasImagem'
import type { FocoFotoQuadro } from '@/types/database'
import type { ContatosPosto, RegistroComunicacao } from './avisoCliente'

export interface DadosPostoAviso {
  /** nome_curto resolvido (regra de exibição de departamentos). */
  posto: string
  empresaId: string | null
  contatos: ContatosPosto
}

type LinhaDepartamento = DepartamentoFuzzy & ContatosPosto

/**
 * Posto e contatos do cliente. Busca a lista completa (sem filtro de
 * nome_curto) para resolver o nome de exibição pelas linhas irmãs.
 */
export async function carregarPostoAviso(
  departamentoId: string | null,
  departamentoNome: string | null,
  postoGravado: string | null,
): Promise<DadosPostoAviso> {
  const { data, error } = await supabase
    .from('departamentos')
    .select('id, nome, nome_curto, empresa_id, status, nome_contato, telefone_contato, nome_contato_2, telefone_contato_2')
  if (error) throw new Error('Erro ao carregar os contatos do posto: ' + error.message)
  const lista = (data ?? []) as LinhaDepartamento[]
  const dep = departamentoId ? lista.find(d => d.id === departamentoId) : undefined
  const resolvido = nomeCurtoDepartamentoFuzzy(lista, departamentoId, departamentoNome)
  const posto = resolvido && resolvido !== '—' ? resolvido : (postoGravado ?? '').trim()
  return {
    posto,
    empresaId: dep?.empresa_id ?? null,
    contatos: {
      nome_contato: dep?.nome_contato ?? null,
      telefone_contato: dep?.telefone_contato ?? null,
      nome_contato_2: dep?.nome_contato_2 ?? null,
      telefone_contato_2: dep?.telefone_contato_2 ?? null,
    },
  }
}

export interface FotoColaboradorAviso {
  fotoDataUrl: string | null
  foco: FocoFotoQuadro | null
}
/** @deprecated use FotoColaboradorAviso */
export type FotoSubstitutoAviso = FotoColaboradorAviso

/**
 * Foto de um colaborador (ausente ou substituto) para o cartão: bucket
 * privado → URL assinada → data URL. Falha ou sem foto = null (o cartão usa silhueta).
 */
export async function carregarFotoColaborador(colaboradorId: string | null | undefined): Promise<FotoColaboradorAviso> {
  if (!colaboradorId) return { fotoDataUrl: null, foco: null }
  const { data, error } = await supabase
    .from('colaboradores')
    .select('foto_path, foto_foco')
    .eq('id', colaboradorId)
    .maybeSingle()
  if (error || !data) return { fotoDataUrl: null, foco: null }
  const linha = data as { foto_path?: string | null; foto_foco?: FocoFotoQuadro | null }
  if (!linha.foto_path) return { fotoDataUrl: null, foco: null }
  const fotoDataUrl = await carregarFotoDataUrl(linha.foto_path)
  return { fotoDataUrl, foco: linha.foto_foco ?? null }
}

/** @deprecated use carregarFotoColaborador */
export const carregarFotoSubstituto = carregarFotoColaborador

/** Logo da empresa do posto (cracha_config); fallback = logo padrão do app. */
export async function carregarLogoAviso(empresaId: string | null): Promise<string | null> {
  try {
    const config = await carregarConfigCracha()
    const daEmpresa = logoDaEmpresa(config, empresaId)
    if (daEmpresa) return daEmpresa
  } catch (err) {
    console.error('Erro ao ler o logo da empresa:', err)
  }
  try {
    const resp = await fetch('/logo_plena_cab.jpg')
    if (!resp.ok) return null
    return await lerArquivoComoDataUrl(await resp.blob())
  } catch {
    return null
  }
}

/**
 * Grava o registro da comunicação no extra. `.select('id')` + conferência:
 * UPDATE bloqueado por RLS volta 0 linhas sem erro (anti-falso-sucesso).
 */
export async function registrarComunicacaoExtra(extraId: string, registro: RegistroComunicacao): Promise<void> {
  const { data, error } = await supabase.from('extras').update({ ...registro }).eq('id', extraId).select('id')
  if (error) throw new Error(error.message)
  if (!data || data.length === 0) throw new Error('Sem permissão para registrar a comunicação neste extra')
}
