# Handoff — VT: retificação da 2ª parte de dezembro/2026 (16/12/2026)

## Situação final
- Lote que vale (16 a 31/12): `45e8dd7d-9e01-4632-be51-622832b685e3`, confirmado, 253 pessoas, R$ 26.407,90. Substituiu o `501563a2-…` (R$ 26.390,10).
- `vt_cargas` (Fechamento) regravada com as duas partes: 260 pessoas, conferida, 0 divergências.
- 249 agendas enviadas pela gestora pelo Youk; 19 marcadas no CORH (revisão 2), 230 já constavam iguais no registro de 14/12.
- Dias, folgas e postos do CORH = PDF enviado.

## O que foi feito
1. **Escalas**: 14 pessoas mudaram de dias e 1 mudou de posto. Regra da gestora: nome no Drive → vale o Drive, sempre (inclusive sobre férias/afastamento do Flit); fora do Drive → Flit.
2. **Bilhete Único**: situação de 270 pessoas atualizada pelos relatórios da Riocard de 16/12 (EA e Tech). Backup em `dados-locais/riocard_2026-12-16/`.
3. **7 extras** "Escala alterada após o carregamento" (R$ 81,10), para quem ficou com menos dias manter o valor já carregado.
4. **Substituição do lote** feita pelo agente, a pedido da gestora, pelas RPCs oficiais (`vt_aprovar_divergencia` × 9 e `vt_confirmar_substituto`), registrada no usuário dela. Backup antes/depois e SQL em `dados-locais/backup_vt_retificacao_parte2_2026-12-16/`.

## Erros do sistema corrigidos
- A Carga escolhia o lote pela maior versão; a retificação recomeça na versão 1, então o lote antigo (até `substituido`) voltava à tela. Agora vale o confirmado e nunca o substituído (commit `12a1c39`).
- Recalcular a retificação da 2ª parte recarregava a tela e escondia o quadro "Confirmar substituição" (`VtLoteCargaReal.tsx`, com teste).

## Pendências
- Recarga de R$ 8,90 para duas pessoas que ganharam um dia (a agenda enviada mostra o valor sem essa diferença).
- 4 pessoas sem cadastro ativo na Riocard: constam como enviadas desde 14/12, mas NÃO receberam a agenda. PDF pronto: `dados-locais/agendas_vt_parte2_2026-12-16/comunicados-vt_2026-12_parte2_SEGURAR_4_sem_riocard.pdf`.
- Não importar outro relatório de escalas de dezembro nem gerar de novo o Arquivo Riocard da 2ª parte.
- Rascunhos de retificação não usados (`85600c4e`, `35190bdc`, `82dff985`) ficaram no banco; são inofensivos.
