import type { NivelAcesso, PermissaoPerfil } from '@/types/database'

// Cache global de permissões carregadas do banco.
// O hook usePermissoes atualiza essa cache após carregar/salvar.
let permissoesCache: PermissaoPerfil[] = []

export function setPermissoesCache(permissoes: PermissaoPerfil[]) {
  permissoesCache = permissoes
}

export function getPermissoesCache(): PermissaoPerfil[] {
  return permissoesCache
}

// Perfis legados são mapeados para os novos equivalentes de poder.
const isAdm = (p: NivelAcesso) => p === 'adm' || p === 'admin'

// ============================================================
// MAPA ÚNICO DE PERMISSÕES PADRÃO (fallbacks)
// ------------------------------------------------------------
// Usado quando NÃO existe linha explícita em permissoes_perfil para a
// combinação (perfil, recurso, acao). A tela Permissões exibe esses mesmos
// valores como estado efetivo — o que o admin vê é o que o sistema aplica.
// admin/adm não aparecem aqui: eles têm acesso total sempre.
// ============================================================

export const PERMISSOES_PADRAO: Partial<Record<string, Partial<Record<string, NivelAcesso[]>>>> = {
  empresa: {
    editar: ['gestor', 'dp1', 'dp2', 'financeiro'],
    excluir: [],
  },
  departamento: {
    editar: ['gestor', 'dp1', 'dp2', 'mesa', 'financeiro'],
    excluir: ['gestor', 'financeiro'],
    importar: ['gestor', 'rh', 'dp1', 'dp2', 'mesa'],
  },
  colaborador: {
    editar_basico: ['gestor', 'rh', 'dp1', 'dp2', 'mesa'],
    editar_completo: ['gestor', 'rh', 'dp1', 'dp2'],
    ver_cpf_completo: ['gestor', 'rh', 'dp1', 'dp2', 'financeiro'],
    cadastrar: ['rh', 'dp1', 'dp2'],
    excluir: ['dp1', 'dp2'],
    importar: ['dp1', 'dp2'],
    exportar: ['gestor', 'rh', 'dp1', 'dp2', 'mesa'],
  },
  econtador: {
    gerenciar: ['dp1', 'dp2'],
  },
  ocorrencia: {
    editar: ['gestor', 'rh', 'dp1', 'dp2', 'mesa'],
    cancelar: ['gestor', 'rh', 'dp1', 'mesa'],
    criar: ['gestor', 'rh', 'dp1', 'dp2', 'mesa', 'inspetoria', 'financeiro'],
    ver_detalhes: ['gestor', 'rh', 'dp1', 'dp2', 'mesa', 'inspetoria', 'financeiro'],
    aprovar: ['gestor', 'rh', 'dp1', 'dp2'],
    validar: ['dp1', 'dp2'],
    anexar: ['gestor', 'rh', 'dp1', 'dp2', 'mesa', 'inspetoria'],
    adicionar_testemunha: ['gestor', 'rh', 'dp1', 'dp2', 'mesa', 'inspetoria'],
    gerar_pdf: ['gestor', 'rh', 'dp1', 'dp2', 'mesa', 'inspetoria'],
    gerenciar_modelos: ['gestor', 'rh', 'dp1', 'dp2'],
  },
  extras: {
    editar: ['mesa', 'inspetoria'],
    excluir: ['mesa', 'inspetoria'],
    editar_categoria: ['mesa', 'inspetoria', 'financeiro'],
    excluir_categoria: ['mesa', 'financeiro'],
    gerenciar_recibo: ['mesa', 'dp1', 'financeiro', 'inspetoria'],
    marcar_pago: ['financeiro', 'inspetoria'],
    cancelar_recibo: ['financeiro'],
    ver_relatorio: ['mesa', 'financeiro'],
    ver_balanco: [],
    enviar_comunicacao: ['mesa', 'inspetoria'],
  },
  vr: {
    visualizar: ['dp1', 'dp2'],
    gerenciar: ['dp2'],
  },
  adicionais: {
    editar_contrato: ['gestor', 'dp2', 'mesa', 'financeiro'],
    editar_vinculo: ['dp1', 'dp2', 'mesa'],
    editar_calendario: ['dp2', 'mesa'],
    ver_relatorio: ['dp1', 'mesa', 'financeiro'],
  },
  alertas: {
    gerenciar: ['dp1'],
  },
  configuracoes: {
    ver: ['gestor'],
    configurar_token: ['dp2'],
  },
  auditoria: {
    ver: ['gestor'],
  },
  ceu: {
    registrar_entrega: ['gestor', 'dp1', 'dp2', 'mesa', 'inspetoria'],
    devolver: ['gestor', 'dp1', 'dp2', 'mesa', 'inspetoria'],
    excluir_entrega: ['gestor', 'dp1', 'dp2'],
    emitir_recibo: ['gestor', 'dp1', 'dp2', 'mesa', 'inspetoria'],
    editar_itens: ['gestor', 'dp1', 'dp2'],
    excluir_itens: ['gestor', 'dp1', 'dp2'],
    importar: ['gestor', 'dp1', 'dp2'],
    ver_relatorios: ['gestor', 'dp1', 'dp2', 'mesa', 'inspetoria'],
    emitir_cracha: ['dp2', 'mesa', 'dp3'],
    // Aba CEU → Pedidos (migrations 122/123): inspetor confere, Beth atende
    conferir_pedido: ['gestor', 'inspetoria'],
    atender_pedido: ['gestor', 'dp2'],
  },
  // Módulo Materiais (migrations 121 a 123). As funções pode_*() do banco têm
  // listas fixas que espelham este mapa; ampliar exige migration.
  materiais: {
    editar_catalogo: ['gestor'], // itens, variações, preços, nomes antigos
    // Fornecedores (cadastro único): mesa, dp2 e financeiro cadastram (decisão
    // de 09/10/2026). Banco: pode_gerenciar_fornecedores() (121). dp2 e
    // financeiro entram só na aba Fornecedores (rota/menu.materiais_fornecedores).
    gerenciar_fornecedores: ['gestor', 'mesa', 'dp2', 'financeiro'],
    editar_kit: ['gestor'], // edição direta do Kit Mensal
    // Kit de uniforme/EPI do contrato (peças que o líder vê no link). Banco:
    // pode_editar_kit_uniforme() (migration 129) = admin, adm, gestor, dp2.
    editar_kit_uniforme: ['gestor', 'dp2'],
    editar_rota: ['gestor', 'mesa'], // rota padrão do contrato
    alterar_rota_pedido: ['gestor', 'mesa'], // rota do dia de um pedido (override)
    solicitar_alteracao_kit: ['mesa', 'inspetoria'],
    decidir_alteracao_kit: ['gestor'],
    gerenciar_links: ['gestor'],
    ver_sem_pedido: ['gestor', 'inspetoria', 'mesa'],
    preencher_pelo_kit: ['gestor', 'inspetoria'],
    validar: ['gestor', 'inspetoria'],
    aprovar: ['gestor'],
    pedido_extra: ['mesa', 'inspetoria'],
    reabrir_pedido: ['gestor', 'mesa'],
    // Fase 2 (migrations 146/147, decisões 2 e 14 de 17/10/2026). Banco:
    // pode_comprar_materiais() = admin, adm, gestor, mesa; pode_ver_compras_materiais()
    // = quem vê o módulo + financeiro (que entra só na aba Compras —
    // menu/rota.materiais_compras). Nada é gerado sozinho: o comprador clica.
    comprar: ['gestor', 'mesa'],
    // Marco B (tela Chegadas): registrar o que o fornecedor entregou e confirmar o
    // "remanejamento feito" (migration 151). Banco: pode_registrar_chegada_materiais()
    // = admin, adm, gestor, mesa. O financeiro só consulta.
    registrar_chegada: ['gestor', 'mesa'],
    // Migration 154: separar no depósito da Plena o que chegou dos fornecedores de depósito (aba
    // Separação). Banco: pode_movimentar_estoque_materiais() = admin, adm, gestor, mesa, inspetoria.
    separar_deposito: ['gestor', 'mesa', 'inspetoria'],
    ver_compras: ['gestor', 'mesa', 'inspetoria', 'financeiro'],
  },
  ferias: {
    importar: ['gestor', 'rh', 'dp1', 'dp2', 'mesa'],
    exportar: ['gestor', 'rh', 'dp1', 'dp2', 'mesa'],
    gerenciar: ['gestor', 'rh', 'dp1', 'dp2'],
  },
  // Módulo VT (Vale-Transporte) Fase 1, migration 155. admin/adm têm bypass.
  // Migration 163: dp3 (estagiária) passa a VISUALIZAR o VT (só leitura).
  vt: {
    gerenciar: ['gestor', 'mesa', 'dp1', 'dp2'],
    visualizar: ['gestor', 'mesa', 'dp1', 'dp2', 'financeiro', 'dp3'],
  },
}

