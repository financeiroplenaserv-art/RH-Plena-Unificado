// Edge Function: sync-ferias-econtador
//
// Sync independente do módulo Férias. Não faz parte da sync-econtador e só deve
// ser publicada e agendada quando o módulo for liberado pela gestão.
// Acesso: Authorization: Bearer <FERIAS_CRON_KEY>; gateway com verify_jwt false.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.108.2'

const BASE_URL = 'https://dp.pack.alterdata.com.br/api/v1'
const PERMITIDAS = ['plena ea', 'plena tech']
const ALTERDATA_TIMEOUT_MS = 60000
const DIAS_GOZO_PADRAO = 29
const OBS_FERIAS_ECONTADOR = 'Importado do e-Contador (férias em andamento)'
const OBS_FERIAS_ECONTADOR_FIM_ESTIMADO = 'Importado do e-Contador (férias em andamento) — fim estimado: confirmar com o DP'
const JSON_HEADERS = { 'Content-Type': 'application/json' }

type ClienteSupabase = ReturnType<typeof createClient>

interface EmpresaAlterdata {
  id: string
  nome: string
}

interface FuncionarioItem {
  id?: string
  attributes?: Record<string, unknown>
}

interface FuncionarioMapeado {
  id: string
  codigo: string
  nome: string
  cpf: string
  demissao: string | null
  admissao: string | null
  afastamentodescricao: string | null
  afastamento: string | null
  retorno: string | null
}

function hexToBuffer(hex: string): ArrayBuffer {
  const bytes = new Uint8Array(hex.length / 2)
  for (let i = 0; i < hex.length; i += 2) bytes[i / 2] = parseInt(hex.substring(i, i + 2), 16)
  return bytes.buffer
}

async function descriptografar(ciphertext: string, iv: string, tag: string, chaveHex: string): Promise<string> {
  const chave = await crypto.subtle.importKey(
    'raw',
    hexToBuffer(chaveHex),
    { name: 'AES-GCM', length: 256 },
    false,
    ['decrypt']
  )
  const data = Uint8Array.from(atob(ciphertext), (c) => c.charCodeAt(0))
  const tagBytes = Uint8Array.from(atob(tag), (c) => c.charCodeAt(0))
  const ivBytes = Uint8Array.from(atob(iv), (c) => c.charCodeAt(0))
  const combined = new Uint8Array(data.length + tagBytes.length)
  combined.set(data, 0)
  combined.set(tagBytes, data.length)
  const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ivBytes }, chave, combined)
  return new TextDecoder().decode(decrypted)
}

async function getToken(supabase: ClienteSupabase): Promise<string | null> {
  const chave = Deno.env.get('ENCRYPTION_KEY')
  if (!chave) throw new Error('ENCRYPTION_KEY não configurada')
  const { data, error } = await supabase
    .from('configuracoes')
    .select('valor_cifrado, iv, tag')
    .eq('chave', 'econtador_token')
    .single()
  if (error || !data?.valor_cifrado) return null
  return descriptografar(data.valor_cifrado, data.iv, data.tag, chave)
}

