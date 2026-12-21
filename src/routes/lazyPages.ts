import { lazy, type ComponentType } from 'react'

function lazyNamed<T extends Record<string, ComponentType<unknown>>>(
  factory: () => Promise<T>,
  name: keyof T
) {
  return lazy(() => factory().then((mod) => ({ default: mod[name] as ComponentType<unknown> })))
}

// RH
export const OcorrenciasPage = lazyNamed(() => import('@/pages/rh/OcorrenciasPage'), 'OcorrenciasPage')
export const OcorrenciaFormPage = lazyNamed(() => import('@/pages/rh/OcorrenciaFormPage'), 'OcorrenciaFormPage')
export const OcorrenciaDetailPage = lazyNamed(() => import('@/pages/rh/OcorrenciaDetailPage'), 'OcorrenciaDetailPage')
export const ColaboradorDetailPage = lazyNamed(() => import('@/pages/rh/ColaboradorDetailPage'), 'ColaboradorDetailPage')
export const ColaboradorFormPage = lazyNamed(() => import('@/pages/rh/ColaboradorFormPage'), 'ColaboradorFormPage')
export const ImportarRhPage = lazyNamed(() => import('@/pages/rh/ImportarPage'), 'ImportarPage')
export const ModelosPage = lazyNamed(() => import('@/pages/rh/ModelosPage'), 'ModelosPage')
export const AlertasPage = lazyNamed(() => import('@/pages/rh/AlertasPage'), 'AlertasPage')
export const FaltasAtestadosFlitPage = lazyNamed(() => import('@/pages/rh/FaltasAtestadosFlitPage'), 'FaltasAtestadosFlitPage')

// VR
export const VrProjetosPage = lazyNamed(() => import('@/pages/vr/VrProjetosPage'), 'VrProjetosPage')
export const VrProjetoFormPage = lazyNamed(() => import('@/pages/vr/VrProjetoFormPage'), 'VrProjetoFormPage')
export const VrProjetoDetailPage = lazyNamed(() => import('@/pages/vr/VrProjetoDetailPage'), 'VrProjetoDetailPage')
export const VrLifecardPage = lazyNamed(() => import('@/pages/vr/VrLifecardPage'), 'VrLifecardPage')

// Benefícios — rotinas independentes dos projetos VR
export const ComunicadoPagamentoPage = lazyNamed(() => import('@/pages/beneficios/ComunicadoPagamentoPage'), 'ComunicadoPagamentoPage')
export const OdontoprevPage = lazyNamed(() => import('@/pages/beneficios/OdontoprevPage'), 'OdontoprevPage')

// VT (Vale-Transporte — Fase 1)
export const VtPage = lazyNamed(() => import('@/pages/vt/VtPage'), 'VtPage')

// CEU
export const CeuItensPage = lazyNamed(() => import('@/pages/ceu/CeuItensPage'), 'CeuItensPage')
export const CeuItemFormPage = lazyNamed(() => import('@/pages/ceu/CeuItemFormPage'), 'CeuItemFormPage')
export const CeuMovimentacoesPage = lazyNamed(() => import('@/pages/ceu/CeuMovimentacoesPage'), 'CeuMovimentacoesPage')
export const CeuEntregaFormPage = lazyNamed(() => import('@/pages/ceu/CeuEntregaFormPage'), 'CeuEntregaFormPage')
export const CeuLancamentoRapidoPage = lazyNamed(() => import('@/pages/ceu/CeuLancamentoRapidoPage'), 'CeuLancamentoRapidoPage')
export const CeuTamanhosPage = lazyNamed(() => import('@/pages/ceu/CeuTamanhosPage'), 'CeuTamanhosPage')
export const CeuRelatoriosPage = lazyNamed(() => import('@/pages/ceu/CeuRelatoriosPage'), 'CeuRelatoriosPage')
export const CeuCrachasPage = lazyNamed(() => import('@/pages/ceu/CeuCrachasPage'), 'CeuCrachasPage')
export const QuadroColaboradoresPage = lazyNamed(() => import('@/pages/QuadroColaboradoresPage'), 'QuadroColaboradoresPage')
export const CeuImportarPage = lazyNamed(() => import('@/pages/ceu/CeuImportarPage'), 'CeuImportarPage')

