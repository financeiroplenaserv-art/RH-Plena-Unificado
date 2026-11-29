import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { VtColaboradoresTab } from './VtColaboradoresTab'
import type { VtColaborador } from '@/hooks/useVt'

const PESSOA: VtColaborador = {
  id: 'p1',
  nome_completo: 'WILLIAN RIBEIRO',
  departamento: 'CBO',
  departamento_id: null,
  cidade: 'Niterói',
  endereco: null,
  cep: null,
  vt_optante: true,
  vt_tipo_cartao: 'bui',
  vt_bu_ativado: false,
  vt_bu_situacao: 'Suspenso Setrans',
  vt_bu_consultado_em: '2026-10-28',
  cargo: null,
}

describe('VtColaboradoresTab — BU na Riocard somente leitura', () => {
  it('mostra a situação do BU e a data da consulta, sem seletor de tipo de bilhete', () => {
    render(
      <VtColaboradoresTab
        colaboradores={[PESSOA, { ...PESSOA, id: 'p2', nome_completo: 'OUTRA PESSOA', vt_bu_situacao: null, vt_bu_ativado: null }]}
        departamentos={[]}
        trajetos={[]}
        loading={false}
        podeGerenciar
        salvarVtColaborador={vi.fn()}
        ehFerista={() => false}
      />,
    )

    expect(screen.getByText('Suspenso Setrans')).toBeInTheDocument()
    expect(screen.getByText(/consulta de 28\/10\/2026/)).toBeInTheDocument()
    expect(screen.getByText('não consultado')).toBeInTheDocument()
    expect(screen.queryByText('Tipo de bilhete')).not.toBeInTheDocument()
    expect(screen.queryByText('Escolha o bilhete')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Usa VT — WILLIAN RIBEIRO')).toBeEnabled()
  })
})

describe('VtColaboradoresTab — atalhos da Riocard', () => {
  const montar = (podeVerCpf: boolean) =>
    render(
      <VtColaboradoresTab
        colaboradores={[{ ...PESSOA, cpf: '123.456.789-09' }]}
        departamentos={[]}
        trajetos={[]}
        loading={false}
        podeGerenciar
        podeVerCpf={podeVerCpf}
        salvarVtColaborador={vi.fn()}
        ehFerista={() => false}
      />,
    )

  it('mostra consultar e copiar CPF só para quem vê o CPF completo', () => {
    const { unmount } = montar(true)
    expect(screen.getByRole('link', { name: /Consultar na Riocard/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Copiar CPF/ })).toBeInTheDocument()
    unmount()
    montar(false)
    expect(screen.queryByRole('link', { name: /Consultar na Riocard/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Copiar CPF/ })).not.toBeInTheDocument()
  })
})

describe('VtColaboradoresTab — exceção "pagar tarifa cheia"', () => {
  it('marcar exige motivo e grava com o motivo informado', async () => {
    const salvarExcecao = vi.fn().mockResolvedValue(true)
    render(
      <VtColaboradoresTab
        colaboradores={[PESSOA]}
        departamentos={[]}
        trajetos={[]}
        loading={false}
        podeGerenciar
        salvarVtColaborador={vi.fn()}
        salvarExcecaoTarifaCheia={salvarExcecao}
        ehFerista={() => false}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Exceção: pagar tarifa cheia' }))
    const registrar = await screen.findByRole('button', { name: 'Registrar exceção' })
    expect(registrar).toBeDisabled()
    fireEvent.change(screen.getByLabelText('Motivo (obrigatório)'), { target: { value: '  decisão da diretoria  ' } })
    expect(registrar).toBeEnabled()
    fireEvent.click(registrar)
    await waitFor(() => expect(salvarExcecao).toHaveBeenCalledWith('p1', { tarifaCheia: true, motivo: 'decisão da diretoria' }))
  })

  it('mostra o selo com o motivo e pede confirmação para remover', async () => {
    const salvarExcecao = vi.fn().mockResolvedValue(true)
    render(
      <VtColaboradoresTab
        colaboradores={[{ ...PESSOA, vt_tarifa_cheia: true, vt_tarifa_cheia_motivo: 'trajeto sem integração possível' }]}
        departamentos={[]}
        trajetos={[]}
        loading={false}
        podeGerenciar
        salvarVtColaborador={vi.fn()}
        salvarExcecaoTarifaCheia={salvarExcecao}
        ehFerista={() => false}
      />,
    )
    expect(screen.getByText('Tarifa cheia (exceção)').closest('[title]')).toHaveAttribute('title', 'Motivo: trajeto sem integração possível')
    fireEvent.click(screen.getByRole('button', { name: 'Remover exceção' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Sim, remover' }))
    await waitFor(() => expect(salvarExcecao).toHaveBeenCalledWith('p1', { tarifaCheia: false, motivo: null }))
  })

  it('sem permissão de gerenciar não oferece a ação', () => {
    render(
      <VtColaboradoresTab
        colaboradores={[PESSOA]}
        departamentos={[]}
        trajetos={[]}
        loading={false}
        podeGerenciar={false}
        salvarVtColaborador={vi.fn()}
        salvarExcecaoTarifaCheia={vi.fn()}
        ehFerista={() => false}
      />,
    )
    expect(screen.queryByRole('button', { name: 'Exceção: pagar tarifa cheia' })).not.toBeInTheDocument()
    expect(screen.getByText('Presumida')).toBeInTheDocument()
  })
})

describe('VtColaboradoresTab — conferência dos 6% no Alterdata', () => {
  const pessoas: VtColaborador[] = [
    { ...PESSOA, id: 'a', nome_completo: 'ANA', vt_seis_conferido: null },
    { ...PESSOA, id: 'b', nome_completo: 'BRUNO', vt_seis_conferido: true, vt_seis_conferido_em: '2026-11-29T15:00:00Z' },
    { ...PESSOA, id: 'c', nome_completo: 'CARLA', vt_seis_conferido: false, vt_seis_conferido_em: '2026-11-29T15:00:00Z' },
  ]
  const montar = (extra: Partial<React.ComponentProps<typeof VtColaboradoresTab>> = {}, lista = pessoas) =>
    render(
      <VtColaboradoresTab
        colaboradores={lista}
        departamentos={[]}
        trajetos={[]}
        loading={false}
        podeGerenciar
        salvarVtColaborador={vi.fn()}
        ehFerista={() => false}
        registrarConferenciaSeis={vi.fn(async () => ({ ok: true, gravadas: 1 }))}
        {...extra}
      />,
    )

  it('mostra o selo discreto de cada situação', () => {
    montar()
    expect(screen.getByText('6%: não conferido')).toBeInTheDocument()
    expect(screen.getByText('6%: conferido 29/11 (sim)')).toBeInTheDocument()
    expect(screen.getByText('6%: conferido 29/11 (não)')).toBeInTheDocument()
  })

  it('registra a conferência de uma pessoa: "Tem 6%" e "Não tem 6%"', async () => {
    const registrar = vi.fn(async () => ({ ok: true, gravadas: 1 }))
    montar({ registrarConferenciaSeis: registrar })
    fireEvent.click(screen.getByLabelText('Conferir 6% no Alterdata — ANA'))
    fireEvent.click(await screen.findByRole('button', { name: 'Não tem 6%' }))
    await waitFor(() => expect(registrar).toHaveBeenCalledWith(['a'], false))
  })

  it('seleção múltipla confere várias pessoas de uma vez', async () => {
    const registrar = vi.fn(async () => ({ ok: true, gravadas: 2 }))
    montar({ registrarConferenciaSeis: registrar })
    fireEvent.click(screen.getByLabelText('Selecionar ANA'))
    fireEvent.click(screen.getByLabelText('Selecionar BRUNO'))
    fireEvent.click(screen.getByRole('button', { name: 'Conferir 6% das selecionadas' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Tem 6%' }))
    await waitFor(() => expect(registrar).toHaveBeenCalledWith(['a', 'b'], true))
  })

  it('quem só visualiza vê o selo mas não as ações', () => {
    montar({ registrarConferenciaSeis: undefined })
    expect(screen.getByText('6%: não conferido')).toBeInTheDocument()
    expect(screen.queryByLabelText('Conferir 6% no Alterdata — ANA')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Selecionar ANA')).not.toBeInTheDocument()
  })

  it('abre já filtrado por "Sem conferência dos 6%" quando vem do aviso da Carga', () => {
    montar({ filtroConferenciaInicial: 'sem_conferencia' })
    expect(screen.getByText('ANA')).toBeInTheDocument()
    expect(screen.queryByText('BRUNO')).not.toBeInTheDocument()
  })

  it('sem a migration (coluna ausente) a coluna e as ações somem', () => {
    montar({}, [{ ...PESSOA, id: 'a', nome_completo: 'ANA' }])
    expect(screen.queryByText(/6%:/)).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Conferir 6% no Alterdata — ANA')).not.toBeInTheDocument()
  })
})
