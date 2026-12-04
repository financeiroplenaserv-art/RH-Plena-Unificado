import { useMemo, useState } from 'react'
import { Download, FileArchive } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { ModuleButton } from '@/components/layout/ModuleShell'
import { formatarCentavos } from '@/lib/vt/bilhetes'
import { filtrarPorBusca, nomePdfComunicados, nomeZipComunicados } from '@/lib/vt/comunicadoVt'
import { parteDoLote } from '@/lib/vt/partesLote'
import { carregarComunicados } from '@/lib/vt/comunicadoVtDados'
import {
  baixarComunicadosPdfUnico,
  baixarComunicadosZip,
  baixarPdfComunicadosBytes,
  baixarZipComunicadosBytes,
  gerarPdfComunicadosEmLote,
  gerarZipComunicados,
} from '@/lib/vt/comunicadoVtPdf'
import { RepositorioAgendaComunicado, hashArquivoAgenda } from '@/lib/vt/repositorioAgendaComunicado'
import type { DiasEscalaVt } from '@/lib/vt/calendarioEscala'
import type { LoteCargaVT } from '@/lib/vt/contratosLoteCarga'

// Seleção de quem recebe o comunicado de VT no .zip (28/11/2026). Todos vêm
// marcados; quem ficou FORA do Arquivo Riocard (sem cadastro ativo na Riocard)
// fica para depois — desmarque antes de baixar. O sistema não guarda quem ficou
// fora do TXT, por isso a escolha é manual.

interface Props {
  open: boolean
  onOpenChange: (aberto: boolean) => void
  lote: LoteCargaVT
  nomes: ReadonlyMap<string, string>
  nomePosto: (departamentoId: string) => string
  marcasEmMemoria?: ReadonlyMap<string, DiasEscalaVt> | null
}

