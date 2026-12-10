import type { HistoricoImportacao } from '@/types/econtador'
import type { LoteCargaVT } from '@/lib/vt/contratosLoteCarga'
import type {
  ContratoAdicional,
  VinculoAdicional,
  DiaCalendarioAdicional,
} from '@/types/adicionais'
import type { Extra, CategoriaExtra, ReciboExtra } from '@/types/extras'
import type {
  MatCompra, MatCompraItem,
  MatItem, MatItemVariacao, MatPreco, MatAlias, MatContrato, MatContratoAcesso, MatAcessoLog,
  MatKitItem, MatContratoCeuItem, MatKitAlteracao, MatHistoricoConsumo, MatPedido, MatPedidoEnvio, MatPedidoItem,
  CeuPedidoItem, MatComentario, MatReabertura, MatStatusLink, ResultadoSubstituicaoItem,
} from '@/types/materiais'
import type { BiAnalise, BiChecklist, BiChecklistQa, BiColeta, BiEvento, BiLocal, BiSyncLog } from '@/types/bi'
import type { PontoFlitDia, PontoFlitSyncLog, PontoFlitFilaItem } from '@/types/pontoFlit'
import type { FeriasFuncao, FeriasSolicitacao, FeriasFerista, FeriasAlocacao, FeriasRegra } from '@/types/ferias'
import type {
  VtBilhete,
  VtTrajeto,
  VtGeocodeCache,
  VtCarga,
  VtCobertura,
  VtExtraMensal,
  VtExclusaoCarga,
  VtEscalaDiasLinha,
  VtFechamento,
  VtPacote,
  VtPacoteComponente,
  VtPacotePreco,
  VtPacoteRequisito,
  VtTrajetoDecisao,
  VtItinerario,
  VtTrajetoDecisaoComponente,
  VtBeneficioAjuste,
  VtCargaLoteRow,
  VtLoteAprovacao,
  VtComunicadoEnvioRow,
  VtComunicadoEnvioItemRow,
} from '@/types/vt'

export type NivelAcesso =
  | 'admin' // legado, equivalente a adm
  | 'adm'
  | 'gestor'
  | 'rh'
  | 'dp1'
  | 'dp2'
  | 'dp3' // estagiária: só emite crachás
  | 'mesa'
  | 'inspetoria'
  | 'financeiro'
  | 'visualizador' // legado, apenas leitura
export type StatusColaborador = 'Ativo' | 'Inativo' | 'Afastado'
export type StatusOcorrencia = 'Pendente' | 'Aguardando Validação' | 'Ativa' | 'Resolvida' | 'Cancelada'

export type FormaAssinaturaOcorrencia = 'papel' | 'youk' | 'nao_assinou'

export type TipoDocumentoAnexo = 'comprovante' | 'documento_assinado'

export interface Empresa {
  id: string
  nome: string
  cnpj: string | null
  codigo_alterdata: string | null
  created_at?: string
}

export interface Departamento {
  id: string
  nome: string
  nome_curto: string | null
  contato_portaria: string | null
  empresa_id: string | null
  endereco: string | null
  bairro: string | null
  cidade: string | null
  estado: string | null
  cep: string | null
  nome_contato: string | null
  telefone_contato: string | null
  email_contato: string | null
  nome_contato_2: string | null
  telefone_contato_2: string | null
  email_contato_2: string | null
  data_inicio_contrato: string | null
  status: 'Ativo' | 'Inativo'
  created_at?: string
}

export interface FocoFotoQuadro {
  zoom: number // 1–2,5 (CSS transform: scale)
  px: number // 0–100 (object-position x, %)
  py: number // 0–100 (object-position y, %)
}

export interface Colaborador {
  id: string
  matricula: string
  nome_completo: string
  cpf: string | null
  rg: string | null
  ctps: string | null
  pis_pasep: string | null
  data_admissao: string | null
  data_demissao: string | null
  data_nascimento: string | null
  cargo: string | null
  departamento: string | null
  departamento_id: string | null
  email: string | null
  telefone: string | null
  celular: string | null
  cidade: string | null
  estado: string | null
  cep: string | null
  endereco: string | null
  status: StatusColaborador
  tipo_contrato: string | null
  empresa_id: string | null
  afastamento_motivo: string | null
  afastamento_data_inicio: string | null
  afastamento_data_fim: string | null
  dados_completos: Record<string, unknown>
  foto_path?: string | null // caminho no bucket privado colaborador-fotos (migration 117)
  nome_cracha?: string | null // nome impresso no crachá; null = nome_completo
  cargo_cracha?: string | null // função impressa no crachá; null = cargo
  // Quadro de Colaboradores (migration 119 — CEU → Quadro)
  horario_quadro?: string | null // horário/escala do cartaz; null = regime do vínculo ativo ou "conforme escala"
  foto_foco?: FocoFotoQuadro | null // enquadramento da foto no quadro; null = padrão (zoom 1, 50%/20%)
  ferista_faltista?: boolean // ferista/faltista sai do cartaz principal e vai para folha separada
  tamanho_camisa?: string | null
  tamanho_calca?: string | null
  tamanho_calcado?: string | null
  tamanho_luva?: string | null
  // Módulo VT (migration 155 — cadastro manual; a API da Alterdata não expõe VT)
  vt_optante?: boolean
  vt_tipo_cartao?: 'bun' | 'bui' | 'jae' | 'comum' | null
  created_at?: string
  updated_at?: string
}

export interface Perfil {
  id: string
  email: string | null
  nome: string | null
  nivel_acesso: NivelAcesso
  empresa_id: string | null
  /** Suspenso pela tela Permissões (migration 164): o useAuth desloga na hora. Ausente em bases antigas = false. */
  acesso_bloqueado?: boolean
  consentimento_lgpd: boolean
  consentimento_lgpd_data: string | null
  consentimento_lgpd_versao: string | null
  consentimento_lgpd_finalidades: string[] | null
  created_at?: string
}

export interface PermissaoPerfil {
  id?: string
  perfil: NivelAcesso
  recurso: string
  acao: string
  permitido: boolean
  created_at?: string
  updated_at?: string
}

export interface LocalTrabalho {
  id: string
  nome: string
  nome_curto: string | null
  status: 'Ativo' | 'Inativo'
  observacao: string | null
  created_at?: string
  updated_at?: string
}

export type TipoMatchFlit = 'dispositivo' | 'perimetro' | 'turno_departamento'

