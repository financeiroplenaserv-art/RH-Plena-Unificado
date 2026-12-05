# Handoff 05/12/2026 — VT: simplificação e usabilidade visual

Leia também o final de `AGENTS.md` (bullets de 05/12/2026) e `docs/HANDOFF_04-12-2026_ADICIONAIS_COMUNICADO_QUADRO.md`.

## 1. Estado ao fechar o VS Code

- Código salvo na árvore de trabalho da `main`.
- **Sem commit e sem deploy deste pacote.**
- Nenhum processo de teste, build, Vitest, Vite ou TypeScript ficou rodando.
- Não houve migration, alteração de dados, regra tarifária, cálculo de dias, preço, ajuste, fechamento ou valor dos bilhetes a comprar.
- A produção continua com o deploy anterior de 04/12/2026: `6b133685e1d5d1d15b6bb00e`, bundle `assets/index-DB9BZfMr.js`.
- Há muitos arquivos não rastreados antigos e alheios ao trabalho. **Não apagar nem incluir esses arquivos em commit/deploy.**

## 2. Agendas a reenviar

- Novo botão **Selecionar sem envio (N)** para formar a linha de base sem marcar pessoa por pessoa.
- "Marcar como enviada" exige confirmação e informa que não gera PDF nem envia nada.
- Nomes de colaboradores que não estão na lista de ativos são buscados no cadastro, sem mostrar UUID.
- A leitura complementar usa `src/lib/vt/nomesColaboradores.ts`.
- Arquivos principais: `src/pages/vt/VtAgendasReenvioDialog.tsx` e teste homônimo.

## 3. Aba Colaboradores

- Colunas restantes: **Nome, Posto, Cidade, Usa VT e BU na Riocard**.
- Removidas a coluna Integração e toda a conferência visual dos 6% (filtro, coluna, ações e seleção em lote).
- O antigo primeiro checkbox servia somente para conferir os 6% em lote; o checkbox **Usa VT** é o que define optante.
- A aba abre em **Só optantes**; o filtro permite ver todos/não optantes.
- Toda alteração de **Usa VT**, marcar ou desmarcar, exige confirmação com o nome da pessoa e a consequência.
- Desmarcar informa que os trajetos deixam de ser usados, mas não são apagados.
- Exceção de tarifa cheia permanece no cadastro e aparece como selo ao lado do nome; cálculo inalterado.
- Avisos dos 6% permanecem somente na Carga e nas validações das Importações. O link para a antiga filtragem foi removido.
- Arquivos: `src/pages/vt/VtColaboradoresTab.tsx`, `VtColaboradoresTab.test.tsx`, `VtPage.tsx`, `VtLoteCargaReal.tsx`.

## 4. Alterdata: onde há certeza do desconto

- A certeza existe somente na **ficha do colaborador no Alterdata, campo `% VT = 6`**.
- A API do e-Contador não expõe esse campo.
- Os PDFs de optantes/desconta VT e Declaração de Não Beneficiário **não comprovam** a configuração do desconto em folha.
- Essa distinção foi escrita na aba Importações, sem recriar a rotina manual retirada de Colaboradores.

## 5. Rotas a confirmar

- A fila abre focada em **Só o que a carga do mês precisa**, com opção de mostrar todas.
- Cada linha explica o motivo e o próximo passo:
  - sem rota: criar e revisar ida, volta e valor;
  - sugerida: conferir e confirmar a sugestão;
  - antiga: revisar se a rota continua sendo a usada;
  - endereço mudou: revisar rota e preço depois da mudança residencial.
- "Posto principal" foi explicado como **Posto principal do cadastro da pessoa**.
- Nada é confirmado automaticamente.
- Arquivos: `src/pages/vt/VtRotasAConfirmarTab.tsx` e teste homônimo.

## 6. Divisão das tabelas

