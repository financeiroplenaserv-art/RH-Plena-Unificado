# Handoff — Integração da API do Flit com o CORH (09/12/2026)

> Para o próximo agente. **Situação: só planejamento.** Nenhum código, banco, Edge Function ou dado foi alterado. Foram criados apenas este documento e `docs/flit/flit-api-swagger-v1.2.0.json`.
>
> **Regra da gestora:** "o que estava sendo feito funcionava e essa importação tem que ser para MELHOR". Nada muda antes de estarmos integralmente certos do plano. A gestora é leiga em tecnologia: explique passo a passo, em linguagem simples, e confirme antes de cada ação.

---

## 1. Objetivo

Trocar a importação manual de arquivos do Flit (PDF e Excel) pela API do Flit, **começando pelo módulo Adicionais**. O módulo Escalas fica para depois (ver §5). O VT **não** é o foco: a gestora corrigiu esse viés do agente.

## 2. A documentação da API

- O endereço `https://api.flitapp.com.br/` abre um Swagger UI. A especificação vem **embutida** no arquivo `/swagger-ui-init.js`, no campo `swaggerDoc`. Um fetch normal da página devolve conteúdo vazio, e `/swagger.json` e `/docs` respondem 401.
- O link `manager.flitapp.com.br/integracao-api-flit` exige login.
- Uma cópia extraída está em **`docs/flit/flit-api-swagger-v1.2.0.json`** (Swagger 2.0, "API - Ponto Flit" v1.2.0, host `api.flitapp.com.br`).

### Autenticação (atenção)

- Todas as chamadas levam 3 cabeçalhos: `AccountKey` (chave da conta), `GlobalKey` ("valor fixo") e `TerminalKey`.
- `GET /autenticacao` (com AccountKey e GlobalKey) devolve a `terminal_key` **UMA ÚNICA VEZ**. Para obtê-la de novo é preciso pedir ao Flit a revogação da chave e autenticar outra vez. Erros possíveis: 401 conta não autorizada; 423 integrador bloqueado para nova autenticação.
- **Nunca** chamar `/autenticacao` num teste sem combinar com a gestora.
- As chaves vão só para os secrets do Supabase e para um cofre seguro. **Nunca** para o código, o chat ou o git.
- Rate limit não documentado.

### Endpoints

| Endpoint | Entrada | Saída (por CNPJ da empresa) | Uso |
|---|---|---|---|
| `POST /jornadas` | `empresas` (lista de CNPJs), `data_inicial`, `data_final`, `cpf_colaborador` opcional | Por colaborador e dia: `data`; `colaborador` {`documento` (CPF), `pis`, `nome`, `departamento.descricao`, `cargo.descricao`}; `horas_normais/extras/noturnas/noturnas_extras/negativas`, `banco_horas` (**unidade não documentada**); `jornada_prevista` e `jornada_realizada` = {`ocorrencia` {`tipo`, `descricao`}, `periodos[]` {`entrada`/`saida`: `data_hora`, `fuso`, `origem`}}; `historico[]` (texto: quem alterou o quê) | **Substituto do PDF do espelho (Adicionais)** |
| `POST /marcacoes_retroativas` | `empresas`, `fuso`, `data_inicial`, `data_final` | Batidas: `id`, `nsr`, `data_hora`, `fuso`, `colaborador` {CPF, PIS, nome}, `empresa`, `dispositivo.descricao` | Possível substituto do Excel de marcações (Escalas) |
| `POST /marcacoes_pendentes` + `POST /confirmar_recebimento_marcacoes` | `empresas` / lista de ids (máx. 500) | Fila: só as batidas ainda não confirmadas. Somem da fila após confirmar ou após 90 dias, mas seguem no retroativo | Sincronização incremental (futuro) |
| `POST /excecoes_retroativas`, `/excecoes_pendentes`, `/confirmar_recebimento_excecoes` | idem | `tipo` FALTA, ATRASO ou HORA_EXTRA, `periodo`, `observacao`, `data_referencia` | Opcional |
| `GET /empresas`, `/empresa/id/{id}`, `/empresa/cnpj/{cnpj}` | — | id, CNPJ, razão social, fantasia, endereço, parâmetros | Descobrir CNPJs/ids |
| `POST /empresa`, `PUT /empresa/{id}` | — | **ESCREVEM no Flit** | **NUNCA usar** |
| `GET /marcacao/{id}`, `/comprovante`, `/foto` | — | Comprovante e foto são **vendidos à parte** | Não precisamos |

- Tipos de `ocorrencia.tipo`: Abono, Afastado, Atestado, Dia trabalhado, Falta, Falta BH, Férias, Folga, Jornada externa, Suspensão, Suspensão de contrato. **"Feriado" não existe como tipo**; provavelmente vem como Folga, a confirmar com dados reais.
- `origem` das batidas: flit, flit multi, flit multi web, flit web, importação AFD, lançamento, manager, marcação pré-assinalada, solicitação usuário.
- Paginação: campo `next` (`/jornadas?from=X&page=ID`).
- Datas no formato `AAAA-MM-DD` e `AAAA-MM-DD HH:MM`, com fuso `-03:00`.
- **A API NÃO traz:** perímetro, nome do turno/escala, lista de colaboradores, lista de departamentos/postos, feriados. O suporte do Flit confirmou à gestora que **só entrega o que está na documentação**.

## 3. Como os módulos usam o Flit hoje (resumo da leitura do código)

### 3.1 Adicionais — `/adicionais/importar-ponto` (`src/pages/adicionais/ImportarPontoPage.tsx`)

- **Arquivo:** PDF "CORH - Adicionais e Ocorrências", uma página por colaborador. É a mesma importação que alimenta **Ocorrências**; o VT → Fechamento também lê esses PDFs arquivados.
- **Leitura:** `src/lib/pdfPosicional.ts` mais `parsePaginasEspelho` em `src/lib/ocorrencias/importacaoPonto.ts`. A leitura é **posicional**:
  - "Realizado" em X 290–440;
  - "Justificativa" em X 645–775;
  - cabeçalho pelos textos "Colaborador:", "Período:" e "Colaborador CPF".
- **Classificação do dia:** por prefixo do texto. Qualquer `hh:mm` = trabalhado.
- **Casamento:** por **CPF** (11 dígitos, `padStart`), preferindo o cadastro Ativo em caso de CPF duplicado. O nome só gera aviso (`NOME_DIVERGE`). Nunca casa por nome sozinho.
- **Status gravado** (`statusAdicionalDoDia`, `src/lib/adicionais/importarEspelho.ts`):

  | Situação no espelho | Status gravado |
  |---|---|
  | Falta | falta |
  | Suspensão | falta |
  | Falta BH | folga |
  | Folga, Feriado | folga |
  | Férias | ferias |
  | Atestado, Afastado | afastado |
  | Horários | trabalhou |
  | Não reconhecido | folga com revisão |

- **Gravação:**
  - Só grava em `calendario_adicionais` de quem **já tem vínculo** cobrindo a data (uma linha por vínculo). Nunca cria vínculo.
  - **Antes de gravar, apaga TUDO** do período do cabeçalho para os vínculos afetados, inclusive substitutos, `substituto_sem_adicional` e lançamentos manuais. Isso vale também para os dias além do `ponto_ate` que o PDF não trouxe.
  - Faz upsert `(vinculo_id, data)` em lotes de 500; `listarCalendario` pagina de 1.000 em 1.000.
- **Ocorrências criadas pelo ponto:**
  - Falta Injustificada: dias consecutivos agrupados.
  - Atestado: agrupado por duração, vira "Falta Justificada (atestado)", "Licença Médica (até 15 dias)" ou "Licença Médica (acima 15 dias — INSS)".
  - Deduplicação por `colaborador|data_inicio|tipo`.
  - Só entram as pessoas com casamento OK.
