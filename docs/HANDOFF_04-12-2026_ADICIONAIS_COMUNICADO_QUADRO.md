# Handoff 04/12/2026 — Adicionais, comunicado de pagamento e aniversário no quadro

Leia antes: `AGENTS.md`, especialmente as regras de Adicionais, Quadro de colaboradores e deploy.

## 1. Estado final: tudo implementado e publicado

O pacote foi entregue no commit de código **`85c7295`** (`Adicionais: personaliza vínculos e revisa comunicados`). O commit seguinte contém somente este handoff. Os dois foram enviados para `origin/main` nesta sessão.

Não há alteração de código pendente deste pacote e **não é necessário outro deploy por causa da documentação**.

### Adicionais — adicionais por vínculo e cópia do período

- `vinculos_adicionais.adicionais text[]` permite personalizar os adicionais de cada vínculo:
  - `NULL`/ausente = herda os flags atuais do contrato;
  - `[]` = nenhum adicional;
  - lista preenchida = somente os tipos escolhidos.
- Vínculos antigos não precisam de backfill nem recriação: continuam herdando do contrato.
- Novo vínculo nasce herdando. A edição oferece "Herdar os adicionais do contrato" ou seleção explícita.
- Calendário, filtro, células do relatório e selo de intrajornada usam os adicionais efetivos do vínculo, não apenas os do contrato.
- Vínculos sequenciais do mesmo colaborador/contrato unem os dias por tipo sem dobrar datas. Vínculos duplicados/sobrepostos não dobram contagens.
- Coberturas usam os adicionais do vínculo que originou a vaga, inclusive para substituto puro.
- A listagem de vínculos pagina em lotes de 1.000 e impede a cópia se a leitura falhou.
- "Copiar do período anterior" usa período 20→19, mostra prévia, ignora destino exato, deixa sobreposição diferente desmarcada para escolha explícita e grava pela RPC `copiar_vinculos_adicionais_periodo`.
- A RPC reconfere perfil, origens e datas no servidor, usa advisory lock contra cópias simultâneas, preserva `adicionais` e é idempotente.

Arquivos principais:

- `src/lib/adicionais/adicionaisDoVinculo.ts`
- `src/lib/adicionais/copiarVinculos.ts`
- `src/lib/adicionais/relatorioAdicionais.ts`
- `src/hooks/useAdicionaisContratuais.ts`
- `src/pages/adicionais/AdicionaisVinculosPage.tsx`
- `src/pages/adicionais/AdicionaisCalendarioPage.tsx`
- `src/pages/adicionais/AdicionaisRelatorioPage.tsx`

### Comunicado de pagamento no 5º dia útil

O texto foi substituído pela opção corporativa escolhida pela gestora:

- esclarece a data do próximo pagamento;
- informa que o 5º dia útil é o prazo regular e **não representa atraso**;
- explica que a antecipação para o 1º dia útil é um reconhecimento, não uma regra;
- apresenta o motivo sem humor nem constrangimento;
- informa nova avaliação no período seguinte e disponibilidade para esclarecimentos.

A exceção de dezembro/2026 permanece: **04/12/2026**. Arquivo: `src/lib/beneficios/comunicadoPagamento.ts`.

### Quadro de colaboradores — aniversário

- Cada cartão mostra **"Aniversário: dd/mm"** na prévia em tela e no documento impresso, inclusive na folha de ferista/faltista.
- Usa `colaboradores.data_nascimento` com parse de data local.
- O ano nunca aparece. Sem data válida/cadastrada: `Aniversário: —`.
- Não exige migration nem gravação.

Arquivos: `src/lib/ceu/quadro.ts` e `src/pages/QuadroColaboradoresPage.tsx`.

## 2. Banco: migration 184 APLICADA

`supabase/migrations/184_adicionais_por_vinculo_e_copia_periodo.sql` foi:

1. validada com `scripts/adicionais/testar-184-transacao.ps1`, sempre com rollback;
2. aplicada via Management API em 04/12/2026, antes do deploy do frontend.