export interface MapeamentoFlitLocalTrabalho {
  id: string
  local_trabalho_id: string
  tipo_match: TipoMatchFlit
  valor_flit: string
  prioridade: number
  ativo: boolean
  created_at?: string
  updated_at?: string
  local_trabalho?: LocalTrabalho | null
}

export type FonteLocalTrabalho = 'dispositivo' | 'perimetro' | 'turno_departamento' | 'manual' | 'nao_identificado'

export interface LocalTrabalhoDiario {
  id: string
  colaborador_id: string
  data: string
  local_trabalho_id: string | null
  fonte: FonteLocalTrabalho
  usuario_confirmacao_id: string | null
  confirmado_em: string | null
  observacao: string | null
  turno?: string | null // turno/horário do dia na escala Flit (migration 120; ex.: "7h às 19h CBO")
  importacao_ref: string | null
  created_at?: string
  updated_at?: string
  colaborador?: Colaborador | null
  local_trabalho?: LocalTrabalho | null
}

export type AcaoHistoricoLocalTrabalho = 'criacao' | 'edicao' | 'confirmacao'

export interface HistoricoLocalTrabalhoDiario {
  id: string
  local_trabalho_diario_id: string
  colaborador_id: string
  local_trabalho_id: string | null
  data: string
  fonte: FonteLocalTrabalho | null
  acao: AcaoHistoricoLocalTrabalho
  usuario_id: string | null
  observacao: string | null
  created_at?: string
}

export type TipoPeriodoFerias = 'gozo' | 'agendado' | 'previsto'
export type OrigemPeriodoFerias = 'flit' | 'manual'

export interface FeriasPeriodo {
  id: string
  colaborador_id: string
  data_inicio: string
  data_fim: string
  tipo: TipoPeriodoFerias
  descricao: string | null
  origem: OrigemPeriodoFerias
  created_at?: string
  updated_at?: string
  colaborador?: Pick<Colaborador, 'id' | 'nome_completo' | 'matricula' | 'departamento' | 'data_admissao' | 'status'> | null
}

export type DestinatarioNotificacaoFerias = 'colaborador' | 'responsavel_contrato'

export interface FeriasNotificacao {
  id: string
  colaborador_id: string
  ferias_periodo_id: string | null
  solicitacao_id: string | null
  destinatario: DestinatarioNotificacaoFerias
  data_notificacao: string
  observacao: string | null
  usuario_id: string | null
  created_at?: string
  colaborador?: Pick<Colaborador, 'id' | 'nome_completo' | 'matricula' | 'departamento' | 'departamento_id' | 'empresa_id'> | null
}

export interface TermoLGPD {
  id: string
  versao: string
  titulo: string
  conteudo: string
  finalidades: string[]
  ativo: boolean
  created_at?: string
}

export interface Configuracao {
  chave: string
  valor: string
  descricao: string | null
  created_at?: string
  updated_at?: string
}

export interface Ocorrencia {
  id: string
  colaborador_id: string
  empresa_id: string | null
  colaborador_nome: string | null
  tipo_ocorrencia: string
  macro_grupo: string
  titulo: string | null
  data_ocorrencia: string
  descricao: string
  status: StatusOcorrencia
  tipo_penalidade: string | null
  base_legal: string | null
  gravidade: string | null
  data_hora_ocorrido: string | null
  local_ocorrido: string | null
  defesa_funcionario: string | null
  medida_corretiva: string | null
  prazo_acompanhamento: string | null
  testemunha_1_nome: string | null
  testemunha_1_cargo: string | null
  testemunha_2_nome: string | null
  testemunha_2_cargo: string | null
  forma_assinatura: FormaAssinaturaOcorrencia | null
  validado_por?: string | null
  validado_em?: string | null
  devolvido_por?: string | null
  devolvido_em?: string | null
  devolucao_motivo?: string | null
  usuario_id: string | null
  created_at?: string
  updated_at?: string

  // Relações populadas em selects
  colaborador?: Colaborador | null
  total_anexos?: number
  aprovacao_atual?: OcorrenciaAprovacao | null
  defesas?: OcorrenciaDefesa[]
}

export interface OcorrenciaAnexo {
  id: string
  ocorrencia_id: string
  nome_arquivo: string
  tipo_arquivo: string
  tamanho_bytes: number
  descricao: string | null
  tipo_documento: TipoDocumentoAnexo
  caminho_storage: string
  url_publica: string | null
  usuario_id: string | null
  created_at?: string
}

export interface OcorrenciaTestemunha {
  id: string
  ocorrencia_id: string
  nome: string
  cargo: string | null
  departamento: string | null
  cpf: string | null
  usuario_id: string | null
  created_at?: string
}

export interface OcorrenciaAprovacao {
  id: string
  ocorrencia_id: string
  aprovador_id: string | null
  nivel: number
  status: 'pendente' | 'aprovado' | 'rejeitado'
  observacao: string | null
  created_at?: string
  updated_at?: string
}

export interface OcorrenciaDefesa {
  id: string
  ocorrencia_id: string
  texto: string
  data_defesa: string
  usuario_id: string | null
  created_at?: string
}

export interface Alerta {
  id: string
  tipo: string
  titulo: string
  descricao: string
  severidade: 'critica' | 'alta' | 'media' | 'baixa'
  status: 'ativo' | 'lido' | 'arquivado'
  data_vencimento: string | null
  colaborador_id: string | null
  empresa_id: string | null
  dados_json: Record<string, unknown>
  created_at?: string
  updated_at?: string

  // Relações
  colaborador?: Colaborador | null
}

export interface ModeloOcorrencia {
  id: string
  nome: string
  tipo: string
  texto_padrao: string
  macro_grupo: string | null
  created_at?: string
  updated_at?: string
}

export interface AuditoriaLog {
  id: string
  tabela: string
  registro_id: string
  operacao: 'INSERT' | 'UPDATE' | 'DELETE' | 'CANCEL'
  dados_anteriores: Record<string, unknown> | null
  dados_novos: Record<string, unknown> | null
  usuario_id: string | null
  created_at?: string
}

export interface ProjetoVR {
  id: string
  nome: string
  data_corte: string
  data_efetivacao: string
  configuracao_json: Record<string, unknown>
  usuario_id: string
  created_at?: string
}

