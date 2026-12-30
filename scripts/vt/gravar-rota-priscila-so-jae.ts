/**
 * Correção autorizada pela gestora em 30/12/2026: Priscila Barcelos dos Santos
 * deve receber somente no Jaé, sem Riocard. Usa o mesmo caminho da rota manual do app.
 * Uso: npx vite-node scripts/vt/gravar-rota-priscila-so-jae.ts [--aplicar]
 */
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const APLICAR = process.argv.includes('--aplicar')
const D = 'dados-locais/backup_vt_priscila_amanda_2027-01'
const HOJE = '2026-12-30'
const ESPERADO = 1000
const MOTIVO = 'Somente Jaé, sem Riocard — informado pela gestora em 30/12/2026'
const NOME = 'PRISCILA BARCELOS DOS SANTOS'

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
  const motor = await import('../../src/lib/vt/motor/idaVolta')
  const { fatosCartaoDoCadastro } = await import('../../src/lib/vt/motor/adaptadorItinerario')
  const { construirAlternativaManual } = await import('../../src/lib/vt/rotaManual')
  const { RepositorioItinerarioSupabase } = await import('../../src/lib/vt/repositorioItinerarioSupabase')
  const { resolverCustoDiarioNaData } = await import('../../src/lib/vt/temporalidade')
  const { decisaoDeLinha, ajusteDeLinha } = await import('../../src/lib/vt/adaptadoresSql')
  const { jaeDoDiaDoItinerario } = await import('../../src/lib/vt/divisaoJae')
  const repo = new RepositorioItinerarioSupabase(supabase as never)
  const get = async (q: PromiseLike<{ data: any; error: any }>) => { const { data, error } = await q; if (error) throw error; return data as any[] }

  const perfil = await get(supabase.from('perfis').select('id, nivel_acesso').ilike('email', 'financeiroplenaserv%'))
  if (perfil.length !== 1) throw new Error(`perfil da gestora: esperado 1, achei ${perfil.length}`)
  const USUARIO = perfil[0].id as string
  const [c] = await get(supabase.from('colaboradores')
    .select('id, nome_completo, cidade, status, vt_bu_situacao, vt_bu_consultado_em, vt_tarifa_cheia, vt_tarifa_cheia_motivo').eq('nome_completo', NOME))
  if (!c) throw new Error('Priscila não encontrada')

  const decs = await get(supabase.from('vt_trajeto_decisoes').select('*').eq('colaborador_id', c.id).is('vigente_ate', null).eq('status', 'confirmada'))
  if (decs.length !== 1) throw new Error(`esperada 1 decisão confirmada vigente, achei ${decs.length}`)
  const d = decs[0]
  const [dep] = await get(supabase.from('departamentos').select('cidade, nome_curto').eq('id', d.departamento_id))
  const todas = await get(supabase.from('vt_trajeto_decisoes').select('*').eq('trajeto_legado_id', d.trajeto_legado_id))
  const itAtual = (await get(supabase.from('vt_itinerarios').select('*').eq('id', d.itinerario_id)))[0]
  const backup = { colaborador: c.nome_completo, decisoes: todas, itinerario: itAtual, trajeto: await get(supabase.from('vt_trajetos').select('*').eq('id', d.trajeto_legado_id)) }
  fs.mkdirSync(D, { recursive: true })
  fs.writeFileSync(`${D}/antes_priscila.json`, JSON.stringify(backup, null, 1), 'utf8')

  const cm = itAtual.itinerario.calculoMotor
  const horaIda = cm?.horarioReferencia?.entrada ?? '08:00'
  const horaVolta = cm?.horarioReferencia?.saida ?? '17:00'
  const cartao = fatosCartaoDoCadastro(c.vt_bu_situacao, c.vt_bu_consultado_em, { tarifaCheia: c.vt_tarifa_cheia === true, motivo: c.vt_tarifa_cheia_motivo })
  const cidades = { casa: c.cidade as string | null, posto: dep.cidade as string | null }
  const consultadoEm = new Date().toISOString()
  const mk = (sentido: 'ida' | 'volta', hora: string) => construirAlternativaManual({
    conducoes: [{ id: sentido === 'ida' ? 'i1' : 'v1', tipo: 'onibus_municipal_rio' }], sentido,
    municipioOrigem: sentido === 'ida' ? (cidades.casa ?? 'desconhecida') : (cidades.posto ?? 'desconhecida'),
    municipioDestino: sentido === 'ida' ? (cidades.posto ?? 'desconhecida') : (cidades.casa ?? 'desconhecida'),
    dataServico: HOJE, horaReferencia: hora, consultadoEm, motivo: MOTIVO, autorId: USUARIO,
  })!
  const ida = mk('ida', horaIda)
  const volta = mk('volta', horaVolta)
  const dia = motor.calcularDiaIdaVolta(ida, volta, cartao, HOJE, cidades)
  const base: any = {
    colaborador: c.nome_completo,
    posto: dep.nome_curto,
    cidades,
    antes: d.custo_diario_centavos,
    depois: dia.valorCentavos,
    status_motor: dia.status,
    pendencias: dia.pendencias.map((p) => p.codigo),
    jae_ida: dia.ida.valorJaeCentavos,
    jae_volta: dia.volta.valorJaeCentavos,
  }
  if (dia.status !== 'confirmado' || dia.valorCentavos !== ESPERADO) throw new Error(`NAO GRAVA: motor ${dia.valorCentavos} (${dia.status}), esperado ${ESPERADO}`)
  if (!APLICAR) {
    base.situacao = 'gravaria'
    fs.writeFileSync(`${D}/dryrun_priscila.json`, JSON.stringify(base, null, 1), 'utf8')
    console.log(JSON.stringify(base, null, 1))
    return
  }

  const combinada = motor.combinarIdaVolta(ida, volta, dia, cartao, HOJE, { origem: 'manual', modoIda: 'saida', entrada: horaIda, saida: horaVolta, texto: 'rota informada manualmente (horários de embarque presumidos)' }, cm?.enderecoCasa, cidades)
  const salvo = await repo.salvarEscolhaComRevisao({
    decisaoId: d.id, colaboradorId: d.colaborador_id, departamentoId: d.departamento_id, usuarioId: USUARIO,
    alternativa: combinada, cotacaoId: motor.MOTOR_COTACAO_ID, cotacaoStatus: 'confirmavel', custoDiarioCentavos: dia.valorCentavos!,
  } as never, d.trajeto_legado_id, HOJE)
  const conf = await repo.confirmarDecisaoAberta(salvo.decisaoId, USUARIO, new Date().toISOString())
  base.nova_decisao_id = salvo.decisaoId
  base.situacao = conf.status === 'confirmada' ? 'confirmada' : `gravada (${conf.status})`

  const apos = await get(supabase.from('vt_trajeto_decisoes').select('*').eq('trajeto_legado_id', d.trajeto_legado_id))
  const vig = apos.filter((x) => x.status === 'confirmada' && !x.vigente_ate)
  const ev = (await get(supabase.from('vt_itinerarios').select('*').eq('id', vig[0]?.itinerario_id)))[0]
  const ajs = (await get(supabase.from('vt_beneficio_ajustes').select('*').in('decisao_trajeto_id', apos.map((x) => x.id)))).map(ajusteDeLinha)
  const res = resolverCustoDiarioNaData({ colaboradorId: d.colaborador_id, departamentoId: d.departamento_id, dataServico: HOJE, decisoes: apos.map(decisaoDeLinha), componentes: [], versoesPreco: [], ajustes: ajs })
  base.verificacao = {
    uma_vigente_confirmada: vig.length === 1 && vig[0].id === salvo.decisaoId,
    custo_gravado: vig[0]?.custo_diario_centavos,
    resolvido_na_carga: res.totalCentavos,
    jae_do_dia: jaeDoDiaDoItinerario(ev.itinerario),
    sem_ufffd: !JSON.stringify(ev.itinerario).includes('�'),
  }
  fs.writeFileSync(`${D}/resultado_priscila.json`, JSON.stringify(base, null, 1), 'utf8')
  console.log(JSON.stringify(base, null, 1))
}
main().catch((e) => { console.error(e); process.exit(1) })
