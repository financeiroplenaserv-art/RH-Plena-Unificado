import { parseMoedaParaCentavos, removerAcentos } from '@/lib/utils'
import type { ItemTextoPDF, PaginaPDF } from '@/lib/ocorrencias/importacaoPonto'
import type { Colaborador, Empresa } from '@/types/database'

export interface LinhaOdontoprev {
  pagina: number
  chapa: string
  cpf: string | null
  nome: string
  plano: string
  quantidadeVidas: number
  valorCentavos: number
  identificacao: 'cpf' | 'nome'
}

export interface ErroOdontoprev {
  pagina: number
  chapa: string
  nome: string
  motivo: string
}

export interface ResultadoParseOdontoprev {
  linhas: LinhaOdontoprev[]
  erros: ErroOdontoprev[]
  competencia: string | null
  totalGeralCentavos: number | null
}

export interface LinhaOdontoprevConferida extends LinhaOdontoprev {
  colaboradorId: string | null
  nomeCorh: string | null
  matricula: string | null
  empresaCodigo: string | null
  empresaNome: string | null
  statusCorh: string | null
  pendencia: string | null
}

export type ColaboradorOdontoprev = Pick<
  Colaborador,
  'id' | 'nome_completo' | 'cpf' | 'matricula' | 'empresa_id' | 'status'
>

export type EmpresaOdontoprev = Pick<Empresa, 'id' | 'nome' | 'codigo_alterdata'>

interface RegistroOdontoprev {
  pagina: number
  chapa: string
  nome: string
  plano: string
  competencia: string
  valor: string
}

const ALIASES_NOMES_CONFIRMADOS: Record<string, string> = {
  'BRUNO SANTANA': 'BRUNO SANT ANA',
  'ANAIDE DA SILVA ABEL DO NASCIMENTO': 'ANAIDE DA SILVA ABEL',
  'ROBSON ESPIRITO SANTO DOS SANTOS': 'ROBSON ESPIRITO SANTO DOS SANTOS DA SILVA',
}

const MESES: Record<string, string> = {
  JANEIRO: '01',
  FEVEREIRO: '02',
  MARCO: '03',
  ABRIL: '04',
  MAIO: '05',
  JUNHO: '06',
  JULHO: '07',
  AGOSTO: '08',
  SETEMBRO: '09',
  OUTUBRO: '10',
  NOVEMBRO: '11',
  DEZEMBRO: '12',
}

function texto(valor: unknown): string {
  return String(valor ?? '').trim().replace(/\s+/g, ' ')
}

export function normalizarNomeOdontoprev(valor: unknown): string {
  return removerAcentos(texto(valor)).toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim()
}

function cpfDaChapa(valor: unknown): string | null {
  const digitos = texto(valor).replace(/\D/g, '')
  return digitos.length === 11 ? digitos : null
}

function normalizarCpf(valor: unknown): string | null {
  const digitos = texto(valor).replace(/\D/g, '')
  if (!digitos || digitos.length > 11) return null
  return digitos.padStart(11, '0')
}

function linhasDaPagina(pagina: PaginaPDF): { y: number; itens: ItemTextoPDF[] }[] {
  const linhas: { y: number; itens: ItemTextoPDF[] }[] = []
  const itens = pagina.itens
    .filter(item => texto(item.texto))
    .sort((a, b) => b.y - a.y || a.x - b.x)

  for (const item of itens) {
    const ultima = linhas[linhas.length - 1]
    if (ultima && Math.abs(ultima.y - item.y) <= 0.8) ultima.itens.push(item)
    else linhas.push({ y: item.y, itens: [item] })
  }
  return linhas
}

function campo(itens: ItemTextoPDF[], inicio: number, fim: number): string {
  return texto(
    itens
      .filter(item => item.x >= inicio && item.x < fim)
      .sort((a, b) => a.x - b.x)
      .map(item => item.texto)
      .join(' ')
  )
}

function registrosDaPagina(pagina: PaginaPDF): RegistroOdontoprev[] {
  const registros: RegistroOdontoprev[] = []
  for (const linha of linhasDaPagina(pagina)) {
    const ehAssociado = linha.itens.some(item => item.x < 80 && /^\d{9}$/.test(texto(item.texto)))
    if (!ehAssociado) continue
    registros.push({
      pagina: pagina.numero,
      chapa: campo(linha.itens, 80, 160),
      nome: campo(linha.itens, 160, 350),
      plano: campo(linha.itens, 350, 470),
      competencia: campo(linha.itens, 495, 545),
      valor: campo(linha.itens, 545, Number.POSITIVE_INFINITY),
    })
  }
  return registros
}