- **Arquivo:** o PDF vai para o bucket `ponto-espelhos` e para a tabela `ponto_espelho_arquivos` (período e `ponto_ate`, migration 109).
- **Cálculo do relatório:** `src/lib/adicionais/relatorioAdicionais.ts` e `calculoAdicionais.ts`. Do ponto só entra o **status do dia**; horários e horas não vão ao banco.
  - Dia sem registro é previsto pela escala inferida do vínculo: 12x36 e 6x1 contados a partir de `data_inicio`.
  - Noturno = 1 por dia trabalhado em contrato com o flag.
  - Feriado = contrato com o flag + feriado cadastrado na aba Feriados + escalado para trabalhar.
- **Fragilidades que a API resolve:**
  - layout do PDF (leitura posicional);
  - classificação por texto;
  - espelho parcial (as linhas param na data de geração);
  - escala inferida, quando a API traz a jornada **prevista** real.
- **Dúvidas técnicas abertas no código:**
  - `calendario_adicionais.intrajornada` é gravada como false e recalculada; está obsoleta?
  - `vinculos_adicionais.data_fim` é NOT NULL no banco, mas é `string | null` nos tipos TS.
  - `podeEditarCalendarioAdicional` e `podeVerRelatorioAdicionais` existem, mas as telas não as usam.
  - O parser antigo `src/lib/adicionais/importarPonto.ts` é legado, usado só por testes e scripts.

### 3.2 Escalas — `/escalas` (`src/pages/escalas/*`, `src/lib/escalas/*`, `src/hooks/useEscalas*.ts`)

- **Arquivo:** Excel de **marcações** do Flit (colunas Colaborador, Matrícula, Data, Hora, Dispositivo, Nome do dispositivo, Perímetro, Departamento, Escala). Também aceita reimportar o Excel exportado pelo próprio CORH.
- **Gravação:**
  - Grava **um local por colaborador por dia** em `locais_trabalho_diario` (único `(colaborador_id, data)`) com o `turno` (migration 120). As horas são descartadas.
  - O dia herda os dados da 1ª batida.
  - Preserva `fonte='manual'` e nunca apaga dias.
- **Local inferido** (`inferirLocalTrabalho.ts`, decisão de 06/08/2026), nesta ordem:
  1. dispositivo fixo ("multi");
  2. **perímetro**;
  3. **nome do turno**;
  4. departamento.

  Os valores vêm de `mapeamento_flit_local_trabalho`. **O turno é essencial para faltistas** (departamento genérico).
- **Casamento:** por matrícula normalizada e depois **nome "contém"** (sem CPF). Risco de casar a pessoa errada.
- **Consumidores do turno e do local:** Quadro de Colaboradores (horário do cartaz), VT (`turnosDoPosto.ts`, `horarioTurno.ts`) e Férias → Alocação.
- **Problemas já existentes, sem ligação com a API:**
  - contador "identificados" em dobro (`useEscalasDiario.ts` ~253–264);
  - `historico_local_trabalho_diario` e `importacao_ref` nunca preenchidos;
  - ações `escala.*` de permissão decorativas (nenhum código as consulta);
  - passo "departamento" sem desempate por tamanho;
  - consumidores com `limit(1000)`.
- **Conclusão:** como a API **não tem perímetro nem nome do turno**, ela não substitui o Excel no Escalas. Trocar agora pioraria a identificação do local. **Escalas fica no Excel** até haver alternativa.

### 3.3 Outros usos do Flit (não são foco agora)

- VT → Carga lê o relatório "Gestão de escalas" (`src/lib/vt/gestaoEscalasFlit.ts`, tabela `vt_escala_dias`).
- Férias → Importar lê a planilha Flit (módulo não liberado).
- VR usa um parser próprio de PDF de pontos.

## 4. Decisões da gestora em 09/12/2026

1. **Começar pelo Adicionais.**
2. Flit **não** fornece perímetro nem turno pela API; Escalas segue no Excel.
3. Unidade das horas: desconhecida, mas **irrelevante**, porque o noturno não usará horas da API.
4. **Não usam** Abono, Jornada externa nem Suspensão de contrato. Se aparecerem na API: **não gravar automaticamente**; mandar para revisão na prévia.
5. **Feriado:** a hora extra 100% é decidida pelo que já existe no CORH (contrato com o flag "Feriado" + data na aba Feriados + escalado). Confirmado pela gestora: "é isso mesmo". Manter.
6. **Falta BH = folga** e **Suspensão = falta**: continuam.
7. **Preservar substitutos e lançamentos manuais ao reimportar: SIM.** É mudança de regra (hoje o reset apaga tudo). Fazer em etapa própria, com teste, separada da troca PDF → API, e registrar no AGENTS.md quando implementar.
8. **Noturno = sempre 8 horas por dia trabalhado**, mesmo com descanso entre 22h e 5h. Não usar `horas_noturnas` da API.
9. Concordou com o plano.

## 5. Plano acordado (sugestões aceitas)

1. **Rodar em paralelo.** O PDF continua oficial. Por 1 ou 2 períodos, buscar o mesmo período pela API e comparar dia a dia com o PDF. Só trocar quando a diferença for zero ou explicada e aprovada pela gestora.
2. **Muda a fonte, não as regras.** A mesma tela Importar Ponto ganha "Buscar do Flit", com a mesma prévia, checkboxes, ocorrências e avisos. O botão do PDF fica como reserva.
3. **Sem agendamento no começo**, só o botão. Cron só depois de comprovado.
4. **Registrar cada busca:** quem, quando, período e quantidade.
5. Arquitetura sugerida (padrão do projeto, ver `sync-econtador` e `sync-performancelab` no AGENTS.md §8):
   - Edge Function nova (ex.: `flit`) com JWT de usuário editor, CORS e as chaves em secrets (`FLIT_ACCOUNT_KEY`, `FLIT_GLOBAL_KEY`, `FLIT_TERMINAL_KEY`).
   - A lógica de mapeamento `ocorrencia.tipo` → status ficaria em `src/lib/adicionais/`, com testes e cópia para a function por script de sincronização.
   - Deploy pelo `scripts/lib/implantar-edge-function.ps1 -VerifyJwt 1` (o CLI é bloqueado nesta máquina).
6. **Primeiro passo técnico:** script **somente leitura** que chama `/jornadas` de um período já importado por PDF e compara com `calendario_adicionais`. Não grava nada, roda em dry-run e salva o relatório em `dados-locais/`. Só depois de as chaves estarem guardadas e com autorização da gestora.

### Mapeamento proposto `jornada_realizada.ocorrencia.tipo` → status (a validar na comparação)

| Tipo na API | Status |
|---|---|
| Dia trabalhado | trabalhou |
| Falta | falta |
| Suspensão | falta |
| Falta BH | folga |
| Folga | folga |
| Férias | ferias |
| Atestado, Afastado | afastado |
| Abono, Jornada externa, Suspensão de contrato, desconhecido | revisão humana, nunca automático |

**A confirmar com dados reais:** como o feriado aparece e se a jornada realizada de dias futuros vem vazia, o que substitui o `ponto_ate`.

## 6. Próximo passo: gerar a chave (onde paramos)

A gestora **ainda NÃO gerou** a chave; o botão está na tela do Flit. Ela pediu ajuda passo a passo. O agente pediu, **sem resposta ainda**:

1. **Print da tela do Flit** onde está o botão de gerar, com qualquer chave coberta. Serve para saber se a tela gera a AccountKey ou a TerminalKey, e onde está a GlobalKey.
2. Se a empresa usa **gerenciador de senhas** (Bitwarden, 1Password, do Google...). Se não usar, sugerir uma opção simples.

**Orientação dada:** **não clicar em gerar** antes de o lugar seguro estar pronto, porque a TerminalKey aparece uma única vez. Depois montar com ela o roteiro, clique a clique:

1. gerar;
2. guardar a cópia no cofre;
3. cadastrar nos secrets do Supabase;
4. para o script local de comparação, uma variável de ambiente do Windows pela tela "Editar as variáveis de ambiente para sua conta", como foi feito com `GOOGLE_MAPS_API_KEY`.

**Nunca** pedir nem aceitar as chaves coladas no chat.

### Atualização de 09/12/2026 (print da tela do Flit)

- A tela "Integração API Flit" (Manager) tem: **API Geral ligada** (Fotos e Comprovante desligadas, são pagas à parte); **AccountKey "Chave não gerada"** com botão de gerar (ícone de setas) e de copiar; **GlobalKey já preenchida** (com botão de copiar); **TerminalKey vazia** com o texto "Utilize o endpoint /autenticacao da API para gerar a TerminalKey".
- Ou seja: AccountKey e GlobalKey ficam visíveis no Manager. **Só a TerminalKey é de uma vez só**, e ela sai da chamada à API, não da tela.
- A empresa **não usa gerenciador de senhas**. Recomendado: **Bitwarden** (gratuito).
- Roteiro proposto à gestora:
  - **A.** Ela cria a conta no Bitwarden.
  - **B.** Gera a AccountKey na tela e guarda AccountKey e GlobalKey no Bitwarden.
  - **C.** O agente prepara um script PowerShell, mostrado a ela antes de rodar, que:
    - pede as duas chaves numa janela, sem passar pelo chat;
    - chama `/autenticacao` uma única vez;
    - grava a TerminalKey **imediatamente** no Gerenciador de Credenciais do Windows e nos secrets do Supabase;
    - exibe a chave uma vez para ela copiar no Bitwarden.
  - Aguardando ela concluir A e B.

## 7. Outras pendências para ter em mente

- O CNPJ das empresas no Flit (Plena EA, Plena Tech?) pode ser obtido por `GET /empresas` depois da autenticação.
- Confirmar com dados reais o volume e a paginação de `/jornadas` num mês inteiro.

### Atualização de 09/12/2026 (etapas A e B concluídas)
- A gestora criou o cofre no Bitwarden e guardou AccountKey e GlobalKey na anotação "Flit API" (etapas A e B feitas).
- Etapa C preparada: `scripts/flit/gerar-terminal-key.ps1`. O script ainda não foi rodado.
  - É ASCII puro e o parser do PowerShell confirmou 0 erros.
  - O token do Supabase CLI está presente.
- O que o script faz:
  - pede as duas chaves com entrada oculta;
  - confere o token do Supabase ANTES de chamar o Flit;
  - exige que se digite "SIM";
  - chama `GET /autenticacao` uma única vez.
- Onde grava as chaves:
  - no Gerenciador de Credenciais do Windows: `CORH Flit:TerminalKey`, `CORH Flit:AccountKey` e `CORH Flit:GlobalKey`, conferindo a leitura;
  - nos secrets do Supabase: `FLIT_TERMINAL_KEY`, `FLIT_ACCOUNT_KEY` e `FLIT_GLOBAL_KEY`, conferindo a lista.
- No final mostra a TerminalKey uma vez (bloco `finally`), mesmo se houver falha. Se vier 423, a chave já foi gerada antes: pedir a revogação ao Flit.
- **Quem roda é a própria gestora, na janela dela do PowerShell, nunca o agente.** Assim a chave não aparece na saída das ferramentas.

### Atualização de 09/12/2026: TerminalKey GERADA
- A gestora rodou `scripts/flit/gerar-terminal-key.ps1`; `/autenticacao` foi chamado **uma vez**, com sucesso. **NÃO chamar de novo**: viria 423 e exigiria a revogação.
- As 3 chaves estão em dois lugares:
  - no Gerenciador de Credenciais do Windows, com os alvos `CORH Flit:TerminalKey`, `CORH Flit:AccountKey` e `CORH Flit:GlobalKey`;
  - nos secrets do Supabase `FLIT_TERMINAL_KEY`, `FLIT_ACCOUNT_KEY` e `FLIT_GLOBAL_KEY` (nomes conferidos pela Management API).
- A chave tem 20 caracteres.
- A cópia direto da tela falhou, então foi criado `scripts/flit/copiar-terminal-key.ps1`.
  - Ele lê a chave do Windows e põe na área de transferência, sem exibi-la.
  - Ao apertar Enter, limpa a área de transferência.
  - Serve para colocar a chave no Bitwarden.
- Próximo passo, a combinar com a gestora: comparação SOMENTE LEITURA entre `/jornadas` e `calendario_adicionais`, num período já importado pelo PDF.
- **TerminalKey salva no Bitwarden e conferida** pela gestora (09/12/2026).
  - O copiar e colar não funcionou na máquina dela. Ela digitou a chave e a conferiu com `scripts/flit/mostrar-terminal-key.ps1`, que mostra a chave em grupos de 4 e confere o que foi digitado.
  - Etapa das chaves **encerrada**.

### 09/12/2026: primeira comparação SOMENTE LEITURA (período 20/10 a 19/11/2026)
- Script: `scripts/flit/sondar-jornadas.ps1`. Lê as chaves do Windows e grava as respostas cruas em `dados-locais/flit_sonda_*`, pasta ignorada pelo git.
- **O Flit recusa com HTTP 500 depois de 10.000 registros** (página 101): buscar em faixas de no máximo 7 dias.
- A paginação usa `next`, relativo (`/jornadas?from=N&page=...`).
- As duas empresas voltam juntas, em `jornadas[CNPJ]`. Cerca de 323 pessoa-dia por dia: o Flit traz todos os colaboradores, não só quem tem vínculo.
- Resultado: 20.057 registros do Flit contra 4.082 pessoa-dia únicos com vínculo no CORH.
  - **4.058 iguais (99,4%).**
  - **0 pessoa-dia do CORH sem registro no Flit.**
- As 24 diferenças:
  - 17 são `folga_substituicao` do CORH. É lançamento manual de substituto, esperado; precisa ser PRESERVADO.
  - 4 são `folga` (CORH) contra **`Feriado` (Flit)** em 02/11. **O Flit TEM o tipo "Feriado"**, ausente da lista da documentação. Decidido: mapear para `folga` (ver abaixo).
  - 3 são casos em que a Mesa corrigiu o ponto no Flit DEPOIS da importação do PDF (19 e 21/11/2026, visível em `historico`). Ou seja, a API traz a versão mais atual.
- Arquivos: `dados-locais/flit_comparacao_exemplos.json` (só os 4 últimos dígitos do CPF) e `dados-locais/corh_calendario_2026-10-20_2026-11-19.json`.
- **DECISÃO da gestora (09/12/2026): `Feriado` do Flit → `folga`**, como o PDF faz hoje. O adicional de feriado continua lançado à mão, para quem recebe a hora extra de 100%.

### 09/12/2026: segunda comparação SOMENTE LEITURA (20/09 a 19/10/2026), já com Feriado → folga
- 3.994 pessoa-dia no CORH: **3.989 iguais (99,9%)**, 0 sem registro no Flit e nenhuma substituição manual no período.
- O 1º período, recalculado com Feriado → folga, ficou em 4.062 de 4.082 (99,5%) + 17 substituições manuais + 3 edições posteriores no Flit.
- As 5 diferenças do 2º período:
  - 4 são edições da Mesa no Flit DEPOIS da importação do PDF. Caso importante: em 12/10 (feriado), Quintessenza, CPF final 3776. A Mesa marcou "Dia trabalhado" em 14/10 e corrigiu para "Feriado" (sem trabalho) em 24/10. O CORH ficou com `trabalhou`, da versão antiga, o que afeta o adicional de feriado.
  - 1 é um **Atestado em dia de Folga prevista** (`prevista = Folga`, `realizada = Atestado`, sem edição). O PDF/CORH gravou `folga` e o mapeamento proposto daria `afastado`. **Decisão pendente da gestora.**