function temPermissaoDinamica(perfil: NivelAcesso, recurso: string, acao: string): boolean | null {
  if (perfil === 'admin' || perfil === 'adm') return true

  if (permissoesCache.length === 0) return null

  const permissaoTodos = permissoesCache.find(
    (p) => p.perfil === perfil && p.recurso === 'todos' && p.acao === 'todos'
  )
  if (permissaoTodos?.permitido) return true

  const permissao = permissoesCache.find(
    (p) => p.perfil === perfil && p.recurso === recurso && p.acao === acao
  )

  return permissao ? permissao.permitido : null
}

/**
 * Valor efetivo da permissão: linha explícita do banco quando existe;
 * caso contrário, o padrão do PERMISSOES_PADRAO. É o mesmo valor que a
 * tela Permissões exibe — fonte única de verdade para ações internas.
 */
export function temPermissaoComPadrao(perfil: NivelAcesso, recurso: string, acao: string): boolean {
  const dinamica = temPermissaoDinamica(perfil, recurso, acao)
  if (dinamica !== null) return dinamica
  return PERMISSOES_PADRAO[recurso]?.[acao]?.includes(perfil) ?? false
}

/** Verifica permissão dinâmica de forma definitiva (usada por ProtectedRoute e menus). */
export function verificarPermissao(perfil: NivelAcesso, recurso: string, acao: string): boolean {
  return temPermissaoDinamica(perfil, recurso, acao) ?? false
}