async function fetchAlterdata(path: string, token: string): Promise<unknown> {
  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), ALTERDATA_TIMEOUT_MS)
  try {
    const response = await fetch(`${BASE_URL}${path}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/vnd.api+json',
        Accept: 'application/vnd.api+json',
      },
      signal: controller.signal,
    })
    if (response.status === 401) throw new Error('Token inválido ou expirado')
    if (response.status === 403) throw new Error('Sem permissão. Verifique se é eContador Master.')
    if (!response.ok) throw new Error(`Erro ${response.status} ao consultar Alterdata`)
    return await response.json()
  } finally {
    clearTimeout(timeoutId)
  }
}

async function listarEmpresasAlterdata(token: string): Promise<EmpresaAlterdata[]> {
  const data = await fetchAlterdata('/empresas?page[limit]=25&page[offset]=0', token) as {
    data?: { id?: string; attributes?: { nome?: string } }[]
  }
  return (data.data || [])
    .map((e) => ({ id: String(e.id || ''), nome: String(e.attributes?.nome || 'Sem nome') }))
    .filter((e) => PERMITIDAS.some((p) => e.nome.toLowerCase().includes(p)))
}

function texto(valor: unknown): string | null {
  if (valor === null || valor === undefined) return null
  return String(valor)
}

function mapearFuncionario(item: FuncionarioItem): FuncionarioMapeado {
  const attrs = item.attributes || {}
  return {
    id: String(item.id || ''),
    codigo: texto(attrs.codigo) || '',
    nome: texto(attrs.nome) || '',
    cpf: texto(attrs.cpf) || '',
    demissao: texto(attrs.demissao),
    admissao: texto(attrs.admissao),
    afastamentodescricao: texto(attrs.afastamentodescricao),
    afastamento: texto(attrs.afastamento),
    retorno: texto(attrs.retorno),
  }
}

async function listarFuncionariosAlterdata(token: string, empresaId: string): Promise<FuncionarioMapeado[]> {
  const todos: FuncionarioMapeado[] = []
  let offset = 0
  const limit = 100
  let hasMore = true
  while (hasMore) {
    const path = `/funcionarios?filter[funcionarios][empresa.id][EQ]=${encodeURIComponent(empresaId)}&page[limit]=${limit}&page[offset]=${offset}`
    const data = await fetchAlterdata(path, token) as {
      data?: FuncionarioItem[]
      links?: { next?: string }
    }
    if (!data.data || data.data.length === 0) break
    todos.push(...data.data.map(mapearFuncionario))
    if (data.links?.next) offset += limit
    else hasMore = false
  }
  return todos
}

function deduplicarFuncionarios(lista: FuncionarioMapeado[]): FuncionarioMapeado[] {
  const porChave = new Map<string, number>()
  const unicos: FuncionarioMapeado[] = []
  for (const f of lista) {
    const chave = f.cpf.trim() || f.codigo.trim() || f.id.trim()
    if (!chave) {
      unicos.push(f)
      continue
    }
    const indice = porChave.get(chave)
    if (indice === undefined) {
      porChave.set(chave, unicos.length)
      unicos.push(f)
      continue
    }
    const atual = unicos[indice]
    const candidatoVence = !f.demissao && !!atual.demissao
    const empateVigencia = !f.demissao === !atual.demissao
    if (candidatoVence || (empateVigencia && (f.admissao || '') > (atual.admissao || ''))) unicos[indice] = f
  }
  return unicos
}

function hojeBrasil(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

function dataDe(iso: string | null): string | null {
  return iso ? iso.split('T')[0] : null
}

function somarDiasISO(iso: string, dias: number): string {
  const [ano, mes, dia] = iso.split('-').map(Number)
  const data = new Date(ano, mes - 1, dia + dias)
  const mm = String(data.getMonth() + 1).padStart(2, '0')
  const dd = String(data.getDate()).padStart(2, '0')
  return `${data.getFullYear()}-${mm}-${dd}`
}

interface PeriodoFeriasEcontador {
  data_inicio: string
  data_fim: string
  fimEstimado: boolean
}

function extrairPeriodoFeriasEcontador(f: FuncionarioMapeado): PeriodoFeriasEcontador | null {
  if (f.afastamentodescricao !== 'Férias') return null
  const inicio = dataDe(f.afastamento)
  if (!inicio) return null
  const retorno = dataDe(f.retorno)
  if (retorno) return { data_inicio: inicio, data_fim: retorno, fimEstimado: false }
  return { data_inicio: inicio, data_fim: somarDiasISO(inicio, DIAS_GOZO_PADRAO), fimEstimado: true }
}

function statusFeriasPorData(inicio: string, fim: string, hoje: string): string {
  if (fim < hoje) return 'concluida'
  if (inicio <= hoje) return 'em_andamento'
  return 'aprovada'
}

function normalizarCargo(textoCargo: string): string {
  return textoCargo.normalize('NFD').replace(/\p{Diacritic}/gu, '').toUpperCase().replace(/\s+/g, ' ').trim()
}

interface FuncaoFerias {
  id: string
  nome: string
  nivel: number
  aliases: string[]
  ativo: boolean
}

function resolverFuncaoId(cargo: string | null, funcoes: FuncaoFerias[]): string | null {
  const alvo = normalizarCargo(cargo ?? '')
  if (!alvo) return null
  let melhor: FuncaoFerias | null = null
  for (const funcao of funcoes) {
    if (!funcao.ativo) continue
    const grafias = [funcao.nome, ...(funcao.aliases ?? [])]
    if (grafias.some((g) => g && normalizarCargo(g) === alvo) && (!melhor || funcao.nivel > melhor.nivel)) melhor = funcao
  }
  return melhor?.id ?? null
}

async function sincronizarFeriasEcontador(
  supabase: ClienteSupabase,
  lista: FuncionarioMapeado[]
): Promise<{ sincronizadas: number; erros: number }> {
  const candidatos = lista
    .map((f) => ({ f, periodo: extrairPeriodoFeriasEcontador(f) }))
    .filter((c): c is { f: FuncionarioMapeado; periodo: PeriodoFeriasEcontador } => c.periodo !== null)
  if (candidatos.length === 0) return { sincronizadas: 0, erros: 0 }

  const hoje = hojeBrasil()
  let sincronizadas = 0
  let erros = 0
  const matriculas = Array.from(new Set(candidatos.map((c) => c.f.codigo || c.f.id)))
  const { data: colaboradores, error: erroColaboradores } = await supabase
    .from('colaboradores')
    .select('id, matricula, departamento_id, cargo')
    .in('matricula', matriculas)
  if (erroColaboradores) {
    console.error('Falha ao localizar colaboradores para sincronizar férias:', erroColaboradores)
    return { sincronizadas: 0, erros: candidatos.length }
  }
  const porMatricula = new Map(
    ((colaboradores || []) as { id: string; matricula: string; departamento_id: string | null; cargo: string | null }[]).map(
      (c) => [c.matricula, c]
    )
  )

  let funcoes: FuncaoFerias[] | null = null
  for (const { f, periodo } of candidatos) {
    const colaborador = porMatricula.get(f.codigo || f.id)
    if (!colaborador) continue
    try {
      const { data: existente, error: erroBusca } = await supabase
        .from('ferias_solicitacoes')
        .select('id, data_fim, status')
        .eq('colaborador_id', colaborador.id)
        .eq('origem', 'econtador')
        .eq('data_inicio', periodo.data_inicio)
        .maybeSingle()
      if (erroBusca) throw erroBusca

      const status = statusFeriasPorData(periodo.data_inicio, periodo.data_fim, hoje)
      const observacao = periodo.fimEstimado ? OBS_FERIAS_ECONTADOR_FIM_ESTIMADO : OBS_FERIAS_ECONTADOR
      if (!existente) {
        if (!funcoes) {
          const { data } = await supabase.from('ferias_funcoes').select('id, nome, nivel, aliases, ativo')
          funcoes = (data || []) as FuncaoFerias[]
        }
        const { data: inserida, error } = await supabase
          .from('ferias_solicitacoes')
          .insert({
            colaborador_id: colaborador.id,
            departamento_id: colaborador.departamento_id,
            funcao_id: resolverFuncaoId(colaborador.cargo, funcoes),
            tipo: 'gozo',
            origem: 'econtador',
            data_inicio: periodo.data_inicio,
            data_fim: periodo.data_fim,
            status,
            observacao,
          })
          .select('id')
        if (error) throw error
        if (!inserida || inserida.length === 0) throw new Error('Insert de férias não gravou linhas')
      } else if (existente.data_fim !== periodo.data_fim || existente.status !== status) {
        const { data: atualizada, error } = await supabase
          .from('ferias_solicitacoes')
          .update({ data_fim: periodo.data_fim, status, observacao })
          .eq('id', existente.id)
          .select('id')
        if (error) throw error
        if (!atualizada || atualizada.length === 0) throw new Error('Update de férias não gravou linhas')
      } else {
        continue
      }
      sincronizadas++
    } catch (err) {
      erros++
      console.warn('Falha ao sincronizar férias do e-Contador (best-effort):', f.nome, err)
    }
  }
  return { sincronizadas, erros }
}

Deno.serve(async (req: Request) => {
  const cronKey = Deno.env.get('FERIAS_CRON_KEY')
  const authHeader = req.headers.get('authorization') || ''
  if (!cronKey || authHeader !== `Bearer ${cronKey}`) {
    return new Response(JSON.stringify({ error: 'Não autorizado' }), { status: 401, headers: JSON_HEADERS })
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  )

  try {
    const token = await getToken(supabase)
    if (!token) throw new Error('Token do e-Contador não configurado')
    const empresaFiltro = new URL(req.url).searchParams.get('empresa')
    let empresas = await listarEmpresasAlterdata(token)
    if (empresaFiltro) empresas = empresas.filter((e) => e.id === empresaFiltro)
    if (empresas.length === 0) throw new Error('Nenhuma empresa Plena encontrada no e-Contador com este token')

    const resultados = []
    for (const empresa of empresas) {
      try {
        const listaBruta = await listarFuncionariosAlterdata(token, empresa.id)
        const lista = deduplicarFuncionarios(listaBruta)
        const ferias = await sincronizarFeriasEcontador(supabase, lista)
        resultados.push({ empresa: empresa.nome, quantidade: listaBruta.length, ...ferias })
      } catch (err) {
        console.error(`Falha ao processar férias de ${empresa.nome}:`, err)
        resultados.push({ empresa: empresa.nome, quantidade: 0, sincronizadas: 0, erros: 1 })
      }
    }
    return new Response(JSON.stringify({ ok: true, empresas: resultados }), { status: 200, headers: JSON_HEADERS })
  } catch (err) {
    console.error('sync-ferias-econtador:', err)
    const mensagem = err instanceof Error ? err.message : String(err)
    return new Response(JSON.stringify({ error: mensagem }), { status: 500, headers: JSON_HEADERS })
  }
})