export interface ResultadoVR {
  id: string
  projeto_id: string
  colaborador_id: string | null
  nome: string | null
  cpf: string | null
  matricula: string | null
  dias_elegiveis: number
  dias_pdf: number
  dias_escala: number
  dias_abatimento: number
  valor_bruto: number
  extra: number
  detalhes_json: Record<string, unknown> | string[]
  created_at?: string
  updated_at?: string
}

/** Histórico imutável de preços de uniforme/EPI (migration 134); valor em centavos. */
export interface CeuItemPreco {
  id: string
  item_id: string
  valor: number
  vigente_desde: string
  fornecedor_id: string | null
  origem: string | null
  observacao: string | null
  usuario_id?: string | null
  created_at?: string
}

export interface Fornecedor {
  id: string
  nome: string
  cnpj: string | null
  telefone: string | null
  email: string | null
  contato?: string | null
  observacao?: string | null
  ativo?: boolean
  /** Migration 154: entrega tudo no depósito da Plena (Excel só com o total por item). */
  entrega_deposito?: boolean
  created_at?: string
}

export interface ItemCEU {
  id: string
  codigo?: string | null
  nome: string
  tipo: string
  ca: string | null
  validade: string | null
  subgrupo: string | null
  valor?: number | null
  fornecedor_id: string | null
  estoque?: number | null
  estoque_minimo?: number | null
  prazo_uso_dias?: number | null
  unidade?: string | null
  ultima_compra?: string | null
  situacao?: string | null
  /** Migration 141: sem estoque; compra na loja com autorização (o link do líder não pede tamanho). */
  compra_na_loja?: boolean
  /** Migration 142: troca frequente — a fila CEU → Pedidos não mostra "antes do prazo". */
  sem_alerta_prazo?: boolean
  created_at?: string

  // Relações
  fornecedor?: Fornecedor | null
}

export interface EntregaCEU {
  id: string
  colaborador_id: string
  item_id: string
  data_entrega: string
  data_devolucao: string | null
  quantidade: number
  observacao: string | null
  usuario_id: string
  snapshot_item: Record<string, unknown>
  recibo_emitido?: boolean
  numero_recibo?: string | null
  situacao?: string | null
  created_at?: string

  // Relações
  colaborador?: Colaborador | null
  item?: ItemCEU | null
}

export interface PontoEspelhoArquivoRow {
  id: string
  nome_arquivo: string
  storage_path: string
  tamanho_bytes: number | null
  enviado_por: string | null
  created_at: string
  /** Metadados de período do espelho (migration 109; null em arquivos antigos). */
  periodo_inicio: string | null
  periodo_fim: string | null
  ponto_ate: string | null
}

/** Excel de marcações do Flit salvo para reutilização — módulo Escalas (migration 100). */
export interface EscalaArquivoRow {
  id: string
  nome_arquivo: string
  storage_path: string
  tamanho_bytes: number | null
  enviado_por: string | null
  created_at: string
}

/** Medidas de uniforme/EPI do colaborador — gerenciadas no módulo CEU (migration 096). */
export interface CeuTamanhos {
  colaborador_id: string
  tamanho_camisa: string | null
  tamanho_calca: string | null
  tamanho_calcado: string | null
  tamanho_luva: string | null
  updated_by?: string | null
  updated_at?: string
}

/** Feriado cadastrado para o adicional de feriado (migration 097). */
export interface FeriadoRow {
  id: string
  data: string
  nome: string
  created_at?: string
}

