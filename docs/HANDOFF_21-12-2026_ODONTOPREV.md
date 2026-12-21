# Handoff — Benefícios → OdontoPrev (21/12/2026)

## Estado final

- Nova aba **Benefícios → OdontoPrev**, rota `/beneficios/odontoprev`.
- Importa a relação mensal de associados em PDF e gera o TXT da Alterdata.
- Evento da Alterdata: **767**, layout de **61 posições**.
- Commit da implementação: **`39330fe`** (`Benefícios: importa OdontoPrev e gera TXT Alterdata 767`), enviado para `origin/main`.
- Deploy de produção: **`6b29b1ae9956fe1d540907ab`**, no site **`plena-corh`**.
- Bundle principal local e remoto: **`assets/index-BRZlZvbT.js`** — conferidos iguais.
- Chunk publicado: `assets/OdontoprevPage-CPprhnA6.js`, resposta HTTP `200`.
- Configuração pública do Supabase conferida no bundle remoto.
- PDF real de dezembro/2026 validado contra o cadastro de produção: **72/72 titulares prontos**, 72 registros no TXT, **R$ 2.593,66**, nenhuma pendência.

## Decisões da gestora

1. O evento OdontoPrev na Alterdata é **767**.
2. A chapa da OdontoPrev não deve ser tratada como matrícula.
3. O TXT tem **uma linha por titular/chapa**, com o valor total da chapa, incluindo os dependentes.
4. Quando a chapa tem 11 dígitos, o casamento usa **CPF exato**. O CPF do CORH pode estar sem zero à esquerda e é normalizado para 11 dígitos.
5. Nos demais casos, o casamento usa **nome completo exato normalizado** — caixa, acentos, pontuação e espaços não interferem; grafias diferentes não são aproximadas.
6. Homônimos sem um único cadastro elegível, colaborador repetido no arquivo, matrícula ausente/maior que 6 dígitos e empresa sem código Alterdata ficam fora do TXT com o motivo exibido.
7. Matrícula e `empresas.codigo_alterdata` usados no TXT vêm sempre do CORH.
8. A competência vem do cabeçalho do PDF e pode ser editada na tela. As referências cobrem o primeiro e o último dia do mês.
9. Não há migration, histórico de importações ou gravação no banco, seguindo o modelo do Lifecard.

### Aliases confirmados individualmente

Os aliases abaixo são usados **somente quando o nome exato não existe no CORH**. Se o cadastro for corrigido futuramente para o nome impresso no PDF, o nome exato tem precedência.

- `BRUNO SANTANA` → `BRUNO SANT ANA`, matrícula `000871`.
- `ANAIDE DA SILVA ABEL DO NASCIMENTO` → `ANAIDE DA SILVA ABEL`, matrícula `001021`.
- `ROBSON ESPIRITO SANTO DOS SANTOS` → `ROBSON ESPIRITO SANTO DOS SANTOS DA SILVA`, matrícula `000988`.

O Robson foi confirmado pela gestora depois de localizado o sufixo `DA SILVA` no cadastro. Não ampliar essa lista por inferência: novos aliases exigem confirmação humana.

## Implementação

### Parser e conciliação

Arquivo: `src/lib/beneficios/odontoprev.ts`.

- Usa os itens posicionais do `pdfjs`, extraídos por `src/lib/pdfPosicional.ts`.
- Reconhece cada associado pelo `Nr.Odontoprev` e agrupa as linhas pela `Chapa`.
- O valor aparece uma única vez por chapa, na linha do titular. Chapas sem valor ou com mais de um valor ficam pendentes.
- Conta titular e dependentes como vidas, mas exporta somente o titular.
- Lê a competência do cabeçalho e o `Total Geral` da última página; a tela avisa se a soma das chapas divergir.
- Gera o TXT em CRLF, sem cabeçalho ou trailer, no mesmo layout de 61 posições do Lifecard:
  sequencial 6, empresa 5, ref1/ref2 DDMMAA, zeros 14, evento 3 (`767`), valor 14 em centavos, matrícula 6 e `F`.

### Página

Arquivo: `src/pages/beneficios/OdontoprevPage.tsx`.