- Comparador ad hoc: `/tmp/cmp2.js`. A comparação de verdade deve virar um script versionado quando o importador for implementado.
- **DECISÃO da gestora (09/12/2026): Atestado com jornada PREVISTA = Folga → `folga`**, igual ao PDF.
- **Dias futuros (sonda de 08 a 12/12, feita em 09/12):**
  - O Flit **não devolve nenhum registro** para dias futuros (10 a 12/12 vieram vazios), então o último dia devolvido substitui o `ponto_ate`.
  - O dia CORRENTE vem incompleto: 29 "Dia trabalhado" sem batida e faltas lançadas pelo "Robô do Flit" que a Mesa ainda corrige.
  - ⇒ **Buscar no máximo até ONTEM (D-1)**, data de Brasília.

## 8. PLANO PROPOSTO: botão "Buscar do Flit" em Adicionais → Importar Ponto (NÃO implementado; aguarda aprovação da gestora)

Princípio: **muda só a fonte dos dados.** Valem as mesmas regras, prévia e travas do PDF, e o PDF continua disponível como reserva.

1. **Edge Function `flit-jornadas`** (nova). Segue o padrão `econtador`:
   - JWT de usuário com perfil editor (os mesmos que importam ponto hoje), CORS, rate limit;
   - secrets `FLIT_*` já gravados; o frontend nunca vê as chaves.
   - Recebe `{inicio, fim}`, corta em faixas de 7 dias (limite de 10.000 registros), limita o fim a ontem (Brasília) e pagina pelo `next`.
   - **Devolve dados mínimos:** CPF, data, tipo realizado, tipo previsto e se há batidas. Nome, PIS, horários e histórico NÃO saem da function. Talvez o nome, para a prévia de "não encontrado"? A decidir.
2. **Lógica pura** `src/lib/adicionais/jornadasFlit.ts`, com testes e cópia para a function por script de sincronização, como no `pedido-materiais`. Mapeamento:
   - Dia trabalhado → trabalhou
   - Falta / Suspensão → falta
   - Folga / Falta BH / **Feriado** → folga
   - Férias → ferias
   - Atestado → afastado, **exceto com prevista Folga → folga**
   - Afastado → afastado
   - Abono / Jornada externa / Suspensão de contrato / tipo desconhecido → **não grava; vai para a lista de revisão** (a gestora disse que não usam esses tipos)
3. **Na tela**, o botão "Buscar do Flit" com o período 20→19 vira EXATAMENTE a mesma estrutura que o parser do PDF produz (status por CPF × dia). A partir daí reaproveita:
   - a prévia, o casamento por CPF e os vínculos;
   - o aviso de vínculos faltando;
   - "Ponto importado até dd/mm" = o último dia devolvido.
4. **Gravação:** o mesmo caminho de hoje (`useAdicionaisContratuais`), com o reset do período e upsert `(vinculo_id, data)`. **PONTO A DECIDIR com a gestora:** hoje reimportar APAGA os lançamentos manuais e os substitutos do período (decisão de 01/08/2026). Com a API, a reimportação vai ser frequente (sempre que a Mesa corrigir algo), e apagar os substitutos toda vez seria um retrocesso. Proposta:
   - preservar as linhas com substituto (`substituto_colaborador_id`, `folga_substituicao`, `substituto_sem_adicional`);
   - mostrar na prévia "N substituições serão mantidas";
   - avisar quando o Flit mudou o status de um dia que tem substituto.
5. **Ocorrências:** o PDF também alimenta Ocorrências (faltas etc.). **PONTO A DECIDIR:**
   - **fase 1:** a API alimenta só os Adicionais e as Ocorrências continuam pelo PDF; ou
   - **API nos dois módulos desde já**, o que exige adaptar o `planejarOcorrencias` (mais trabalho e mais teste).
6. **Registro de cada busca** (quem, quando, período, quantidades), na mesma linha do `ponto_espelho_arquivos`. Exige migration nova, com GRANT + `revoke all from anon`, backup e teste em transação desfeita.
7. **Antes de liberar:** rodar em paralelo com o PDF em 1 período e confirmar zero diferença não explicada, com o comparador versionado. Deploy só da `main`, com o checklist do AGENTS.md §10.

### 09/12/2026: a gestora mudou o escopo (substitui partes da seção 8)
- **A integração deve ser DIÁRIA e AUTOMÁTICA**, por cron, sem clique.
- **O Flit substitui o PDF também nas Ocorrências** (opção B). Ela não quer duas importações, Flit + PDF.
- Ela pediu sugestões para a integração trazer melhorias, não só substituir o arquivo.
- Riscos levantados pelo agente:
  - **Ocorrências não podem ser criadas automaticamente por inferência.** O robô do Flit lança falta no mesmo dia e a Mesa a corrige depois para atestado/folga. Além disso, o `planejarOcorrencias` agrupa faltas consecutivas, e esse grupo muda dia a dia.
  - **Proposta:** uma "fila de faltas e atestados do Flit" que se atualiza todo dia, e o RH confirma com um clique o que vira ocorrência. Decisão pendente da gestora.
- O sync diário precisa PRESERVAR substitutos e `folga_substituicao`, e ter travas de sanidade:
  - não gravar se o Flit devolver bem menos registros que o normal;
  - log em tabela;
  - banner de última sincronização, como o BI.
- **DECISÃO da gestora (09/12/2026): substitutos.** O sync MANTÉM os já lançados (`substituto_colaborador_id`, `folga_substituicao`, `substituto_sem_adicional`) e AVISA quando o Flit mudou o status de um dia que tem substituto.
- Pendentes da gestora:
  1. Ocorrências pela fila com confirmação de 1 clique, ou automáticas?
  2. Quais melhorias entram na 1ª versão? Sugestão do agente: alerta de substituto no dia seguinte + aviso de mudança em dia já decidido.
- **DECISÕES da gestora (09/12/2026):** (1) Ocorrências = **FILA com confirmação de 1 clique** (nunca criação automática); (2) 1ª versão inclui **alerta de "precisa de substituto" no dia seguinte** e **aviso de mudança em dia já decidido**. Conferência de cadastro e painel de presença ficam para depois.

## 9. PLANO FECHADO (09/12/2026) — aguardando a aprovação da gestora para começar; substitui a seção 8

**Etapa 1 — Banco (migration 186, com backup, teste em transação desfeita e autorização antes de aplicar)**
- `ponto_flit_dias`: uma linha por colaborador × dia, com os dados mínimos do Flit: tipo realizado, tipo previsto, se tem batida, quando mudou e o tipo anterior. Serve de base para a fila, para os avisos e para o "ponto até".
- `ponto_flit_sync_log`: registra cada execução — origem cron/manual, quem disparou, período, registros, gravados, substitutos mantidos, diferenças e erro. Base do selo "Sincronizado em...".
- `ponto_flit_fila`: faltas e atestados sugeridos para Ocorrências.
  - Agrupa como o `planejarOcorrencias` faz hoje.
  - Status: `pendente` / `confirmada` (com `ocorrencia_id`) / `descartada` (com motivo) / `obsoleta` (quando o Flit mudou depois).
- Todas as tabelas: GRANT authenticated/service_role + `revoke all from anon`, RLS (SELECT editor, escrita só pela function/RPC) e auditoria.

**Etapa 2 — Edge Function `sync-flit` (padrão `sync-performancelab`)**
- Acesso: cron com chave dedicada (`FLIT_CRON_KEY`) + JWT de admin para o botão "Atualizar agora". CORS.
- Busca o período aberto 20 → ONTEM em faixas de 7 dias, paginando. **No começo de cada período**, busca também o período anterior por alguns dias, para pegar as correções tardias da Mesa — quantos dias, a definir.
- **Travas de sanidade** — se qualquer uma falhar, NÃO grava e registra o erro:
  - nenhuma faixa pode falhar;
  - o volume não pode cair muito em relação ao dia anterior;
  - tipo desconhecido vai para revisão.
