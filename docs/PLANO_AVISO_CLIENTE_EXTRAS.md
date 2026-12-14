# Aviso ao cliente quando há falta/substituição em Extras — PLANO (09/12/2026)

> **ESTADO ATUAL (14/12/2026, fim do dia): PUBLICADO EM PRODUÇÃO** (commit `3248f64`, bundle `index-XcBJ-qix.js`). Leia **`docs/HANDOFF_14-12-2026_AVISO_CLIENTE.md`** — lá está como funciona, todas as decisões, arquivos e pendências (principal: API oficial do WhatsApp, que a gestora quer para ter certeza do envio). As notas abaixo são o HISTÓRICO das decisões, na ordem em que surgiram; onde divergirem, vale o handoff (ex.: o registro deixou de ser no "Concluir" e passou a ser ao abrir a conversa; o ausente deixou de ser preto e branco; o texto do registro é "Enviado por X para Y").

## Histórico das decisões

> **14/12/2026 (tarde) — meio-termo aprovado:** o registro é gravado ao ABRIR a conversa, com o texto "Enviado por <quem enviou> para <destinatário>" (o CORH não sabe se a mensagem foi enviada; quem enviou responde pelo registro); botão "Não consegui enviar" por pessoa (sem ninguém → declaração obrigatória). Foto do ausente colorida + carinha triste; envio em sequência para várias pessoas. **Certeza de envio/entrega/leitura só com a API oficial do WhatsApp — a gestora quer certeza; próximo passo possível: cadastro na Meta.**

**Envio em sequência (decisão 14/12/2026):** a janela aceita VÁRIOS destinatários — caixas para contato principal (marcado) e 2º contato, mais "Adicionar outra pessoa" (nome+telefone, só para o envio). Envia-se um por vez (botão "para Carla (1 de 3)", depois "Enviar para o próximo: Rui (2 de 3)"), com saudação personalizada e o mesmo cartão; cada envio é anotado na hora e o registro no extra acumula todos os enviados (`registroComunicacaoEnvios` em `src/lib/extras/avisoCliente.ts`). Com 1 destinatário nada muda. Parar no meio é livre depois do 1º envio anotado. Sem migration.

> **PONTO DE RETOMADA (12/12/2026, fim do dia):** implementado na branch `flit-integracao` (SEM commit, SEM deploy): dialog `src/components/extras/AvisoClienteDialog.tsx`, `src/lib/extras/avisoCliente*.ts`, botões nas 3 telas de Extras. Testado pela gestora no localhost: abrir WhatsApp Web direto (aba nomeada), Ctrl+V cola o cartão com o texto como legenda = uma mensagem só ✔. Registro da comunicação só no "Concluir" ✔. Um teste gravou num extra real (ABAETÉ 11/12) e foi DESFEITO (backup `dados-locais/backup_extra_teste_aviso_2026-12-12.json`). **Em andamento quando a sessão parou:** executor aplicando o cartão VERTICAL aprovado (duas fotos, texto da Opção 3, variações hoje/passada/futura, ficha Posto+Setor) e a mensagem curta — conferir se terminou (testes, tsc, lint, build), gerar amostra, gestora testar no localhost (`npm run dev`) com "Outra pessoa" + número dela e clicar em FECHAR (não Concluir), depois commit + merge na main + deploy (checklist AGENTS.md §10). Pendentes da gestora: "Boa noite" na madrugada (0h–4h59)?; e-mail→WhatsApp no reenvio ok?; guiar o cadastro na API oficial do WhatsApp (Meta) — ela quer, número da mesa operacional no WhatsApp Business (coexistência), cobrança só dos avisos por modelo.

**Trava do aviso (decisão 14/12/2026):** na janela aberta logo depois de salvar um extra com ausente (e na correção após troca de substituto), fechar sem "Concluir" (X, Esc, clique fora ou Fechar) leva ao passo "Não vou enviar agora": motivo obrigatório (telefone/pessoalmente, posto sem contato, cliente não quer, ou Outro com texto), checkbox de responsabilidade e confirmação. Confirmar grava `comunicacao_tipo = 'Não enviado'` (data/hora de Brasília) e `comunicacao_detalhes` com motivo, nome de quem declarou e data/hora; falha na gravação não fecha. Reenvio pelo botão "Avisar cliente" segue com fechar livre; Concluir sobrescreve para WhatsApp. Na lista de lançamentos, selo vermelho "Aviso não enviado" (com o nome) e filtro "Só aviso não enviado". Sem migration (a coluna é texto sem CHECK). Plantão e Falta Mobile passaram a abrir a janela sozinhos após salvar (antes só pelo botão).

**Situação: em definição com a gestora. NADA implementado.** Começar só depois de entregue a integração do Flit (`docs/HANDOFF_09-12-2026_FLIT_API.md`).

## Hoje
- O bloco "Comunicação com o cliente" do lançamento de extras (`ExtrasFormPage.tsx`) só ANOTA o envio: `extras.comunicacao_tipo` (WhatsApp/Email/Não se aplica), data, hora e detalhes. O CORH não envia nada.
- Desde 09/2026: 410 WhatsApp, 17 e-mail e 230 "não se aplica".
- O Balanço Operacional (`ExtrasBalancoPage.tsx`) monta o texto do dia e abre o WhatsApp via link.
- Contatos do cliente estão em `departamentos`: `nome_contato`, `telefone_contato`, `email_contato` e `_2`. 60 de 64 contratos ativos têm telefone e e-mail.
- Fotos: 319 de 323 ativos têm `colaboradores.foto_path` (bucket privado `colaborador-fotos`).

