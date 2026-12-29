/* Janela "Documentos de apresentação" — os três documentos da chegada de um
 * colaborador, a partir dos MESMOS dados (preenchidos uma vez):
 *   1. Carta ao cliente (impressa no elevador ou anexada no e-mail);
 *   2. Guia do colaborador (informações gerais, com assinatura);
 *   3. Aviso à equipe (texto + foto para o WhatsApp).
 * Nada é gravado no cadastro do colaborador. Só os telefones da empresa e o
 * último tutor/inspetor de cada posto ficam em configuracoes (editores).
 */
import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, ClipboardCopy, Download, Eye, Image as ImageIcon, Mail, Phone, Plus, Printer, RotateCcw, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ModuleButton } from '@/components/layout/ModuleShell'
import { encontrarDepartamentoFuzzy, type DepartamentoFuzzy } from '@/lib/departamentos'
import { logoDaEmpresa, type ConfigCracha } from '@/lib/ceu/crachas'
import { carregarConfigCracha, carregarFotoDataUrl } from '@/lib/ceu/crachasDados'
import { dataUrlParaBlob } from '@/lib/ceu/crachasImagem'
import { imprimirDocumentoHtml } from '@/lib/ceu/crachasImpressao'
import { textoHorarioEscala } from '@/lib/ceu/quadro'
import {
  emailApresentacao,
  montarDocumentoInformativo,
  primeiroNomeSobrenome,
  ROTULO_GENERO,
  textoPadraoApresentacao,
  type GeneroTratamento,
} from '@/lib/ceu/informativoApresentacao'
import {
  CONFIG_DOCUMENTOS_PADRAO,
  diaSeguinte,
  enderecoDoPosto,
  lembrarPosto,
  montarDocumentoGuia,
  textoAvisoEquipe,
  type ConfigDocumentosAdmissao,
  type DadosChegada,
} from '@/lib/colaboradores/documentosAdmissao'
import {
  buscarDataUrlPublica,
  carregarConfigDocumentos,
  carregarNomeEmpresa,
  carregarPosto,
  carregarTurnoERegime,
  salvarConfigDocumentos,
} from '@/lib/colaboradores/documentosAdmissaoDados'
import { hojeBrasil } from '@/lib/utils'
import type { FocoFotoQuadro } from '@/types/database'

export interface ColaboradorDocumentos {
  id: string
  nome_completo: string
  cargo: string | null
  cargo_cracha?: string | null
  departamento: string | null
  departamento_id: string | null
  empresa_id: string | null
  foto_path?: string | null
  foto_foco?: FocoFotoQuadro | null
  horario_quadro?: string | null
}

export type AbaDocumentos = 'cliente' | 'guia' | 'equipe'

interface Props {
  aberto: boolean
  onFechar: () => void
  colaborador: ColaboradorDocumentos | null
  /** lista SEM filtro de nome_curto (resolução fuzzy precisa das irmãs) */
  departamentos: DepartamentoFuzzy[]
  /** foto já carregada (Quadro); sem ela, a janela busca pelo foto_path */
  fotoDataUrl?: string | null
  /** valores já editados na tela de origem (Quadro) */
  clienteInicial?: string
  funcaoInicial?: string
  horarioInicial?: string
  abaInicial?: AbaDocumentos
  /** editor: pode salvar os telefones como padrão e lembrar tutor/inspetor */
  podeSalvarPadrao: boolean
}

const NENHUM = '__nenhum__'
const OUTRO_INSPETOR = '__outro_inspetor__'

/** Logo do cabeçalho: logo da empresa na cracha_config; fallback = logo padrão do app. */
async function logoCabecalho(config: ConfigCracha | null, empresaId: string | null): Promise<string> {
  const daEmpresa = config ? logoDaEmpresa(config, empresaId) : null
  return daEmpresa || (await buscarDataUrlPublica('/logo_plena_cab.jpg'))
}

