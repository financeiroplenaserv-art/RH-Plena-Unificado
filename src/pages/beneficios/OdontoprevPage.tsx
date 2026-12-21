import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, CalendarDays, Download, FileText, Upload, Users } from 'lucide-react'
import { toast } from 'sonner'
import { PageHeader } from '@/components/corh/PageHeader'
import { StatusBadge } from '@/components/corh/StatusBadge'
import { EmptyState } from '@/components/corh/EmptyState'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ModuleButton, ModuleCard } from '@/components/layout/ModuleShell'
import { useColaboradores } from '@/hooks/useColaboradores'
import { useEmpresas } from '@/hooks/useEmpresas'
import { formatarCPF, hojeBrasil, mascaraMoeda } from '@/lib/utils'
import { extrairPaginasPosicionais } from '@/lib/pdfPosicional'
import {
  conciliarLinhasOdontoprev,
  gerarTxtOdontoprev,
  parseRelatorioOdontoprev,
  referenciasAlterdataOdontoprev,
  type ErroOdontoprev,
  type LinhaOdontoprev,
} from '@/lib/beneficios/odontoprev'
import { BeneficiosShell } from './BeneficiosShell'

function baixarTxt(conteudo: string, nomeArquivo: string) {
  const blob = new Blob([conteudo], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = nomeArquivo
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

export function OdontoprevPage() {
  const { colaboradores, listarResumido, loading: loadingColaboradores } = useColaboradores()
  const { empresas, listar: listarEmpresas, loading: loadingEmpresas } = useEmpresas()
  const inputArquivoRef = useRef<HTMLInputElement>(null)
  const [processando, setProcessando] = useState(false)
  const [nomeArquivo, setNomeArquivo] = useState('')
  const [linhas, setLinhas] = useState<LinhaOdontoprev[]>([])
  const [erros, setErros] = useState<ErroOdontoprev[]>([])
  const [competencia, setCompetencia] = useState(hojeBrasil().slice(0, 7))
  const [totalGeralCentavos, setTotalGeralCentavos] = useState<number | null>(null)

  useEffect(() => {
    listarResumido()
    listarEmpresas()
  }, [listarResumido, listarEmpresas])

  const conferidas = useMemo(
    () => conciliarLinhasOdontoprev(linhas, colaboradores, empresas),
    [linhas, colaboradores, empresas]
  )
  const prontas = conferidas.filter(linha => !linha.pendencia)
  const pendencias = conferidas.filter(linha => linha.pendencia).length + erros.length
  const totalPronto = prontas.reduce((total, linha) => total + linha.valorCentavos, 0)
  const totalArquivo = conferidas.reduce((total, linha) => total + linha.valorCentavos, 0)
  const totalVidas = conferidas.reduce((total, linha) => total + linha.quantidadeVidas, 0)
  const totalConferido = totalGeralCentavos ?? totalArquivo
  const divergeDoTotalGeral = totalGeralCentavos !== null && totalGeralCentavos !== totalArquivo
  const referencias = competencia ? referenciasAlterdataOdontoprev(competencia) : { ref1: '——', ref2: '——' }

  const importarArquivo = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const arquivo = event.target.files?.[0]
    if (!arquivo) return
    setProcessando(true)
    try {
      const resultado = parseRelatorioOdontoprev(await extrairPaginasPosicionais(arquivo))
      if (resultado.linhas.length === 0) {
        throw new Error(resultado.erros[0]?.motivo ?? 'Nenhum titular válido encontrado no relatório OdontoPrev')
      }
      setNomeArquivo(arquivo.name)
      setLinhas(resultado.linhas)
      setErros(resultado.erros)
      setCompetencia(resultado.competencia ?? competencia)
      setTotalGeralCentavos(resultado.totalGeralCentavos)
      toast.success(`${resultado.linhas.length} titulares lidos do relatório`)
      if (resultado.erros.length > 0) toast.warning(`${resultado.erros.length} chapas precisam de revisão`)
    } catch (error) {
      setNomeArquivo('')
      setLinhas([])
      setErros([])
      setTotalGeralCentavos(null)
      toast.error(error instanceof Error ? error.message : 'Erro ao ler o relatório OdontoPrev')
    } finally {
      setProcessando(false)
      event.target.value = ''
    }
  }

  const exportar = () => {
    try {
      const resultado = gerarTxtOdontoprev(conferidas, competencia)
      if (resultado.gerados === 0) {
        toast.error('Nenhum colaborador está pronto para exportação')
        return
      }
      baixarTxt(resultado.conteudo, `odontoprev_767_${competencia}.txt`)
      if (resultado.pulados.length > 0) {
        toast.warning(`TXT gerado com ${resultado.gerados} registros; ${resultado.pulados.length} ficaram de fora por pendência`)
      } else {
        toast.success(`TXT gerado com ${resultado.gerados} registros`)
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao gerar o TXT')
    }
  }

  return (
    <BeneficiosShell>
      <PageHeader
        backTo="/vr/projetos"
        title="OdontoPrev"
        description="Importe a relação mensal de associados e gere o desconto para a Alterdata com o evento 767"
      >
        <ModuleButton variant="outline" onClick={() => inputArquivoRef.current?.click()} disabled={processando}>
          <Upload className="w-4 h-4" />
          {processando ? 'Lendo PDF...' : 'Selecionar relatório'}
        </ModuleButton>
        <ModuleButton onClick={exportar} disabled={prontas.length === 0 || loadingColaboradores || loadingEmpresas}>
          <Download className="w-4 h-4" />
          Baixar TXT ({prontas.length})
        </ModuleButton>
      </PageHeader>

      <input
        ref={inputArquivoRef}
        type="file"
        accept=".pdf,application/pdf"
        className="hidden"
        onChange={importarArquivo}
      />

      {!nomeArquivo ? (
        <ModuleCard>
          <EmptyState
            icon={<FileText className="w-6 h-6" />}
            title="Nenhum relatório importado"
            description="Selecione a relação de associados da OdontoPrev em PDF para conferir os descontos do mês."
            action={{ label: 'Selecionar arquivo', onClick: () => inputArquivoRef.current?.click() }}
          />
        </ModuleCard>
      ) : (
        <>
          <ModuleCard title="Relatório importado" icon={<FileText className="w-4 h-4" />}>
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-900" title={nomeArquivo}>{nomeArquivo}</p>
                <p className="mt-1 text-xs text-slate-500">
                  {conferidas.length} titulares · {totalVidas} vidas · uma linha por titular, incluindo os dependentes no valor.
                </p>
              </div>
              <div className="w-full lg:w-56">
                <Label htmlFor="competencia-odontoprev">Competência no TXT</Label>
                <div className="relative mt-1">
                  <CalendarDays className="pointer-events-none absolute left-3 top-1/2 w-4 h-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    id="competencia-odontoprev"
                    type="month"
                    value={competencia}
                    onChange={event => setCompetencia(event.target.value)}
                    className="pl-9"
                  />
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Referências: {referencias.ref1} a {referencias.ref2} (DDMMAA)
                </p>
              </div>
            </div>
          </ModuleCard>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <ModuleCard contentClassName="p-4">
              <div className="flex items-center gap-2 text-xs text-slate-500"><Users className="w-4 h-4" />Titulares</div>
              <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{conferidas.length}</p>
            </ModuleCard>
            <ModuleCard contentClassName="p-4">
              <div className="text-xs text-slate-500">Prontos para o TXT</div>
              <p className="mt-1 text-xl font-semibold tabular-nums text-emerald-700">{prontas.length}</p>
            </ModuleCard>
            <ModuleCard contentClassName="p-4">
              <div className="text-xs text-slate-500">Pendências</div>
              <p className={`mt-1 text-xl font-semibold tabular-nums ${pendencias > 0 ? 'text-amber-700' : 'text-slate-900'}`}>{pendencias}</p>
            </ModuleCard>
            <ModuleCard contentClassName="p-4">
              <div className="text-xs text-slate-500">Total pronto / relatório</div>
              <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">{mascaraMoeda(totalPronto / 100)}</p>
              <p className="text-[11px] text-slate-500">de {mascaraMoeda(totalConferido / 100)}</p>
            </ModuleCard>
          </div>

          {divergeDoTotalGeral && (
            <ModuleCard title="Divergência no total do PDF" icon={<AlertTriangle className="w-4 h-4 text-amber-600" />}>
              <p className="text-xs text-amber-800">
                A soma das chapas é {mascaraMoeda(totalArquivo / 100)}, mas o total geral impresso é {mascaraMoeda(totalGeralCentavos / 100)}. Revise o relatório antes de importar o TXT na Alterdata.
              </p>
            </ModuleCard>
          )}

          {erros.length > 0 && (
            <ModuleCard title={`Chapas não importadas (${erros.length})`} icon={<AlertTriangle className="w-4 h-4 text-amber-600" />}>
              <div className="space-y-1 text-xs text-amber-800">
                {erros.map((erro, indice) => (
                  <p key={`${erro.pagina}-${erro.chapa}-${indice}`}>
                    Página {erro.pagina} · chapa {erro.chapa} — {erro.nome}: {erro.motivo}
                  </p>
                ))}
              </div>
            </ModuleCard>
          )}

          <ModuleCard
            title="Conferência dos colaboradores"
            description="O casamento usa CPF exato quando a chapa tem 11 dígitos; nos demais casos, nome completo exato. Somente registros sem pendência entram no TXT."
          >
            <div className="overflow-x-auto">
              <Table className="min-w-[1000px]">
                <TableHeader>
                  <TableRow>
                    <TableHead>Colaborador</TableHead>
                    <TableHead>Chapa</TableHead>
                    <TableHead>Vidas</TableHead>
                    <TableHead>Matrícula CORH</TableHead>
                    <TableHead>Empresa</TableHead>
                    <TableHead className="text-right">Desconto</TableHead>
                    <TableHead>Situação</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {conferidas.map(linha => (
                    <TableRow key={`${linha.pagina}-${linha.chapa}`} className="hover:bg-accent/40">
                      <TableCell>
                        <div className="font-medium text-slate-900">{linha.nomeCorh ?? linha.nome}</div>
                        {linha.nomeCorh && linha.nomeCorh !== linha.nome && (
                          <div className="text-[11px] text-slate-500">No PDF: {linha.nome}</div>
                        )}
                      </TableCell>
                      <TableCell className="tabular-nums">{linha.cpf ? formatarCPF(linha.cpf) : linha.chapa}</TableCell>
                      <TableCell className="tabular-nums">
                        {linha.quantidadeVidas}
                        <div className="text-[11px] text-slate-500">{linha.quantidadeVidas - 1} dependente(s)</div>
                      </TableCell>
                      <TableCell className="tabular-nums">{linha.matricula ?? '—'}</TableCell>
                      <TableCell>
                        {linha.empresaNome ?? '—'}
                        {linha.empresaCodigo && <span className="ml-1 text-[11px] text-slate-500">({linha.empresaCodigo})</span>}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{mascaraMoeda(linha.valorCentavos / 100)}</TableCell>
                      <TableCell>
                        {linha.pendencia ? (
                          <div className="max-w-xs">
                            <StatusBadge variant="warning">Pendente</StatusBadge>
                            <p className="mt-1 text-[11px] text-amber-700">{linha.pendencia}</p>
                          </div>
                        ) : (
                          <div>
                            <StatusBadge variant="success">Pronto</StatusBadge>
                            <p className="mt-1 text-[11px] text-slate-500">Casado por {linha.identificacao === 'cpf' ? 'CPF' : 'nome'}</p>
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </ModuleCard>
        </>
      )}
    </BeneficiosShell>
  )
}
