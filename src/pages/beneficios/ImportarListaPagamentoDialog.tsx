import { useRef, useState } from 'react'
import { FileUp } from 'lucide-react'
import * as XLSX from '@e965/xlsx'
import { toast } from 'sonner'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { ModuleButton } from '@/components/layout/ModuleShell'
import { MOTIVOS_PAGAMENTO } from '@/lib/beneficios/comunicadoPagamento'
import { carregarAtivosParaImportar } from '@/lib/beneficios/comunicadoPagamentoDados'
import {
  casarListaComCadastro,
  lerListaPagamento,
  ROTULO_CAUSA,
  type CasadoLista,
  type NaoCasadoLista,
} from '@/lib/beneficios/importarListaPagamento'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Ids das pessoas já presentes na lista atual. */
  idsAtuais: Set<string>
  /** Lança os casados e registra os não casados para adição manual. */
  onLancar: (casados: CasadoLista[], naoCasados: NaoCasadoLista[]) => void
}

const rotuloMotivos = (ids: string[]) =>
  ids.length === 0
    ? 'sem motivo reconhecido'
    : ids.map(id => MOTIVOS_PAGAMENTO.find(m => m.id === id)?.rotulo ?? id).join(', ')

export function ImportarListaPagamentoDialog({ open, onOpenChange, idsAtuais, onLancar }: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [texto, setTexto] = useState('')
  const [lendo, setLendo] = useState(false)
  const [previa, setPrevia] = useState<{ casados: CasadoLista[]; naoCasados: NaoCasadoLista[] } | null>(null)

  const abrirArquivo = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const arquivo = event.target.files?.[0]
    event.target.value = ''
    if (!arquivo) return
    try {
      if (/\.xlsx?$/i.test(arquivo.name)) {
        const wb = XLSX.read(await arquivo.arrayBuffer(), { type: 'array' })
        const linhas = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], {
          header: 1, raw: false, defval: '', blankrows: true,
        }) as unknown[][]
        setTexto(linhas.map(l => l.map(c => String(c ?? '').trim()).filter(Boolean).join(' ')).join('\n'))
      } else {
        setTexto(await arquivo.text())
      }
      setPrevia(null)
    } catch {
      toast.error('Não foi possível ler o arquivo')
    }
  }

  const ler = async () => {
    const itens = lerListaPagamento(texto)
    if (itens.length === 0) {
      toast.error('Nenhum nome encontrado na lista')
      return
    }
    setLendo(true)
    try {
      setPrevia(casarListaComCadastro(itens, await carregarAtivosParaImportar()))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Erro ao ler a lista')
    } finally {
      setLendo(false)
    }
  }

  const lancar = () => {
    if (!previa) return
    onLancar(previa.casados, previa.naoCasados)
    setPrevia(null)
    setTexto('')
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Importar lista</DialogTitle>
          <DialogDescription>
            Cole a lista ou suba um arquivo (.txt, .csv, .xlsx, .xls). Só nomes idênticos aos dos colaboradores ativos são lançados.
          </DialogDescription>
        </DialogHeader>

        <Textarea
          value={texto}
          onChange={e => { setTexto(e.target.value); setPrevia(null) }}
          rows={8}
          placeholder="Cole aqui a lista de nomes..."
          aria-label="Lista para importar"
        />
        <div>
          <input ref={inputRef} type="file" accept=".txt,.csv,.xlsx,.xls" className="hidden" onChange={abrirArquivo} />
          <ModuleButton variant="outline" size="sm" onClick={() => inputRef.current?.click()}>
            <FileUp className="w-4 h-4" />
            Subir arquivo
          </ModuleButton>
        </div>

        {previa && (
          <div className="space-y-3 text-sm">
            <div>
              <p className="font-medium text-slate-900">Serão lançados ({previa.casados.length})</p>
              {previa.casados.length === 0 ? (
                <p className="text-xs text-slate-500">Ninguém foi encontrado.</p>
              ) : (
                <ul className="mt-1 divide-y divide-slate-100 rounded border border-slate-200">
                  {previa.casados.map(c => (
                    <li key={c.id} className="px-3 py-1.5">
                      <span className="font-medium">{c.nome}</span>
                      {idsAtuais.has(c.id) && <span className="ml-2 text-[11px] text-slate-500">já estava na lista</span>}
                      <div className="text-xs text-slate-600">{rotuloMotivos(c.motivos)}</div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {previa.naoCasados.length > 0 && (
              <div>
                <p className="font-medium text-amber-800">Não encontrados / ambíguos ({previa.naoCasados.length})</p>
                <ul className="mt-1 space-y-1 text-xs text-amber-800">
                  {previa.naoCasados.map(n => (
                    <li key={n.nome}>{n.linha} — {ROTULO_CAUSA[n.causa]}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          <ModuleButton variant="outline" onClick={() => onOpenChange(false)}>Cancelar</ModuleButton>
          {!previa ? (
            <ModuleButton onClick={ler} disabled={!texto.trim() || lendo}>
              {lendo ? 'Lendo...' : 'Ler lista'}
            </ModuleButton>
          ) : (
            <ModuleButton onClick={lancar} disabled={previa.casados.length === 0}>
              Lançar {previa.casados.length} pessoas
            </ModuleButton>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