- Gravação em `calendario_adicionais` com as MESMAS regras da importação do PDF:
  - CPF + vínculo cobrindo a data;
  - a importação não cria vínculo.
- O que o Flit NÃO altera:
  - linhas com substituto e `folga_substituicao` são mantidas;
  - se o status do Flit mudou num dia com substituto, vira aviso.
- Lógica pura em `src/lib/adicionais/jornadasFlit.ts` (mapeamento + reconciliação + fila), com testes e cópia para a function por script de sincronização.
- Agendamento por pg_cron, 1x ao dia de madrugada (Brasília).

**Etapa 3 — Telas**
- Adicionais → Importar Ponto vira "Ponto do Flit":
  - selo da última sincronização, com aviso se falhou ou se tem mais de 26h;
  - botão "Atualizar agora";
  - lista de avisos;
  - mudanças em dias com substituto.
- O upload de PDF sai do caminho normal. **Decisão a tomar: manter escondido só para admin como reserva** se o Flit ficar fora do ar.
- Calendário: "Ponto do Flit até dd/mm" (no lugar do "importado até").
- Alerta "precisa de substituto" já aparece no dia seguinte à falta, porque o calendário passa a estar sempre atualizado.
- Ocorrências: aba "Faltas e atestados do Flit" — confirmar (abre/cria a ocorrência como o PDF fazia) ou descartar com motivo. Item que o Flit mudou depois fica marcado.

**Etapa 4 — Rodar em paralelo antes de ligar**
- Por alguns dias, o sync grava só em `ponto_flit_dias` e na fila (modo sombra), sem tocar no `calendario_adicionais`.
- Compara com o calendário atual. A gestora vê o relatório e autoriza ligar a gravação.

**Etapa 5 — Ligar e desligar o PDF**
- Deploy só da `main`, com o checklist do AGENTS.md §10.
- AGENTS.md §11 atualizado com as regras novas.

## 11. Outros usos possíveis dos dados do Flit (levantamento de 09/12/2026 — ideias, NADA decidido)
- **VR:** `calcularVR` cruza o PDF de pontos com o Excel de escalas por NOME, com semelhança ≥ 0,85 (`src/lib/vr/calculoVR.ts`). A API daria os dias trabalhados por CPF exato.
- **VT, aba Fechamento:** confere os dias planejados pelo espelho PDF arquivado (`src/lib/vt/fechamento.ts`, `escolherEspelho.ts`). Poderia ler `ponto_flit_dias`, sem escolher arquivos.
  - A **Carga do VT NÃO**: ela precisa da escala FUTURA (relatório "Gestão de escalas"), e a API não devolve dias futuros.
- **Extras:**
  - falta no Flit sem extra/substituto lançado;
  - extra lançado com "ausente" que trabalhou segundo o Flit.

  Seria uma conferência, sem gravar nada.
- **Ocorrências:** `/excecoes_*` traz ATRASO e HORA_EXTRA. Atrasos repetidos poderiam ir para a mesma fila com confirmação.
- **Quadro de colaboradores:** o horário vem hoje do texto do turno (`extrairHorarioDoTurno`). A `jornada_prevista.periodos` dá o horário real.
- **Escalas:** `/marcacoes_retroativas` traz `dispositivo.descricao` de cada batida, e o dispositivo fixo é o 1º critério de `inferirLocalTrabalho`. Ainda faltam o perímetro e o nome do turno, por isso o Excel segue necessário.
- **Cadastro:**
  - CPF batendo ponto no Flit e ausente no CORH (admissão não sincronizada);
  - `departamento.descricao` do Flit diferente do posto do CORH (transferência não atualizada).
- **Férias:** o Flit marca os dias de Férias realizados (passado). Serve para conferir `ferias_solicitacoes`, mas não substitui o planejamento.
- **Materiais:** a equipe do contrato pode ser conferida por quem de fato bateu ponto no posto.
- **Dashboard:** presença do dia anterior por posto.

## 10. Implementação (09/12/2026)

> Branch `flit-integracao`. **Sem commit, sem push, sem deploy, migration NÃO aplicada, secret NÃO gravada, API do Flit NÃO chamada.** Roteiro de aplicação: `docs/APLICAR_SYNC_FLIT.md`.

### Arquivos
- **Etapa 1 — banco:** `supabase/migrations/186_ponto_flit.sql`, `scripts/flit/testes/186_testes.sql`, `scripts/flit/testar-186-transacao.ps1`. A 186 está preparada, mas não foi testada no banco.
- **Etapa 2 — sync:**
  - `supabase/functions/sync-flit/index.ts`;
  - `src/lib/adicionais/jornadasFlit.ts` (+ testes);
  - fatia SYNC-FLIT em `src/lib/ocorrencias/importacaoPonto.ts`: `agruparFaltasAtestados` e `planejarOcorrenciaDoGrupo`, extraídos sem mudar o comportamento do PDF;
  - `scripts/sincronizar-sync-flit.mjs`.
- **Etapa 3 — telas:**
  - `src/pages/adicionais/PontoFlitPage.tsx` (mesma rota `/adicionais/importar-ponto`);
  - `ImportarPontoPage.tsx`, agora apenas o componente `ImportacaoPdfReserva`;
  - `src/pages/rh/FaltasAtestadosFlitPage.tsx` (`/rh/faltas-flit`, + teste do lote);
  - banner no `AdicionaisCalendarioPage.tsx`;
  - `src/hooks/usePontoFlit.ts`, `src/services/flitApi.ts`, `src/lib/adicionais/pontoFlitStatus.ts` (+ testes), `src/lib/ocorrencias/filaFlit.ts` (+ testes) e `src/types/pontoFlit.ts`;
  - entradas em `src/types/database.ts`;
  - abas, títulos e rotas em `AdicionaisShell`, `RhShell`, `Header`, `lazyPages` e `App`.
- **VT → Fechamento pelo Flit** (decisão da gestora, 09/12/2026):
  - `src/lib/vt/fechamentoFlit.ts` (+ testes);
  - `useVtFechamento` ganhou `pontoFlitDoMes` e `processarFlit`;
  - `VtFechamentoTab` ganhou o bloco "Fonte do ponto" (+ `VtFechamentoFonte.test.tsx`);
  - `InstrucoesArquivosVt.tsx` foi reescrito para o Flit;
  - `conciliarCarga` recebe um parâmetro opcional `fonte`, que só muda o texto da evidência.

### Decisões de implementação
- **Reconciliação sem reset** (ao contrário do PDF):
  - nada é apagado;
  - linha com substituto nunca é tocada e gera aviso se o Flit mudar o dia (`folga` ≈ `folga_substituicao` não gera aviso);
  - linha sem dado do Flit é mantida e contada em `sem_registro_flit`;
  - dia sem vínculo, tipo não mapeado ou CPF ambíguo não grava e é contado ou avisado;
  - o upsert grava só o `status` (sem `intrajornada`; linha nova recebe o default false).
- **Lançamento manual sem substituto é sobrescrito pelo Flit — ACEITO pela gestora (09/12/2026).** A correção certa passa a ser feita NO FLIT: corrigir só no CORH é desfeito na madrugada seguinte. Para preservar um dia decidido no CORH, use substituto.
- **Modo sombra:** `ponto_flit_dias`, a fila e o log são alimentados nos dois modos; só o calendário depende do modo `gravar`.
- **Fila:**
  - é montada a cada execução com o mesmo agrupamento do PDF;
  - item pendente que o Flit não sustenta mais vira `obsoleta` (ex.: falta que virou atestado; o novo item entra pendente);
  - item obsoleto que volta é reativado;
  - item descartado nunca volta sozinho;
  - item confirmado que o Flit mudou gera aviso, mas não é alterado;
  - grupo cortado no início da janela não duplica item já gravado.