- Todas as tabelas das telas do VT passaram a usar `table-fixed` e o componente `src/pages/vt/ColunasTabela.tsx`, com larguras proporcionais específicas para cada contexto.
- Foram ajustadas as tabelas de Colaboradores, Rotas, Trajetos, Carga, Fechamento, Importações, Revisão de rota, Arquivo Riocard e Bilhetes (legado).
- Mudança apenas visual; colunas e dados continuam os mesmos.

## 7. Importações e Fechamento

- Instruções longas ficam recolhidas por padrão (`InstrucoesArquivosVt.tsx`).
- Importações abre automaticamente mudanças e divergências; seções apenas informativas continuam recolhidas.
- Fechamento abre mostrando somente pessoas com desconto, crédito, dia não conferido ou outra pendência.
- "Mostrar todas" permite abrir a lista completa; o filtro é só visual e não altera os resultados.
- Novo teste: `src/pages/vt/VtFechamentoTab.test.tsx`.

## 8. Carga

- Fluxo visual em quatro etapas: Importar escala → Resolver pendências → Confirmar carga → Gerar arquivos.
- Ações de Excel, comunicados, agendas e Riocard agrupadas em **Arquivos e comunicados**.
- "Necessidade" virou **Valor dos dias**; "completo" virou **Pronto**; situação do lote aparece como **Rascunho/Confirmado**.
- ID, versão e SHA-256 ficam em **Detalhes técnicos**.
- Nomes históricos ausentes na lista de ativos também são resolvidos na Carga, evitando UUID na apresentação.
- Nenhuma operação dos botões foi alterada.

## 9. Validações já concluídas

- `npm run build`: **passou depois de todas as mudanças de código**, incluindo TypeScript e build PWA.
- ESLint dos arquivos alterados: **passou**.
- `git diff --check`: **passou** antes da criação deste handoff.
- Testes focados que passaram:
  - `VtAgendasReenvioDialog.test.tsx`: 5;
  - `VtColaboradoresTab.test.tsx`: 5;
  - `VtRotasAConfirmarTab.test.tsx`: 7;
  - `VtLoteCargaReal.test.tsx`: 22;
  - `VtFechamentoTab.test.tsx`: 1.
- Uma suíte completa anterior à segunda rodada visual tinha passado com **2.016 testes**.

## 10. Pendência de validação

- A última execução de `npm test`, já com todas as mudanças, foi **interrompida pelo usuário antes do resumo final**.
- Isso **não representa falha nem sucesso da suíte completa**. Não afirmar que ela passou.
- Na próxima sessão, executar novamente `npm test` e conferir o resumo.

## 11. Próximos passos

1. Rodar `npm test` completo.
2. Se passar, revisar `git status` e o diff somente dos arquivos deste pacote.
3. Não fazer deploy sem autorização. Deploy de produção custa 15 créditos e exige `main` limpa; usar worktree limpa para não misturar os arquivos alheios não rastreados.
4. Depois da publicação, inicializar Agendas a reenviar: **Selecionar sem envio → Marcar como enviada → confirmar**, somente para quem realmente já recebeu o comunicado atual.
5. A partir de 16/12, importar a escala de 16 a 31/12, montar a segunda parte, confirmar e gerar Riocard/comunicados.

---

## 12. Revisões feitas na continuação de 05/12/2026

Depois da revisão visual com a gestora, o pacote recebeu estes ajustes:

