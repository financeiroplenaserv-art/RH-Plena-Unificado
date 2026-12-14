# Handoff — 14/12/2026: aviso ao cliente no WhatsApp (Extras)

> Leia este arquivo antes de mexer no aviso ao cliente. O plano e o histórico das decisões estão em `docs/PLANO_AVISO_CLIENTE_EXTRAS.md`. A regra resumida está no AGENTS.md §11, bullet "Extras — aviso ao cliente no WhatsApp".

## 1. Situação ao fim do dia

- **PUBLICADO EM PRODUÇÃO.** A última versão é o commit `3248f64` na `main`, com push no GitHub. O bundle de produção é `assets/index-XcBJ-qix.js`, conferido igual ao local.
- **Publicações do dia:**
  - `fa1e51b`: primeira versão, com cartão, trava e texto neutro (bundle `index-Po0oQcG8.js`).
  - `063fb25`: documentação no AGENTS.md.
  - `3248f64`: várias pessoas, registro ao abrir, foto colorida e janela que cabe na tela.
- **Testes:** antes do último deploy passaram 2.199 (4 pulados), além do build. Os testes do aviso são 76 e rodam com `npx vitest run src/lib/extras src/components/extras src/pages/extras`.
- **Migrations:** nenhuma. A coluna `extras.comunicacao_tipo` é texto sem CHECK (migration 018). O valor novo `'Não enviado'` entrou só no tipo TypeScript `ComunicacaoTipo` (`src/types/extras.ts`).
- **Outros módulos:** a branch `flit-integracao` foi alinhada à `main`. O Férias segue desligado (`MODULO_FERIAS_LIBERADO = false`).

## 2. Como funciona hoje (para o usuário)

1. **Abertura da janela:** nas 3 telas de lançamento (Novo Extra, Registro de Plantão, Falta Mobile), ao **Salvar** um extra com ausente abre sozinha a janela "Avisar cliente no WhatsApp". Plantão e Falta Mobile passaram a abrir sozinhos hoje; antes só abriam pelo botão.
2. **Para quem:** é uma lista de caixas.
   - "Contato principal do posto" vem marcado. O "2º contato" aparece quando existe.
   - "+ Adicionar outra pessoa" pede nome e telefone, vale só para este envio e não altera o cadastro do posto.
   - Cada linha tem nome e telefone editáveis e avisos de telefone (sem DDD ou inválido).
3. **Envio em sequência:**
   - O botão diz "Copiar cartão e abrir conversa para Carla (1 de 3)". Depois vira "Enviar para o próximo: Rui (2 de 3)".
   - Cada conversa recebe a saudação com o nome da pessoa e o mesmo cartão.
   - No computador, o WhatsApp Web abre numa aba nomeada (`corh-whatsapp`). A pessoa cola com **Ctrl+V** e o cartão vai com o texto como legenda, numa mensagem só. No celular o envio é pelo compartilhamento do aparelho (Web Share).
4. **Registro ao ABRIR a conversa:** não depende do "Concluir", porque a gestora observou que quase ninguém voltava para clicar nele. O extra recebe:
   - `comunicacao_tipo = 'WhatsApp'`;
   - data e hora de Brasília;
   - `comunicacao_detalhes = "Enviado por <usuário logado> para Carla"`.
   - Com várias pessoas fica "Enviado por Ana para Carla às 10:58, Rui às 11:00". Na correção, "Correção enviada por Ana para Carla".
   - **Sem telefone, por pedido da gestora para o Balanço.** O Balanço Operacional mostra `*Cliente:* WhatsApp dd/mm/aaaa HH:MM` e `*Detalhes:* Enviado por…`.
5. **"Não consegui enviar":** fica ao lado de cada pessoa na lista "Enviado para Carla às 10:58".
   - Com outras pessoas restantes, regrava só com elas.
   - Sem ninguém, a anotação é desfeita e a janela cobra a declaração (ver o item 6), mesmo no reenvio feito pela edição.