## Decisões da gestora
- **Canal principal: WhatsApp.** A maioria dos clientes só quer WhatsApp. **NÃO contratar a API oficial** por enquanto; o custo estimado foi informado à gestora: cerca de US$ 0,007 por mensagem utility no Brasil, mais a mensalidade do intermediário.
  - Solução: botão "Avisar cliente no WhatsApp" depois de salvar. Abre a conversa com o telefone do contrato e o texto pronto (link `wa.me`) e preenche sozinho `comunicacao_tipo = WhatsApp` + data/hora.
  - E-mail automático (Resend, remetente `corh@plenafacilities.com.br`, mesmo padrão da `aviso-transferencia`) fica como **complemento**, depois.
- **Dois modelos:** COM substituto e SEM substituto ("SEM NOME").
- **Frase do caso sem substituto aprovada:** "Estamos providenciando a cobertura e avisaremos assim que estiver confirmada."
- **Motivo:** o botão deve permitir trocar o motivo por **"Ausência justificada"**. Atestado médico é dado de saúde (LGPD).
- **Saudação:** "Prezado(a) <nome_contato>". Abertura com Bom dia/Boa tarde/Boa noite pelo horário de Brasília.
- **Foto:** a gestora QUER foto. O link `wa.me` só leva texto.
  - Opções apresentadas:
    - **(A)** copiar a foto para a área de transferência e colar no WhatsApp Web;
    - **(B)** gerar um "cartão" em imagem (foto + nomes + setor + data + logo) e compartilhar pelo menu do celular (Web Share API) ou copiar/colar no computador.
  - Pendentes: foto **só do substituto**? (sugestão do agente) e se a equipe usa **computador ou celular**.

## Modelo de texto (WhatsApp, negrito com *)
Com substituto:
```
*Informativo de falta e cobertura*

Bom dia, Prezado(a) <contato>!

Informamos uma ausência em nossa equipe no seu condomínio hoje, <dd/mm>. A cobertura já está garantida.

*Setor:* <setor>
*Colaborador ausente:* <nome>
*Colaborador substituto:* <nome>
*Motivo:* <motivo | Ausência justificada>

Agradecemos a compreensão e a parceria. Seguimos à disposição.
*Plena Facilities*
```
Sem substituto: título "*Informativo de falta*", sem a linha do substituto e com "Estamos providenciando a cobertura e avisaremos assim que estiver confirmada." no lugar da frase da cobertura garantida.

Pendente de redação fina: a ordem "Bom dia, Prezado(a) X!" pode ser ajustada para "Prezado(a) X, bom dia!".

## Pontos técnicos a lembrar
- Valem as 3 telas de lançamento: `ExtrasFormPage`, `ExtrasPlantaoPage` e `MobileFaltaPage` (esta é a do celular).
- A foto vem de URL assinada e é convertida para PNG no navegador (clipboard/Web Share). Nunca usar link público.
- Contrato sem telefone: avisar e não abrir o WhatsApp.
- **Troca de substituto depois do envio (decisão de 09/12/2026): oferecer um novo aviso de CORREÇÃO** ao cliente, com o texto deixando claro que substitui o anterior.

## Decisões finais da gestora sobre a foto (09/12/2026)
- **Foto só do substituto.**
- O uso é mais pelo **computador**; aos fins de semana, pelo **celular**. Implementar os DOIS caminhos com o mesmo botão:
  - **Computador:**
    - o CORH gera o cartão em imagem (opção B) e copia para a área de transferência;
    - abre o WhatsApp Web na conversa do contrato com o texto pronto;
    - a pessoa cola a imagem (Ctrl+V) e envia.
  - **Celular:** compartilhamento nativo (Web Share API com arquivo), em que a pessoa escolhe o WhatsApp e o contato.
    - Se o aparelho não suportar, cai no modo computador.
  - Sem foto cadastrada: só o texto, com aviso.

## Decisões de 12/12/2026 (texto fechado)
- Saudação: **"Bom dia, Prezado(a) X!"** (fica como no modelo).
- Motivo padrão: **"Ausência justificada"**; quem envia pode trocar para o motivo lançado.
- Local: usar o **nome do posto** (nome_curto) no lugar de "no seu condomínio" — ex.: "uma ausência em nossa equipe no ABAETÉ hoje, 12/12". Data diferente de hoje → "em dd/mm" no lugar de "hoje, dd/mm".
- Situação: implementação iniciada em 12/12/2026 (OK da gestora).
- **Foto do substituto** no cartão em imagem (reafirmado).
- **Cartão final (12/12, tarde):** VERTICAL, fundo branco, **duas fotos** (ausente menor e em preto e branco → seta verde → substituto maior com ✓), texto formal ("precisou se ausentar ... por motivo particular. Para assegurar a continuidade do atendimento, a Plena designou Y, profissional da nossa equipe, que seguirá a rotina do posto com o mesmo padrão de qualidade."), data só no cabeçalho, ficha só com Posto e Setor. Variações automáticas pela data: hoje / passada / **futura** ("Informamos com antecedência... precisará se ausentar no dia dd/mm"; sem substituto: "A Plena já está organizando a cobertura..."). Objetivo: cliente seguro e a ausência como imprevisto do colaborador, não falha da Plena. Mock aprovado: `exemplo-cartao-final.html` (scratchpad da sessão).
- **Mensagem curta no WhatsApp** (o cartão explica tudo): saudação + "Segue o comunicado de substituição da nossa equipe no <POSTO>." + fecho. Seletor de motivo removido (sempre "motivo particular").
- Fecho da mensagem: "Agradecemos a compreensão e a parceria. Seguimos plenamente à disposição." (trocadilho com Plena — ideia de parceria).
- **Destinatário editável:** contato principal do posto (padrão), 2º contato quando houver, ou "Outra pessoa" (nome + telefone). Nome e telefone editáveis antes de enviar; "outra pessoa" vale só para o envio, não altera o cadastro do posto.
