import { beforeAll, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { VtColaboradoresTab } from './VtColaboradoresTab'
import type { VtColaborador } from '@/hooks/useVt'
import type { VtTrajeto } from '@/types/vt'

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn()
})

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

function montar(extra: Partial<React.ComponentProps<typeof VtColaboradoresTab>> = {}, lista = [PESSOA]) {
  return render(
    <VtColaboradoresTab
      colaboradores={lista}
      departamentos={[]}
      trajetos={[]}
      loading={false}
      podeGerenciar
      salvarVtColaborador={vi.fn()}
      ehFerista={() => false}
      {...extra}
    />,
  )
}

describe('VtColaboradoresTab', () => {
  it('mantém somente as colunas necessárias para a operação de optantes', () => {
    montar({}, [{ ...PESSOA, vt_seis_conferido: null, vt_tarifa_cheia: true }])

    const colunas = within(screen.getByRole('table')).getAllByRole('columnheader').map(c => c.textContent)
    expect(colunas).toEqual(['Nome', 'Posto', 'Cidade', 'Usa VT', 'BU na Riocard'])
    expect(screen.queryByText('6% no Alterdata')).not.toBeInTheDocument()
    expect(screen.queryByText(/6%:/)).not.toBeInTheDocument()
    expect(screen.queryByText('Integração')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Selecionar WILLIAN RIBEIRO')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Exceção: pagar tarifa cheia' })).not.toBeInTheDocument()
    expect(screen.getByText('Tarifa cheia (exceção)')).toBeInTheDocument()
  })

  it('abre focada nos optantes e exige confirmação para marcar uso de VT', async () => {
    const salvar = vi.fn().mockResolvedValue(true)
    montar({ salvarVtColaborador: salvar }, [
      { ...PESSOA, vt_optante: false },
      { ...PESSOA, id: 'p2', nome_completo: 'PESSOA OPTANTE', vt_optante: true },
    ])

    expect(screen.queryByText('WILLIAN RIBEIRO')).not.toBeInTheDocument()
    expect(screen.getByText('PESSOA OPTANTE')).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('Situação VT'))
    fireEvent.click(await screen.findByRole('option', { name: 'Só não optantes' }))
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }))
    fireEvent.click(screen.getByLabelText('Usa VT — WILLIAN RIBEIRO'))
    expect(salvar).not.toHaveBeenCalled()
    fireEvent.click(await screen.findByRole('button', { name: 'Sim, marcar VT' }))
    await waitFor(() => expect(salvar).toHaveBeenCalledWith('p1', { vt_optante: true, vt_tipo_cartao: 'bui' }))
  })

  it('desmarcar quem tem trajeto exige confirmação', async () => {
    const salvar = vi.fn().mockResolvedValue(true)
    montar({
      salvarVtColaborador: salvar,
      trajetos: [{ id: 't1', colaborador_id: 'p1' } as VtTrajeto],
    })

    fireEvent.click(screen.getByLabelText('Usa VT — WILLIAN RIBEIRO'))
    expect(salvar).not.toHaveBeenCalled()
    fireEvent.click(await screen.findByRole('button', { name: 'Sim, desmarcar VT' }))
    await waitFor(() => expect(salvar).toHaveBeenCalledWith('p1', { vt_optante: false, vt_tipo_cartao: 'bui' }))
  })

  it('mostra a situação do BU e a data da consulta', () => {
    montar({}, [
      PESSOA,
      { ...PESSOA, id: 'p2', nome_completo: 'OUTRA PESSOA', vt_bu_situacao: null, vt_bu_ativado: null },
    ])

    expect(screen.getByText('Suspenso Setrans')).toBeInTheDocument()
    expect(screen.getByText(/consulta de 28\/10\/2026/)).toBeInTheDocument()
    expect(screen.getByText('não consultado')).toBeInTheDocument()
  })

  it('mostra consultar e copiar CPF só para quem vê o CPF completo', () => {
    const { unmount } = montar({ podeVerCpf: true }, [{ ...PESSOA, cpf: '123.456.789-09' }])
    expect(screen.getByRole('link', { name: /Consultar na Riocard/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Copiar CPF/ })).toBeInTheDocument()
    unmount()

    montar({ podeVerCpf: false }, [{ ...PESSOA, cpf: '123.456.789-09' }])
    expect(screen.queryByRole('link', { name: /Consultar na Riocard/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Copiar CPF/ })).not.toBeInTheDocument()
  })
})