function competenciaDoCabecalho(paginas: PaginaPDF[]): string | null {
  for (const pagina of paginas) {
    const conteudo = normalizarNomeOdontoprev(pagina.itens.map(item => item.texto).join(' '))
    const match = conteudo.match(/COMPETENCIA DE ([A-Z]+) DE (\d{4})/)
    const mes = match ? MESES[match[1]] : null
    if (match && mes) return `${match[2]}-${mes}`
  }
  return null
}

function competenciaDoRegistro(valor: string): string | null {
  const match = valor.match(/^(\d{2})\/(\d{4})$/)
  if (!match || Number(match[1]) < 1 || Number(match[1]) > 12) return null
  return `${match[2]}-${match[1]}`
}

function totalGeral(paginas: PaginaPDF[]): number | null {
  for (const pagina of paginas) {
    const conteudo = texto(pagina.itens.map(item => item.texto).join(' '))
    const match = conteudo.match(/Total Geral:\s*([\d.,]+)/i)
    if (match) return parseMoedaParaCentavos(match[1])
  }
  return null
}

export function parseRelatorioOdontoprev(paginas: PaginaPDF[]): ResultadoParseOdontoprev {
  const registros = paginas.flatMap(registrosDaPagina)
  const grupos = new Map<string, RegistroOdontoprev[]>()
  const erros: ErroOdontoprev[] = []

  for (const registro of registros) {
    if (!registro.chapa || !registro.nome) {
      erros.push({
        pagina: registro.pagina,
        chapa: registro.chapa || '—',
        nome: registro.nome || '—',
        motivo: 'Chapa ou nome ausente no relatório',
      })
      continue
    }
    const linhas = grupos.get(registro.chapa) ?? []
    linhas.push(registro)
    grupos.set(registro.chapa, linhas)
  }

  const linhas: LinhaOdontoprev[] = []
  for (const [chapa, associados] of grupos) {
    const titular = associados[0]
    const valores = associados.filter(associado => associado.valor)
    if (valores.length !== 1) {
      erros.push({
        pagina: titular.pagina,
        chapa,
        nome: titular.nome,
        motivo: valores.length === 0 ? 'Valor total da chapa ausente' : 'Mais de um valor informado para a mesma chapa',
      })
      continue
    }
    const valorCentavos = parseMoedaParaCentavos(valores[0].valor)
    if (valorCentavos === null || valorCentavos <= 0) {
      erros.push({ pagina: titular.pagina, chapa, nome: titular.nome, motivo: 'Valor total da chapa inválido' })
      continue
    }
    const cpf = cpfDaChapa(chapa)
    linhas.push({
      pagina: titular.pagina,
      chapa,
      cpf,
      nome: titular.nome,
      plano: titular.plano,
      quantidadeVidas: associados.length,
      valorCentavos,
      identificacao: cpf ? 'cpf' : 'nome',
    })
  }

  return {
    linhas,
    erros,
    competencia: competenciaDoCabecalho(paginas) ?? competenciaDoRegistro(registros[0]?.competencia ?? ''),
    totalGeralCentavos: totalGeral(paginas),
  }
}

function escolherCadastro(candidatos: ColaboradorOdontoprev[]): ColaboradorOdontoprev | undefined {
  if (candidatos.length === 1) return candidatos[0]
  const ativos = candidatos.filter(colaborador => colaborador.status === 'Ativo')
  if (ativos.length === 1) return ativos[0]
  const afastados = candidatos.filter(colaborador => colaborador.status === 'Afastado')
  if (ativos.length === 0 && afastados.length === 1) return afastados[0]
  return undefined
}