6. **Trava:** logo depois de salvar, e também na correção após troca de substituto, fechar sem ter aberto o WhatsApp leva ao passo "Não vou enviar agora".
   - O motivo é obrigatório: Avisei por telefone/pessoalmente; Posto sem contato/telefone errado; Cliente não quer ser avisado; Outro (com texto).
   - É preciso marcar "Assumo a responsabilidade…" e confirmar.
   - Isso grava `comunicacao_tipo = 'Não enviado'` com o motivo, quem declarou e quando.
   - Depois do 1º envio anotado, fechar é livre. Esc no passo de declaração volta para a tela de envio.
7. **Lista de lançamentos:** mostra o selo vermelho "Aviso não enviado — por <nome>" e o filtro persistente "Só aviso não enviado".
8. **Botão "Avisar cliente no WhatsApp" na edição do extra:** serve para reenviar ou enviar depois. Fecha livre, sem trava, a menos que um "Não consegui enviar" tenha zerado os envios.

## 3. O cartão (imagem PNG gerada no navegador)

- **Formato:** vertical, fundo branco, logo da empresa do posto e a data no cabeçalho. O título muda conforme o caso: "Comunicado de substituição", "…de ausência", "…programada" ou "(correção)".
- **Fotos:**
  - As **duas são coloridas**: a do ausente é menor e a do substituto é maior, com o selo ✓.
  - Entre elas há uma seta verde pontilhada, com ponta em triângulo cheio.
  - Sem substituto, aparece só a foto do ausente, centralizada. Sem foto no cadastro, aparece a silhueta.
- **Carinha triste:** é desenhada à mão no canvas ao lado de "AUSENTE HOJE", "AUSENTE EM dd/mm" e "AUSENTE NO DIA". **Não é emoji de texto**, porque o emoji muda conforme o computador e pode virar quadradinho.
- **Texto NEUTRO em gênero:** "Informamos que **Erica Almeida**, da equipe do posto, precisou se ausentar hoje por motivo particular." O cadastro **não guarda sexo/gênero**, então nunca escreva "o colaborador/a colaboradora" por palpite do nome. Um teste trava isso. Importar o sexo da Alterdata foi oferecido e ficou para o futuro, porque a importação do e-Contador está congelada até o Férias.
- **Ficha do cartão:** só Posto e Setor. Rodapé: "Seguimos plenamente à disposição."
- **Mensagem do WhatsApp:** é curta, porque o cartão explica tudo: "Bom dia, Prezado(a) X!" + "Segue o comunicado de substituição da nossa equipe no <POSTO>." + fecho. Na madrugada, de 0h a 4h59, a saudação é "**Bom dia**" (decisão de hoje).

## 4. Decisões da gestora em 14/12/2026 (todas aplicadas)

| Pergunta | Decisão |
|---|---|
| Saudação de 0h a 4h59 | "Bom dia" |
| Reenvio troca e-mail→WhatsApp | ok |
| API oficial do WhatsApp agora | **não** (oferecida; ver §6) |
| Trava ao salvar | fechar sem enviar exige motivo + "assumo a responsabilidade" |
| Motivos | os 4 da lista acima |
| Incentivo | selo vermelho + filtro na lista |
| Telas | as 3 |
| "colaborador/colaboradora" | texto neutro |
| Foto do ausente | colorida, só menor (antes era preto e branco) |
| Emoji | carinha triste no "AUSENTE HOJE" |
| Mais de uma pessoa | marcar várias e enviar em sequência (grupo do WhatsApp NÃO) |
| Quando anotar o envio | ao abrir a conversa (meio-termo: responsável nomeado + "Não consegui enviar") |
| Texto no Balanço/ficha | só "Enviado por X para Y" — sem "conversa aberta no CORH", sem telefone |
| Janela | tem que caber tudo na caixa (sem rolagem lateral) |

## 5. Arquivos

- `src/lib/extras/avisoCliente.ts`: regras puras.
  - Saudação: `saudacaoPorHora`.
  - Comunicado: `montarComunicado`.
  - Mensagem: `montarMensagemAviso`.
  - Registro: `registroComunicacaoWhatsApp`, `registroComunicacaoEnvios`, `ehDetalheAutomatico` (reconhece também os textos antigos) e `registroAvisoNaoEnviado`.
  - Motivos de não envio.
