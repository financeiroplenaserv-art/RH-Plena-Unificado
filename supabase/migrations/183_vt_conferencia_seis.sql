-- 183 - VT: conferencia registrada dos "6% de VT" no Alterdata (decisao da gestora, 29/11/2026).
--
-- Quem regula se a pessoa recebe VT e o campo "% VT = 6" na ficha do colaborador no Alterdata (e o que faz
-- a folha descontar). A API do e-Contador nao expoe esse campo; os relatorios PDF do Alterdata nao sao a
-- mesma coisa. Solucao: uma CONFERENCIA registrada no CORH, feita uma vez por pessoa (e para admitidos
-- novos e casos de duvida). Registrar a conferencia tambem atualiza vt_optante (feito pelo app); a
-- conferencia manda sobre a importacao dos PDFs.
--
-- vt_seis_conferido: NULL = nao conferido; true = tem 6% no Alterdata; false = nao tem.
--
-- Sem tabela nova (so colunas em colaboradores) - sem GRANT.
-- Escrita pela policy de UPDATE existente de colaboradores (is_editor()); auditoria pelo trigger de
-- colaboradores (migration 061). O sync do e-Contador omite estas colunas no upsert.
-- Sem begin/commit (quem aplica monta a transacao). Idempotente. ASCII puro.

ALTER TABLE public.colaboradores
  ADD COLUMN IF NOT EXISTS vt_seis_conferido boolean;

ALTER TABLE public.colaboradores
  ADD COLUMN IF NOT EXISTS vt_seis_conferido_em timestamptz;

-- Mesmo padrao de colaboradores.vt_tarifa_cheia_por (174): uuid do usuario, sem FK.
ALTER TABLE public.colaboradores
  ADD COLUMN IF NOT EXISTS vt_seis_conferido_por uuid;

ALTER TABLE public.colaboradores
  DROP CONSTRAINT IF EXISTS colaboradores_vt_seis_conferido_ck;

ALTER TABLE public.colaboradores
  ADD CONSTRAINT colaboradores_vt_seis_conferido_ck
  CHECK (
    (vt_seis_conferido IS NULL AND vt_seis_conferido_em IS NULL AND vt_seis_conferido_por IS NULL)
    OR (vt_seis_conferido IS NOT NULL AND vt_seis_conferido_em IS NOT NULL AND vt_seis_conferido_por IS NOT NULL)
  );

COMMENT ON COLUMN public.colaboradores.vt_seis_conferido IS
  'VT: conferencia do campo "% VT = 6" no Alterdata. NULL = nao conferido; true = tem 6%; false = nao tem.';
COMMENT ON COLUMN public.colaboradores.vt_seis_conferido_em IS
  'VT: quando a conferencia dos 6% foi registrada.';
COMMENT ON COLUMN public.colaboradores.vt_seis_conferido_por IS
  'VT: usuario (auth.users.id) que registrou a conferencia dos 6%.';

-- Verificacao final.
DO $$
DECLARE
  v_colunas integer;
  v_check integer;
  v_corrompidas integer;
BEGIN
  SELECT count(*) INTO v_colunas
  FROM information_schema.columns
  WHERE table_schema = 'public'
    AND table_name = 'colaboradores'
    AND column_name IN ('vt_seis_conferido', 'vt_seis_conferido_em', 'vt_seis_conferido_por');
  IF v_colunas <> 3 THEN
    RAISE EXCEPTION '183: esperava 3 colunas novas em colaboradores, achou %', v_colunas;
  END IF;

  SELECT count(*) INTO v_check
  FROM pg_constraint
  WHERE conname = 'colaboradores_vt_seis_conferido_ck'
    AND conrelid = 'public.colaboradores'::regclass;
  IF v_check <> 1 THEN
    RAISE EXCEPTION '183: CHECK de coerencia ausente';
  END IF;

  SELECT count(*) INTO v_corrompidas
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname LIKE 'vt\_%'
    AND p.prokind IN ('f', 'p')
    AND pg_get_functiondef(p.oid) LIKE '%' || chr(65533) || '%';
  IF v_corrompidas > 0 THEN
    RAISE EXCEPTION '183: % funcao(oes) vt_* com chr(65533)', v_corrompidas;
  END IF;
END $$;