// ================= DADOS MESTRES =================

/** Quem pode cadastrar/editar empresa (1.11) */
export const podeEditarEmpresa = (p: NivelAcesso) => temPermissaoComPadrao(p, 'empresa', 'editar')

/** Quem pode excluir empresa (1.12) */
export const podeExcluirEmpresa = (p: NivelAcesso) => temPermissaoComPadrao(p, 'empresa', 'excluir')

/** Quem pode cadastrar/editar departamento (1.14) */
export const podeEditarDepartamento = (p: NivelAcesso) => temPermissaoComPadrao(p, 'departamento', 'editar')

/** Quem pode excluir departamento (1.15) */
export const podeExcluirDepartamento = (p: NivelAcesso) => temPermissaoComPadrao(p, 'departamento', 'excluir')

/** Quem pode importar departamentos via CSV (1.16) */
export const podeImportarDepartamentos = (p: NivelAcesso) => temPermissaoComPadrao(p, 'departamento', 'importar')

/** Quem pode editar dados básicos do colaborador (1.4) */
export const podeEditarColaboradorBasico = (p: NivelAcesso) => temPermissaoComPadrao(p, 'colaborador', 'editar_basico')

/** Quem pode editar dados completos/sensíveis do colaborador (1.5) */
export const podeEditarColaboradorCompleto = (p: NivelAcesso) => temPermissaoComPadrao(p, 'colaborador', 'editar_completo')