- `src/lib/extras/avisoClienteCartao.ts`: desenho do cartão.
  - Usa a função `gerarCartaoComCanvas`, que também roda no Node com `@napi-rs/canvas` para gerar amostras.
  - Desenho da seta, da carinha e quebra de linha com a vírgula colada ao nome em negrito.
- `src/lib/extras/avisoClienteDados.ts`: leituras do posto, foto e logo, e a gravação `registrarComunicacaoExtra` (UPDATE + `.select('id')`, com conferência anti-falso-sucesso).
- `src/components/extras/AvisoClienteDialog.tsx`: a janela. Props `exigirDeclaracao` e `usuarioNome`.
- **Telas:** `src/pages/extras/ExtrasFormPage.tsx`, `ExtrasPlantaoPage.tsx`, `MobileFaltaPage.tsx` e `ExtrasLancamentosPage.tsx` (selo e filtro).
- **Testes:** `avisoCliente.test.ts`, `avisoClienteCartao.test.ts`, `avisoNaoEnviado.test.ts` e `AvisoClienteDialog.test.tsx`.
  - Nos testes da janela, **não** use `findByText('Cartão pronto.')`. É frágil, porque o texto vira a imagem; espere pela prévia da mensagem.
  - Duas cópias de "Fechar" existem: rodapé e X. O botão do quadro de envio se chama "Concluir"/"Pronto".

## 6. Pendências

1. **API oficial do WhatsApp (Meta):** a gestora **quer certeza** de que a mensagem foi enviada. Sem a API, o CORH só sabe que a conversa foi aberta.
   - Foi apresentado: envio direto pelo CORH com status enviada/entregue/lida, conta Meta Business verificada, número da mesa operacional em coexistência, modelo de mensagem aprovado e custo estimado de cerca de R$ 0,05 por aviso (≈ R$ 6–10/mês; confirmar no cadastro).
   - Ela ainda não decidiu começar. Se decidir, guie o cadastro passo a passo; ela é leiga, use o mesmo cuidado da chave do Flit.
2. **Outros pedidos da gestora:** a 2ª parte de dezembro do VT (16 a 31/12) foi o próximo assunto combinado (ver a memória `vt-dezembro-parte2` e `docs/HANDOFF_30-11-2026_VT.md`). O Flit está em modo gravar desde 12/12; acompanhe os avisos e a fila.
3. **Lint geral:** `npm run lint` acusa erros só em scripts avulsos de `scripts/` e `dados-locais/`, que são arquivos não versionados ou antigos e não fazem parte do app. O código do app passa.

## 7. Cuidados para o próximo agente

- **O localhost usa o banco de PRODUÇÃO.** Abrir o WhatsApp na janela já grava no extra.
  - Teste com um extra de teste e apague depois, sempre com backup.
  - O extra de teste "Erica → Lyvia" de 14/12 foi apagado a pedido dela (backup em `dados-locais/backup_extra_teste_erica_2026-12-14/extra.json`).
  - O teste "José Maciel" foi apagado pela própria gestora.
- **Servidor local travado:** se o `npm run dev` ficar com módulo antigo (tela em branco, "does not provide an export named …"), pare TODOS os processos `vite` nas portas 5173/5174 e suba de novo. Peça Ctrl+Shift+R.
- **Deploy pelo worktree temporário:** `git worktree add --detach ../corh-deploy main` + junção de `node_modules` (`mklink /J`) + cópia de `.env` e `.netlify`. Depois rode `npm test`, `npm run build` e `npx netlify deploy --prod --dir=dist --site 2a90aecb-278e-4472-b7ff-b07dc521ce25` e confira o hash do bundle.
  - **Ao remover, apague a JUNÇÃO primeiro com `cmd /c rmdir …\node_modules`.** Uma remoção recursiva antes disso apagaria os pacotes reais do projeto.
- **Atualização no navegador:** depois do deploy, as inspetoras precisam de Ctrl+Shift+R (ou o service worker recarrega sozinho na próxima checagem).
