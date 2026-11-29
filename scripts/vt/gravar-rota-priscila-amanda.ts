/**
 * AUTORIZADO PELA GESTORA (29/11/2026): regrava a rota de Priscila Barcelos dos Santos e Amanda Ribeiro da
 * Silva Costa (casa e posto no Rio): ida = trem -> ônibus municipal do Rio; volta = ônibus do Rio -> trem.
 * Sem BUI (a viagem fica dentro do Rio — Lei 5.628/2009): trem R$ 7,60 (Riocard) + ônibus R$ 5,00 (Jaé) por
 * sentido = R$ 25,20/dia. Mesmo caminho do app (rota manual -> motor -> salvarEscolhaComRevisao -> confirmar).
 *
 * Uso: npx vite-node scripts/vt/gravar-rota-priscila-amanda.ts [--aplicar]   (dry-run por padrão)
 */
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'

const APLICAR = process.argv.includes('--aplicar')
const D = 'dados-locais/vt_bui_municipio_2026-11-29'
const HOJE = '2026-11-29'
const ESPERADO = 2520
const MOTIVO = 'Trem + ônibus do Rio (Jaé R$ 5,00 por viagem); viagem dentro do Rio, sem BUI (Lei 5.628/2009) — informado pela gestora em 29/11/2026'
const NOMES = ['PRISCILA BARCELOS DOS SANTOS', 'AMANDA RIBEIRO DA SILVA COSTA']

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
  console.log('perfil da gestora encontrado, nível:', perfil[0].nivel_acesso)

  const colabs = await get(supabase.from('colaboradores')
    .select('id, nome_completo, cidade, status, vt_bu_situacao, vt_bu_consultado_em, vt_tarifa_cheia, vt_tarifa_cheia_motivo').in('nome_completo', NOMES))
  if (colabs.length !== 2) throw new Error(`esperado 2 colaboradores, achei ${colabs.length}`)

  fs.mkdirSync(D, { recursive: true })
  const backup: any[] = []
  const resultados: any[] = []
  for (const c of colabs) {
    const base: any = { colaborador: c.nome_completo }
    try {
      const decs = await get(supabase.from('vt_trajeto_decisoes').select('*').eq('colaborador_id', c.id).is('vigente_ate', null).eq('status', 'confirmada'))
      if (decs.length !== 1) throw new Error(`esperada 1 decisão confirmada vigente, achei ${decs.length}`)
      const d = decs[0]
      const [dep] = await get(supabase.from('departamentos').select('cidade, nome_curto').eq('id', d.departamento_id))
      base.posto = dep.nome_curto
      const todas = await get(supabase.from('vt_trajeto_decisoes').select('*').eq('trajeto_legado_id', d.trajeto_legado_id))
      const itAtual = (await get(supabase.from('vt_itinerarios').select('*').eq('id', d.itinerario_id)))[0]
      backup.push({ colaborador: c.nome_completo, decisoes: todas, itinerario: itAtual, trajeto: await get(supabase.from('vt_trajetos').select('*').eq('id', d.trajeto_legado_id)) })

      const cm = itAtual.itinerario.calculoMotor
      const horaIda = cm?.horarioReferencia?.entrada ?? '07:00'
      const horaVolta = cm?.horarioReferencia?.saida ?? '16:00'
      const cartao = fatosCartaoDoCadastro(c.vt_bu_situacao, c.vt_bu_consultado_em, { tarifaCheia: c.vt_tarifa_cheia === true, motivo: c.vt_tarifa_cheia_motivo })
      const cidades = { casa: c.cidade as string | null, posto: dep.cidade as string | null }
      const consultadoEm = new Date().toISOString()
      const mk = (sentido: 'ida' | 'volta', conducoes: any[], hora: string) => construirAlternativaManual({
        conducoes, sentido,
        municipioOrigem: sentido === 'ida' ? (cidades.casa ?? 'desconhecida') : (cidades.posto ?? 'desconhecida'),
        municipioDestino: sentido === 'ida' ? (cidades.posto ?? 'desconhecida') : (cidades.casa ?? 'desconhecida'),
        dataServico: HOJE, horaReferencia: hora, consultadoEm, motivo: MOTIVO, autorId: USUARIO,
      })!
      const ida = mk('ida', [{ id: 'i1', tipo: 'trem' }, { id: 'i2', tipo: 'onibus_municipal_rio' }], horaIda)
      const volta = mk('volta', [{ id: 'v1', tipo: 'onibus_municipal_rio' }, { id: 'v2', tipo: 'trem' }], horaVolta)
      const dia = motor.calcularDiaIdaVolta(ida, volta, cartao, HOJE, cidades)
      Object.assign(base, { cidades, antes: d.custo_diario_centavos, depois: dia.valorCentavos, status_motor: dia.status, pendencias: dia.pendencias.map((p) => p.codigo), jae_ida: dia.ida.valorJaeCentavos, jae_volta: dia.volta.valorJaeCentavos, horaIda, horaVolta })
      if (dia.status !== 'confirmado' || dia.valorCentavos !== ESPERADO) throw new Error(`NAO GRAVA: motor ${dia.valorCentavos} (${dia.status}), esperado ${ESPERADO}`)
      if (!APLICAR) { base.situacao = 'gravaria'; resultados.push(base); continue }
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
    } catch (e) {
      base.situacao = 'nao_gravada'; base.motivo = e instanceof Error ? e.message : String(e)
    }
    resultados.push(base)
  }
  if (!fs.existsSync(`${D}/backup_priscila_amanda.json`)) fs.writeFileSync(`${D}/backup_priscila_amanda.json`, JSON.stringify(backup, null, 1), 'utf8')
  fs.writeFileSync(`${D}/${APLICAR ? 'resultado_priscila_amanda' : 'dryrun_priscila_amanda'}.json`, JSON.stringify(resultados, null, 1), 'utf8')
  console.log(JSON.stringify(resultados, null, 1))
}
main().catch((e) => { console.error(e); process.exit(1) })