/** Quem pode ver o CPF sem máscara (listagem e ficha) — decisão da gestão, 01/08/2026: inclui financeiro */
export const podeVerCPFCompleto = (p: NivelAcesso) => temPermissaoComPadrao(p, 'colaborador', 'ver_cpf_completo')

/** Quem pode cadastrar novo colaborador manualmente (1.6) */
export const podeCadastrarColaborador = (p: NivelAcesso) => temPermissaoComPadrao(p, 'colaborador', 'cadastrar')

/** Quem pode excluir colaborador (1.7) */
export const podeExcluirColaborador = (p: NivelAcesso) => temPermissaoComPadrao(p, 'colaborador', 'excluir')

/** Quem pode importar colaboradores do e-Contador (1.8) */
export const podeImportarColaboradores = (p: NivelAcesso) => temPermissaoComPadrao(p, 'colaborador', 'importar')

/** Quem pode exportar dados de colaboradores (1.9) */
export const podeExportarColaboradores = (p: NivelAcesso) => temPermissaoComPadrao(p, 'colaborador', 'exportar')

// ================= E-CONTADOR / INTEGRAÇÃO =================

/** Quem pode configurar token e executar importações do e-Contador (2.1, 2.3) */
export const podeGerenciarEContador = (p: NivelAcesso) => temPermissaoComPadrao(p, 'econtador', 'gerenciar')

// ================= OCORRÊNCIAS =================

/** Quem pode criar/editar ocorrências (3.3, 3.4) */
export const podeEditarOcorrencia = (p: NivelAcesso) => temPermissaoComPadrao(p, 'ocorrencia', 'editar')

/** Quem pode cancelar ocorrência (3.5) */
export const podeCancelarOcorrencia = (p: NivelAcesso) => temPermissaoComPadrao(p, 'ocorrencia', 'cancelar')

/** Quem pode criar nova ocorrência (3.3) */
export const podeCriarOcorrencia = (p: NivelAcesso) => temPermissaoComPadrao(p, 'ocorrencia', 'criar')

/** Quem pode visualizar detalhes da ocorrência (3.2) */
export const podeVerDetalhesOcorrencia = (p: NivelAcesso) => temPermissaoComPadrao(p, 'ocorrencia', 'ver_detalhes')

/** Quem pode aprovar/ativar ocorrência (3.10) */
export const podeAprovarOcorrencia = (p: NivelAcesso) => temPermissaoComPadrao(p, 'ocorrencia', 'aprovar')

/** Quem pode validar os documentos de uma ocorrência Aguardando Validação (decisão da gestão: só admin/adm/dp1/dp2) */
export const podeValidarOcorrencia = (p: NivelAcesso) => temPermissaoComPadrao(p, 'ocorrencia', 'validar')

/** Quem pode anexar documentos em ocorrência (3.6) */
export const podeAnexarOcorrencia = (p: NivelAcesso) => temPermissaoComPadrao(p, 'ocorrencia', 'anexar')

/** Quem pode adicionar testemunhas em ocorrência (3.7) */
export const podeAdicionarTestemunha = (p: NivelAcesso) => temPermissaoComPadrao(p, 'ocorrencia', 'adicionar_testemunha')

/** Quem pode gerenciar modelos de ocorrência (3.11) */
export const podeGerenciarModelosOcorrencia = (p: NivelAcesso) => temPermissaoComPadrao(p, 'ocorrencia', 'gerenciar_modelos')

/** Quem pode gerar PDF da ocorrência (3.8) */
export const podeGerarPDFOcorrencia = (p: NivelAcesso) => temPermissaoComPadrao(p, 'ocorrencia', 'gerar_pdf')

// ================= EXTRAS =================

/** Quem pode criar/editar/cancelar extras (8.2, 8.3, 8.4) */
export const podeEditarExtra = (p: NivelAcesso) => temPermissaoComPadrao(p, 'extras', 'editar')

/** Quem pode excluir um extra lançado errado */
export const podeExcluirExtra = (p: NivelAcesso) => temPermissaoComPadrao(p, 'extras', 'excluir')