// Adicionais
export const AdicionaisContratosPage = lazyNamed(() => import('@/pages/adicionais/AdicionaisContratosPage'), 'AdicionaisContratosPage')
export const AdicionaisVinculosPage = lazyNamed(() => import('@/pages/adicionais/AdicionaisVinculosPage'), 'AdicionaisVinculosPage')
export const AdicionaisCalendarioPage = lazyNamed(() => import('@/pages/adicionais/AdicionaisCalendarioPage'), 'AdicionaisCalendarioPage')
export const AdicionaisFeriadosPage = lazyNamed(() => import('@/pages/adicionais/AdicionaisFeriadosPage'), 'AdicionaisFeriadosPage')
export const AdicionaisRelatorioPage = lazyNamed(() => import('@/pages/adicionais/AdicionaisRelatorioPage'), 'AdicionaisRelatorioPage')
export const ImportarPontoPage = lazyNamed(() => import('@/pages/adicionais/PontoFlitPage'), 'PontoFlitPage')

// Extras
export const ExtrasLancamentosPage = lazyNamed(() => import('@/pages/extras/ExtrasLancamentosPage'), 'ExtrasLancamentosPage')
export const ExtrasFormPage = lazyNamed(() => import('@/pages/extras/ExtrasFormPage'), 'ExtrasFormPage')
export const ExtrasBalancoPage = lazyNamed(() => import('@/pages/extras/ExtrasBalancoPage'), 'ExtrasBalancoPage')
export const ExtrasRelatorioPage = lazyNamed(() => import('@/pages/extras/ExtrasRelatorioPage'), 'ExtrasRelatorioPage')
export const ExtrasRecibosPage = lazyNamed(() => import('@/pages/extras/ExtrasRecibosPage'), 'ExtrasRecibosPage')
export const ExtrasCategoriasPage = lazyNamed(() => import('@/pages/extras/ExtrasCategoriasPage'), 'ExtrasCategoriasPage')
export const ExtrasPlantaoPage = lazyNamed(() => import('@/pages/extras/ExtrasPlantaoPage'), 'ExtrasPlantaoPage')
export const MobileFaltaPage = lazyNamed(() => import('@/pages/extras/MobileFaltaPage'), 'MobileFaltaPage')

// Escalas
export const EscalasPage = lazyNamed(() => import('@/pages/escalas/EscalasPage'), 'EscalasPage')
export const EscalasImportarPage = lazyNamed(() => import('@/pages/escalas/EscalasImportarPage'), 'EscalasImportarPage')
export const EscalasLocaisPage = lazyNamed(() => import('@/pages/escalas/EscalasLocaisPage'), 'EscalasLocaisPage')
export const EscalasMapeamentoPage = lazyNamed(() => import('@/pages/escalas/EscalasMapeamentoPage'), 'EscalasMapeamentoPage')

// Férias
export const FeriasPage = lazyNamed(() => import('@/pages/ferias/FeriasPage'), 'FeriasPage')
export const FeriasColaboradorPage = lazyNamed(() => import('@/pages/ferias/FeriasColaboradorPage'), 'FeriasColaboradorPage')
export const FeriasFeristasPage = lazyNamed(() => import('@/pages/ferias/FeriasFeristasPage'), 'FeriasFeristasPage')
export const FeriasAlocacaoPage = lazyNamed(() => import('@/pages/ferias/FeriasAlocacaoPage'), 'FeriasAlocacaoPage')
export const FeriasProgramacaoPage = lazyNamed(() => import('@/pages/ferias/FeriasProgramacaoPage'), 'FeriasProgramacaoPage')
export const FeriasImportarPage = lazyNamed(() => import('@/pages/ferias/FeriasImportarPage'), 'FeriasImportarPage')
export const FeriasNotificacoesPage = lazyNamed(() => import('@/pages/ferias/FeriasNotificacoesPage'), 'FeriasNotificacoesPage')

