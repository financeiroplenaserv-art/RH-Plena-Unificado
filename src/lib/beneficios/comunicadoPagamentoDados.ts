// Leitura dos dados do comunicado de pagamento. Só leitura, só na hora de
// gerar; o CPF fica em memória e vai apenas para o PDF gerado no navegador.

import { supabase } from '@/lib/supabase'
import { carregarConfigCracha } from '@/lib/ceu/crachasDados'
import { logoDaEmpresa } from '@/lib/ceu/crachas'
import { cpfComunicado, type PessoaComunicadoPagamento } from './comunicadoPagamento'
import { casarListaComCadastro, lerListaPagamento } from './importarListaPagamento'
import { LISTA_PAGAMENTO_2026_12 } from './listaPagamentoDezembro2026'
import type { DadosPessoaPdf } from './comunicadoPagamentoPdf'

const LOTE = 100

interface LinhaColab {
  id: string
  nome_completo: string
  cpf: string | null
  matricula: string | null
  empresa_id: string | null
}

export interface ResultadoDadosPagamento {
  dados: DadosPessoaPdf[]
  /** Nomes de quem ficou fora (sem CPF válido ou fora do cadastro). */
  semCpf: string[]
}

export async function carregarDadosComunicadoPagamento(pessoas: PessoaComunicadoPagamento[]): Promise<ResultadoDadosPagamento> {
  const ids = pessoas.map(p => p.id)
  const colabs: LinhaColab[] = []
  for (let i = 0; i < ids.length; i += LOTE) {
    const { data, error } = await supabase
      .from('colaboradores')
      .select('id, nome_completo, cpf, matricula, empresa_id')
      .in('id', ids.slice(i, i + LOTE))
    if (error) throw new Error(`Não foi possível ler os colaboradores: ${error.message}`)
    colabs.push(...((data ?? []) as LinhaColab[]))
  }

  const { data: empresas, error: erroEmp } = await supabase.from('empresas').select('id, nome')
  if (erroEmp) throw new Error(`Não foi possível ler as empresas: ${erroEmp.message}`)
  const nomeEmpresa = new Map(((empresas ?? []) as { id: string; nome: string }[]).map(e => [e.id, e.nome]))

  let config: Awaited<ReturnType<typeof carregarConfigCracha>> | null
  try {
    config = await carregarConfigCracha()
  } catch {
    config = null
  }

  const dados: DadosPessoaPdf[] = []
  const semCpf: string[] = []
  for (const pessoa of pessoas) {
    const c = colabs.find(x => x.id === pessoa.id)
    const cpf = cpfComunicado(c?.cpf)
    if (!c || !cpf) {
      semCpf.push(pessoa.nome)
      continue
    }
    dados.push({
      pessoa: { ...pessoa, nome: c.nome_completo || pessoa.nome },
      cpf,
      matricula: c.matricula ?? '',
      empresa: c.empresa_id ? nomeEmpresa.get(c.empresa_id) ?? '' : '',
      logo: config ? logoDaEmpresa(config, c.empresa_id) ?? null : null,
    })
  }
  return { dados, semCpf }
}

/** Colaboradores ATIVOS (id e nome), paginando o limite de 1.000 do PostgREST. */
export async function carregarAtivosParaImportar(): Promise<{ id: string; nome_completo: string }[]> {
  const saida: { id: string; nome_completo: string }[] = []
  const PAGINA = 1000
  for (let ini = 0; ; ini += PAGINA) {
    const { data, error } = await supabase
      .from('colaboradores')
      .select('id, nome_completo')
      .eq('status', 'Ativo')
      .order('id')
      .range(ini, ini + PAGINA - 1)
    if (error) throw new Error(`Não foi possível ler os colaboradores: ${error.message}`)
    const lote = (data ?? []) as { id: string; nome_completo: string }[]
    saida.push(...lote)
    if (lote.length < PAGINA) break
  }
  return saida
}

export async function carregarListaDezembro2026() {
  const { casados, naoCasados } = casarListaComCadastro(
    lerListaPagamento(LISTA_PAGAMENTO_2026_12),
    await carregarAtivosParaImportar()
  )
  return {
    pessoas: casados.map<PessoaComunicadoPagamento>(c => ({
      id: c.id,
      nome: c.nome,
      motivos: c.motivos,
      outro: '',
      detalhe: '',
    })),
    naoCasados,
  }
}