- **Rotas a confirmar volta a abrir a fila completa.** O filtro "Só o que a carga do mês precisa" ficou desmarcado por padrão; quando usado, a descrição informa "Exibindo N" e o total necessário para a carga. Isso corrigiu a impressão de que só havia uma pessoa pendente.
- **Larguras das tabelas revistas por conteúdo.** Foram ampliadas as larguras mínimas e as proporções das colunas de ação, situação, BU na Riocard e valores. As tabelas com sete a nove colunas deixaram de usar a mesma largura mínima das tabelas pequenas.
- **Texto da fila simplificado.** Foram removidos o selo, as instruções repetidas e a frase genérica "Posto principal do cadastro da pessoa". A apresentação final usa frase curta, sem negrito: "Ainda não há rota entre a residência e o PALAZZO." Sugestões, rotas antigas e mudanças de endereço também têm texto específico; escala, coberturas e treinamentos continuam como contexto adicional.
- **Contradição "Rota ainda não cadastrada" × "Confirmado pelo RH" corrigida.** Em `VtTrajetosTab`, itinerário vinculado que ainda está carregando ou cuja evidência não pôde ser lida não é mais apresentado como rota inexistente. A tela mostra "Carregando itinerário..." ou "Itinerário salvo — linhas indisponíveis", sem mudar custo ou confirmação.
- **Falha de leitura não cria pendências falsas.** Em `VtRotasAConfirmarTab`, erro ao carregar as decisões mostra mensagem e botão "Tentar novamente", em vez de transformar todas as pessoas em "Sem rota cadastrada".
- **`AGENTS.md` atualizado** com o comportamento final da fila, o tratamento das falhas de leitura e a apresentação dos itinerários.
- **Nenhuma migration, alteração de dados, rota, preço, regra tarifária, cálculo de dias, ajuste ou fechamento foi feita.**

Arquivos principais das revisões:

- `src/pages/vt/VtRotasAConfirmarTab.tsx` e teste homônimo;
- `src/pages/vt/VtTrajetosTab.tsx` e teste homônimo;
- `src/pages/vt/ColunasTabela.tsx` e as demais tabelas do VT;
- `src/lib/vt/nomesColaboradores.ts`.

## 13. Validação final do pacote

- `npm test`: **182 arquivos e 2.018 testes passaram** após a última alteração de texto.
- `npm run build`: passou, incluindo TypeScript e PWA.
- ESLint de todos os arquivos do pacote: passou.
- `git diff --check`: passou.
- Testes específicos cobrem fila completa × filtro da carga, recuperação de erro de leitura e revisão confirmada sem evidência disponível.
- A oscilação intermitente já conhecida de `VtLoteCargaReal.test.tsx`, relacionada à espera por "Confirmado", ocorreu em algumas execuções intermediárias; o arquivo passou isolado e a execução final integral passou. Nenhum código desse fluxo foi alterado para contornar a oscilação.

## 14. Publicação concluída em 05/12/2026

- Commit do código e deste handoff: **`7ce7893`** (`VT: melhora usabilidade e apresentação das rotas`).
- Push confirmado para `origin/main`: `edf9483..7ce7893`.
- O commit incluiu somente os 23 arquivos do pacote. Documentos, scripts e demais arquivos antigos não rastreados ficaram fora e foram preservados.
- Deploy feito de worktree temporária limpa e destacada no commit `7ce7893`, com `npm ci` e `npm run build` aprovados na própria worktree.
- Flags conferidos antes da publicação: `MODULO_FERIAS_LIBERADO = false` e `MODULO_VT_LIBERADO = true`.
- Site correto: **`plena-corh`** (`2a90aecb-278e-4472-b7ff-b07dc521ce25`).
- Deploy de produção: **`6b14555dfdddc1fa39537ba1`**.
- Bundle conferido localmente e em produção: **`assets/index-TcHzv92Z.js`** — idêntico nos dois lados.
- Produção: https://plena-corh.netlify.app/
- URL do deploy: https://6b14555dfdddc1fa39537ba1--plena-corh.netlify.app/
- A worktree temporária foi removida depois da conferência.
- O commit posterior contém somente este registro de publicação e não exige outro deploy por ser documental.

## 15. Próximas ações operacionais

1. Atualizar produção com `Ctrl+F5` e conferir a fila "Rotas a confirmar" e a aba "Trajetos".
2. Inicializar Agendas a reenviar somente para quem realmente recebeu o comunicado atual: **Selecionar sem envio → Marcar como enviada → confirmar**.
3. A partir de 16/12, importar a escala de 16 a 31/12, montar a segunda parte, confirmar e gerar Riocard/comunicados.