- **Quem decide a fila (decisão da gestora, 09/12/2026):**
  - `pode_decidir_fila_flit()` = admin, adm, gestor, rh, dp1, dp2, mesa, **financeiro e inspetoria** (SELECT da fila e as duas RPCs). `ponto_flit_dias` e o log continuam `is_editor()`.
  - Conferido em produção (só leitura, `dados-locais/flit_186_conferencia/`): a policy de INSERT de `ocorrencias` aceita inspetoria e financeiro (098). Para SELECT, além de `pode_ver_ocorrencias()` (que não tem rh), existe a policy legada `select_autenticado` (true) e `write_admin_rh`, então os nove perfis leem e inserem.
  - A rota segue `ocorrencia.criar`. Em `permissoes_perfil` essa ação já é true para os nove perfis (a inspetoria pela linha dinâmica; o `PERMISSOES_PADRAO` não a inclui e não foi alterado).
- **Confirmar e "Confirmar selecionados":**
  - a confirmação vincula a ocorrência existente (mesmo colaborador, tipo e data) ou cria a ocorrência com a regra do PDF e chama a RPC; a RPC confere colaborador, tipo e data;
  - no lote, cada item passa pela mesma função, em sequência (`confirmarItensEmLote`);
  - um erro não aborta o lote; a tela mostra o progresso ("Confirmando N de M") e o resultado ("N confirmados (N com ocorrência nova, N vinculados) · N com erro"), com a lista dos erros;
  - os itens com erro continuam pendentes e selecionados.
- **Fechamento do VT pelo Flit:**
  - mesma estrutura do espelho, casada por `colaborador_id`;
  - regras de desconto, crédito, posto de referência e "sem posto" inalteradas;
  - evidência:
    - "Dia trabalhado" só vale com batida;
    - "outro" só é prova com mapeamento no calendário (Falta BH, Suspensão, Afastado);
    - Abono, Jornada externa, Suspensão de contrato, tipo desconhecido, conflito e dia sem registro = não conferido;
  - cobertura = dias do mês civil com qualquer linha do Flit (a tela mostra até que dia e o que falta);
  - padrão = Flit quando cobre o mês inteiro; senão os espelhos PDF (reserva), com a "Fonte em uso" sempre visível;
  - sem a 186, aviso e uso só do PDF.
- **Trava de volume:** compara registros POR DIA buscado (a janela cresce 1 dia por dia), com limite de 70%.
- **Execução concorrente:** log sem `fim` há menos de 15 min responde 409.

### Pontos em aberto para a gestora
1. **"Restaurar padrão" da inspetoria na tela Permissões:** a função `reset_permissoes_perfil` e o `PERMISSOES_PADRAO` não dão `ocorrencia.criar` à inspetoria (divergência antiga). Restaurar o padrão tiraria dela a rota da fila. Decidir se o padrão deve incluir a inspetoria.
2. **Fechamento do VT para financeiro e dp3:** só consultam o VT e não passam no `is_editor()`, então não leem `ponto_flit_dias` e veem só os PDFs. Liberar a leitura (nova função na 186)?
3. **Aviso diário repetido:** dia já decidido (com substituto ou ocorrência confirmada) que o Flit mudou continua avisando a cada execução até alguém ajustar.
4. **Tempo da function:** o período inteiro gera cerca de 5 faixas × 20+ páginas. Medir no primeiro teste em sombra; se estourar, dividir em dois jobs.
5. **Rebusca do período anterior:** até o dia 25 (`FLIT_DIAS_REBUSCA_PERIODO_ANTERIOR = 6`). Ajustar se o DP fechar depois.
6. Não há tela para trocar o modo: é feito por SQL (só admin), conforme o roteiro.
7. **Achado lateral (não mexido):** `ocorrencias` tem a policy legada `select_autenticado USING (true)`, ou seja, qualquer autenticado (inclusive visualizador) lê ocorrências pela API.
8. O registro do fechamento não guarda a fonte (Flit ou PDF). Se for preciso rastrear, falta uma coluna em `vt_fechamentos`.

## 12. PONTO DE RETOMADA (09/12/2026, fim do dia — a gestora pausou por limite de uso)
**Onde está o código:**
- Branch `flit-integracao`, SEM commit: os arquivos estão só no working tree.
- Cuidado: há muitos arquivos não rastreados alheios na raiz/docs/scripts. Ao commitar, selecionar só os da integração (lista na §10).
- Ver também `docs/APLICAR_SYNC_FLIT.md`.

**Pronto (2.114 testes ok, tsc e build ok):**
- migration 186 (preparada);
- Edge Function `sync-flit`;
- lógica `jornadasFlit.ts`;
- tela "Ponto do Flit";
- banner no Calendário;
- fila "Faltas do Flit" com "Confirmar selecionados";
- Fechamento do VT lendo o Flit, com fallback PDF;
- financeiro e inspetoria decidindo a fila (`pode_decidir_fila_flit()`).

**Decisões da gestora (09/12/2026), todas registradas:**
- ver §9 e §10;
- correção manual no Calendário passa a ser feita NO FLIT (sobrescrita aceita);
- Fechamento do VT lê o Flit;
- fila com financeiro + inspetoria;
- confirmação em lote.

**Decisões do fim do dia, AINDA NÃO IMPLEMENTADAS:**
1. **Liberar SELECT de `ponto_flit_dias` também para financeiro e dp3.** Eles veem a aba Fechamento do VT e hoje não leem nem o Flit nem os PDFs. Ajustar a policy na 186 (ex.: `is_editor() OR nivel in ('financeiro','dp3')`) e o teste SQL.
2. **Incluir `ocorrencia.criar` no padrão da inspetoria:** no `PERMISSOES_PADRAO` e na tela Permissões, e recriar `reset_permissoes_perfil` (última versão: migration 155/163). Assim o "Restaurar padrão" não tira a fila da inspetoria. Pode entrar numa migration própria (187) ou na 186.

**Pendente para depois:**
- policy legada `select_autenticado` (true) em `ocorrencias`, a revisar;
- `vt_fechamentos` não guarda a fonte usada (Flit/PDF).

**Ensaio da migration 186 em transação desfeita:** autorizado pela gestora em 09/12/2026. Resultado logo abaixo.

**Depois do ensaio, a sequência é:**
1. implementar as decisões 1 e 2;
2. novo ensaio;
3. backup;
4. autorização;
5. aplicar a 186;
6. secret `FLIT_CRON_KEY`;
7. deploy da `sync-flit` (verify_jwt false);
8. 1ª execução em modo SOMBRA;
9. gestora revisa o relatório;
10. cron;
11. alguns dias em sombra;
12. ligar o modo gravar;
13. merge na main e deploy do frontend, com o checklist do AGENTS.md §10.

**Outros planos guardados:**
- `docs/PLANO_AVISO_CLIENTE_EXTRAS.md`: aviso ao cliente por WhatsApp com a foto do substituto. Decidido, não implementado; fazer depois do Flit.
- Handoff §11: lista de outros usos do Flit (VR primeiro).

**Resultado do ensaio (09/12/2026):** a 1ª tentativa falhou por erro de sintaxe: a função `pode_decidir_fila_flit` estava com `AS $` em vez de `AS $$`, nas linhas 129 e 136 da 186. Corrigido. A 2ª tentativa passou: migration + `186_testes.sql` executados dentro de `begin … rollback` sem nenhum erro. Conferido depois: 0 tabelas `ponto_flit*` no banco, ou seja, nada ficou gravado. **Ao implementar as decisões 1 e 2 acima, rodar o ensaio de novo.**

