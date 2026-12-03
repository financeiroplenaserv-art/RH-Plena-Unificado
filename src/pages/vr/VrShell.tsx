import { BeneficiosShell } from '@/pages/beneficios/BeneficiosShell'

interface VrShellProps {
  children: React.ReactNode
}

export function VrShell({ children }: VrShellProps) {
  return <BeneficiosShell>{children}</BeneficiosShell>
}