export type Database = {
  public: {
    Tables: {
      empresas: {
        Row: Empresa & Record<string, unknown>
        Insert: Partial<Empresa> & Record<string, unknown>
        Update: Partial<Empresa> & Record<string, unknown>
        Relationships: []
      }
      departamentos: {
        Row: Departamento & Record<string, unknown>
        Insert: Partial<Departamento> & Record<string, unknown>
        Update: Partial<Departamento> & Record<string, unknown>
        Relationships: []
      }
      colaboradores: {
        Row: Colaborador & Record<string, unknown>
        Insert: Partial<Colaborador> & Record<string, unknown>
        Update: Partial<Colaborador> & Record<string, unknown>
        Relationships: []
      }
      perfis: {
        Row: Perfil & Record<string, unknown>
        Insert: Partial<Perfil> & Record<string, unknown>
        Update: Partial<Perfil> & Record<string, unknown>
        Relationships: []
      }
      termos_lgpd: {
        Row: TermoLGPD & Record<string, unknown>
        Insert: Partial<TermoLGPD> & Record<string, unknown>
        Update: Partial<TermoLGPD> & Record<string, unknown>
        Relationships: []
      }
      configuracoes: {
        Row: Configuracao & Record<string, unknown>
        Insert: Partial<Configuracao> & Record<string, unknown>
        Update: Partial<Configuracao> & Record<string, unknown>
        Relationships: []
      }
      ocorrencias: {
        Row: Ocorrencia & Record<string, unknown>
        Insert: Partial<Ocorrencia> & Record<string, unknown>
        Update: Partial<Ocorrencia> & Record<string, unknown>
        Relationships: []
      }
      ocorrencia_anexos: {
        Row: OcorrenciaAnexo & Record<string, unknown>
        Insert: Partial<OcorrenciaAnexo> & Record<string, unknown>
        Update: Partial<OcorrenciaAnexo> & Record<string, unknown>
        Relationships: []
      }
      ocorrencia_testemunhas: {
        Row: OcorrenciaTestemunha & Record<string, unknown>
        Insert: Partial<OcorrenciaTestemunha> & Record<string, unknown>
        Update: Partial<OcorrenciaTestemunha> & Record<string, unknown>
        Relationships: []
      }
      ocorrencia_aprovacoes: {
        Row: OcorrenciaAprovacao & Record<string, unknown>
        Insert: Partial<OcorrenciaAprovacao> & Record<string, unknown>
        Update: Partial<OcorrenciaAprovacao> & Record<string, unknown>
        Relationships: []
      }
      ocorrencia_defesas: {
        Row: OcorrenciaDefesa & Record<string, unknown>
        Insert: Partial<OcorrenciaDefesa> & Record<string, unknown>
        Update: Partial<OcorrenciaDefesa> & Record<string, unknown>
        Relationships: []
      }
      alertas: {
        Row: Alerta & Record<string, unknown>
        Insert: Partial<Alerta> & Record<string, unknown>
        Update: Partial<Alerta> & Record<string, unknown>
        Relationships: []
      }
      modelos_ocorrencia: {
        Row: ModeloOcorrencia & Record<string, unknown>
        Insert: Partial<ModeloOcorrencia> & Record<string, unknown>
        Update: Partial<ModeloOcorrencia> & Record<string, unknown>
        Relationships: []
      }
      auditoria: {
        Row: AuditoriaLog & Record<string, unknown>
        Insert: Partial<AuditoriaLog> & Record<string, unknown>
        Update: Partial<AuditoriaLog> & Record<string, unknown>
        Relationships: []
      }
      log_auditoria: {
        Row: AuditoriaLog & Record<string, unknown>
        Insert: Partial<AuditoriaLog> & Record<string, unknown>
        Update: Partial<AuditoriaLog> & Record<string, unknown>
        Relationships: []
      }
      projetos_vr: {
        Row: ProjetoVR & Record<string, unknown>
        Insert: Partial<ProjetoVR> & Record<string, unknown>
        Update: Partial<ProjetoVR> & Record<string, unknown>
        Relationships: []
      }
      ferias_periodos: {
        Row: FeriasPeriodo & Record<string, unknown>
        Insert: Partial<FeriasPeriodo> & Record<string, unknown>
        Update: Partial<FeriasPeriodo> & Record<string, unknown>
        Relationships: []
      }
      ferias_notificacoes: {
        Row: FeriasNotificacao & Record<string, unknown>
        Insert: Partial<FeriasNotificacao> & Record<string, unknown>
        Update: Partial<FeriasNotificacao> & Record<string, unknown>
        Relationships: []
      }
      ferias_funcoes: {
        Row: FeriasFuncao & Record<string, unknown>
        Insert: Partial<FeriasFuncao> & Record<string, unknown>
        Update: Partial<FeriasFuncao> & Record<string, unknown>
        Relationships: []
      }
      ferias_solicitacoes: {
        Row: FeriasSolicitacao & Record<string, unknown>
        Insert: Partial<FeriasSolicitacao> & Record<string, unknown>
        Update: Partial<FeriasSolicitacao> & Record<string, unknown>
        Relationships: []
      }
      ferias_feristas: {
        Row: FeriasFerista & Record<string, unknown>
        Insert: Partial<FeriasFerista> & Record<string, unknown>
        Update: Partial<FeriasFerista> & Record<string, unknown>
        Relationships: []
      }
      ferias_alocacoes: {
        Row: FeriasAlocacao & Record<string, unknown>
        Insert: Partial<FeriasAlocacao> & Record<string, unknown>
        Update: Partial<FeriasAlocacao> & Record<string, unknown>
        Relationships: []
      }
      ferias_regras: {
        Row: FeriasRegra & Record<string, unknown>
        Insert: Partial<FeriasRegra> & Record<string, unknown>
        Update: Partial<FeriasRegra> & Record<string, unknown>
        Relationships: []
      }
      ponto_espelho_arquivos: {
        Row: PontoEspelhoArquivoRow & Record<string, unknown>
        Insert: Partial<PontoEspelhoArquivoRow> & Record<string, unknown>
        Update: Partial<PontoEspelhoArquivoRow> & Record<string, unknown>
        Relationships: []
      }
      escala_arquivos: {
        Row: EscalaArquivoRow & Record<string, unknown>
        Insert: Partial<EscalaArquivoRow> & Record<string, unknown>
        Update: Partial<EscalaArquivoRow> & Record<string, unknown>
        Relationships: []
      }
      ceu_tamanhos: {
        Row: CeuTamanhos & Record<string, unknown>
        Insert: Partial<CeuTamanhos> & Record<string, unknown>
        Update: Partial<CeuTamanhos> & Record<string, unknown>
        Relationships: []
      }
      feriados: {
        Row: FeriadoRow & Record<string, unknown>
        Insert: Partial<FeriadoRow> & Record<string, unknown>
        Update: Partial<FeriadoRow> & Record<string, unknown>
        Relationships: []
      }
      resultados_vr: {
        Row: ResultadoVR & Record<string, unknown>
        Insert: Partial<ResultadoVR> & Record<string, unknown>
        Update: Partial<ResultadoVR> & Record<string, unknown>
        Relationships: []
      }
      mat_itens: {
        Row: MatItem & Record<string, unknown>
        Insert: Partial<MatItem> & Record<string, unknown>
        Update: Partial<MatItem> & Record<string, unknown>
        Relationships: []
      }
      mat_item_variacoes: {
        Row: MatItemVariacao & Record<string, unknown>
        Insert: Partial<MatItemVariacao> & Record<string, unknown>
        Update: Partial<MatItemVariacao> & Record<string, unknown>
        Relationships: []
      }
      mat_precos: {
        Row: MatPreco & Record<string, unknown>
        Insert: Partial<MatPreco> & Record<string, unknown>
        Update: Partial<MatPreco> & Record<string, unknown>
        Relationships: []
      }
      mat_aliases: {
        Row: MatAlias & Record<string, unknown>
        Insert: Partial<MatAlias> & Record<string, unknown>
        Update: Partial<MatAlias> & Record<string, unknown>
        Relationships: []
      }
      mat_contratos: {
        Row: MatContrato & Record<string, unknown>
        Insert: Partial<MatContrato> & Record<string, unknown>
        Update: Partial<MatContrato> & Record<string, unknown>
        Relationships: []
      }
      mat_contrato_acesso: {
        Row: MatContratoAcesso & Record<string, unknown>
        Insert: Partial<MatContratoAcesso> & Record<string, unknown>
        Update: Partial<MatContratoAcesso> & Record<string, unknown>
        Relationships: []
      }
      mat_acesso_log: {
        Row: MatAcessoLog & Record<string, unknown>
        Insert: Partial<MatAcessoLog> & Record<string, unknown>
        Update: Partial<MatAcessoLog> & Record<string, unknown>
        Relationships: []
      }
      mat_kit_itens: {
        Row: MatKitItem & Record<string, unknown>
        Insert: Partial<MatKitItem> & Record<string, unknown>
        Update: Partial<MatKitItem> & Record<string, unknown>
        Relationships: []
      }
      mat_contrato_ceu_itens: {
        Row: MatContratoCeuItem & Record<string, unknown>
        Insert: Partial<MatContratoCeuItem> & Record<string, unknown>
        Update: Partial<MatContratoCeuItem> & Record<string, unknown>
        Relationships: []
      }
      mat_kit_alteracoes: {
        Row: MatKitAlteracao & Record<string, unknown>
        Insert: Partial<MatKitAlteracao> & Record<string, unknown>
        Update: Partial<MatKitAlteracao> & Record<string, unknown>
        Relationships: []
      }
      mat_historico_consumo: {
        Row: MatHistoricoConsumo & Record<string, unknown>
        Insert: Partial<MatHistoricoConsumo> & Record<string, unknown>
        Update: Partial<MatHistoricoConsumo> & Record<string, unknown>
        Relationships: []
      }
      mat_pedidos: {
        Row: MatPedido & Record<string, unknown>
        Insert: Partial<MatPedido> & Record<string, unknown>
        Update: Partial<MatPedido> & Record<string, unknown>
        Relationships: []
      }
      mat_pedido_envios: {
        Row: MatPedidoEnvio & Record<string, unknown>
        Insert: Partial<MatPedidoEnvio> & Record<string, unknown>
        Update: Partial<MatPedidoEnvio> & Record<string, unknown>
        Relationships: []
      }
      mat_pedido_itens: {
        Row: MatPedidoItem & Record<string, unknown>
        Insert: Partial<MatPedidoItem> & Record<string, unknown>
        Update: Partial<MatPedidoItem> & Record<string, unknown>
        Relationships: []
      }
      ceu_pedido_itens: {
        Row: CeuPedidoItem & Record<string, unknown>
        Insert: Partial<CeuPedidoItem> & Record<string, unknown>
        Update: Partial<CeuPedidoItem> & Record<string, unknown>
        Relationships: []
      }
      mat_comentarios: {
        Row: MatComentario & Record<string, unknown>
        Insert: Partial<MatComentario> & Record<string, unknown>
        Update: Partial<MatComentario> & Record<string, unknown>
        Relationships: []
      }
      mat_reaberturas: {
        Row: MatReabertura & Record<string, unknown>
        Insert: Partial<MatReabertura> & Record<string, unknown>
        Update: Partial<MatReabertura> & Record<string, unknown>
        Relationships: []
      }
      // Fase 2 (migrations 146/147): leitura direta; escrita só por RPC
      mat_compras: {
        Row: MatCompra & Record<string, unknown>
        Insert: Partial<MatCompra> & Record<string, unknown>
        Update: Partial<MatCompra> & Record<string, unknown>
        Relationships: []
      }
      mat_compra_itens: {
        Row: MatCompraItem & Record<string, unknown>
        Insert: Partial<MatCompraItem> & Record<string, unknown>
        Update: Partial<MatCompraItem> & Record<string, unknown>
        Relationships: []
      }
      fornecedores: {
        Row: Fornecedor & Record<string, unknown>
        Insert: Partial<Fornecedor> & Record<string, unknown>
        Update: Partial<Fornecedor> & Record<string, unknown>
        Relationships: []
      }
      itens: {
        Row: ItemCEU & Record<string, unknown>
        Insert: Partial<ItemCEU> & Record<string, unknown>
        Update: Partial<ItemCEU> & Record<string, unknown>
        Relationships: []
      }
      ceu_itens_precos: {
        Row: CeuItemPreco & Record<string, unknown>
        Insert: Partial<CeuItemPreco> & Record<string, unknown>
        Update: Partial<CeuItemPreco> & Record<string, unknown>
        Relationships: []
      }
      // View (migration 134): preço vigente de cada item do CEU. Somente leitura.
      ceu_itens_precos_vigentes: {
        Row: CeuItemPreco & Record<string, unknown>
        Insert: Partial<CeuItemPreco> & Record<string, unknown>
        Update: Partial<CeuItemPreco> & Record<string, unknown>
        Relationships: []
      }
      entregas: {
        Row: EntregaCEU & Record<string, unknown>
        Insert: Partial<EntregaCEU> & Record<string, unknown>
        Update: Partial<EntregaCEU> & Record<string, unknown>
        Relationships: []
      }
      contratos_adicionais: {
        Row: ContratoAdicional & Record<string, unknown>
        Insert: Partial<ContratoAdicional> & Record<string, unknown>
        Update: Partial<ContratoAdicional> & Record<string, unknown>
        Relationships: []
      }
      vinculos_adicionais: {
        Row: VinculoAdicional & Record<string, unknown>
        Insert: Partial<VinculoAdicional> & Record<string, unknown>
        Update: Partial<VinculoAdicional> & Record<string, unknown>
        Relationships: []
      }
      calendario_adicionais: {
        Row: DiaCalendarioAdicional & Record<string, unknown>
        Insert: Partial<DiaCalendarioAdicional> & Record<string, unknown>
        Update: Partial<DiaCalendarioAdicional> & Record<string, unknown>
        Relationships: []
      }
      historico_importacoes_econtador: {
        Row: HistoricoImportacao & Record<string, unknown>
        Insert: Partial<HistoricoImportacao> & Record<string, unknown>
        Update: Partial<HistoricoImportacao> & Record<string, unknown>
        Relationships: []
      }
      extras: {
        Row: Extra & Record<string, unknown>
        Insert: Partial<Extra> & Record<string, unknown>
        Update: Partial<Extra> & Record<string, unknown>
        Relationships: []
      }
      categorias_extras: {
        Row: CategoriaExtra & Record<string, unknown>
        Insert: Partial<CategoriaExtra> & Record<string, unknown>
        Update: Partial<CategoriaExtra> & Record<string, unknown>
        Relationships: []
      }
      recibos_extras: {
        Row: ReciboExtra & Record<string, unknown>
        Insert: Partial<ReciboExtra> & Record<string, unknown>
        Update: Partial<ReciboExtra> & Record<string, unknown>
        Relationships: []
      }
      permissoes_perfil: {
        Row: PermissaoPerfil & Record<string, unknown>
        Insert: Partial<PermissaoPerfil> & Record<string, unknown>
        Update: Partial<PermissaoPerfil> & Record<string, unknown>
        Relationships: []
      }
      locais_trabalho: {
        Row: LocalTrabalho & Record<string, unknown>
        Insert: Partial<LocalTrabalho> & Record<string, unknown>
        Update: Partial<LocalTrabalho> & Record<string, unknown>
        Relationships: []
      }
      mapeamento_flit_local_trabalho: {
        Row: MapeamentoFlitLocalTrabalho & Record<string, unknown>
        Insert: Partial<MapeamentoFlitLocalTrabalho> & Record<string, unknown>
        Update: Partial<MapeamentoFlitLocalTrabalho> & Record<string, unknown>
        Relationships: []
      }
      locais_trabalho_diario: {
        Row: LocalTrabalhoDiario & Record<string, unknown>
        Insert: Partial<LocalTrabalhoDiario> & Record<string, unknown>
        Update: Partial<LocalTrabalhoDiario> & Record<string, unknown>
        Relationships: []
      }
      historico_local_trabalho_diario: {
        Row: HistoricoLocalTrabalhoDiario & Record<string, unknown>
        Insert: Partial<HistoricoLocalTrabalhoDiario> & Record<string, unknown>
        Update: Partial<HistoricoLocalTrabalhoDiario> & Record<string, unknown>
        Relationships: []
      }
      bi_checklists: {
        Row: BiChecklist & Record<string, unknown>
        Insert: Partial<BiChecklist> & Record<string, unknown>
        Update: Partial<BiChecklist> & Record<string, unknown>
        Relationships: []
      }
      bi_locais: {
        Row: BiLocal & Record<string, unknown>
        Insert: Partial<BiLocal> & Record<string, unknown>
        Update: Partial<BiLocal> & Record<string, unknown>
        Relationships: []
      }
      bi_checklist_qas: {
        Row: BiChecklistQa & Record<string, unknown>
        Insert: Partial<BiChecklistQa> & Record<string, unknown>
        Update: Partial<BiChecklistQa> & Record<string, unknown>
        Relationships: []
      }
      bi_coletas: {
        Row: BiColeta & Record<string, unknown>
        Insert: Partial<BiColeta> & Record<string, unknown>
        Update: Partial<BiColeta> & Record<string, unknown>
        Relationships: []
      }
      bi_eventos: {
        Row: BiEvento & Record<string, unknown>
        Insert: Partial<BiEvento> & Record<string, unknown>
        Update: Partial<BiEvento> & Record<string, unknown>
        Relationships: []
      }
      bi_eventos_analises: {
        Row: BiAnalise & Record<string, unknown>
        Insert: Partial<BiAnalise> & Record<string, unknown>
        Update: Partial<BiAnalise> & Record<string, unknown>
        Relationships: []
      }
      bi_sync_log: {
        Row: BiSyncLog & Record<string, unknown>
        Insert: Partial<BiSyncLog> & Record<string, unknown>
        Update: Partial<BiSyncLog> & Record<string, unknown>
        Relationships: []
      }
      // Módulo VT (migration 155 — Fase 1; rename "combinação"→"bilhete" na 156)
      vt_bilhetes: {
        Row: VtBilhete & Record<string, unknown>
        Insert: Partial<VtBilhete> & Record<string, unknown>
        Update: Partial<VtBilhete> & Record<string, unknown>
        Relationships: []
      }
      vt_trajetos: {
        Row: VtTrajeto & Record<string, unknown>
        Insert: Partial<VtTrajeto> & Record<string, unknown>
        Update: Partial<VtTrajeto> & Record<string, unknown>
        Relationships: []
      }
      vt_geocode_cache: {
        Row: VtGeocodeCache & Record<string, unknown>
        Insert: Partial<VtGeocodeCache> & Record<string, unknown>
        Update: Partial<VtGeocodeCache> & Record<string, unknown>
        Relationships: []
      }
      // Carga mensal pela escala (migration 157 — Fase 2a)
      vt_cargas: {
        Row: VtCarga & Record<string, unknown>
        Insert: Partial<VtCarga> & Record<string, unknown>
        Update: Partial<VtCarga> & Record<string, unknown>
        Relationships: []
      }
      // Fechamento/reconciliação pelo ponto (migration 161 — Fase 2b)
      vt_fechamentos: {
        Row: VtFechamento & Record<string, unknown>
        Insert: Partial<VtFechamento> & Record<string, unknown>
        Update: Partial<VtFechamento> & Record<string, unknown>
        Relationships: []
      }
      // Cobertura de férias pelo ferista (migration 158)
      vt_coberturas: {
        Row: VtCobertura & Record<string, unknown>
        Insert: Partial<VtCobertura> & Record<string, unknown>
        Update: Partial<VtCobertura> & Record<string, unknown>
        Relationships: []
      }
      // Integração diária do Flit (migration 186)
      ponto_flit_dias: {
        Row: PontoFlitDia & Record<string, unknown>
        Insert: Partial<PontoFlitDia> & Record<string, unknown>
        Update: Partial<PontoFlitDia> & Record<string, unknown>
        Relationships: []
      }
      ponto_flit_sync_log: {
        Row: PontoFlitSyncLog & Record<string, unknown>
        Insert: Partial<PontoFlitSyncLog> & Record<string, unknown>
        Update: Partial<PontoFlitSyncLog> & Record<string, unknown>
        Relationships: []
      }
      ponto_flit_fila: {
        Row: PontoFlitFilaItem & Record<string, unknown>
        Insert: Partial<PontoFlitFilaItem> & Record<string, unknown>
        Update: Partial<PontoFlitFilaItem> & Record<string, unknown>
        Relationships: []
      }
      // Extra no mês por pessoa (migration 176)
      vt_extras_mensais: {
        Row: VtExtraMensal & Record<string, unknown>
        Insert: Partial<VtExtraMensal> & Record<string, unknown>
        Update: Partial<VtExtraMensal> & Record<string, unknown>
        Relationships: []
      }
      // Pessoa tirada de uma carga mensal (migration 180)
      vt_exclusoes_carga: {
        Row: VtExclusaoCarga & Record<string, unknown>
        Insert: Partial<VtExclusaoCarga> & Record<string, unknown>
        Update: Partial<VtExclusaoCarga> & Record<string, unknown>
        Relationships: []
      }
      // Marcas do relatório Gestão de escalas por colaborador × competência (migration 178)
      vt_escala_dias: {
        Row: VtEscalaDiasLinha & Record<string, unknown>
        Insert: Partial<VtEscalaDiasLinha> & Record<string, unknown>
        Update: Partial<VtEscalaDiasLinha> & Record<string, unknown>
        Relationships: []
      }
      // Identidade estável, preços e decisões versionadas (migration 169)
      vt_pacotes: {
        Row: VtPacote & Record<string, unknown>
        Insert: Partial<VtPacote> & Record<string, unknown>
        Update: Partial<VtPacote> & Record<string, unknown>
        Relationships: []
      }
      vt_pacote_componentes: {
        Row: VtPacoteComponente & Record<string, unknown>
        Insert: Partial<VtPacoteComponente> & Record<string, unknown>
        Update: Partial<VtPacoteComponente> & Record<string, unknown>
        Relationships: []
      }
      vt_pacote_precos: {
        Row: VtPacotePreco & Record<string, unknown>
        Insert: Partial<VtPacotePreco> & Record<string, unknown>
        Update: Partial<VtPacotePreco> & Record<string, unknown>
        Relationships: []
      }
      vt_pacote_requisitos: {
        Row: VtPacoteRequisito & Record<string, unknown>
        Insert: Partial<VtPacoteRequisito> & Record<string, unknown>
        Update: Partial<VtPacoteRequisito> & Record<string, unknown>
        Relationships: []
      }
      vt_trajeto_decisoes: {
        Row: VtTrajetoDecisao & Record<string, unknown>
        Insert: Partial<VtTrajetoDecisao> & Record<string, unknown>
        Update: Partial<VtTrajetoDecisao> & Record<string, unknown>
        Relationships: []
      }
      vt_itinerarios: {
        Row: VtItinerario & Record<string, unknown>
        Insert: Partial<VtItinerario> & Record<string, unknown>
        Update: Partial<VtItinerario> & Record<string, unknown>
        Relationships: []
      }
      vt_trajeto_decisao_componentes: {
        Row: VtTrajetoDecisaoComponente & Record<string, unknown>
        Insert: Partial<VtTrajetoDecisaoComponente> & Record<string, unknown>
        Update: Partial<VtTrajetoDecisaoComponente> & Record<string, unknown>
        Relationships: []
      }
      vt_beneficio_ajustes: {
        Row: VtBeneficioAjuste & Record<string, unknown>
        Insert: Partial<VtBeneficioAjuste> & Record<string, unknown>
        Update: Partial<VtBeneficioAjuste> & Record<string, unknown>
        Relationships: []
      }
      vt_carga_lotes: {
        Row: VtCargaLoteRow & Record<string, unknown>
        Insert: Partial<VtCargaLoteRow> & Record<string, unknown>
        Update: Partial<VtCargaLoteRow> & Record<string, unknown>
        Relationships: []
      }
      vt_lote_aprovacoes: {
        Row: VtLoteAprovacao & Record<string, unknown>
        Insert: Partial<VtLoteAprovacao> & Record<string, unknown>
        Update: Partial<VtLoteAprovacao> & Record<string, unknown>
        Relationships: []
      }
      vt_comunicado_envios: {
        Row: VtComunicadoEnvioRow & Record<string, unknown>
        Insert: Partial<VtComunicadoEnvioRow> & Record<string, unknown>
        Update: Partial<VtComunicadoEnvioRow> & Record<string, unknown>
        Relationships: []
      }
      vt_comunicado_envio_itens: {
        Row: VtComunicadoEnvioItemRow & Record<string, unknown>
        Insert: Partial<VtComunicadoEnvioItemRow> & Record<string, unknown>
        Update: Partial<VtComunicadoEnvioItemRow> & Record<string, unknown>
        Relationships: []
      }
    }
    // eslint-disable-next-line @typescript-eslint/no-empty-object-type
    Views: {}
    Functions: {
      flit_confirmar_item_fila: {
        Args: { p_id: string; p_ocorrencia_id: string }
        Returns: { id: string; status: string; ocorrencia_id: string }
      }
      flit_descartar_item_fila: {
        Args: { p_id: string; p_motivo: string }
        Returns: { id: string; status: string }
      }
      vt_registrar_envio_comunicados: {
        Args: {
          p_lote_id: string
          p_arquivo_sha256: string | null
          p_itens: Record<string, unknown>[]
          p_tipo?: 'comunicado' | 'registro_manual'
          p_arquivo_nome?: string | null
        }
        Returns: { id: string; revisao: number; arquivo_nome: string }
      }
      copiar_vinculos_adicionais_periodo: {
        Args: { p_referencia: string; p_fonte_ids: string[] }
        Returns: { criados: number; ignorados: number }
      }
      mat_status_links: {
        Args: Record<string, never>
        Returns: MatStatusLink[]
      }
      definir_rota_contrato: {
        Args: { p_contrato: string; p_rota: number | null }
        Returns: void
      }
      decidir_alteracao_kit: {
        Args: { p_id: string; p_aprovar: boolean; p_comentario?: string | null }
        Returns: void
      }
      // Migration 128: substituir um item em todos os kits
      mat_substituir_item_kits: {
        Args: {
          p_de: string
          p_de_variacao: string | null
          p_para: string
          p_para_variacao: string | null
          p_inativar?: boolean
          p_levar_historico?: boolean
        }
        Returns: ResultadoSubstituicaoItem
      }
      // Filas do módulo Materiais (migrations 122 e 124)
      enviar_pedido_interno: { Args: { p_pedido: string }; Returns: void }
      validar_pedido_materiais: {
        Args: { p_pedido: string; p_itens: Record<string, unknown>[]; p_comentario?: string | null }
        Returns: void
      }
      aprovar_pedido_materiais: { Args: { p_pedido: string; p_itens: Record<string, unknown>[] }; Returns: void }
      aprovar_lote_materiais: { Args: { p_competencia: string; p_contratos: string[] }; Returns: number }
      identificar_linhas_pedido_ceu: { Args: { p_linhas: Record<string, unknown>[] }; Returns: number }
      conferir_itens_pedido_ceu: { Args: { p_pedido: string; p_linhas: Record<string, unknown>[] }; Returns: void }
      atender_itens_pedido_ceu: { Args: { p_linhas: string[] }; Returns: number }
      atender_linhas_pedido_ceu: { Args: { p_linhas: Record<string, unknown>[] }; Returns: number }
      // Migration 177: atender lança a entrega no CEU + trocar contrato da linha
      atender_e_lancar_linhas_pedido_ceu: { Args: { p_linhas: Record<string, unknown>[]; p_data: string }; Returns: unknown }
      trocar_contrato_linha_pedido_ceu: {
        Args: { p_linha: string; p_contrato: string; p_motivo: string; p_fora_da_equipe?: boolean | null }
        Returns: unknown
      }
      reabrir_pedido_materiais: {
        Args: { p_contrato: string; p_competencia: string; p_ate: string; p_motivo: string }
        Returns: void
      }
      definir_rota_pedido: { Args: { p_pedido: string; p_rota: number | null; p_motivo?: string | null }; Returns: void }
      preencher_pedido_pelo_kit: { Args: { p_contrato: string; p_competencia: string }; Returns: string }
      // Migration 135: kit confirmável + pedido extra
      ajustar_linha_kit_materiais: {
        Args: { p_linha: string; p_qtd: number; p_motivo: string; p_item?: string | null; p_variacao?: string | null }
        Returns: void
      }
      // Migration 139: incluir item no pedido e ligar texto livre ao catálogo
      incluir_linha_pedido_materiais: {
        Args: { p_pedido: string; p_item: string; p_variacao: string | null; p_qtd: number; p_motivo: string }
        Returns: string
      }
      ligar_linha_catalogo_materiais: {
        Args: { p_linha: string; p_item: string; p_variacao: string | null; p_motivo?: string | null }
        Returns: void
      }
      mat_salvar_config: { Args: { p_config: Record<string, unknown> }; Returns: Record<string, unknown> }
      mat_kit_aprovacao_automatica: { Args: Record<string, never>; Returns: boolean }
      // Fase 2 (migration 147): compra ao fornecedor, chegada e separação
      mat_previa_compra: { Args: { p_competencia: string }; Returns: Record<string, unknown> }
      mat_gerar_compras: {
        Args: {
          p_competencia: string
          p_tipo: string
          p_linhas: Record<string, unknown>[]
          p_observacao?: string | null
          /** Migration 152: "comprar a mais para o estoque". */
          p_reposicao?: Record<string, unknown>[] | null
        }
        Returns: Record<string, unknown>
      }
      mat_gerar_compra_reposicao: {
        Args: { p_fornecedor: string; p_itens: Record<string, unknown>[]; p_observacao?: string | null }
        Returns: Record<string, unknown>
      }
      mat_enviar_compra: { Args: { p_compra: string; p_entrega_prevista?: string | null }; Returns: Record<string, unknown> }
      mat_cancelar_compra: { Args: { p_compra: string; p_motivo: string }; Returns: Record<string, unknown> }
      mat_registrar_chegada: {
        Args: { p_compra: string; p_itens: Record<string, unknown>[]; p_data?: string | null }
        Returns: Record<string, unknown>
      }
      mat_registrar_separacao: { Args: { p_linhas: Record<string, unknown>[]; p_data?: string | null }; Returns: Record<string, unknown> }
      // Migration 151: remanejado de outro posto (confirmação na tela Chegadas) e leitura da tela
      mat_confirmar_remanejamento: { Args: { p_linhas: Record<string, unknown>[]; p_data?: string | null }; Returns: Record<string, unknown> }
      mat_desfazer_destino_linha: { Args: { p_linha: string; p_motivo: string }; Returns: Record<string, unknown> }
      mat_chegadas: { Args: { p_competencia: string }; Returns: Record<string, unknown> }
      // Migration 154 (fornecedor que entrega no depósito Plena)
      mat_separacao_deposito: { Args: { p_competencia: string }; Returns: Record<string, unknown> }
      mat_levar_do_deposito: { Args: { p_competencia: string }; Returns: Record<string, unknown> }
      mat_registrar_separacao_deposito: { Args: { p_linhas: Record<string, unknown>[]; p_data?: string | null }; Returns: Record<string, unknown> }
      mat_contratos_sem_pedido: {
        Args: { p_competencia: string }
        Returns: {
          contrato_id: string
          nome: string
          departamento_id: string
          rota: number | null
          ultimo_responsavel: string | null
          link_aberto_no_mes: boolean
          tem_link: boolean
          /** Só com a migration 124: pedido do mês que tem só uniforme/EPI/crachá. */
          pedido_id?: string | null
        }[]
      }
      salvar_dados_cracha: {
        Args: {
          p_colaborador_id: string
          p_nome_cracha?: string | null
          p_foto_path?: string | null
          p_atualizar_nome?: boolean
          p_atualizar_foto?: boolean
          p_cargo_cracha?: string | null
          p_atualizar_cargo?: boolean
        }
        Returns: boolean
      }
      reset_permissoes_perfil: {
        Args: {
          p_perfil: string
        }
        Returns: void
      }
      salvar_resultados_vr_lote: {
        Args: {
          p_projeto_id: string
          p_itens: Record<string, unknown>[]
        }
        Returns: number
      }
      assinar_recibo_extras: {
        Args: {
          p_recibo_id: string
          p_assinatura_base64: string
          p_marcar_pago?: boolean
          p_data_assinatura?: string
        }
        Returns: boolean
      }
      cancelar_recibo_extras: {
        Args: {
          p_recibo_id: string
        }
        Returns: boolean
      }
      registrar_consentimento_lgpd: {
        Args: {
          p_versao: string
          p_finalidades?: string[]
        }
        Returns: boolean
      }
      proximo_numero_recibo: {
        Args: Record<string, never>
        Returns: string
      }
      buscar_log_auditoria: {
        Args: {
          p_tabela?: string | null
          p_registro_id?: string | null
          p_busca?: string | null
          p_usuario_ids?: string[] | null
          p_data_inicio?: string | null
          p_data_fim?: string | null
          p_limite?: number
          p_offset?: number
        }
        Returns: {
          id: string
          tabela: string
          registro_id: string
          operacao: string
          dados_anteriores: Record<string, unknown> | null
          dados_novos: Record<string, unknown> | null
          usuario_id: string | null
          created_at: string
          total_count: number
        }[]
      }
      registrar_extra_plantao: {
        Args: {
          p_payload: Record<string, unknown>
        }
        Returns: string
      }
      excluir_ocorrencia_admin: {
        Args: {
          p_ocorrencia_id: string
          p_motivo: string
        }
        Returns: {
          ok: boolean
          caminhos_storage: string[]
        }
      }
      validar_documentos_ocorrencia: {
        Args: {
          p_ocorrencia_id: string
          p_aprovado: boolean
          p_motivo?: string | null
        }
        Returns: void
      }
      vt_salvar_rascunho_lote: {
        Args: { p_lote: LoteCargaVT; p_versao_esperada: number }
        Returns: LoteCargaVT
      }
      vt_aprovar_divergencia: {
        Args: { p_anterior_id: string; p_novo_id: string; p_colaborador_id: string }
        Returns: string
      }
      vt_confirmar_lote: {
        Args: { p_lote_id: string; p_versao_esperada: number }
        Returns: LoteCargaVT
      }
      vt_confirmar_substituto: {
        Args: {
          p_anterior_id: string
          p_versao_esperada_anterior: number
          p_novo_id: string
          p_versao_esperada_novo: number
        }
        Returns: LoteCargaVT
      }
    }
  }
}
