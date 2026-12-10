# Aviso ao cliente quando há falta/substituição em Extras — PLANO (09/12/2026)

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
