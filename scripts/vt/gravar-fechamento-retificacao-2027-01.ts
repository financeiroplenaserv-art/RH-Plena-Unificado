import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const D = 'dados-locais/retificacao_vt_2027-01'
const LOTE_ID = '410e87a3-8a83-4c7c-bfc4-6a0ae993d2f1'
const COMPETENCIA = '2027-01'
const USUARIO = '9c5d9bce-4a7e-44f3-a662-34a4a545c7a7'
const TOTAL_ESPERADO = 4914590

function carregarEnv(caminho: string) {
  for (const linha of fs.readFileSync(caminho, 'utf8').split('\n')) {
    const t = linha.trim()
    if (!t || t.startsWith('#')) continue
    const i = t.indexOf('=')
    if (i < 0) continue
    process.env[t.slice(0, i).trim()] ??= t.slice(i + 1).trim().replace(/^["']|["']$/g, '')
  }
}
carregarEnv('.env')
const supabase = createClient(process.env.VITE_SUPABASE_URL!, (process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SERVICE_KEY)!, { auth: { persistSession: false } })

async function main() {
  Object.assign(import.meta, { env: { VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY: process.env.VITE_SUPABASE_ANON_KEY } })
  const { loteDeLinha } = await import('../../src/lib/vt/repositorioLoteSupabase')
  const { cargasDoLoteConfirmado } = await import('../../src/lib/vt/pontesLote')
  const { juntarCargasDasPartes } = await import('../../src/lib/vt/partesLote')
  const { data: lotes, error: erroLotes } = await supabase.from('vt_carga_lotes').select('*').eq('competencia', COMPETENCIA).neq('status', 'substituido')
  if (erroLotes) throw erroLotes
  const partes = (lotes ?? []).map(loteDeLinha).filter((p) => p.status === 'confirmado')
  const lote = partes.find((p) => p.id === LOTE_ID)
  if (!lote || lote.status !== 'confirmado') throw new Error('O lote novo não está confirmado')
  const { data: departamentos, error: erroDeps } = await supabase.from('departamentos').select('id, nome, nome_curto')
  if (erroDeps) throw erroDeps
  const nomePosto = (id: string) => {
    const dep = departamentos?.find((d) => d.id === id)
    return dep?.nome_curto?.trim() || dep?.nome?.trim() || id
  }
  const linhas = juntarCargasDasPartes(
    partes.map((p) => cargasDoLoteConfirmado(p, nomePosto, USUARIO, p.confirmacao?.confirmadaEm ?? new Date().toISOString())),
  )
  const total = linhas.reduce((s, c) => s + (c.valor_centavos ?? 0), 0)
  if (total !== TOTAL_ESPERADO) throw new Error(`Total divergente: ${total}; esperado ${TOTAL_ESPERADO}`)

  const { data: antes, error: erroAntes } = await supabase.from('vt_cargas').select('*').eq('competencia', COMPETENCIA)
  if (erroAntes) throw erroAntes
  fs.writeFileSync(`${D}/vt_cargas_antes.json`, JSON.stringify(antes, null, 1), 'utf8')

  let gravadas = 0
  for (let i = 0; i < linhas.length; i += 200) {
    const { data, error } = await supabase.from('vt_cargas').upsert(linhas.slice(i, i + 200), { onConflict: 'colaborador_id,competencia' }).select('id')
    if (error) throw error
    gravadas += data?.length ?? 0
  }
  if (gravadas !== linhas.length) throw new Error(`Só ${gravadas} de ${linhas.length} cargas foram gravadas`)
  const { data: depois, error: erroDepois } = await supabase.from('vt_cargas').select('colaborador_id, competencia, necessidade_centavos, ajuste_centavos, valor_centavos').eq('competencia', COMPETENCIA)
  if (erroDepois) throw erroDepois
  const totalDepois = (depois ?? []).reduce((s, c) => s + (c.valor_centavos ?? 0), 0)
  const resultado = { lote: LOTE_ID, cargas: linhas.length, gravadas, total_centavos: totalDepois, confirmado: totalDepois === TOTAL_ESPERADO }
  fs.writeFileSync(`${D}/vt_cargas_depois.json`, JSON.stringify(resultado, null, 1), 'utf8')
  console.log(JSON.stringify(resultado, null, 1))
}
main().catch((e) => { console.error(e); process.exit(1) })