Verificação final em `dados-locais/backup_adicionais_184_2026-12-04/verificacao_aplicacao.json`:

- 1.109 vínculos e 93 contratos preservados;
- coluna `adicionais` presente;
- CHECK `vinculos_adicionais_adicionais_ck` presente;
- RPC presente;
- `execute_authenticated = true`;
- `execute_anon = false`;
- 0 ocorrências de U+FFFD.

Backups e verificações de rollback ficam na mesma pasta. **Não aplicar a 184 novamente como se estivesse pendente.**

## 3. Deploy de produção: já realizado

- Site correto: `plena-corh` (`2a90aecb-278e-4472-b7ff-b07dc521ce25`).
- Deploy: **`6b12f42fdf27afd7a84e5308`**.
- Bundle conferido localmente e em produção: **`assets/index-ZuQ40edV.js`**.
- URL: https://plena-corh.netlify.app/
- Férias continuava desativado; VT liberado.
- A build foi feita numa worktree temporária limpa do commit `85c7295`, removida depois. Arquivos locais alheios foram preservados.

Se o código não mudar, **não fazer outro deploy**. Cada deploy de produção custa 15 créditos.

## 4. Verificações executadas

- `npm run build`: passou na árvore de trabalho e na worktree limpa usada no deploy.
- TypeScript: passou.
- 69 testes focados de Benefícios e Quadro: passaram.
- 135 testes de Adicionais: passaram.
- Suíte SQL da migration 184: passou com rollback.
- Antes do último pacote visual, a suíte integral passou com 2.002 testes.
- Na validação final, duas execuções integrais terminaram com **2.005 passes e 1 falha intermitente** em `src/pages/vt/VtLoteCargaReal.test.tsx`, em testes diferentes relacionados à espera pelo texto `confirmado`. O arquivo inteiro passou isolado com seus 22 testes. Nenhum arquivo do VT foi alterado neste pacote; não tratar como regressão deste trabalho sem nova evidência.
- ESLint dos arquivos alterados: passou.
- `npm run lint` global continua falhando por **117 erros antigos/não relacionados** em scripts de VT, Materiais e dados locais. Não corrigir esses arquivos oportunistamente.

## 5. Próximas ações operacionais

1. Atualizar produção com `Ctrl+F5`.
2. Gerar um comunicado de pagamento e revisar o texto no PDF antes de enviar aos colaboradores.
3. Abrir Colaboradores → Quadro de colaboradores e conferir os aniversários na prévia de impressão. Preencher `data_nascimento` no cadastro de quem aparecer com `Aniversário: —`.
4. Em Adicionais, editar um vínculo somente quando ele precisar de adicionais diferentes do contrato. Na virada do período, revisar a prévia de "Copiar do período anterior" antes de gravar.

Pendências de VT, fora deste pacote:

- continuar a conferência dos 6% no Alterdata;
- a partir de 16/12, importar a Gestão de escalas de 16 a 31/12, usar "Montar 2ª parte", confirmar o lote e gerar Arquivo Riocard e comunicados da 2ª parte.

## 6. Cuidados para o próximo agente

- Não desfazer a regra `NULL = herda; [] = nenhum adicional`: array vazio não é ausência de configuração.
- Não aplicar a migration 184 novamente por desconhecimento; ela já está em produção.
- Não criar vínculos artificiais em produção apenas para testar a cópia.
- Não alterar o texto do comunicado para tom de brincadeira: a gestora rejeitou explicitamente esse estilo.
- Não exibir o ano de nascimento no cartaz.
- Não apagar arquivos não rastreados alheios ao limpar a árvore.
- Deploy somente a partir da `main` limpa e somente quando houver mudança real de código.

## 7. Atualização posterior — valor de van por colaborador (em implementação local)

A gestora pediu que o preço da van seja por colaborador, porque as vans mudam de valor. Foi implementado em 04/12/2026 e **publicado junto com a central de agendas no commit `e952e30` e no deploy `6b133685e1d5d1d15b6bb00e`**:

