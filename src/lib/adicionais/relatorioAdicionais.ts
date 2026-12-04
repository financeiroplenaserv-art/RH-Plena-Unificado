import type { AdicionalTipo, ContratoAdicional, StatusDiaAdicional } from '@/types/adicionais'
import {
  diaIntrajornada,
  contarDiasFeriadoEscalado,
  adicionalTitular30,
  insalubridadeSubstituto,
  periculosidadeSubstituto,
  contarDiasTransferidos,
  substituicaoGeraAdicional,
  statusPrevistoPelaEscala,
  dentroDoVinculo,
  gerarDiasDoPeriodo,
} from './calculoAdicionais'
import { adicionaisEfetivos, diasBaseAdicionalDaUniao } from './adicionaisDoVinculo'

export interface RelatorioAdicionalAgregado {
  colaborador_id: string
  colaborador_nome: string
  contrato_id: string
  contrato_nome: string
  departamento: string
  adicionais: AdicionalTipo[]
  dias_trabalhados: number
  dias_noturno: number
  dias_periculosidade: number
  dias_insalubridade: number
  dias_intrajornada: number
  dias_feriado: number
  folgas: number
  faltas: number
  ferias: number
  afastados: number
}

export interface VinculoRelatorio {
  id: string
  contrato_id: string
  contrato_nome?: string
  colaborador_id: string
  colaborador_nome?: string
  data_inicio: string
  data_fim: string | null
  adicionais?: AdicionalTipo[] | null
  created_at?: string
}

export interface DiaCalendarioBasico {
  vinculo_id: string
  data: string
  status: StatusDiaAdicional | string
  substituto_colaborador_id?: string | null
  substituto_colaborador_nome?: string | null
  substituto_sem_adicional?: boolean | null
}

export interface ParametrosRelatorioAdicionais {
  inicio: string
  fim: string
  vinculos: VinculoRelatorio[]
  calendario: DiaCalendarioBasico[]
  contratos: Map<string, ContratoAdicional>
  datasFeriados: Set<string>
  nomeColaborador?: (colaboradorId: string) => string | undefined
  nomeDepartamentoDoContrato?: (contrato: ContratoAdicional | undefined) => string
}

function normalizarStatus(status: unknown): StatusDiaAdicional {
  if (
    status === 'trabalhou' ||
    status === 'falta' ||
    status === 'ferias' ||
    status === 'afastado' ||
    status === 'folga' ||
    status === 'folga_substituicao'
  ) {
    return status
  }
  return 'trabalhou'
}

function registroVazio(base: Pick<RelatorioAdicionalAgregado, 'colaborador_id' | 'colaborador_nome' | 'contrato_id' | 'contrato_nome' | 'departamento'>): RelatorioAdicionalAgregado {
  return {
    ...base,
    adicionais: [],
    dias_trabalhados: 0,
    dias_noturno: 0,
    dias_periculosidade: 0,
    dias_insalubridade: 0,
    dias_intrajornada: 0,
    dias_feriado: 0,
    folgas: 0,
    faltas: 0,
    ferias: 0,
    afastados: 0,
  }
}

