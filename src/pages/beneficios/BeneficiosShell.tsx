import { CreditCard, FileText, Mail } from 'lucide-react'
import { ModuleShell } from '@/components/layout/ModuleShell'
import type { ModuleTab } from '@/components/layout/ModuleShell'

const TABS: ModuleTab[] = [
  { path: '/vr/projetos', label: 'Projetos VR', icon: FileText },
  { path: '/vr/lifecard', label: 'Lifecard', icon: CreditCard },
  { path: '/beneficios/comunicado-pagamento', label: 'Comunicado de pagamento', icon: Mail },
]

interface BeneficiosShellProps {
  children: React.ReactNode
}

export function BeneficiosShell({ children }: BeneficiosShellProps) {
  return <ModuleShell tabs={TABS}>{children}</ModuleShell>
}