- a rota manual tem "Valor da van (R$) — este colaborador" em cada condução de van;
- a volta espelhada herda o preço da ida e pode ser editada;
- o valor fica em `PernaItinerarioVT.tarifaCentavos`, na evidência e no hash, sem migration;
- van sem preço continua indeterminada e não pode ser salva;
- "Extra/dia" não deve ser usado para isso;
- teste confirmado: R$ 4,90 por sentido = R$ 9,80/dia; outro colaborador conserva preço diferente.

Arquivos: `src/lib/vt/rotaManual.ts`, `src/pages/vt/VtRotaManual.tsx`, `src/lib/vt/motor/tipos.ts`, `adaptadorItinerario.ts` e `precificarPerna.ts`. Testes: `src/lib/vt/rotaManual.test.ts` e `src/pages/vt/VtRevisaoRota.manual.test.tsx`. Na implementação: 76 testes focados e depois todos os 679 testes do VT passaram; TypeScript, build e lint escopado passaram. A regra também está em `docs/VT_REGRAS_TARIFARIAS.md` §7 e no `AGENTS.md`.

## 8. Atualização posterior — central de agendas a reenviar (em implementação local)

Foi aprovada e implementada a opção de versionar envios por colaborador. **A migration 185 foi aplicada via Management API em 04/12/2026. O código foi enviado ao GitHub no commit `e952e30` e publicado no deploy `6b133685e1d5d1d15b6bb00e`, com bundle `assets/index-DB9BZfMr.js` conferido igual no local e em produção.**

- `src/lib/vt/agendaComunicado.ts`: snapshot sem CPF e comparação última agenda enviada × lote confirmado atual. Situações: sem envio, inalterada, alterada e retirada. Motivos por data: posto, tarifa, dias, trajeto, necessidade, ajustes/extras e total. Reverter ao enviado elimina a pendência.
- `src/pages/vt/VtAgendasReenvioDialog.tsx`: central "Agendas a reenviar". Alteradas/retiradas vêm selecionadas; sem envio não é acusado como alteração. Permite formar a linha de base com "Marcar como enviada" e gerar PDF de retificação só dos selecionados. Só grava envio de páginas realmente geradas; pessoa sem CPF/falha fica de fora e continua pendente.
- `src/pages/vt/VtLoteCargaReal.tsx`: botão "Recalcular para retificação" cria a substituição; o operador aprova as divergências e confirma a substituição antes de reenviar.
- `src/pages/vt/VtComunicadosDialog.tsx`: o fluxo antigo de PDF único e ZIP também registra envio. Sem a migration 185, cai no comportamento antigo e avisa que não registrou.
- `src/lib/vt/comunicadoVtDados.ts`: opção `incluirRetiradas` gera a página com R$ 0,00 de quem saiu da carga.
- Migration 185: `vt_comunicado_envios` e `vt_comunicado_envio_itens`, histórico por competência+parte e pessoa, revisões sequenciais, snapshot/hash e nome/hash do arquivo. SELECT autenticado; escrita só pela RPC `vt_registrar_envio_comunicados` (lote confirmado, advisory lock e transação). Escrita direta revogada, anon sem acesso, auditoria. Suíte SQL com rollback passou, inclusive retirada e nome customizado de ZIP. Backup em `dados-locais/backup_vt_185_2026-12-04/`.
- **Periodicidade confirmada pela gestora: só dezembro/2026 usa carga quinzenal. Os demais meses são mensais, parte 1; nenhuma parte é criada automaticamente.** O histórico separa as partes de dezembro.
- Testes: 12 focados nos fluxos novos e, após a integração, **690 testes do VT** passaram; TypeScript, lint escopado e build passaram. Uma execução teve a oscilação já conhecida em `VtLoteCargaReal.test.tsx` e a repetição passou por completo.

A migration 185 já está aplicada e verificada (`verificacao_aplicacao.json`: 1 policy por tabela, SELECT autenticado, escrita direta bloqueada, RPC sem anon, 0 U+FFFD, 0 envios/itens). O frontend já está publicado. No primeiro uso, marcar a agenda atual como enviada para formar a linha de base; não tratar todo mundo como "modificado".