/** Qualquer imagem em data URL → PNG (o único formato que a área de transferência aceita). */
async function dataUrlParaPng(dataUrl: string): Promise<Blob> {
  const img = new Image()
  img.src = dataUrl
  await img.decode()
  const canvas = document.createElement('canvas')
  canvas.width = img.naturalWidth
  canvas.height = img.naturalHeight
  canvas.getContext('2d')?.drawImage(img, 0, 0)
  return await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Falha ao converter a foto'))), 'image/png'),
  )
}

async function copiarTexto(texto: string, okMsg: string) {
  try {
    await navigator.clipboard.writeText(texto)
    toast.success(okMsg)
  } catch {
    toast.error('Não consegui copiar — selecione o texto e use Ctrl+C')
  }
}

export function DocumentosApresentacaoDialog({
  aberto,
  onFechar,
  colaborador,
  departamentos,
  fotoDataUrl,
  clienteInicial,
  funcaoInicial,
  horarioInicial,
  abaInicial = 'cliente',
  podeSalvarPadrao,
}: Props) {
  const [aba, setAba] = useState<AbaDocumentos>(abaInicial)
  const [carregando, setCarregando] = useState(false)
  const [gerando, setGerando] = useState(false)
  const [htmlPrevia, setHtmlPrevia] = useState<string | null>(null)

  const [config, setConfig] = useState<ConfigDocumentosAdmissao>(CONFIG_DOCUMENTOS_PADRAO)
  const [configCracha, setConfigCracha] = useState<ConfigCracha | null>(null)
  const [assets, setAssets] = useState<{ p: string; logo30: string | null } | null>(null)
  const [foto, setFoto] = useState<string | null>(null)
  const [postoId, setPostoId] = useState<string | null>(null)
  const [empresaId, setEmpresaId] = useState<string | null>(null)
  const [empresaNome, setEmpresaNome] = useState('')
  const [editandoContatos, setEditandoContatos] = useState(false)

  // dados comuns aos três documentos
  const [cliente, setCliente] = useState('')
  const [endereco, setEndereco] = useState('')
  const [dataInicio, setDataInicio] = useState('')
  const [horario, setHorario] = useState('')
  const [horarioTreinamento, setHorarioTreinamento] = useState('')
  const [funcao, setFuncao] = useState('')
  const [genero, setGenero] = useState<GeneroTratamento>('neutro')
  const [tutor, setTutor] = useState('')
  const [inspetorNome, setInspetorNome] = useState('')
  const [outroInspetorNome, setOutroInspetorNome] = useState('')
  const [outroInspetorCargo, setOutroInspetorCargo] = useState('Inspetor(a)')
  const [outroInspetorTelefone, setOutroInspetorTelefone] = useState('')
  const [substituindo, setSubstituindo] = useState('')
  const [nomeExibicao, setNomeExibicao] = useState('')
  // textos editáveis: null = acompanha os dados acima
  const [textoCartaManual, setTextoCartaManual] = useState<string | null>(null)
  const [textoAvisoManual, setTextoAvisoManual] = useState<string | null>(null)

  // ---------- carga ao abrir ----------
  useEffect(() => {
    if (!aberto || !colaborador) return
    let ativo = true
    const c = colaborador
    setAba(abaInicial)
    setHtmlPrevia(null)
    setEditandoContatos(false)
    setTextoCartaManual(null)
    setTextoAvisoManual(null)
    setGenero('neutro')
    setSubstituindo('')
    setDataInicio(diaSeguinte(hojeBrasil()))
    setNomeExibicao(primeiroNomeSobrenome(c.nome_completo))
    setFuncao((funcaoInicial ?? c.cargo_cracha ?? c.cargo ?? '').trim())
    setFoto(fotoDataUrl ?? null)
    const dep = encontrarDepartamentoFuzzy(departamentos, c.departamento_id, c.departamento, c.empresa_id)
    setPostoId(dep?.id ?? null)
    setEmpresaId(c.empresa_id ?? dep?.empresa_id ?? null)
    setCliente((clienteInicial ?? dep?.nome_curto ?? dep?.nome ?? '').trim())
    setEndereco('')
    setHorario((horarioInicial ?? c.horario_quadro ?? '').trim())
    setHorarioTreinamento('')
    setTutor('')
    setInspetorNome('')
    setOutroInspetorNome('')
    setOutroInspetorCargo('Inspetor(a)')
    setOutroInspetorTelefone('')

    setCarregando(true)
    void (async () => {
      const [cfg, cfgCracha, posto, turnoRegime, empresa, fotoBuscada, p, logo30] = await Promise.all([
        carregarConfigDocumentos().catch(() => CONFIG_DOCUMENTOS_PADRAO),
        carregarConfigCracha().catch(() => null),
        dep ? carregarPosto(dep.id).catch(() => null) : Promise.resolve(null),
        horarioInicial || c.horario_quadro ? Promise.resolve(null) : carregarTurnoERegime(c.id),
        carregarNomeEmpresa(c.empresa_id ?? dep?.empresa_id ?? null),
        fotoDataUrl === undefined && c.foto_path ? carregarFotoDataUrl(c.foto_path) : Promise.resolve(null),
        assets ? Promise.resolve(assets.p) : buscarDataUrlPublica('/plena_p_fotos.jpg').catch(() => ''),
        assets ? Promise.resolve(assets.logo30) : buscarDataUrlPublica('/logo_plena_30anos_redonda.png').catch(() => null),
      ])
      if (!ativo) return
      setConfig(cfg)
      setConfigCracha(cfgCracha)
      setAssets({ p, logo30 })
      setEmpresaNome(empresa)
      if (fotoBuscada) setFoto(fotoBuscada)
      if (posto) setEndereco(enderecoDoPosto(posto))
      if (turnoRegime) {
        const padrao = textoHorarioEscala({ horario: null, turno: turnoRegime.turno, regime: turnoRegime.regime })
        setHorario(padrao === 'conforme escala' ? '' : padrao)
      }
      const lembranca = dep ? cfg.porPosto[dep.id] : undefined
      if (lembranca) {
        setTutor(lembranca.tutor)
        if (lembranca.inspetor && !cfg.inspetores.some((i) => i.nome === lembranca.inspetor)) {
          setInspetorNome(OUTRO_INSPETOR)
          setOutroInspetorNome(lembranca.inspetor)
        } else {
          setInspetorNome(lembranca.inspetor)
        }
      } else if (cfg.inspetores.length === 1) {
        setInspetorNome(cfg.inspetores[0].nome)
      }
      setCarregando(false)
    })()
    return () => {
      ativo = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recarrega só ao abrir para outro colaborador
  }, [aberto, colaborador?.id])

  const inspetor = useMemo(() => {
    if (inspetorNome === OUTRO_INSPETOR) {
      const nome = outroInspetorNome.trim()
      return nome
        ? { nome, cargo: outroInspetorCargo.trim() || 'Inspetor(a)', telefone: outroInspetorTelefone.trim() }
        : null
    }
    return config.inspetores.find((i) => i.nome === inspetorNome) ?? null
  }, [config.inspetores, inspetorNome, outroInspetorNome, outroInspetorCargo, outroInspetorTelefone])

  const dados: DadosChegada | null = colaborador
    ? {
        nomeCompleto: colaborador.nome_completo,
        funcao,
        genero,
        cliente,
        endereco,
        dataInicio,
        horario,
        horarioTreinamento,
        tutor,
        inspetor,
        substituindo,
      }
    : null

  const textoCartaPadrao = colaborador
    ? textoPadraoApresentacao({ funcao, nomeCompleto: colaborador.nome_completo, cliente, genero })
    : ''
  const textoCarta = textoCartaManual ?? textoCartaPadrao
  const textoAvisoPadrao = dados ? textoAvisoEquipe(dados, hojeBrasil()) : ''
  const textoAviso = textoAvisoManual ?? textoAvisoPadrao

  /** Guarda tutor/inspetor do posto para a próxima admissão (best-effort, editores). */
  const lembrar = async () => {
    if (!podeSalvarPadrao || !postoId) return
    try {
      const atual = await carregarConfigDocumentos()
      const novo = lembrarPosto(atual, postoId, { tutor, inspetor: inspetor?.nome ?? '' })
      if (novo !== atual) await salvarConfigDocumentos(novo)
    } catch (err) {
      console.warn('não consegui lembrar tutor/inspetor do posto', err)
    }
  }

  const salvarContatosComoPadrao = async () => {
    try {
      const atual = await carregarConfigDocumentos()
      await salvarConfigDocumentos({ ...config, porPosto: atual.porPosto })
      toast.success('Telefones salvos — valem para os próximos guias')
      setEditandoContatos(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao salvar os telefones')
    }
  }

  // ---------- montagem dos documentos ----------
  const htmlCarta = async (): Promise<string | null> => {
    if (!colaborador) return null
    if (!assets?.p) {
      toast.warning('As imagens ainda estão carregando — tente de novo em um instante')
      return null
    }
    return montarDocumentoInformativo({
      nomeExibicao: nomeExibicao.trim() || primeiroNomeSobrenome(colaborador.nome_completo),
      funcao: funcao.trim(),
      cliente,
      texto: textoCarta,
      fotoDataUrl: foto,
      foco: colaborador.foto_foco ?? null,
      logoDataUrl: await logoCabecalho(configCracha, empresaId),
      pFotosDataUrl: assets.p,
      logo30DataUrl: assets.logo30,
    })
  }

  const htmlGuia = async (): Promise<string | null> => {
    if (!dados) return null
    return montarDocumentoGuia({
      ...dados,
      empresa: empresaNome || 'Plena Facilities',
      logoDataUrl: await logoCabecalho(configCracha, empresaId),
      config,
    })
  }

  const executar = async (qual: 'cliente' | 'guia', acao: 'previa' | 'imprimir') => {
    setGerando(true)
    try {
      const html = qual === 'cliente' ? await htmlCarta() : await htmlGuia()
      if (!html) return
      if (acao === 'previa') setHtmlPrevia(html)
      else {
        await imprimirDocumentoHtml(html)
        void lembrar()
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Erro ao gerar o documento')
    } finally {
      setGerando(false)
    }
  }

  const copiarEmail = async () => {
    const { assunto, corpo } = emailApresentacao({ texto: textoCarta, nomeExibicao, cliente, genero })
    await copiarTexto(`Assunto: ${assunto}\n\n${corpo}`, 'Texto do e-mail copiado — cole no e-mail e anexe o PDF da carta')
  }

  const copiarAviso = async () => {
    await copiarTexto(textoAviso, 'Aviso copiado — cole no grupo do WhatsApp')
    void lembrar()
  }

  const copiarFoto = async () => {
    if (!foto) return
    try {
      const png = await dataUrlParaPng(foto)
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
      toast.success('Foto copiada — cole no WhatsApp (Ctrl+V) antes do texto')
    } catch {
      toast.error('Este navegador não deixou copiar a imagem — use "Baixar foto"')
    }
  }

  const baixarFoto = () => {
    if (!foto || !colaborador) return
    const url = URL.createObjectURL(dataUrlParaBlob(foto))
    const a = document.createElement('a')
    a.href = url
    a.download = `${primeiroNomeSobrenome(colaborador.nome_completo).replace(/\s+/g, '-').toLowerCase()}.jpg`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  // ---------- edição dos telefones ----------
  const alterarContato = (idx: number, campo: 'titulo' | 'telefones' | 'responsavel', valor: string) =>
    setConfig((c) => ({ ...c, contatos: c.contatos.map((x, i) => (i === idx ? { ...x, [campo]: valor } : x)) }))
  const alterarInspetor = (idx: number, campo: 'nome' | 'cargo' | 'telefone', valor: string) => {
    if (campo === 'nome' && config.inspetores[idx]?.nome === inspetorNome) setInspetorNome(valor)
    setConfig((c) => ({ ...c, inspetores: c.inspetores.map((x, i) => (i === idx ? { ...x, [campo]: valor } : x)) }))
  }

  if (!colaborador) return null

  const rotulo = (texto: string, htmlFor?: string) => (
    <Label htmlFor={htmlFor} className="mb-1 block text-[11px] text-muted-foreground">
      {texto}
    </Label>
  )

  return (
    <Dialog open={aberto} onOpenChange={(a) => !a && onFechar()}>
      <DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Documentos de apresentação — {colaborador.nome_completo}</DialogTitle>
          <DialogDescription>
            Preencha uma vez os dados abaixo: eles alimentam a carta ao cliente, o guia do colaborador e o aviso
            à equipe. Nada é gravado no cadastro.
          </DialogDescription>
        </DialogHeader>

        {htmlPrevia !== null ? (
          <div className="space-y-3">
            <iframe title="Pré-visualização" srcDoc={htmlPrevia} className="h-[68vh] w-full rounded border border-border" />
            <div className="flex justify-end gap-2">
              <ModuleButton variant="outline" onClick={() => setHtmlPrevia(null)}>
                Voltar e editar
              </ModuleButton>
              <ModuleButton
                onClick={() => {
                  void imprimirDocumentoHtml(htmlPrevia).then(() => void lembrar())
                }}
              >
                <Printer className="size-4" /> Imprimir / salvar PDF
              </ModuleButton>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* ---- dados comuns ---- */}
            <fieldset className="rounded-lg border border-border p-3" disabled={carregando}>
              <legend className="px-1 text-[12px] font-semibold">
                Dados da chegada {carregando && <span className="font-normal text-muted-foreground">— carregando…</span>}
              </legend>
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  {rotulo('Cliente / posto')}
                  <Input value={cliente} onChange={(e) => setCliente(e.target.value)} />
                </div>
                <div className="sm:col-span-2">
                  {rotulo('Endereço do posto')}
                  <Input value={endereco} onChange={(e) => setEndereco(e.target.value)} placeholder="Rua, número, bairro, cidade" />
                </div>
                <div>
                  {rotulo('Data de início / apresentação')}
                  <Input type="date" value={dataInicio} onChange={(e) => setDataInicio(e.target.value)} />
                </div>
                <div className="sm:col-span-2">
                  {rotulo('Escala e horário de trabalho')}
                  <Input
                    value={horario}
                    onChange={(e) => setHorario(e.target.value)}
                    placeholder="Ex.: 5×2 — 07h às 16h24 · ou 2ª a 6ª 07h às 16h e sábados 07h às 11h"
                  />
                </div>
                <div>
                  {rotulo('Treinamento em horário diferente (opcional)', 'horario-treinamento')}
                  <Input
                    id="horario-treinamento"
                    value={horarioTreinamento}
                    onChange={(e) => setHorarioTreinamento(e.target.value)}
                    placeholder="Ex.: 05/01, das 08h às 12h"
                  />
                </div>
                <div>
                  {rotulo('Função')}
                  <Input value={funcao} onChange={(e) => setFuncao(e.target.value)} />
                </div>
                <div>
                  {rotulo('Tratamento')}
                  <Select value={genero} onValueChange={(v) => setGenero(v as GeneroTratamento)}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(Object.keys(ROTULO_GENERO) as GeneroTratamento[]).map((g) => (
                        <SelectItem key={g} value={g}>
                          {ROTULO_GENERO[g]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  {rotulo('Substituindo (opcional)', 'substituindo')}
                  <Input id="substituindo" value={substituindo} onChange={(e) => setSubstituindo(e.target.value)} placeholder="Nome de quem sai" />
                </div>
                <div className="sm:col-span-2">
                  {rotulo('Orientador', 'tutor-ambientacao')}
                  <Input
                    id="tutor-ambientacao"
                    value={tutor}
                    onChange={(e) => setTutor(e.target.value)}
                    placeholder="Ex.: Encarregada Lourene Morais"
                  />
                </div>
                <div>
                  {rotulo('Inspetor(a) do posto')}
                  <Select value={inspetorNome || NENHUM} onValueChange={(v) => setInspetorNome(v === NENHUM ? '' : v)}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NENHUM}>Não informar</SelectItem>
                      <SelectItem value={OUTRO_INSPETOR}>Outro inspetor (digitar)</SelectItem>
                      {config.inspetores.map((i) => (
                        <SelectItem key={i.nome} value={i.nome}>
                          {[i.cargo, i.nome].filter(Boolean).join(' ')}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {inspetorNome === OUTRO_INSPETOR && (
                  <>
                    <div>
                      {rotulo('Tratamento do inspetor', 'outro-inspetor-cargo')}
                      <Input
                        id="outro-inspetor-cargo"
                        value={outroInspetorCargo}
                        onChange={(e) => setOutroInspetorCargo(e.target.value)}
                        placeholder="Inspetor ou Inspetora"
                      />
                    </div>
                    <div>
                      {rotulo('Nome do outro inspetor', 'outro-inspetor-nome')}
                      <Input
                        id="outro-inspetor-nome"
                        value={outroInspetorNome}
                        onChange={(e) => setOutroInspetorNome(e.target.value)}
                        placeholder="Nome que aparecerá nos documentos"
                      />
                    </div>
                    <div>
                      {rotulo('Telefone do outro inspetor (opcional)', 'outro-inspetor-telefone')}
                      <Input
                        id="outro-inspetor-telefone"
                        value={outroInspetorTelefone}
                        onChange={(e) => setOutroInspetorTelefone(e.target.value)}
                        placeholder="(21) 99999-9999"
                      />
                    </div>
                  </>
                )}
              </div>
              {postoId && podeSalvarPadrao && (
                <p className="mt-2 text-[11px] text-muted-foreground">
                  Orientador e inspetor ficam guardados para este posto ao imprimir ou copiar — na próxima admissão vêm preenchidos.
                </p>
              )}
            </fieldset>

            <Tabs value={aba} onValueChange={(v) => setAba(v as AbaDocumentos)}>
              <TabsList>
                <TabsTrigger value="cliente">Carta ao cliente</TabsTrigger>
                <TabsTrigger value="guia">Guia do colaborador</TabsTrigger>
                <TabsTrigger value="equipe">Aviso à equipe</TabsTrigger>
              </TabsList>

              {/* ---- 1. carta ao cliente ---- */}
              <TabsContent value="cliente" className="space-y-3 pt-2">
                <p className="text-[12px] text-muted-foreground">
                  Folha A4 para o elevador ou para anexar no e-mail ao cliente (no "Imprimir / salvar PDF", escolha
                  &quot;Salvar como PDF&quot;). **trecho** vira negrito; linha em branco separa parágrafos.
                </p>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    {rotulo('Nome sob a foto')}
                    <Input value={nomeExibicao} onChange={(e) => setNomeExibicao(e.target.value)} />
                  </div>
                </div>
                <div>
                  <div className="flex items-center justify-between">
                    {rotulo('Texto da carta')}
                    {textoCartaManual !== null && (
                      <button
                        type="button"
                        className="flex items-center gap-1 text-[11px] text-primary hover:underline"
                        onClick={() => setTextoCartaManual(null)}
                      >
                        <RotateCcw className="size-3" /> Refazer com os dados acima
                      </button>
                    )}
                  </div>
                  <Textarea rows={7} value={textoCarta} onChange={(e) => setTextoCartaManual(e.target.value)} />
                </div>
                {!foto && !carregando && (
                  <p className="flex items-center gap-1 text-[12px] text-amber-700">
                    <AlertTriangle className="size-3.5" /> Sem foto cadastrada — a carta sai com a moldura vazia.
                  </p>
                )}
                <div className="flex flex-wrap justify-end gap-2">
                  <ModuleButton variant="outline" onClick={() => void copiarEmail()} disabled={gerando}>
                    <Mail className="size-4" /> Copiar texto do e-mail
                  </ModuleButton>
                  <ModuleButton variant="outline" onClick={() => void executar('cliente', 'previa')} disabled={gerando || carregando}>
                    <Eye className="size-4" /> Pré-visualizar
                  </ModuleButton>
                  <ModuleButton onClick={() => void executar('cliente', 'imprimir')} disabled={gerando || carregando}>
                    <Printer className="size-4" /> Imprimir / salvar PDF
                  </ModuleButton>
                </div>
              </TabsContent>

              {/* ---- 2. guia do colaborador ---- */}
              <TabsContent value="guia" className="space-y-3 pt-2">
                <p className="text-[12px] text-muted-foreground">
                  Entregue ao colaborador na admissão: posto, endereço, data, quem acompanha, escala e os telefones da
                  empresa. Tem campo de assinatura.
                </p>
                <div className="rounded-lg border border-border p-3">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-[12px] font-semibold">
                      <Phone className="size-3.5" /> Telefones do guia
                    </span>
                    <button
                      type="button"
                      className="text-[11px] text-primary hover:underline"
                      onClick={() => setEditandoContatos((v) => !v)}
                    >
                      {editandoContatos ? 'Fechar edição' : 'Editar telefones e inspetores'}
                    </button>
                  </div>
                  {!editandoContatos ? (
                    <ul className="mt-2 grid gap-1 text-[12px] sm:grid-cols-2">
                      {config.contatos.map((c, i) => (
                        <li key={i}>
                          <span className="text-muted-foreground">{c.titulo}:</span> {c.telefones}
                          {c.responsavel && ` (${c.responsavel})`}
                        </li>
                      ))}
                      {inspetor && (
                        <li>
                          <span className="text-muted-foreground">{config.tituloInspetoria}:</span>{' '}
                          {[inspetor.telefone, [inspetor.cargo, inspetor.nome].filter(Boolean).join(' ')].filter(Boolean).join(' — ')}
                        </li>
                      )}
                      {config.atendimentoEscritorio && <li className="sm:col-span-2 font-medium">{config.atendimentoEscritorio}</li>}
                    </ul>
                  ) : (
                    <div className="mt-3 space-y-3">
                      {config.contatos.map((c, i) => (
                        <div key={i} className="grid items-end gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
                          <Input value={c.titulo} onChange={(e) => alterarContato(i, 'titulo', e.target.value)} placeholder="Setor" />
                          <Input value={c.telefones} onChange={(e) => alterarContato(i, 'telefones', e.target.value)} placeholder="Telefones" />
                          <Input value={c.responsavel} onChange={(e) => alterarContato(i, 'responsavel', e.target.value)} placeholder="Quem atende (opcional)" />
                          <ModuleButton
                            variant="ghost"
                            size="sm"
                            aria-label="Remover contato"
                            onClick={() => setConfig((x) => ({ ...x, contatos: x.contatos.filter((_, j) => j !== i) }))}
                          >
                            <Trash2 className="size-3.5" />
                          </ModuleButton>
                        </div>
                      ))}
                      <ModuleButton
                        variant="outline"
                        size="sm"
                        onClick={() => setConfig((x) => ({ ...x, contatos: [...x.contatos, { titulo: '', telefones: '', responsavel: '' }] }))}
                      >
                        <Plus className="size-3.5" /> Contato
                      </ModuleButton>
                      <div>
                        {rotulo('Título da linha do inspetor')}
                        <Input value={config.tituloInspetoria} onChange={(e) => setConfig((x) => ({ ...x, tituloInspetoria: e.target.value }))} />
                      </div>
                      <p className="text-[11px] font-semibold">Inspetores</p>
                      {config.inspetores.map((i, idx) => (
                        <div key={idx} className="grid items-end gap-2 sm:grid-cols-[110px_1fr_1fr_auto]">
                          <Input value={i.cargo} onChange={(e) => alterarInspetor(idx, 'cargo', e.target.value)} placeholder="Inspetora" />
                          <Input value={i.nome} onChange={(e) => alterarInspetor(idx, 'nome', e.target.value)} placeholder="Nome" />
                          <Input value={i.telefone} onChange={(e) => alterarInspetor(idx, 'telefone', e.target.value)} placeholder="Telefone" />
                          <ModuleButton
                            variant="ghost"
                            size="sm"
                            aria-label="Remover inspetor"
                            onClick={() => setConfig((x) => ({ ...x, inspetores: x.inspetores.filter((_, j) => j !== idx) }))}
                          >
                            <Trash2 className="size-3.5" />
                          </ModuleButton>
                        </div>
                      ))}
                      <ModuleButton
                        variant="outline"
                        size="sm"
                        onClick={() => setConfig((x) => ({ ...x, inspetores: [...x.inspetores, { nome: '', cargo: 'Inspetora', telefone: '' }] }))}
                      >
                        <Plus className="size-3.5" /> Inspetor
                      </ModuleButton>
                      <div>
                        {rotulo('Linha em destaque (atendimento no escritório)')}
                        <Input
                          value={config.atendimentoEscritorio}
                          onChange={(e) => setConfig((x) => ({ ...x, atendimentoEscritorio: e.target.value }))}
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[11px] text-muted-foreground">
                          Sem salvar, a mudança vale só para este documento.
                        </p>
                        {podeSalvarPadrao && (
                          <ModuleButton size="sm" onClick={() => void salvarContatosComoPadrao()}>
                            Salvar como padrão
                          </ModuleButton>
                        )}
                      </div>
                    </div>
                  )}
                </div>
                {!endereco.trim() && !carregando && (
                  <p className="flex items-center gap-1 text-[12px] text-amber-700">
                    <AlertTriangle className="size-3.5" /> O posto não tem endereço no cadastro — preencha acima (ou
                    cadastre em Departamentos para vir sozinho nas próximas).
                  </p>
                )}
                <div className="flex justify-end gap-2">
                  <ModuleButton variant="outline" onClick={() => void executar('guia', 'previa')} disabled={gerando || carregando}>
                    <Eye className="size-4" /> Pré-visualizar
                  </ModuleButton>
                  <ModuleButton onClick={() => void executar('guia', 'imprimir')} disabled={gerando || carregando}>
                    <Printer className="size-4" /> Imprimir / salvar PDF
                  </ModuleButton>
                </div>
              </TabsContent>

              {/* ---- 3. aviso à equipe ---- */}
              <TabsContent value="equipe" className="space-y-3 pt-2">
                <p className="text-[12px] text-muted-foreground">
                  Mensagem para o grupo interno. No WhatsApp: cole a foto (Ctrl+V), depois cole o texto como legenda.
                </p>
                <div className="flex gap-4">
                  <div className="w-28 shrink-0">
                    {foto ? (
                      <img src={foto} alt="" className="aspect-[3/4] w-full rounded border border-border object-cover" />
                    ) : (
                      <div className="flex aspect-[3/4] w-full items-center justify-center rounded border border-dashed border-border text-[11px] text-muted-foreground">
                        sem foto
                      </div>
                    )}
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center justify-between">
                      {rotulo('Texto do aviso', 'texto-aviso-equipe')}
                      {textoAvisoManual !== null && (
                        <button
                          type="button"
                          className="flex items-center gap-1 text-[11px] text-primary hover:underline"
                          onClick={() => setTextoAvisoManual(null)}
                        >
                          <RotateCcw className="size-3" /> Refazer com os dados acima
                        </button>
                      )}
                    </div>
                    <Textarea id="texto-aviso-equipe" rows={6} value={textoAviso} onChange={(e) => setTextoAvisoManual(e.target.value)} />
                  </div>
                </div>
                <div className="flex flex-wrap justify-end gap-2">
                  <ModuleButton variant="outline" onClick={baixarFoto} disabled={!foto}>
                    <Download className="size-4" /> Baixar foto
                  </ModuleButton>
                  <ModuleButton variant="outline" onClick={() => void copiarFoto()} disabled={!foto}>
                    <ImageIcon className="size-4" /> Copiar foto
                  </ModuleButton>
                  <ModuleButton onClick={() => void copiarAviso()}>
                    <ClipboardCopy className="size-4" /> Copiar texto
                  </ModuleButton>
                </div>
              </TabsContent>
            </Tabs>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
