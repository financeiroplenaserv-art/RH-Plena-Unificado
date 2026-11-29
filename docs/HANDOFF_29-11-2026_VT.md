# Handoff 29/11/2026 — VT (Jaé, 2ª parte de dezembro, regra do BUI, 6% do Alterdata)

Tudo abaixo foi publicado em 29/11/2026 (commit desta data na `main`, push e deploy no `plena-corh`).

## Migrations aplicadas hoje (todas com backup em `dados-locais/backup_vt_18X_2026-11-29/` e teste em transação desfeita antes)
| Migration | O quê |
|---|---|
| 181 `vt_lotes_partes` | `vt_carga_lotes.parte`; índice único de lote confirmado passou a ser (competencia, parte). Dezembro/2026 virou parte 1 confirmada (até 15/12, já comprada na Riocard). |
| 182 `vt_extras_cartao` | `vt_extras_mensais.cartao` ('riocard' padrão / 'jae'): "Extra no mês" pode ser pago no Jaé. |
| 183 `vt_conferencia_seis` | `colaboradores.vt_seis_conferido/_em/_por`: conferência registrada do campo "% VT = 6" do Alterdata. |

## O que mudou
1. **Jaé × Riocard por pessoa** (`src/lib/vt/divisaoJae.ts`, `recalculoItinerario.ts`, `itinerariosDoLote.ts`): derivado da rota confirmada de cada dia, SEM mudar snapshot/hash do lote. Cartinha mostra "Valor carregado no Riocard" e "Valor a carregar no Jaé"; o TXT da Riocard leva só a parte Riocard; a parte Jaé vai para a lista "Carregar no Jaé (manual)" (tela + Excel). Ajuste do fechamento e extra Riocard ficam na parte Riocard. Integridade: Riocard + Jaé + fora = total do lote. Só a Eliana Silvino usa só Jaé (ainda sem rota).
2. **2ª parte do mês como lote separado** (`partesLote.ts`): aba Carga tem "Partes de <mês>" e "Montar 2ª parte" (início sugerido = dia seguinte ao último pago; não aceita repetir dia pago). Ajuste do fechamento e extra do mês NÃO se repetem. Arquivo Riocard e cartinhas novas só com a 2ª parte (`comunicados-vt_2026-12_parte2.zip`). `vt_cargas` soma as partes confirmadas para o Fechamento.
3. **"Tirar alguém desta carga"**: um botão só (na seção "Tiradas desta carga"), não mais por linha.
4. **Regra do BUI só quando a viagem cruza municípios** (Lei 5.628/2009 art. 3º e 4º p.ú.; Decreto 42.262/2010; parecer do agente vt-rio). Motor (`motor/calcularSentido.ts`, `travessiaDoPar`) recebe `cidadesViagem` (casa e posto) e grava em `calculoMotor.cidadesViagem`. Rio→Rio trem + ônibus = R$ 7,60 Riocard + R$ 5,00 Jaé por sentido. Cidade desconhecida = pendência `BUI_MUNICIPIOS_DESCONHECIDOS` (nunca presume). Levantamento: 0 das 273 rotas confirmadas mudou; evidências antigas sem cidades também recalculam igual (`scripts/vt/verificar-recalculo-sem-cidades.ts`).
5. **Rotas gravadas** de Priscila Barcelos dos Santos e Amanda Ribeiro da Silva Costa (CNOOC): trem → ônibus do Rio / ônibus do Rio → trem, R$ 25,20/dia (Jaé R$ 10,00). Backup e script em `dados-locais/vt_bui_municipio_2026-11-29/` e `scripts/vt/gravar-rota-priscila-amanda.ts`.
6. **Extra no mês "Pago em: Riocard | Jaé"** — para deslocamentos entre contratos durante o dia (variam: 2 a 4 viagens além de casa-trabalho-casa). Extra Jaé entra na parte Jaé; o lote sem extra Jaé mantém o mesmo hash.
7. **Conferência dos 6%** (`conferenciaSeis.ts`): quem regula o VT é o campo "% VT = 6" na ficha do Alterdata (API do e-Contador NÃO expõe; Alterdata não tem relatório com a coluna). Aba Colaboradores: "Conferir 6% no Alterdata" (individual ou em lote), filtro, selo. A conferência manda em `vt_optante`; a importação dos PDFs do Alterdata NÃO sobrescreve conferidos (vira "divergência — conferir"). Carga: um aviso âmbar (sem conferência) e um vermelho (conferidos SEM 6%) — não bloqueiam.

## Próximos passos da gestora
1. Recarregar o CORH (Ctrl+Shift+R).
2. Conferir os 6% — começar pelos 20 de `dados-locais/conferencia_optantes_dez_2026-11-29/conferir_optantes_dezembro.csv` (19 fora das duas listas do Alterdata de 21/11 + Alessandra Alves Fortunato da Silva, que declarou NÃO beneficiária e recebeu R$ 97,90 na 1ª parte).
3. Importar o relatório do Flit 16–31/12 e "Montar 2ª parte" de dezembro → conferir → confirmar → Arquivo Riocard + cartinhas.
4. Cadastrar a rota da Eliana Silvino (só ônibus do Rio/Jaé) e cidade do posto DUOCONNECT.

## Pendências técnicas
- Telas novas NÃO foram abertas no navegador pelos agentes (só testes de interface) — conferir visualmente.
- `scripts/vt/preencher-rotas-lote.ts` e `aplicar-regra-bui-niteroi.ts` não passam `cidadesViagem` (só importa se forem rodados de novo).
- Varredura de TRUNCATE para `authenticated` nos demais módulos (feito só no VT, 179).
- Scripts antigos de VT fora de commit (corrigir-andressa-palazzo, criar-trajetos-pendentes-nov, diagnosticar-pendentes-nov, gerar-pedido-riocard, simular-carga, testar-pedido-riocard).
- `npx vitest` no Git Bash quebra ("reading 'config'"); rodar pelo PowerShell.