### 09/12/2026 (noite): decisões 1 e 2 IMPLEMENTADAS
1. **Leitura de `ponto_flit_dias`**: a 186 ganhou `pode_ler_ponto_flit_dias()` (`is_editor()` + financeiro + dp3) e a policy de SELECT usa essa função. O log continua só com `is_editor()`. Os testes da 186 foram atualizados.
2. **Inspetoria com `ocorrencia.criar` no padrão**:
   - `PERMISSOES_PADRAO` atualizado, e o teste também.
   - Nova **migration 187** (`187_reset_permissoes_fila_flit.sql`): recria `reset_permissoes_perfil` VERBATIM a partir da definição de produção (backup em `dados-locais/reset_permissoes_perfil_atual.json`), mais `inspetoria/ocorrencia.criar`.
   - Inclui também as 5 concessões do financeiro da 098 que o reset não conhecia: `ocorrencia.criar`, `ocorrencia.ver_detalhes`, `colaborador.ver_cpf_completo`, `menu.rh` e `rota.ocorrencias`.
   - Testes: `scripts/flit/testes/187_testes.sql` e `testar-187-transacao.ps1`.
- **Ensaios em transação desfeita: 186 OK e 187 OK.** Conferido depois: 0 tabelas `ponto_flit*` e `reset_permissoes_perfil` sem alteração. tsc OK, `permissoes.test.ts` 51/51.
- **Próximo:** backup → autorização da gestora → aplicar 186 e 187 → seguir `docs/APLICAR_SYNC_FLIT.md`: `FLIT_CRON_KEY`, deploy da `sync-flit`, 1ª execução em SOMBRA.

### 10/12/2026: 186 e 187 APLICADAS
- Versão salva no git antes (commit `a6119fa`, branch `flit-integracao` enviada ao GitHub).
- Backup em `dados-locais/backup_flit_186_187_2026-12-10/`: contagens, definição de `reset_permissoes_perfil` e `permissoes_perfil` inteira. A função em produção foi conferida idêntica à usada para montar a 187.
- Autorizado pela gestora; aplicadas pelo script de arquivo (UTF-8).
- Verificação (`verificacao_aplicacao.json`): 3 tabelas com RLS; policies de SELECT dias = `pode_ler_ponto_flit_dias()`, fila = `pode_decidir_fila_flit()`, log = `is_editor()`; 3 policies restritivas da chave; modo `sombra`; 0 grants e 0 EXECUTE para anon; 0 TRUNCATE/REFERENCES/TRIGGER para authenticated; 0 U+FFFD; reset inclui inspetoria/ocorrencia.criar; tabelas vazias; calendário (25.252) e permissões (1.059) intactos.
- **Próximo:** `FLIT_CRON_KEY` → deploy da `sync-flit` → 1ª execução em SOMBRA (passos 3 a 5 do `APLICAR_SYNC_FLIT.md`).

### 10/12/2026 (manhã): chave, deploy e 1ª execução em SOMBRA — PAUSADO pela gestora
- Cópia da lógica pura conferida (`node scripts/sincronizar-sync-flit.mjs` sem diferença; `jornadasFlit.test.ts` 59/59).
- Secret `FLIT_CRON_KEY` criada (48 hex, nunca exibida). Cópia local em `%TEMP%\flit-cron-key.txt` (fora do repositório; necessária para montar o cron — se sumir, gerar outra com `definir-secret.ps1`).
- Edge Function `sync-flit` **v1 publicada**, ACTIVE, `verify_jwt: false`. Chamada sem a chave → 401 (guarda ok).
- **1ª execução em modo sombra rodou com sucesso em 48 s** (resposta HTTP ok). O calendário NÃO foi alterado (modo sombra). **O resultado ainda NÃO foi analisado nem mostrado à gestora**: está na última linha de `ponto_flit_sync_log` (e na resposta salva em `%TEMP%\flit-sombra-1.json`).
- (Retomada original, já feita a parte 1 em 11/12 — ver a seção abaixo.) (1) ler a última linha de `ponto_flit_sync_log` (ok, registros lidos, casados, CPFs sem cadastro, `mudariam` por tipo, mantidos por substituto, sem vínculo, revisão, fila nova) e apresentar à gestora; (2) comparar alguns casos com o PDF; (3) com o OK dela, agendar o cron (passo 6 do `APLICAR_SYNC_FLIT.md`); (4) alguns dias em sombra; (5) ligar o modo gravar; (6) merge na main e deploy do frontend (checklist AGENTS.md §10). Nada do frontend novo está no ar.