function somarDias(iso: string, n: number): string {
  const [a, m, d] = iso.split('-').map(Number)
  const data = new Date(a, m - 1, d + n)
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, '0')}-${String(data.getDate()).padStart(2, '0')}`
}

type TipoAdicionalBase = 'insalubridade' | 'periculosidade'
const TIPOS_BASE: TipoAdicionalBase[] = ['insalubridade', 'periculosidade']
const TODOS_ADICIONAIS: AdicionalTipo[] = ['insalubridade', 'noturno', 'periculosidade', 'feriado', 'intrajornada']

export function calcularRelatorioAdicionais(p: ParametrosRelatorioAdicionais): RelatorioAdicionalAgregado[] {
  const { inicio, fim, calendario, contratos: mapContrato, datasFeriados } = p
  const nomeColaborador = p.nomeColaborador ?? (() => undefined)
  const nomeDept = p.nomeDepartamentoDoContrato ?? (() => '—')
  const vinculos = [...p.vinculos].sort((a, b) =>
    (b.created_at ?? '').localeCompare(a.created_at ?? '') || a.id.localeCompare(b.id)
  )
  const vinculoPorId = new Map(vinculos.map(v => [v.id, v]))
  const adicionaisDe = (v: VinculoRelatorio) => adicionaisEfetivos(v, mapContrato.get(v.contrato_id))

  const contagem = new Map<string, RelatorioAdicionalAgregado>()
  const calendarioPorChave = new Map<string, DiaCalendarioBasico>()
  calendario.forEach(d => calendarioPorChave.set(`${d.vinculo_id}|${d.data}`, d))

  const getDiaEfetivo = (vinculo: VinculoRelatorio, regime: string | undefined, data: string): (DiaCalendarioBasico & { status: StatusDiaAdicional }) | null => {
    const salvo = calendarioPorChave.get(`${vinculo.id}|${data}`)
    if (salvo) {
      return {
        vinculo_id: vinculo.id,
        data,
        status: normalizarStatus(salvo.status),
        substituto_colaborador_id: salvo.substituto_colaborador_id,
        substituto_colaborador_nome: salvo.substituto_colaborador_nome,
        substituto_sem_adicional: salvo.substituto_sem_adicional,
      }
    }
    if (!dentroDoVinculo(data, vinculo)) return null
    return {
      vinculo_id: vinculo.id,
      data,
      status: statusPrevistoPelaEscala(regime, vinculo.data_inicio, data),
      substituto_colaborador_id: null,
      substituto_colaborador_nome: null,
      substituto_sem_adicional: null,
    }
  }

  const chavesVinculos = new Set(vinculos.map(v => `${v.colaborador_id}|${v.contrato_id}`))
  const chavesSubstitutoPuro = new Set<string>()
  const diasTransferiveisPorVinculo = new Map<string, { data: string; substitutoId: string | null; dentro: boolean }[]>()
  const cobertosFaltaPorChave = new Map<string, number>()
  const diasBasePorTipo = new Map<TipoAdicionalBase, Map<string, Set<string>>>()
  const faltasPorTipo = new Map<TipoAdicionalBase, Map<string, number>>()
  TIPOS_BASE.forEach(tipo => {
    diasBasePorTipo.set(tipo, new Map())
    faltasPorTipo.set(tipo, new Map())
  })

  vinculos.forEach(v => {
    const contrato = mapContrato.get(v.contrato_id)
    const chave = `${v.colaborador_id}|${v.contrato_id}`
    if (!contagem.has(chave)) {
      contagem.set(chave, registroVazio({
        colaborador_id: v.colaborador_id,
        colaborador_nome: nomeColaborador(v.colaborador_id) || v.colaborador_nome || '—',
        contrato_id: v.contrato_id,
        contrato_nome: contrato?.nome || v.contrato_nome || '—',
        departamento: nomeDept(contrato),
      }))
    }
  })

  const diasDoPeriodo = gerarDiasDoPeriodo(inicio, fim)
  const chaveDia = (vinculoId: string, data: string) => `${vinculoId}|${data}`
  const feriasPorVinculo = new Set<string>()
  vinculos.forEach(v => {
    const regime = mapContrato.get(v.contrato_id)?.regime_trabalho
    diasDoPeriodo.forEach(data => {
      if (getDiaEfetivo(v, regime, data)?.status === 'ferias') feriasPorVinculo.add(chaveDia(v.id, data))
    })
  })

  const statusEfetivo = (vinculo: VinculoRelatorio, status: StatusDiaAdicional, data: string): StatusDiaAdicional => {
    if (status !== 'afastado') return status
    if (feriasPorVinculo.has(chaveDia(vinculo.id, somarDias(data, -1))) || feriasPorVinculo.has(chaveDia(vinculo.id, somarDias(data, 1)))) {
      return 'ferias'
    }
    return 'afastado'
  }

  const donoDoDia = new Map<string, string>()
  vinculos.forEach(vinculo => {
    const regime = mapContrato.get(vinculo.contrato_id)?.regime_trabalho
    diasDoPeriodo.forEach(data => {
      if (!dentroDoVinculo(data, vinculo)) return
      if (!getDiaEfetivo(vinculo, regime, data)) return
      const chave = `${vinculo.colaborador_id}|${vinculo.contrato_id}|${data}`
      const atualId = donoDoDia.get(chave)
      if (!atualId) {
        donoDoDia.set(chave, vinculo.id)
        return
      }
      const atualTemSalvo = calendarioPorChave.has(chaveDia(atualId, data))
      const novoTemSalvo = calendarioPorChave.has(chaveDia(vinculo.id, data))
      if (novoTemSalvo && !atualTemSalvo) donoDoDia.set(chave, vinculo.id)
    })
  })

  vinculos.forEach(vinculo => {
    const contrato = mapContrato.get(vinculo.contrato_id)
    const adicionais = adicionaisDe(vinculo)
    const chave = `${vinculo.colaborador_id}|${vinculo.contrato_id}`
    const registro = contagem.get(chave)!
    const regime = contrato?.regime_trabalho

    diasDoPeriodo.forEach(data => {
      if (!dentroDoVinculo(data, vinculo)) return
      if (donoDoDia.get(`${chave}|${data}`) !== vinculo.id) return
      const dia = getDiaEfetivo(vinculo, regime, data)
      if (!dia) return
      const status = statusEfetivo(vinculo, dia.status, data)

      TIPOS_BASE.forEach(tipo => {
        if (!adicionais[tipo]) return
        const porChave = diasBasePorTipo.get(tipo)!
        const datas = porChave.get(chave) ?? new Set<string>()
        datas.add(data)
        porChave.set(chave, datas)
        if (status === 'falta') faltasPorTipo.get(tipo)!.set(chave, (faltasPorTipo.get(tipo)!.get(chave) ?? 0) + 1)
      })

      if (adicionais.feriado) {
        registro.dias_feriado += contarDiasFeriadoEscalado(
          regime,
          vinculo.data_inicio,
          [data],
          datasFeriados,
          () => normalizarStatus(dia.status)
        )
      }

      if (status === 'ferias' || status === 'afastado' || status === 'folga_substituicao') {
        const lista = diasTransferiveisPorVinculo.get(vinculo.id) ?? []
        lista.push({ data, substitutoId: dia.substituto_colaborador_id ?? null, dentro: true })
        diasTransferiveisPorVinculo.set(vinculo.id, lista)
      }

      if (status === 'trabalhou') {
        registro.dias_trabalhados += 1
        if (adicionais.noturno) registro.dias_noturno += 1
        if (adicionais.periculosidade) registro.dias_periculosidade += 1
        if (adicionais.insalubridade) registro.dias_insalubridade += 1
        if (adicionais.intrajornada && diaIntrajornada(contrato, data, datasFeriados)) registro.dias_intrajornada += 1
      } else if (status === 'folga' || status === 'folga_substituicao') {
        registro.folgas += 1
      } else if (status === 'falta') {
        registro.faltas += 1
      } else if (status === 'ferias') {
        registro.ferias += 1
      } else if (status === 'afastado') {
        registro.afastados += 1
      }
    })
  })

  const coberturasVistas = new Set<string>()
  const adicionaisCoberturaPorChave = new Map<string, Set<AdicionalTipo>>()
  vinculos.forEach(vinculo => {
    const contrato = mapContrato.get(vinculo.contrato_id)
    const adicionais = adicionaisDe(vinculo)
    const dept = nomeDept(contrato)

    diasDoPeriodo.forEach(data => {
      const salvo = calendarioPorChave.get(chaveDia(vinculo.id, data))
      if (!salvo) return
      const dentro = dentroDoVinculo(data, vinculo)
      const status = statusEfetivo(vinculo, normalizarStatus(salvo.status), data)
      const substitutoId = salvo.substituto_colaborador_id ?? null
      const chaveCobertura = `${vinculo.colaborador_id}|${vinculo.contrato_id}|${data}|${status}|${substitutoId ?? ''}|${salvo.substituto_sem_adicional === true}`
      if (coberturasVistas.has(chaveCobertura)) return
      coberturasVistas.add(chaveCobertura)

      if (!dentro && (status === 'ferias' || status === 'afastado' || status === 'folga_substituicao')) {
        const lista = diasTransferiveisPorVinculo.get(vinculo.id) ?? []
        lista.push({ data, substitutoId, dentro: false })
        diasTransferiveisPorVinculo.set(vinculo.id, lista)
      }

      const temSubstituto = substituicaoGeraAdicional(salvo) &&
        (status === 'falta' || status === 'ferias' || status === 'afastado' || status === 'folga_substituicao')
      if (!temSubstituto) return

      const chaveSubst = `${substitutoId}|${vinculo.contrato_id}`
      const tiposCobertura = adicionaisCoberturaPorChave.get(chaveSubst) ?? new Set<AdicionalTipo>()
      TODOS_ADICIONAIS.forEach(tipo => { if (adicionais[tipo]) tiposCobertura.add(tipo) })
      adicionaisCoberturaPorChave.set(chaveSubst, tiposCobertura)
      let registroSubst = contagem.get(chaveSubst)
      if (!registroSubst) {
        registroSubst = registroVazio({
          colaborador_id: substitutoId!,
          colaborador_nome: nomeColaborador(substitutoId!) || salvo.substituto_colaborador_nome || '—',
          contrato_id: vinculo.contrato_id,
          contrato_nome: contrato?.nome || vinculo.contrato_nome || '—',
          departamento: dept,
        })
        contagem.set(chaveSubst, registroSubst)
        if (!chavesVinculos.has(chaveSubst)) chavesSubstitutoPuro.add(chaveSubst)
      }

      registroSubst.dias_trabalhados += 1
      if (adicionais.noturno) registroSubst.dias_noturno += 1
      if (adicionais.intrajornada && diaIntrajornada(contrato, data, datasFeriados)) registroSubst.dias_intrajornada += 1
      if (status === 'falta') cobertosFaltaPorChave.set(chaveSubst, (cobertosFaltaPorChave.get(chaveSubst) ?? 0) + 1)
    })
  })

  const resultado = Array.from(contagem.values())
  resultado.forEach(registro => {
    const contrato = mapContrato.get(registro.contrato_id)
    if (!contrato) return
    const chave = `${registro.colaborador_id}|${registro.contrato_id}`
    const regime = contrato.regime_trabalho

    if (chavesSubstitutoPuro.has(chave)) {
      const feriasAfast: Record<TipoAdicionalBase, number> = { insalubridade: 0, periculosidade: 0 }
      diasTransferiveisPorVinculo.forEach((lista, vinculoId) => {
        const vinc = vinculoPorId.get(vinculoId)
        if (!vinc || vinc.contrato_id !== registro.contrato_id) return
        const adicionais = adicionaisDe(vinc)
        TIPOS_BASE.forEach(tipo => {
          if (!adicionais[tipo]) return
          feriasAfast[tipo] += contarDiasTransferidos(regime, vinc.data_inicio, lista.map(d => ({
            data: d.data,
            comSubstituto: d.substitutoId === registro.colaborador_id,
          })))
        })
      })
      const faltasCobertas = cobertosFaltaPorChave.get(chave) ?? 0
      registro.dias_insalubridade = insalubridadeSubstituto(feriasAfast.insalubridade, faltasCobertas)
      registro.dias_periculosidade = periculosidadeSubstituto(feriasAfast.periculosidade)
      return
    }

    const vincs = vinculos.filter(v => `${v.colaborador_id}|${v.contrato_id}` === chave)
    TIPOS_BASE.forEach(tipo => {
      let transferidos = 0
      vincs.forEach(vinc => {
        if (!adicionaisDe(vinc)[tipo]) return
        const lista = (diasTransferiveisPorVinculo.get(vinc.id) ?? []).filter(d => d.dentro)
        transferidos += contarDiasTransferidos(regime, vinc.data_inicio, lista.map(d => ({
          data: d.data,
          comSubstituto: !!d.substitutoId,
        })))
      })
      const base = diasBaseAdicionalDaUniao(diasBasePorTipo.get(tipo)!.get(chave) ?? [], inicio, fim)
      const faltas = faltasPorTipo.get(tipo)!.get(chave) ?? 0
      const valor = adicionalTitular30(faltas, transferidos, base)
      if (tipo === 'insalubridade') registro.dias_insalubridade = valor
      else registro.dias_periculosidade = valor
    })
  })

  resultado.forEach(registro => {
    const chave = `${registro.colaborador_id}|${registro.contrato_id}`
    const vincs = vinculos.filter(v => `${v.colaborador_id}|${v.contrato_id}` === chave)
    const tipos = new Set<AdicionalTipo>()
    vincs.forEach(v => TODOS_ADICIONAIS.forEach(tipo => { if (adicionaisDe(v)[tipo]) tipos.add(tipo) }))
    adicionaisCoberturaPorChave.get(chave)?.forEach(tipo => tipos.add(tipo))
    registro.adicionais = TODOS_ADICIONAIS.filter(tipo => tipos.has(tipo))
  })

  return resultado
}