/** Quem pode criar/editar categorias de valor (8.7) */
export const podeEditarCategoriaExtra = (p: NivelAcesso) => temPermissaoComPadrao(p, 'extras', 'editar_categoria')

/** Quem pode excluir categoria de valor (8.8) */
export const podeExcluirCategoriaExtra = (p: NivelAcesso) => temPermissaoComPadrao(p, 'extras', 'excluir_categoria')

/** Quem pode gerar/assinar recibos de extras (8.10, 8.11, 8.12) */
export const podeGerenciarReciboExtra = (p: NivelAcesso) => temPermissaoComPadrao(p, 'extras', 'gerenciar_recibo')

/** Quem pode marcar extras como "Pago" (8.13) */
export const podeMarcarExtraComoPago = (p: NivelAcesso) => temPermissaoComPadrao(p, 'extras', 'marcar_pago')

/** Quem pode cancelar/excluir recibo (8.14) */
export const podeCancelarReciboExtra = (p: NivelAcesso) => temPermissaoComPadrao(p, 'extras', 'cancelar_recibo')

/** Quem pode visualizar relatório de extras (8.18) */
export const podeVerRelatorioExtras = (p: NivelAcesso) => temPermissaoComPadrao(p, 'extras', 'ver_relatorio')

/** Quem pode visualizar balanço de extras (8.15) */
export const podeVerBalancoExtras = (p: NivelAcesso) => temPermissaoComPadrao(p, 'extras', 'ver_balanco')

/** Quem pode enviar comunicação de extras (8.16, 8.17) */
export const podeEnviarComunicacaoExtras = (p: NivelAcesso) => temPermissaoComPadrao(p, 'extras', 'enviar_comunicacao')

// ================= VR =================

/** Quem pode visualizar projetos VR (6.1) */
export const podeVisualizarVR = (p: NivelAcesso) => temPermissaoComPadrao(p, 'vr', 'visualizar')

/** Quem pode criar/editar/excluir projeto VR e executar todas as ações de cálculo (6.2+) */
export const podeGerenciarVR = (p: NivelAcesso) => temPermissaoComPadrao(p, 'vr', 'gerenciar')

// ================= CEU =================

/** Quem pode registrar entregas (nova entrega / lançamento rápido) */
export const podeRegistrarEntregaCEU = (p: NivelAcesso) => temPermissaoComPadrao(p, 'ceu', 'registrar_entrega')

/** Quem pode registrar devolução de itens */
export const podeDevolverCEU = (p: NivelAcesso) => temPermissaoComPadrao(p, 'ceu', 'devolver')

/** Quem pode excluir entregas */
export const podeExcluirEntregaCEU = (p: NivelAcesso) => temPermissaoComPadrao(p, 'ceu', 'excluir_entrega')

/** Quem pode emitir recibos de entrega */
export const podeEmitirReciboCEU = (p: NivelAcesso) => temPermissaoComPadrao(p, 'ceu', 'emitir_recibo')

/** Quem pode cadastrar/editar itens do CEU */
export const podeEditarItemCEU = (p: NivelAcesso) => temPermissaoComPadrao(p, 'ceu', 'editar_itens')

/** Quem pode excluir itens do CEU */
export const podeExcluirItemCEU = (p: NivelAcesso) => temPermissaoComPadrao(p, 'ceu', 'excluir_itens')

/** Quem pode importar planilha de itens */
export const podeImportarCEU = (p: NivelAcesso) => temPermissaoComPadrao(p, 'ceu', 'importar')

/** Quem pode visualizar relatórios do CEU */
export const podeVerRelatoriosCEU = (p: NivelAcesso) => temPermissaoComPadrao(p, 'ceu', 'ver_relatorios')

/** Quem pode emitir crachás (admin/adm sempre; padrão dp2, mesa e dp3 — a estagiária dp3 só faz isso) */
export const podeEmitirCrachaCEU = (p: NivelAcesso) => temPermissaoComPadrao(p, 'ceu', 'emitir_cracha')

