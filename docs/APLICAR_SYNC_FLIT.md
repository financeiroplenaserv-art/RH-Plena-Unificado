# Aplicar a integração diária Flit → CORH (sync-flit)

> Branch `flit-integracao`. **Nada disto foi aplicado ou publicado ainda.**
> Cada passo depende de autorização expressa da gestora. Ordem obrigatória:
> backup → teste da 186 → aplicar a 186 → secret → deploy → teste em SOMBRA →
> cron → frontend → (dias depois) ligar o modo GRAVAR.

O que a integração faz (resumo; detalhes em `docs/HANDOFF_09-12-2026_FLIT_API.md` §10):

- Toda madrugada lê no Flit (`POST /jornadas`, faixas de 7 dias) o período de
  adicionais aberto (20→19) **até ontem** (Brasília) — e, até o dia 25, também
  o período anterior inteiro (`FLIT_DIAS_REBUSCA_PERIODO_ANTERIOR`).
- Casa as pessoas **só por CPF exato** (11 dígitos). Nunca cria vínculo.
- Grava `ponto_flit_dias` (último estado de cada dia, sem nome/CPF/horários),
  monta a fila `ponto_flit_fila` (faltas e atestados; nada vira ocorrência
  sozinho) e registra tudo em `ponto_flit_sync_log`.
- **Modo sombra** (padrão): o calendário dos adicionais NÃO é alterado; o log
  mostra o que mudaria. **Modo gravar**: o calendário é atualizado SEM reset
  (linhas com substituto nunca são tocadas; nada é apagado).
- Travas: qualquer faixa/página com erro, ou volume abaixo de 70% (por dia) da
  última execução bem-sucedida → não grava nada e o log fica com `ok = false`.

## 0. Backup

```powershell
powershell -ExecutionPolicy Bypass -File scripts/lib/executar-sql-arquivo.ps1 `
  -Query "select count(*) as calendario from calendario_adicionais; select count(*) from configuracoes where chave = 'flit_sync_config';" `
  -Saida dados-locais/backup_flit_186_<AAAA-MM-DD>/contagens.json
```

E o backup do período aberto de `calendario_adicionais` (JSON) na mesma pasta,
antes de ligar o modo gravar (passo 7).

## 1. Testar a migration 186 em transação desfeita

```powershell
powershell -ExecutionPolicy Bypass -File scripts/flit/testar-186-transacao.ps1
```

Monta `begin` + `supabase/migrations/186_ponto_flit.sql` +
`scripts/flit/testes/186_testes.sql` + `rollback`. Esperado: aviso
`186: TUDO OK`. Depois confira que nada ficou:

```sql
select to_regclass('public.ponto_flit_dias'), to_regclass('public.ponto_flit_fila'), to_regclass('public.ponto_flit_sync_log');
-- os três devem ser NULL
```

## 2. Aplicar a 186

SQL com acento: **sempre** pelo script de arquivo (UTF-8), nunca inline.

```powershell
powershell -ExecutionPolicy Bypass -File scripts/lib/executar-arquivo-sql-management-api.ps1 `
  -Arquivo supabase/migrations/186_ponto_flit.sql
```

Verificação:

```sql
select tablename, qual from pg_policies where tablename like 'ponto_flit_%';    -- 3 SELECT: dias/log is_editor(), fila pode_decidir_fila_flit()
select valor from configuracoes where chave = 'flit_sync_config';              -- {"modo":"sombra"}
select count(*) from information_schema.role_table_grants
 where table_name like 'ponto_flit_%' and grantee = 'anon';                     -- 0
select count(*) from pg_proc where prosrc like '%' || chr(65533) || '%'
 and (proname like 'flit_%' or proname = 'pode_decidir_fila_flit');            -- 0