// BI
export const BiPerformanceLabPage = lazyNamed(() => import('@/pages/bi/BiPerformanceLabPage'), 'BiPerformanceLabPage')

// Outros
export const RelatoriosPage = lazyNamed(() => import('@/pages/RelatoriosPage'), 'RelatoriosPage')
export const DepartamentosPage = lazyNamed(() => import('@/pages/DepartamentosPage'), 'DepartamentosPage')
export const EmpresasPage = lazyNamed(() => import('@/pages/EmpresasPage'), 'EmpresasPage')
export const ImportarEContadorPage = lazyNamed(() => import('@/pages/ImportarEContadorPage'), 'ImportarEContadorPage')
export const ConfiguracoesPage = lazyNamed(() => import('@/pages/ConfiguracoesPage'), 'ConfiguracoesPage')
export const AuditoriaPage = lazyNamed(() => import('@/pages/AuditoriaPage'), 'AuditoriaPage')
export const MateriaisContratosPage = lazyNamed(() => import('@/pages/materiais/MateriaisContratosPage'), 'MateriaisContratosPage')
export const MateriaisKitPage = lazyNamed(() => import('@/pages/materiais/MateriaisKitPage'), 'MateriaisKitPage')
export const MateriaisCatalogoPage = lazyNamed(() => import('@/pages/materiais/MateriaisCatalogoPage'), 'MateriaisCatalogoPage')
export const MateriaisFornecedoresPage = lazyNamed(() => import('@/pages/materiais/MateriaisFornecedoresPage'), 'MateriaisFornecedoresPage')
export const MateriaisAlteracoesKitPage = lazyNamed(() => import('@/pages/materiais/MateriaisAlteracoesKitPage'), 'MateriaisAlteracoesKitPage')
export const MateriaisPedidosPage = lazyNamed(() => import('@/pages/materiais/MateriaisPedidosPage'), 'MateriaisPedidosPage')
export const MateriaisPedidoDetalhePage = lazyNamed(() => import('@/pages/materiais/MateriaisPedidoDetalhePage'), 'MateriaisPedidoDetalhePage')
export const MateriaisValidacaoPage = lazyNamed(() => import('@/pages/materiais/MateriaisValidacaoPage'), 'MateriaisValidacaoPage')
export const MateriaisPainelPage = lazyNamed(() => import('@/pages/materiais/MateriaisPainelPage'), 'MateriaisPainelPage')
export const MateriaisSemPedidoPage = lazyNamed(() => import('@/pages/materiais/MateriaisSemPedidoPage'), 'MateriaisSemPedidoPage')
export const MateriaisComprasPage = lazyNamed(() => import('@/pages/materiais/MateriaisComprasPage'), 'MateriaisComprasPage')
export const MateriaisChegadasPage = lazyNamed(() => import('@/pages/materiais/MateriaisChegadasPage'), 'MateriaisChegadasPage')
export const MateriaisSeparacaoPage = lazyNamed(() => import('@/pages/materiais/MateriaisSeparacaoPage'), 'MateriaisSeparacaoPage')
export const MateriaisCompraDetalhePage = lazyNamed(() => import('@/pages/materiais/MateriaisCompraDetalhePage'), 'MateriaisCompraDetalhePage')
export const CeuPedidosPage = lazyNamed(() => import('@/pages/ceu/CeuPedidosPage'), 'CeuPedidosPage')
export const PedidoLiderPage = lazyNamed(() => import('@/pages/materiais/PedidoLiderPage'), 'PedidoLiderPage')
export const PermissoesPage = lazyNamed(() => import('@/pages/PermissoesPage'), 'PermissoesPage')
