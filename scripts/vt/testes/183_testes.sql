-- Testes da migration 183 (rodar SEMPRE dentro de transacao desfeita:
-- scripts/vt/testar-183-transacao.ps1). ASCII puro.
DO $$
DECLARE
  v_id uuid;
  v_conf boolean;
BEGIN
  SELECT id INTO v_id FROM public.colaboradores LIMIT 1;
  IF v_id IS NULL THEN RAISE EXCEPTION 'FALHOU: nenhum colaborador para o teste'; END IF;

  -- 1) todas as linhas existentes nascem nao conferidas
  IF EXISTS (SELECT 1 FROM public.colaboradores WHERE vt_seis_conferido IS NOT NULL) THEN
    RAISE EXCEPTION 'FALHOU: alguma linha nasceu conferida';
  END IF;

  -- 2) conferido sem data/autor e recusado
  BEGIN
    UPDATE public.colaboradores SET vt_seis_conferido = true WHERE id = v_id;
    RAISE EXCEPTION 'FALHOU: conferencia sem data e autor foi aceita';
  EXCEPTION WHEN check_violation THEN NULL; END;

  -- 3) data sem conferido e recusada
  BEGIN
    UPDATE public.colaboradores SET vt_seis_conferido_em = now() WHERE id = v_id;
    RAISE EXCEPTION 'FALHOU: data sem conferencia foi aceita';
  EXCEPTION WHEN check_violation THEN NULL; END;

  -- 4) conferido completo (true e false) e aceito
  UPDATE public.colaboradores
     SET vt_seis_conferido = true, vt_seis_conferido_em = now(), vt_seis_conferido_por = gen_random_uuid()
   WHERE id = v_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'FALHOU: nao gravou conferencia true'; END IF;
  UPDATE public.colaboradores
     SET vt_seis_conferido = false, vt_seis_conferido_em = now(), vt_seis_conferido_por = gen_random_uuid()
   WHERE id = v_id;
  SELECT vt_seis_conferido INTO v_conf FROM public.colaboradores WHERE id = v_id;
  IF v_conf IS DISTINCT FROM false THEN RAISE EXCEPTION 'FALHOU: nao gravou conferencia false'; END IF;

  -- 5) limpar tudo (volta a nao conferido) e aceito
  UPDATE public.colaboradores
     SET vt_seis_conferido = NULL, vt_seis_conferido_em = NULL, vt_seis_conferido_por = NULL
   WHERE id = v_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'FALHOU: nao limpou a conferencia'; END IF;

  -- 6) CHECK unico (idempotencia)
  IF (SELECT count(*) FROM pg_constraint WHERE conname = 'colaboradores_vt_seis_conferido_ck') <> 1 THEN
    RAISE EXCEPTION 'FALHOU: CHECK duplicado ou ausente';
  END IF;

  RAISE NOTICE 'TUDO OK - coerencia da conferencia dos 6%%';
END $$;

SELECT 'TUDO OK 183' AS resultado,
       (SELECT count(*) FROM public.colaboradores WHERE vt_seis_conferido IS NOT NULL) AS conferidos;
