# Handoff 30/11/2026 — VT (comunicado em PDF único) e VR da Plena Tech

Leia antes: `AGENTS.md` (§11, bullets de VT) e `docs/HANDOFF_29-11-2026_VT.md`.

## 1. Comunicado de VT ao colaborador — PDF único (PUBLICADO)

Pedido da gestora: o comunicado deve sair como os recibos dos outros módulos,
tudo de uma vez num arquivo só, uma página por colaborador, para enviar em lote
pelo Youk.

- Commit `7aa37e1` na `main` (push feito). Deploy de produção
  `6b0d64172f50398d0572c061` no site `plena-corh`, bundle `assets/index-B26zhuEM.js`
  conferido igual no local e no ar. Férias continua desligado (`MODULO_FERIAS_LIBERADO = false`).
- Aba VT → Carga, com lote confirmado: o botão agora se chama
  **"Comunicados aos colaboradores (PDF)"** (antes terminava em "(.zip)", e a
  gestora não achava a opção nova). Ele abre a janela de seleção, que tem:
  - **"Baixar PDF único (N)"**, a saída principal: `comunicados-vt_AAAA-MM.pdf`,
    ou `..._parte2.pdf` na 2ª parte do mês. Gerado por jsPDF com `addPage`, uma
    página A4 por pessoa, na ordem da lista;
  - **"Baixar .zip"**, opção secundária, com um PDF por pessoa e o CPF no nome do arquivo;
  - "Comunicado (PDF)" por linha, que continua existindo.
- Código:
  - `src/lib/vt/comunicadoVtPdf.ts`: `desenharPaginaComunicado` desenha uma
    página num doc existente; `gerarPdfComunicadosEmLote` e
    `baixarComunicadosPdfUnico` montam e baixam o lote;
  - `src/lib/vt/comunicadoVt.ts`: `nomePdfComunicados` e `quadroBuComunicado`;
  - tela em `src/pages/vt/VtComunicadosDialog.tsx`.
- Visual, com as 4 sugestões aprovadas pela gestora:
  - **Quadro do Bilhete Único** logo abaixo do valor, em linguagem simples, com o
    termo técnico entre parênteses. Exemplo: "Seu Bilhete Único está suspenso
    (Suspenso Setrans)". As cores seguem a situação:
    - verde: Ativado ("OK - Ativado / Está tudo certo.");
    - vermelho: Suspenso, Não possui BU e Desativado;
    - âmbar: Ativação Solicitada, não consultado e texto desconhecido.
  - O texto nunca diz "procure o DP" e nunca indica se o problema é BUI ou BUN.
    Um teste confere isso.
  - O valor carregado fica numa faixa azul, e o "Por dia" de cada posto ganhou
    destaque (negrito, 11 pt).
  - Há uma dica fixa: "Dica: use sempre o cartão do VT e carregue antes de viajar."
- PDF leve no celular:
  - `compress: true` no jsPDF;
  - o logo da empresa (`cracha_config.logos`) é reduzido no navegador
    (`reduzirLogoParaPdf`: ~200 dpi, JPEG 0,85) e guardado em cache, e cada logo
    é embutido uma vez no lote.
  - Medido com o logo padrão: a página individual caiu de ~24,7 KB para ~14,6 KB,
    e o lote de 255 páginas fica em ~3 MB. O ganho com um logo grande real não
    foi medido.
- Testes: 676 testes do VT passaram (`npx vitest run src/lib/vt src/pages/vt`).
  Nesta máquina o pool padrão do vitest funciona; um subagente viu falha
  "reading 'config'" no pool padrão, mas não se reproduziu aqui.

## 2. PENDENTE — 2ª parte de dezembro do VT (adiada pela gestora em 30/11)

A gestora pediu para deixar para depois. **Lembrar ao retomar o VT.**

1. Gerar no Flit o relatório "Gestão de escalas" de 16 a 31/12 e importar na aba Carga.
2. Em "Partes de 2026-12", clicar em "Montar 2ª parte", com início em 16/12.
3. Confirmar o lote e gerar o Arquivo Riocard e os comunicados (`_parte2`).

Também continua pendente a conferência dos 6% no Alterdata: a tela mostrava
252 pessoas na carga sem conferência.

## 3. VR (Benefícios) da Plena Tech — diagnóstico (nada foi alterado)

A gestora não conseguia fazer o VR da Plena Tech (projeto "VR Tech 112026",
id `82c250e2-…`).

- Os 4 arquivos foram reproduzidos localmente (PDF anterior, PDF atual, escala e
  base) e **o cálculo funciona**: 15 colaboradores, TXT PAT e TXT Alterdata sem erro.
- Achado: a configuração do projeto está com os dados da **Plena EA**. São eles a
  empresa Alterdata `00032` (a Tech é `00035`), o CNPJ `00378476000160` (EA) e a
  razão social "PLENA EA FACILITIES SERVICOS". O VR Tech de outubro também estava
  assim. Orientamos trocar a empresa Alterdata para 00035 e conferir o CNPJ; o
  CNPJ depende de em qual contrato da VR a Tech compra.
- Ao recarregar a página, a tela restaura a lista de arquivos e os resultados (do
  `localStorage`), mas não o conteúdo dos arquivos. Para recalcular depois de
  recarregar, é preciso importar os arquivos de novo.
- A gestora **conseguiu fazer** em seguida e pediu para não mexer em nada.

### Formato da planilha "base" do VR (botão "Importar base")

A leitura é por **posição** e começa na 1ª aba; a 1ª linha é o cabeçalho e é ignorada.

| Coluna | Conteúdo |
|---|---|
| A | Matrícula |
| B | Nome completo |
| C | CPF (11 dígitos; pode vir com máscara) |
| D | Data de nascimento (data do Excel, dd/mm/aaaa ou aaaa-mm-dd) |

Atenção: um CPF gravado como NÚMERO no Excel perde o zero à esquerda, e
`carregarDatasNascimento` (`src/lib/vr/calculoVR.ts`) **descarta em silêncio**
quem fica com menos de 11 dígitos. Ele não faz `padStart`. Foi oferecida a
correção e a gestora disse que não precisa por ora.
