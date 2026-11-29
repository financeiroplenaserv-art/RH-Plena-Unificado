/** SOMENTE LEITURA. recalcularDiaDoItinerario (sem cidades) sobre todas as decisões confirmadas vigentes. */
import { createClient } from '@supabase/supabase-js'
import fs from 'node:fs'
for (const l of fs.readFileSync('.env', 'utf8').split('\n')) { const t = l.trim(); if (!t || t.startsWith('#')) continue; const i = t.indexOf('='); if (i > 0) process.env[t.slice(0, i).trim()] = t.slice(i + 1).trim().replace(/^["']|["']$/g, '') }
const sb = createClient(process.env.VITE_SUPABASE_URL!, (process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SERVICE_KEY)!, { auth: { persistSession: false } })
async function main() {
  Object.assign(import.meta, { env: { VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY: process.env.VITE_SUPABASE_ANON_KEY } })
  const { recalcularDiaDoItinerario } = await import('../../src/lib/vt/recalculoItinerario')
  const { data: ds, error } = await sb.from('vt_trajeto_decisoes').select('id, custo_diario_centavos, itinerario_id').is('vigente_ate', null).eq('status', 'confirmada').not('itinerario_id', 'is', null)
  if (error) throw error
  const its = new Map<string, any>()
  const ids = [...new Set(ds!.map((d) => d.itinerario_id as string))]
  for (let i = 0; i < ids.length; i += 50) { const { data } = await sb.from('vt_itinerarios').select('id, itinerario').in('id', ids.slice(i, i + 50)); for (const r of data ?? []) its.set(r.id, r.itinerario) }
  let semCalc = 0, naoConf = 0, bui = 0, valorDif = 0, afetadas = 0
  for (const d of ds!) {
    const r = recalcularDiaDoItinerario(its.get(d.itinerario_id))
    if (!r) { semCalc++; continue }
    const a = r.status !== 'confirmado', b = [...r.ida.pendencias, ...r.volta.pendencias].some((p) => p.codigo === 'BUI_MUNICIPIOS_DESCONHECIDOS'), c = r.valorCentavos !== d.custo_diario_centavos
    if (a) naoConf++; if (b) bui++; if (c) valorDif++; if (a || b || c) afetadas++
  }
  console.log(JSON.stringify({ total: ds!.length, semCalculoGravado: semCalc, statusNaoConfirmado: naoConf, pendenciaBuiMunicipios: bui, valorDiferente: valorDif, afetadas }))
}
main().catch((e) => { console.error(e); process.exit(1) })
