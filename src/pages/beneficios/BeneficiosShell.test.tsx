import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { BeneficiosShell } from './BeneficiosShell'

describe('BeneficiosShell', () => {
  it('mantém VR e Lifecard nos endereços originais e dá rota própria às demais rotinas', () => {
    render(
      <MemoryRouter>
        <BeneficiosShell><p>Conteúdo</p></BeneficiosShell>
      </MemoryRouter>
    )

    expect(screen.getByRole('link', { name: 'Projetos VR' })).toHaveAttribute('href', '/vr/projetos')
    expect(screen.getByRole('link', { name: 'Lifecard' })).toHaveAttribute('href', '/vr/lifecard')
    expect(screen.getByRole('link', { name: 'OdontoPrev' })).toHaveAttribute('href', '/beneficios/odontoprev')
    expect(screen.getByRole('link', { name: 'Comunicado de pagamento' })).toHaveAttribute('href', '/beneficios/comunicado-pagamento')
    expect(screen.queryByRole('link', { name: /Vale-Transporte|Colaboradores/ })).toBeNull()
  })
})
