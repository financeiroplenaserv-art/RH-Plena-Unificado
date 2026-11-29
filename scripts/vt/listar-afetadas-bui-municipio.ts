/**
 * SOMENTE LEITURA. Lista as rotas confirmadas vigentes cujo valor/dia muda com a regra de
 * 29/11/2026 (BUI só quando a viagem cruza municípios — Lei 5.628/2009). Recalcula com o motor
 * atual, usando a cidade de casa (colaboradores.cidade) e do posto (departamentos.cidade).
 * Não escreve no banco. Saída (com nomes, sem CPF) em dados-locais/vt_bui_municipio_2026-11-29/.
 *
 * Uso: npx tsx --tsconfig tsconfig.scripts.json scripts/vt/listar-afetadas-bui-municipio.ts
 */
import { createClient } from '@supabase/supabase-js'
import fs from 'node:fs'
import * as XLSX from '@e965/xlsx'

const SAIDA = 'dados-locais/vt_bui_municipio_2026-11-29'
const HOJE = '2026-11-29'

function carregarEnv(caminho: string) {
  for (const linha of fs.readFileSync(caminho, 'utf8').split('\n')) {
    const t = linha.trim()
    if (!t || t.startsWith('#')) continue
    const i = t.indexOf('=')
    if (i < 0) continue
    process.env[t.slice(0, i).trim()] = t.slice(i + 1).trim().replace(/^["']|["']$/g, '')
  }
}
carregarEnv('.env')

const supabase = createClient(
  process.env.VITE_SUPABASE_URL!,
  (process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SERVICE_KEY)!,
  { auth: { persistSession: false } },
)

type Linha = Record<string, any>

async function paginar(montar: (de: number, ate: number) => PromiseLike<{ data: Linha[] | null; error: any }>): Promise<Linha[]> {
  const todas: Linha[] = []
  for (let de = 0; ; de += 1000) {
    const { data, error } = await montar(de, de + 999)
    if (error) throw error
    todas.push(...(data ?? []))
    if (!data || data.length < 1000) break
  }
  return todas
}

const reais = (c: number | null) => (c === null ? '' : (c / 100).toFixed(2).replace('.', ','))

async function emLotes<T>(ids: string[], tam: number, buscar: (lote: string[]) => Promise<T[]>): Promise<T[]> {
  const saida: T[] = []
  for (let i = 0; i < ids.length; i += tam) saida.push(...(await buscar(ids.slice(i, i + tam))))
  return saida
}

async function main() {
  Object.assign(import.meta, {
    env: { VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY: process.env.VITE_SUPABASE_ANON_KEY },
  })
  const { calcularDia, pernasMotorDoItinerario, fatosCartaoDoCadastro } = await import('../../src/lib/vt/motor')

  const decisoes = await paginar((de, ate) =>
    supabase.from('vt_trajeto_decisoes')
      .select('id, colaborador_id, departamento_id, status, itinerario_id, custo_diario_centavos')
      .is('vigente_ate', null).eq('status', 'confirmada').not('itinerario_id', 'is', null)
      .order('id').range(de, ate),
  )
  const its = new Map<string, Linha>()
  for (const r of await emLotes<Linha>([...new Set(decisoes.map((d) => d.itinerario_id as string))], 50, async (l) => {
    const { data, error } = await supabase.from('vt_itinerarios').select('id, itinerario').in('id', l)
    if (error) throw error
    return data ?? []
  })) its.set(r.id, r)
  const colabs = new Map<string, Linha>()
  for (const r of await emLotes<Linha>([...new Set(decisoes.map((d) => d.colaborador_id as string))], 100, async (l) => {
    const { data, error } = await supabase.from('colaboradores')
      .select('id, nome_completo, cidade, vt_bu_situacao, vt_bu_consultado_em, vt_tarifa_cheia, vt_tarifa_cheia_motivo').in('id', l)
    if (error) throw error
    return data ?? []
  })) colabs.set(r.id, r)
  const deps = new Map<string, Linha>()
  for (const r of await emLotes<Linha>([...new Set(decisoes.map((d) => d.departamento_id as string))], 100, async (l) => {
    const { data, error } = await supabase.from('departamentos').select('id, nome, nome_curto, cidade').in('id', l)
    if (error) throw error
    return data ?? []
  })) deps.set(r.id, r)

  const nomeLinha = (p: any) => (p.linha?.trim() ? String(p.linha).trim().toUpperCase() : p.modal)
  const afetados: Linha[] = []
  let semCalculo = 0, igual = 0
  for (const d of decisoes) {
    const pernas: any[] = (its.get(d.itinerario_id)?.itinerario?.pernas ?? []).slice().sort((a: any, b: any) => a.sequencia - b.sequencia)
    const ida = pernas.filter((p) => p.sentido === 'ida')
    const volta = pernas.filter((p) => p.sentido === 'volta')
    if (!ida.length || !volta.length) { semCalculo++; continue }
    const c = colabs.get(d.colaborador_id)
    const dep = deps.get(d.departamento_id)
    const cartao = fatosCartaoDoCadastro(c?.vt_bu_situacao, c?.vt_bu_consultado_em, { tarifaCheia: c?.vt_tarifa_cheia, motivo: c?.vt_tarifa_cheia_motivo })
    const entrada = { itinerario: { ida: pernasMotorDoItinerario(ida).pernas, volta: pernasMotorDoItinerario(volta).pernas }, cartao, dataServico: HOJE }
    const r = calcularDia({ ...entrada, cidadesViagem: { casa: c?.cidade ?? null, posto: dep?.cidade ?? null } })
    const rSemCidades = calcularDia(entrada)
    const atual = d.custo_diario_centavos as number | null
    if (r.valorCentavos === atual) { igual++; continue }
    afetados.push({
      Colaborador: c?.nome_completo ?? '?',
      Posto: dep?.nome_curto ?? dep?.nome ?? '?',
      'Cidade casa': c?.cidade ?? '(vazia)',
      'Cidade posto': dep?.cidade ?? '(vazia)',
      'Linhas ida': ida.map(nomeLinha).join(' → '),
      'Linhas volta': volta.map(nomeLinha).join(' → '),
      'Valor/dia gravado (R$)': reais(atual),
      'Valor/dia novo (R$)': reais(r.valorCentavos),
      'Diferença/dia (R$)': r.valorCentavos !== null && atual !== null ? reais(r.valorCentavos - atual) : '',
      'Parte Jaé nova/dia (R$)': reais(r.ida.valorJaeCentavos + r.volta.valorJaeCentavos),
      'Status motor novo': r.status,
      'Valor sem cidades (R$)': reais(rSemCidades.valorCentavos),
      Pendências: r.pendencias.map((p) => p.codigo).join(', '),
      _dif: r.valorCentavos !== null && atual !== null ? r.valorCentavos - atual : 0,
    })
  }
  afetados.sort((a, b) => String(a.Colaborador).localeCompare(String(b.Colaborador), 'pt-BR'))
  const resumo = {
    decisoes_confirmadas_analisadas: decisoes.length,
    sem_ida_ou_volta: semCalculo,
    sem_mudanca: igual,
    afetadas: afetados.length,
    soma_diferenca_dia_centavos: afetados.reduce((s, x) => s + x._dif, 0),
  }
  fs.mkdirSync(SAIDA, { recursive: true })
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(afetados.map(({ _dif, ...x }) => x)), 'Afetados')
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Item', 'Valor'], ...Object.entries(resumo)]), 'Resumo')
  fs.writeFileSync(`${SAIDA}/afetados.xlsx`, XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }))
  console.log(JSON.stringify(resumo, null, 2))
  for (const a of afetados) console.log(`${a.Colaborador} | ${a.Posto} | ${a['Cidade casa']} -> ${a['Cidade posto']} | ${a['Linhas ida']} | ${a['Valor/dia gravado (R$)']} -> ${a['Valor/dia novo (R$)']} | jae ${a['Parte Jaé nova/dia (R$)']} | ${a['Status motor novo']} ${a.Pendências}`)
}
main().catch((e) => { console.error(e); process.exit(1) })