/** Quem confere (tamanho/quantidade) os pedidos da aba CEU → Pedidos */
export const podeConferirPedidoCEU = (p: NivelAcesso) => temPermissaoComPadrao(p, 'ceu', 'conferir_pedido')

/** Quem atende (marca como atendido) a fila de pedidos do CEU */
export const podeAtenderPedidoCEU = (p: NivelAcesso) => temPermissaoComPadrao(p, 'ceu', 'atender_pedido')

// ================= MATERIAIS =================

/** Itens, variações, preços e nomes antigos do catálogo (fornecedores: ação própria) */
export const podeEditarCatalogoMateriais = (p: NivelAcesso) => temPermissaoComPadrao(p, 'materiais', 'editar_catalogo')

/** Quem cadastra/edita fornecedores (cadastro único do módulo Materiais) */
export const podeGerenciarFornecedoresMateriais = (p: NivelAcesso) => temPermissaoComPadrao(p, 'materiais', 'gerenciar_fornecedores')

/** Edição direta do Kit Mensal */
export const podeEditarKitMateriais = (p: NivelAcesso) => temPermissaoComPadrao(p, 'materiais', 'editar_kit')

/** Kit de uniforme/EPI do contrato (peças do link do líder) */
export const podeEditarKitUniforme = (p: NivelAcesso) => temPermissaoComPadrao(p, 'materiais', 'editar_kit_uniforme')

/** Rota padrão do contrato */
export const podeEditarRotaMateriais = (p: NivelAcesso) => temPermissaoComPadrao(p, 'materiais', 'editar_rota')

/** Rota do dia de um pedido específico */
export const podeAlterarRotaPedidoMateriais = (p: NivelAcesso) => temPermissaoComPadrao(p, 'materiais', 'alterar_rota_pedido')

/** Solicitar alteração do kit (vale após aprovação do gestor) */
export const podeSolicitarAlteracaoKit = (p: NivelAcesso) => temPermissaoComPadrao(p, 'materiais', 'solicitar_alteracao_kit')

/** Decidir alterações de kit */
export const podeDecidirAlteracaoKit = (p: NivelAcesso) => temPermissaoComPadrao(p, 'materiais', 'decidir_alteracao_kit')

/** Gerar/ver/regenerar o link e o QR dos contratos */
export const podeGerenciarLinksMateriais = (p: NivelAcesso) => temPermissaoComPadrao(p, 'materiais', 'gerenciar_links')

/** Ver a lista "Contratos que ainda não pediram" */
export const podeVerSemPedidoMateriais = (p: NivelAcesso) => temPermissaoComPadrao(p, 'materiais', 'ver_sem_pedido')

/** "Preencher pelo kit" um contrato que não pediu */
export const podePreencherPeloKitMateriais = (p: NivelAcesso) => temPermissaoComPadrao(p, 'materiais', 'preencher_pelo_kit')

/** Validar exceções dos pedidos de produtos */
export const podeValidarMateriais = (p: NivelAcesso) => temPermissaoComPadrao(p, 'materiais', 'validar')

/** Aprovação final dos pedidos de produtos */
export const podeAprovarMateriais = (p: NivelAcesso) => temPermissaoComPadrao(p, 'materiais', 'aprovar')

/** Lançar pedido extra/operacional (ferista, faltista, urgência) */
export const podeCriarPedidoExtraMateriais = (p: NivelAcesso) => temPermissaoComPadrao(p, 'materiais', 'pedido_extra')

/** Reabrir o link de um contrato fora da janela 1–15 */
export const podeReabrirPedidoMateriais = (p: NivelAcesso) => temPermissaoComPadrao(p, 'materiais', 'reabrir_pedido')

/** Preparar, gerar, enviar e cancelar a compra do mês ao fornecedor (Fase 2) */
export const podeComprarMateriais = (p: NivelAcesso) => temPermissaoComPadrao(p, 'materiais', 'comprar')