export function conciliarLinhasOdontoprev(
  linhas: LinhaOdontoprev[],
  colaboradores: ColaboradorOdontoprev[],
  empresas: EmpresaOdontoprev[]
): LinhaOdontoprevConferida[] {
  const porCpf = new Map<string, ColaboradorOdontoprev[]>()
  const porNome = new Map<string, ColaboradorOdontoprev[]>()
  for (const colaborador of colaboradores) {
    const cpf = normalizarCpf(colaborador.cpf)
    if (cpf) porCpf.set(cpf, [...(porCpf.get(cpf) ?? []), colaborador])
    const nome = normalizarNomeOdontoprev(colaborador.nome_completo)
    if (nome) porNome.set(nome, [...(porNome.get(nome) ?? []), colaborador])
  }
  const empresasPorId = new Map(empresas.map(empresa => [empresa.id, empresa]))

  const resultado = linhas.map(linha => {
    const pendencias: string[] = []
    const nomeNormalizado = normalizarNomeOdontoprev(linha.nome)
    const candidatos = linha.cpf
      ? porCpf.get(linha.cpf) ?? []
      : porNome.get(nomeNormalizado) ?? porNome.get(ALIASES_NOMES_CONFIRMADOS[nomeNormalizado]) ?? []
    const colaborador = escolherCadastro(candidatos)

    if (candidatos.length === 0) {
      pendencias.push(
        linha.cpf
          ? 'CPF não encontrado no cadastro do CORH'
          : 'Nome completo não encontrado no cadastro do CORH'
      )
    } else if (!colaborador) {
      pendencias.push(
        linha.cpf
          ? 'Mais de um cadastro possível para este CPF; revisar no CORH'
          : 'Mais de um cadastro com este nome completo; revisar no CORH'
      )
    }

    const empresa = colaborador?.empresa_id ? empresasPorId.get(colaborador.empresa_id) : undefined
    const empresaCodigo = empresa?.codigo_alterdata ?? null
    const matricula = colaborador?.matricula ?? null
    if (colaborador && !matricula?.trim()) pendencias.push('Colaborador sem matrícula no CORH')
    if (matricula && matricula.replace(/\D/g, '').length > 6) pendencias.push('Matrícula do CORH com mais de 6 dígitos')
    if (colaborador && !empresaCodigo?.trim()) pendencias.push('Empresa sem código Alterdata')

    return {
      ...linha,
      colaboradorId: colaborador?.id ?? null,
      nomeCorh: colaborador?.nome_completo ?? null,
      matricula,
      empresaCodigo,
      empresaNome: empresa?.nome ?? null,
      statusCorh: colaborador?.status ?? null,
      pendencia: pendencias.length > 0 ? pendencias.join('; ') : null,
    }
  })

  const quantidadePorColaborador = new Map<string, number>()
  for (const linha of resultado) {
    if (linha.colaboradorId) {
      quantidadePorColaborador.set(linha.colaboradorId, (quantidadePorColaborador.get(linha.colaboradorId) ?? 0) + 1)
    }
  }
  return resultado.map(linha => {
    if (!linha.colaboradorId || (quantidadePorColaborador.get(linha.colaboradorId) ?? 0) === 1) return linha
    return {
      ...linha,
      pendencia: [linha.pendencia, 'Colaborador aparece mais de uma vez no arquivo'].filter(Boolean).join('; '),
    }
  })
}

export function referenciasAlterdataOdontoprev(competencia: string): { ref1: string; ref2: string } {
  const match = competencia.match(/^(\d{4})-(\d{2})$/)
  if (!match) throw new Error('Informe a competência no formato AAAA-MM')
  const ano = Number(match[1])
  const mes = Number(match[2])
  if (mes < 1 || mes > 12) throw new Error('Competência inválida')
  const mesTexto = String(mes).padStart(2, '0')
  const anoTexto = String(ano).slice(-2)
  const ultimoDia = new Date(ano, mes, 0).getDate()
  return {
    ref1: `01${mesTexto}${anoTexto}`,
    ref2: `${String(ultimoDia).padStart(2, '0')}${mesTexto}${anoTexto}`,
  }
}

export interface ResultadoTxtOdontoprev {
  conteudo: string
  gerados: number
  pulados: { nome: string; motivo: string }[]
}

export function gerarTxtOdontoprev(
  linhas: LinhaOdontoprevConferida[],
  competencia: string
): ResultadoTxtOdontoprev {
  const { ref1, ref2 } = referenciasAlterdataOdontoprev(competencia)
  const saida: string[] = []
  const pulados: { nome: string; motivo: string }[] = []
  let sequencial = 1

  for (const linha of linhas) {
    const nome = linha.nomeCorh ?? linha.nome
    if (linha.pendencia) {
      pulados.push({ nome, motivo: linha.pendencia })
      continue
    }
    const matriculaDigitos = (linha.matricula ?? '').replace(/\D/g, '')
    const empresaDigitos = (linha.empresaCodigo ?? '').replace(/\D/g, '')
    const valorTexto = String(linha.valorCentavos)
    if (!matriculaDigitos || matriculaDigitos.length > 6) {
      pulados.push({ nome, motivo: 'matrícula ausente ou com mais de 6 dígitos' })
      continue
    }
    if (!empresaDigitos || empresaDigitos.length > 5) {
      pulados.push({ nome, motivo: 'empresa sem código Alterdata válido' })
      continue
    }
    if (linha.valorCentavos <= 0 || valorTexto.length > 14) {
      pulados.push({ nome, motivo: 'valor de desconto inválido' })
      continue
    }

    let registro = ''
    registro += String(sequencial).padStart(6, '0')
    registro += empresaDigitos.padStart(5, '0')
    registro += ref1
    registro += ref2
    registro += '00000000000000'
    registro += '767'
    registro += valorTexto.padStart(14, '0')
    registro += matriculaDigitos.padStart(6, '0')
    registro += 'F'

    if (registro.length !== 61) {
      throw new Error(`Linha Alterdata ${sequencial}: ${registro.length} posições, esperado 61`)
    }
    saida.push(registro)
    sequencial++
  }

  return { conteudo: saida.join('\r\n'), gerados: saida.length, pulados }
}