export function VtComunicadosDialog({ open, onOpenChange, lote, nomes, nomePosto, marcasEmMemoria }: Props) {
  const pessoas = useMemo(
    () =>
      lote.totaisPorColaborador
        .map((t) => ({ id: t.colaboradorId, nome: nomes.get(t.colaboradorId) ?? t.colaboradorId, valor: t.valorCentavos }))
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    [lote, nomes],
  )
  const repositorio = useMemo(() => new RepositorioAgendaComunicado(), [])
  const [desmarcados, setDesmarcados] = useState<Set<string>>(() => new Set())
  const [busca, setBusca] = useState('')
  const [gerando, setGerando] = useState(false)
  const [mensagem, setMensagem] = useState<{ ok: boolean; texto: string } | null>(null)
  const visiveis = useMemo(() => filtrarPorBusca(pessoas, (p) => p.nome, busca), [pessoas, busca])
  const marcados = pessoas.filter((p) => !desmarcados.has(p.id))

  const alternar = (id: string) =>
    setDesmarcados((atual) => {
      const novo = new Set(atual)
      if (novo.has(id)) novo.delete(id)
      else novo.add(id)
      return novo
    })

  async function baixar(formato: 'pdf' | 'zip') {
    setGerando(true)
    setMensagem(null)
    try {
      const { comunicados, falhas } = await carregarComunicados(lote, marcados.map((p) => p.id), nomePosto, marcasEmMemoria)
      const parte = parteDoLote(lote)
      const arquivo = formato === 'pdf' ? nomePdfComunicados(lote.competencia, parte) : nomeZipComunicados(lote.competencia, parte)
      let detalheRegistro = ''
      if (comunicados.length > 0) {
        const bytes = formato === 'pdf' ? await gerarPdfComunicadosEmLote(comunicados) : await gerarZipComunicados(comunicados)
        try {
          const idsGerados = comunicados.map(c => c.colaborador.id).filter((id): id is string => !!id)
          const hash = await hashArquivoAgenda(bytes)
          await repositorio.registrar(lote, idsGerados, 'comunicado', hash, arquivo)
          if (formato === 'pdf') baixarPdfComunicadosBytes(bytes, arquivo)
          else baixarZipComunicadosBytes(bytes, arquivo)
          detalheRegistro = ' Envio registrado no histórico.'
        } catch (erroRegistro) {
          if (formato === 'pdf') await baixarComunicadosPdfUnico(comunicados, lote.competencia, parte)
          else await baixarComunicadosZip(comunicados, lote.competencia, parte)
          detalheRegistro = ` O arquivo foi gerado, mas o envio NÃO foi registrado: ${erroRegistro instanceof Error ? erroRegistro.message : 'erro desconhecido'}.`
        }
      }
      const fora = falhas.length > 0 ? ` Ficaram de fora ${falhas.length}: ${falhas.map((f) => `${f.nome} (${f.motivo})`).join('; ')}.` : ''
      setMensagem({ ok: falhas.length === 0, texto: `${comunicados.length} comunicado(s) no arquivo ${arquivo}.${detalheRegistro}${fora}` })
    } catch (erro) {
      setMensagem({ ok: false, texto: erro instanceof Error ? erro.message : 'Erro ao gerar os comunicados.' })
    } finally {
      setGerando(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Comunicados aos colaboradores</DialogTitle>
          <DialogDescription>
            Um PDF único com uma página por pessoa (o Youk separa por página pelo CPF impresso), com o valor do lote confirmado. Também dá para baixar um PDF por pessoa num .zip, com o CPF no nome do arquivo. Todos vêm marcados: desmarque quem ficou FORA do Arquivo Riocard por falta de cadastro ativo — essas pessoas recebem depois. Quem tem R$ 0,00 recebe o comunicado explicando o motivo.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Input
              aria-label="Buscar pessoa"
              placeholder="Buscar pelo nome..."
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              className="max-w-xs"
            />
            <ModuleButton size="sm" variant="ghost" onClick={() => setDesmarcados(new Set())}>Marcar todos</ModuleButton>
            <ModuleButton size="sm" variant="ghost" onClick={() => setDesmarcados(new Set(pessoas.map((p) => p.id)))}>Desmarcar todos</ModuleButton>
            <span className="text-[13px] text-muted-foreground" data-testid="contagem-comunicados">
              {marcados.length} de {pessoas.length} marcados
            </span>
          </div>
          <ul className="max-h-[45vh] space-y-1 overflow-y-auto rounded-lg border border-border px-3 py-2 text-[13px]">
            {visiveis.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={!desmarcados.has(p.id)}
                    onChange={() => alternar(p.id)}
                    aria-label={`Incluir ${p.nome}`}
                  />
                  {p.nome}
                </label>
                <span className="tabular-nums text-muted-foreground">{p.valor == null ? '—' : formatarCentavos(p.valor)}</span>
              </li>
            ))}
            {visiveis.length === 0 && <li className="text-muted-foreground">Ninguém com esse nome.</li>}
          </ul>
          {mensagem && (
            <p role={mensagem.ok ? 'status' : 'alert'} className={`text-[13px] ${mensagem.ok ? 'text-emerald-800' : 'text-amber-800'}`}>
              {mensagem.texto}
            </p>
          )}
        </div>
        <DialogFooter>
          <ModuleButton size="sm" variant="outline" onClick={() => onOpenChange(false)}>Fechar</ModuleButton>
          <ModuleButton size="sm" variant="outline" disabled={gerando || marcados.length === 0} onClick={() => void baixar('zip')}>
            <FileArchive className="size-4" />
            {`Baixar .zip (${marcados.length})`}
          </ModuleButton>
          <ModuleButton size="sm" disabled={gerando || marcados.length === 0} onClick={() => void baixar('pdf')}>
            <Download className="size-4" />
            {gerando ? 'Gerando...' : `Baixar PDF único (${marcados.length})`}
          </ModuleButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