### 11/12/2026: análise da 1ª execução em sombra — NADA gravado, NADA publicado
Só consultas SELECT (Management API, `scripts/lib/executar-sql-arquivo.ps1`). Nenhuma alteração no banco, na function ou no frontend. Arquivos da análise (temporários): `%TEMP%\claude\s\429074578109\scratchpad\` (`dif.sql`, `dif.json`) e `%TEMP%\flit-sombra-1.json`.

**1. O que o log diz (única linha de `ponto_flit_sync_log`, 10/12 10h40 BRT, origem cron, modo sombra, ok):** janela 20/11 a 09/12; 6.558 registros, 333 colaboradores casados por CPF, 1 CPF sem cadastro, 6.538 linhas em `ponto_flit_dias`; **761 "mudariam"** (760 novos = dia vazio no calendário: →trabalhou 380, →folga 288, →férias 71, →falta 17, →afastado 4; 1 alterado afastado→folga); 2.705 iguais; 149 mantidos por substituto; 3.823 dias sem vínculo (197 pessoas sem vínculo de adicionais — normal); 0 em revisão; fila: 62 itens novos. **O log guarda só contagens, não a lista dia a dia** — a lista foi reconstruída cruzando `ponto_flit_dias` × vínculos × calendário com a mesma regra de `reconciliarCalendarioFlit`.

**2. Por que hoje são 47 e não 761:** às 11h02 BRT de 10/12 (21 min depois do sync) alguém importou o PDF de 06–09/12 e 716 linhas do calendário foram gravadas. Os 761 eram, quase todos, esses dias ainda não importados. **Depois do PDF, Flit e PDF batem em ~714 dos 761 dias** — validação forte da tradução.

**3. Os 47 que mudariam hoje:**
- **Aluizio Andre Rocha Chagas** (Exclusive, 2 vínculos — Intra N e Noturno): 20/11–05/12 trabalhou/folga alternados (16 dias × 2 = 32). Vínculos criados em 07/12, depois dos PDFs desses dias → buraco que só o Flit preenche (ganho real).
- **Alessandra Carvalho Fernandes** (Feriado Enseada — colab flex): 27/11–04/12, 7 faltas + 1 folga. **DEMITIDA em 26/11** (status Inativo) — ver item 5.
- **Alexandre de Lima Goncalves** (Insalub. Enseada): 06/12 folga, 07–09/12 falta. **DEMITIDO em 01/12** — ver item 5.
- **Vanderley Coutinho da Costa**, 07/12: calendário trabalhou × Flit Falta (sem batida, editado no Flit).
- **Walace Alves de Oliveira**, 07/12: calendário folga × Flit Falta (sem batida, editado no Flit).
- **José Orlando Targino da Silva**, 03/12: calendário afastado × Flit folga (Atestado em dia de jornada prevista Folga → regra = folga).
- Avisos de substituto (o sync não mexe, só avisa): Paulo Henrique Lima de Souza 27/11 (CORH falta × Flit folga); Cristiane Conceição Cardoso 28/11 (CORH falta × Flit afastado; substituto sem adicional); Erick Lemos Santos 05/12 (CORH afastado × Flit folga).
- Fila (62 pendentes): 43 Falta Injustificada (95 dias), 17 Falta Justificada/atestado (38 dias), 2 Licença Médica até 15 dias (28 dias).

**4. Esclarecimento da gestora — faltas do robô do Flit:** o Flit marca falta quando o colaborador não bate na hora; depois o mesário corrige (atestado → atestado; "esqueci de bater" → trabalhado). **O mesário tem até o dia 19 (fechamento da folha). A palavra final é sempre do Flit.** Como o sistema já trata:
- Calendário: cada execução relê o período 20→19 aberto + o anterior até o dia 25 → a correção entra sozinha (Flit vence), exceto dia com substituto (só avisa) e correção depois do dia 25.
- Fila: pendente que o Flit corrige vira **obsoleta** sozinha (falta→atestado: obsoleta + item novo). **Risco:** falta CONFIRMADA cedo (ocorrência criada) e depois corrigida no Flit → o sync NÃO cancela a ocorrência, só avisa (`ocorrencia_confirmada_mudou`).

**5. Problema encontrado — dias depois da demissão:** o Flit continua escalando o demitido; o sync casa o CPF mesmo com cadastro Inativo. Alessandra (dem. 26/11) e Alexandre (dem. 01/12) geraram **4 itens FALSOS de Falta Injustificada na fila, todos pendentes — NÃO confirmar** (Alessandra 27–28/11 e 30/11–04/12; Alexandre 02–05/12 e 07–09/12). E os vínculos de adicionais dos dois vão até 19/12 (deveriam terminar na demissão) → o sync gravaria essas faltas no calendário.
- Gestora: "o vínculo tem que ser dado a outra pessoa" (Alexandre). Resposta dada: a troca segue o fluxo atual — Adicionais → Vínculos, vínculo da pessoa nova; a tela pergunta se encerra o do Alexandre no dia anterior (encerrar em 01/12). O sync preenche a pessoa nova pelo CPF dela; nunca cria vínculo.
- **Encerrar o vínculo já resolve o Calendário** (o sync só grava em dia coberto por vínculo; o relatório ignora lançamento fora do vínculo para o titular). **O que o vínculo não resolve é a FILA** (é por pessoa, não depende de vínculo).
- Proposta reduzida (NÃO feita, aguarda análise): (a) a fila ignora dias depois de `colaboradores.data_demissao`, com aviso; (b) no Calendário confiar no vínculo encerrado e o sync AVISAR quando um vínculo segue aberto depois da demissão. Exige mudar `jornadasFlit.ts`, sincronizar a cópia e republicar a `sync-flit`; depois limpar (descartar/obsoletar) os 4 itens falsos.

**A DECIDIR com a gestora (amanhã):**
1. **Fila e o prazo do dia 19:** (A) segurar a falta até o fechamento (só confirma depois do dia 19 — mais seguro, atrasa advertência) ou (B) liberar na hora com selo "o Flit ainda pode corrigir até 19/MM" (quem confirma cedo assume o risco; o sync avisa se mudar).
2. **Demissão:** aprovar a proposta reduzida do item 5 (filtro de demissão só na fila + aviso de vínculo aberto depois da demissão).
3. **Posto vago entre a demissão e a pessoa nova:** como lançam quem cobriu — substituto no vínculo de quem saiu, ou vínculo próprio para quem cobriu? Muda como o sync trata esses dias.
4. **Conferir com o PDF/Flit:** Vanderley e Walace em 07/12 (falta editada sem batida — se estiver errada, corrigir NO FLIT); José Orlando 03/12 (atestado em dia de folga = folga ou afastado?).
5. **Ação de cadastro (gestora/DP):** encerrar os vínculos de adicionais da Alessandra (26/11) e do Alexandre (01/12) e criar o vínculo de quem assumiu o posto; não confirmar os 4 itens falsos da fila.

### 12/12/2026: decisões da gestora
1. **Fila:** continua como no PDF — o mesário marca quais faltas valida e só essas viram ocorrência. Sem selo de "pode corrigir até 19/MM" (sistema auto-explicativo, não manual). O mesário corrige até o dia 19 em regra; raramente depois. Falta CONFIRMADA que depois muda no Flit → **destaque na própria fila** ("O Flit mudou este dia depois da confirmação — revise a ocorrência"); nunca cancelar sozinho.
2/3/5. **Demitido:** uma linha de vínculo por período; quando o titular é demitido, o substituto assume NA MESMA LINHA (o mesário lança o substituto); no período seguinte o substituto já começa com vínculo próprio. Regra no sync: depois da demissão, **folgas do Flit são mantidas**; dias de trabalho **não gravam falta** (ficam livres para o substituto) + aviso "<nome> demitido(a) em dd/mm"; a fila ignora esses dias (pendentes viram obsoletos). Nada de encerrar vínculo.
4. **Ajuste do mesário (letra "A" nas batidas = `editado_no_flit`) é o que vale.** Leitura em sombra de 12/12 11h43 confirmou: Vanderley 07/12 Falta→Dia trabalhado; Walace 07/12 Falta→Abono; mais 11 faltas corrigidas (Regina, Tayrone, Thiago, Ronald, Patricia, Wanderson) e **11 itens da fila obsoletados sozinhos**.
- **Atestado sempre = atestado (afastado), mesmo em dia de folga** (caso José Orlando 03/12).
- **Abono:** continua NÃO gravado, só aviso/revisão (decisão de 12/12, apesar de aparecer no Flit).
- Releitura do período anterior: mantém até o dia 25.
- Depois da demissão, **Feriado também fica como folga** (Falta BH não grava, entra no aviso).

**12/12/2026 — implementado e publicado (sombra):** ajustes em `jornadasFlit.ts`, `filaFlit.ts`, `FaltasAtestadosFlitPage`, `PontoFlitPage` (296 testes, tsc, lint, build ok). `sync-flit` **v2 publicada** (12h02 BRT). Leitura de conferência 12h03: ok; 14 dias pós-demissão não gravados; avisos "demitido(a) em 26/11 — 7 dias ... a partir de 27/11" (Alessandra) e "em 01/12 — 3 dias a partir de 07/12" (Alexandre; 02–05/12 já tinham substituto); os 4 itens falsos + 6 de outros demitidos (Daniella, Pedro Henrique, Rafaela) viraram **obsoletos**. Commit `11a2fe1`. **Cron `sync-flit-diario` agendado em 12/12/2026: `30 7 * * *` UTC = 04h30 BRT, ainda em modo SOMBRA.** 

**12/12/2026 (tarde) — IMPLANTADO (autorização da gestora: "faça mais um teste entre a importação e o PDF; se der certo, podemos já implantar"):** comparação Flit × calendário do PDF, 20/11 a 09/12: **3.369 iguais, 0 diferentes**, 201 com substituto (intocados), 44 só no Flit (32 Aluizio — vínculos criados depois dos PDFs; 12 pós-demissão Alessandra/Alexandre). 2.127 testes ok. `main` avançada até 11a2fe1 e enviada ao GitHub; build numa cópia limpa da main (Férias false); deploy Netlify `plena-corh`, bundle `index-IagCGW8D.js` igual local/remoto. Backup do calendário 20/11–19/12 (3.602 linhas) em `dados-locais/backup_flit_gravar_2026-12-12/`; `flit_sync_config` → **gravar**; 1ª leitura gravando: 391 dias novos (trabalhou 204, folga 145, falta 15, férias 26, afastado 1), **0 lançamentos alterados**, 197 com substituto mantidos; período passou a 3.993 linhas; pós-demissão só as folgas (Alessandra 29/11, Alexandre 06/12). O PDF segue como reserva (só admin/adm). Acompanhar nos próximos dias: avisos da tela Ponto do Flit e a fila de faltas.

**Depois das decisões (ordem):** implementar o que for aprovado → testes → republicar `sync-flit` → nova execução em sombra e comparar → agendar o cron (passo 6 do `APLICAR_SYNC_FLIT.md`) → alguns dias em sombra → ligar modo gravar → merge na main + deploy do frontend (checklist AGENTS.md §10). Nada do frontend novo está no ar.