- Upload de PDF, competência editável, totais, quantidade de vidas, conferência por pessoa e pendências.
- Exibe se o casamento foi feito por CPF ou por nome.
- Só registros sem pendência entram no TXT.
- Nome do arquivo baixado: `odontoprev_767_AAAA-MM.txt`.

### Rota e shell

- `src/App.tsx`: rota protegida por `rota.vr`, como Lifecard.
- `src/routes/lazyPages.ts`: lazy loading da página.
- `src/pages/beneficios/BeneficiosShell.tsx`: aba OdontoPrev.
- `src/pages/beneficios/BeneficiosShell.test.tsx`: cobre o endereço da nova aba.
- `src/lib/beneficios/odontoprev.test.ts`: parser, aliases, conciliação, duplicidades, TXT e PDF real.
- Regras registradas em `AGENTS.md` e `docs/REGRAS_NEGOCIO.md`.

## Validação realizada

- **13 testes focados passaram** (`odontoprev.test.ts` e `BeneficiosShell.test.tsx`).
- O teste com o PDF real lê 72 titulares, 170 vidas, 19 chapas com CPF e total de **R$ 2.593,66**; gera 72 linhas de 61 posições com evento 767.
- Conferência real, somente leitura, contra produção: **72 prontos, zero pendências**, com as três matrículas dos aliases conferidas.
- Suíte completa anterior ao último ajuste de alias: **2.235 testes passaram e um teste falhou por timeout** em `src/lib/materiais/excelCompraArquivo.test.ts`. Esse arquivo passou isoladamente com seus 6 testes. Nenhum arquivo de Materiais foi alterado.
- TypeScript e build de produção passaram após os aliases.
- ESLint dos arquivos alterados passou. O lint geral continua falhando em arquivos preexistentes de VT, Materiais e `dados-locais`.
- `git diff --check` sem erros de whitespace.

Arquivo usado na validação: `dados-locais/NOVO RELACAO DE ASSOCIADOS POR ORDERM ALFABETICA.pdf`.

## Commit, push e deploy

1. Foram incluídos no commit somente os nove arquivos da funcionalidade e sua documentação. Alterações de outros trabalhos na árvore foram preservadas fora do commit.
2. `39330fe` foi enviado para `origin/main`.
3. O deploy foi feito de uma worktree limpa e destacada no commit `39330fe`, com `npm ci` e `npm run build`.
4. Flags conferidas: `MODULO_FERIAS_LIBERADO = false` e `MODULO_VT_LIBERADO = true`.
5. Como a worktree não tem `.env`, o build local foi refeito carregando as variáveis sem exibi-las. O build executado pelo Netlify produziu os mesmos hashes.
6. Deploy explícito no site `plena-corh` (`2a90aecb-278e-4472-b7ff-b07dc521ce25`), ID `6b29b1ae9956fe1d540907ab`.
7. Produção conferida:
   - `assets/index-BRZlZvbT.js` local = remoto;
   - `assets/OdontoprevPage-CPprhnA6.js` responde `200`;
   - referência pública do projeto Supabase presente no bundle remoto.
8. A worktree temporária foi removida.
9. Não houve migration, alteração de dados, alteração cadastral nem deploy de Edge Functions.

Backup local das tabelas usadas pela conciliação, antes do deploy:

`dados-locais/backup_deploy_odontoprev_2026-12-21/dados.json`

Contém 551 colaboradores e 2 empresas. É dado local com informações pessoais; não commitar.

## Uso pela operação

1. Abrir **Benefícios → OdontoPrev**.
2. Selecionar a relação mensal de associados em PDF.
3. Conferir competência, titulares, dependentes, valores e pendências.
4. Clicar em **Baixar TXT**.
5. Importar o arquivo na Alterdata com o evento **767**.

## Orientações para o próximo agente

- Não há pendências conhecidas no arquivo de dezembro/2026.
- Para um novo modelo de PDF, validar primeiro as posições das colunas e acrescentar o arquivo real aos testes antes de alterar o parser.
- Não transformar a chapa em matrícula e não usar similaridade de nomes para casamento automático.
- Novos aliases só entram com confirmação explícita da gestora.
- O teste intermitente de `excelCompraArquivo.test.ts` e os erros do lint geral são preexistentes e não pertencem a este pacote.
