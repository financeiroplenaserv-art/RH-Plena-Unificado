// Refaz o motor do dia para UM itinerário gravado (mesmas pernas, mesma data e mesmo cartão do
// cálculo salvo em `calculoMotor`). Serve só para DESCREVER ou DIVIDIR o valor (integração usada,
// parte Jaé): o R$ que vale é sempre o do lote confirmado.

import type { ItinerarioVT } from '@/lib/vt/contratosTarifarios'
import { calcularDia } from '@/lib/vt/motor/calcularDia'
import { pernaMotorDeItinerario, situacaoBuDoCadastro } from '@/lib/vt/motor/adaptadorItinerario'
import type { ResultadoDiaMotor } from '@/lib/vt/motor/tipos'

export function recalcularDiaDoItinerario(itinerario: ItinerarioVT): ResultadoDiaMotor | null {
  const cm = itinerario.calculoMotor
  if (!cm) return null
  const ida = itinerario.pernas.filter((p) => p.sentido === 'ida').sort((a, b) => a.sequencia - b.sequencia)
  const volta = itinerario.pernas.filter((p) => p.sentido === 'volta').sort((a, b) => a.sequencia - b.sequencia)
  try {
    return calcularDia({
      itinerario: { ida: ida.map((p) => pernaMotorDeItinerario(p).perna), volta: volta.map((p) => pernaMotorDeItinerario(p).perna) },
      cartao: {
        situacaoBu: situacaoBuDoCadastro(cm.cartao.situacaoBu),
        consultadoEm: cm.cartao.consultadoEm,
        bunConfirmadoNoPortal: null,
        politicaIntegracao: cm.cartao.politicaIntegracao ?? 'presumida',
        motivoTarifaCheia: cm.cartao.motivoTarifaCheia ?? null,
      },
      dataServico: cm.dataServico,
      cidadesViagem: cm.cidadesViagem ?? null,
    })
  } catch {
    return null
  }
}