/** Registrar a chegada do fornecedor e confirmar o remanejamento (tela Chegadas — Marco B) */
export const podeRegistrarChegadaMateriais = (p: NivelAcesso) => temPermissaoComPadrao(p, 'materiais', 'registrar_chegada')

/** Separar por posto, no depósito da Plena, o que chegou dos fornecedores de depósito (migration 154) */
export const podeSepararDepositoMateriais = (p: NivelAcesso) => temPermissaoComPadrao(p, 'materiais', 'separar_deposito')

/** Consultar as compras (o financeiro confere com valores, sem alterar) */
export const podeVerComprasMateriais = (p: NivelAcesso) => temPermissaoComPadrao(p, 'materiais', 'ver_compras')

// ================= ADICIONAIS CONTRATUAIS =================

/** Quem pode criar/editar/excluir contratos (7.2, 7.3) */
export const podeEditarContratoAdicional = (p: NivelAcesso) => temPermissaoComPadrao(p, 'adicionais', 'editar_contrato')

/** Quem pode criar/editar/excluir vínculos (7.5, 7.6) */
export const podeEditarVinculoAdicional = (p: NivelAcesso) => temPermissaoComPadrao(p, 'adicionais', 'editar_vinculo')

/** Quem pode preencher/editar calendário e importar ponto (7.8, 7.9) */
export const podeEditarCalendarioAdicional = (p: NivelAcesso) => temPermissaoComPadrao(p, 'adicionais', 'editar_calendario')

/** Quem pode visualizar/exportar relatório de adicionais (7.10, 7.11) */
export const podeVerRelatorioAdicionais = (p: NivelAcesso) => temPermissaoComPadrao(p, 'adicionais', 'ver_relatorio')

// ================= ALERTAS =================

/** Quem pode visualizar e gerenciar alertas (4.1, 4.2, 4.3) */
export const podeGerenciarAlertas = (p: NivelAcesso) => temPermissaoComPadrao(p, 'alertas', 'gerenciar')

// ================= FÉRIAS =================

/** Quem pode importar a planilha de férias do Flit */
export const podeImportarFerias = (p: NivelAcesso) => temPermissaoComPadrao(p, 'ferias', 'importar')

/** Quem pode exportar a visão geral de férias para Excel */
export const podeExportarFerias = (p: NivelAcesso) => temPermissaoComPadrao(p, 'ferias', 'exportar')

/** Quem pode lançar previsões de férias do RH e registrar notificações */
export const podeGerenciarFerias = (p: NivelAcesso) => temPermissaoComPadrao(p, 'ferias', 'gerenciar')

// ================= VALE-TRANSPORTE (Fase 1, migration 155) =================

/** Quem pode gerenciar o VT: marcar optantes/tipo de bilhete, trajetos e bilhetes */
export const podeGerenciarVT = (p: NivelAcesso) => temPermissaoComPadrao(p, 'vt', 'gerenciar')

/** Quem pode visualizar o módulo VT (financeiro e dp3 só consultam) */
export const podeVisualizarVT = (p: NivelAcesso) => temPermissaoComPadrao(p, 'vt', 'visualizar')

// ================= CONFIGURAÇÕES =================

/** Quem pode visualizar configurações (9.1) */
export const podeVerConfiguracoes = (p: NivelAcesso) => temPermissaoComPadrao(p, 'configuracoes', 'ver')

/** Quem pode configurar token do e-Contador (9.2) */
export const podeConfigurarTokenEContador = (p: NivelAcesso) => temPermissaoComPadrao(p, 'configuracoes', 'configurar_token')

// ================= AUDITORIA =================

/** Quem pode visualizar auditoria/logs (9.4) */
export const podeVerAuditoria = (p: NivelAcesso) => temPermissaoComPadrao(p, 'auditoria', 'ver')

// ================= PERMISSÕES (meta) =================

/** Quem pode acessar a tela administrativa de permissões */
export const podeGerenciarPermissoes = (p: NivelAcesso) =>
  isAdm(p)
