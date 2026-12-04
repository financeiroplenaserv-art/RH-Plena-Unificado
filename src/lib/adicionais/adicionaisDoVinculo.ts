import type { AdicionaisConfig, AdicionalTipo, ContratoAdicional } from '@/types/adicionais'
import { gerarDiasDoPeriodo } from './calculoAdicionais'

export function adicionaisEfetivos(
  vinculo: { adicionais?: AdicionalTipo[] | null },
  contrato: Pick<ContratoAdicional, 'adicionais'> | undefined
): AdicionaisConfig {
  if (vinculo.adicionais == null) {
    return {
      insalubridade: contrato?.adicionais.insalubridade === true,
      noturno: contrato?.adicionais.noturno === true,
      periculosidade: contrato?.adicionais.periculosidade === true,
      feriado: contrato?.adicionais.feriado === true,
      intrajornada: contrato?.adicionais.intrajornada === true,
    }
  }
  return {
    insalubridade: vinculo.adicionais.includes('insalubridade'),
    noturno: vinculo.adicionais.includes('noturno'),
    periculosidade: vinculo.adicionais.includes('periculosidade'),
    feriado: vinculo.adicionais.includes('feriado'),
    intrajornada: vinculo.adicionais.includes('intrajornada'),
  }
}

export function temAdicionalNoVinculo(
  vinculo: { adicionais?: AdicionalTipo[] | null },
  contrato: Pick<ContratoAdicional, 'adicionais'> | undefined,
  tipo: AdicionalTipo
): boolean {
  return adicionaisEfetivos(vinculo, contrato)[tipo]
}

export function diasBaseAdicionalDaUniao(datas: Iterable<string>, inicio: string, fim: string): number {
  const uniao = new Set(datas)
  const diasDoPeriodo = gerarDiasDoPeriodo(inicio, fim)
  if (diasDoPeriodo.every(data => uniao.has(data))) return 30
  return Math.min(30, diasDoPeriodo.filter(data => uniao.has(data)).length)
}