```

## 3. Secret do cron

Os secrets `FLIT_ACCOUNT_KEY`, `FLIT_GLOBAL_KEY` e `FLIT_TERMINAL_KEY` já
existem. Criar SÓ a chave dedicada do cron (gerada aleatória; nunca no chat,
no código nem no frontend):

```powershell
powershell -ExecutionPolicy Bypass -File scripts/lib/definir-secret.ps1 `
  -Nome FLIT_CRON_KEY `
  -SalvarEm "$env:TEMP\flit-cron-key.txt"
```

## 4. Deploy da Edge Function

Antes, garantir que a cópia da lógica pura está em dia (o teste
`jornadasFlit.test.ts` falha se divergir):

```powershell
node scripts/sincronizar-sync-flit.mjs
powershell -ExecutionPolicy Bypass -File scripts/lib/implantar-edge-function.ps1 `
  -Slug sync-flit -Arquivo supabase/functions/sync-flit/index.ts
```

`verify_jwt` **false** (padrão do script) — a guarda é feita dentro da
function: `Bearer <FLIT_CRON_KEY>` (cron) ou JWT de usuário admin/adm (botão
"Atualizar agora"). CORS incluído (não remover).

## 5. Primeiro teste (modo SOMBRA)

```powershell
$chave = Get-Content "$env:TEMP\flit-cron-key.txt"
Invoke-RestMethod -Method Post `
  -Uri "https://jmdjdogskvybsdjtmpmb.supabase.co/functions/v1/sync-flit" `
  -Headers @{ Authorization = "Bearer $chave" } -ContentType 'application/json' -Body '{}' `
  -TimeoutSec 400
```

A resposta e a última linha de `ponto_flit_sync_log` trazem: registros lidos,
colaboradores casados, CPFs sem cadastro, dias que **mudariam** no calendário
(`mudariam`, com `diferencas.por_tipo`), dias mantidos por substituto, sem
vínculo, em revisão, fila nova. A tela **Adicionais → Ponto do Flit** mostra o
mesmo resumo. **Conferir com a gestora** por alguns dias (comparar com o PDF).

⚠️ Tempo: o período inteiro tem ~5 faixas × ~23 páginas. Se a function
estourar o limite de tempo, o log fica sem `fim` (selo "Sincronizando..." por
até 15 min) — nesse caso, reduzir o período por execução (ex.: dois jobs) antes
de seguir.

## 6. Agendar o cron (madrugada BRT)

04h30 BRT = `30 7 * * *` UTC (depois do sync do e-Contador, 03h30 BRT, que
atualiza CPFs e cadastros).

```sql
create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.schedule(
  'sync-flit-diario',
  '30 7 * * *',
  $$
  select net.http_post(
    url := 'https://jmdjdogskvybsdjtmpmb.supabase.co/functions/v1/sync-flit',
    headers := jsonb_build_object(
      'Authorization', 'Bearer <FLIT_CRON_KEY>',
      'Content-Type', 'application/json'
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 300000
  );
  $$
);
```

O placeholder `<FLIT_CRON_KEY>` só é trocado pela chave real no SQL enviado
(SQL Editor ou Management API); nunca gravar a chave em arquivo do repositório.

Conferência: `select * from cron.job where jobname = 'sync-flit-diario';` e
`select * from cron.job_run_details where jobname = 'sync-flit-diario' order by start_time desc limit 5;`.
Remover: `select cron.unschedule('sync-flit-diario');`.

## 7. Frontend

Deploy da `main` (checklist do AGENTS.md §10) depois do merge da branch. Sem a
186 a tela mostra "Falta aplicar a migration 186" e o PDF segue disponível
para admin.

## 8. Ligar o modo GRAVAR (só com OK da gestora)

Somente admin consegue alterar a chave (policies restritivas da 186):

```sql
update configuracoes set valor = '{"modo":"gravar"}' where chave = 'flit_sync_config' returning chave, valor;
```

Voltar para sombra a qualquer momento:

```sql
update configuracoes set valor = '{"modo":"sombra"}' where chave = 'flit_sync_config' returning chave, valor;
```

Depois de ligar: rodar "Atualizar agora" na tela e conferir o resumo
(`gravados` = `mudariam` da execução anterior em sombra, salvo mudanças do dia).
